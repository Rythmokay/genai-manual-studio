import fs from "fs";
import {
  FALLBACK_GOOGLE_FONTS,
  type GoogleFontMeta,
} from "@/features/manual/data/fallback-fonts";

const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED_TTF_FAMILIES = 30;
const MAX_TTF_BYTES = 10 * 1024 * 1024;

let catalogCache: { items: GoogleFontMeta[]; fetchedAt: number } | null = null;

export interface LoadedFontPair {
  family: string;
  regular: Uint8Array;
  bold: Uint8Array;
}

const ttfCache = new Map<string, LoadedFontPair>();

export function normalizeFontFamily(raw: string | undefined): string {
  const trimmed = (raw ?? "Inter").trim();
  const lower = trimmed.toLowerCase();
  if (lower === "sans" || lower === "sans-serif" || lower === "") return "Inter";
  if (lower === "serif") return "Merriweather";
  if (lower === "mono" || lower === "monospace") return "JetBrains Mono";
  return trimmed;
}

/**
 * Fetches the full official Google Fonts catalog (1,900+ families) and caches it in memory.
 */
export async function getGoogleFontsCatalog(): Promise<GoogleFontMeta[]> {
  if (catalogCache && Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return catalogCache.items;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch("https://fonts.google.com/metadata/fonts", {
      signal: controller.signal,
    });
    if (!res.ok) {
      return FALLBACK_GOOGLE_FONTS;
    }
    let text = await res.text();
    if (text.startsWith(")]}'")) {
      const nl = text.indexOf("\n");
      text = nl >= 0 ? text.slice(nl + 1) : text.slice(4);
    }
    const parsed = JSON.parse(text) as {
      familyMetadataList?: Array<{ family?: string; category?: string }>;
    };
    const items = (parsed.familyMetadataList ?? [])
      .filter((x): x is { family: string; category: string } => Boolean(x.family))
      .map((x) => ({
        family: x.family,
        category: x.category || "Sans Serif",
      }));

    if (items.length > 0) {
      catalogCache = { items, fetchedAt: Date.now() };
      return items;
    }
    return FALLBACK_GOOGLE_FONTS;
  } catch {
    return FALLBACK_GOOGLE_FONTS;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCss2WithTtf(family: string): Promise<string | null> {
  const encoded = encodeURIComponent(family).replace(/%20/g, "+");
  const urls = [
    `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;700`,
    `https://fonts.googleapis.com/css2?family=${encoded}`,
  ];

  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Java/17.0.1" },
        signal: controller.signal,
      });
      if (res.ok) {
        const css = await res.text();
        if (css.includes(".ttf")) return css;
      }
    } catch {
      // Try next variant
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function downloadTtf(url: string): Promise<Uint8Array | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_TTF_BYTES) return null;
    return buf;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function loadSystemFallbackPair(family: string): LoadedFontPair {
  const lower = family.toLowerCase();
  const isMono = lower.includes("mono") || lower.includes("code") || lower.includes("courier");
  const isSerif =
    lower.includes("serif") ||
    lower.includes("garamond") ||
    lower.includes("lora") ||
    lower.includes("merriweather") ||
    lower.includes("playfair") ||
    lower.includes("baskerville");

  const regCandidates = isMono
    ? [
        "/System/Library/Fonts/Supplemental/Courier New.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
      ]
    : isSerif
      ? [
          "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
        ]
      : [
          "/System/Library/Fonts/Supplemental/Arial.ttf",
          "/Library/Fonts/Arial Unicode.ttf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ];

  const boldCandidates = isMono
    ? [
        "/System/Library/Fonts/Supplemental/Courier New Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
      ]
    : isSerif
      ? [
          "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
        ]
      : [
          "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ];

  const regPath = regCandidates.find((p) => fs.existsSync(p));
  if (!regPath) {
    throw new Error(`Unable to fetch Google Font '${family}' and no local fallback TTF found.`);
  }
  const boldPath = boldCandidates.find((p) => fs.existsSync(p)) ?? regPath;
  return {
    family,
    regular: new Uint8Array(fs.readFileSync(regPath)),
    bold: new Uint8Array(fs.readFileSync(boldPath)),
  };
}

/**
 * Resolves Regular (400) and Bold (700) TrueType binaries for any Google Font family,
 * caching results in a bounded LRU map with system TTF fallback when offline.
 */
export async function fetchGoogleFontTtfs(rawFamily: string | undefined): Promise<LoadedFontPair> {
  const family = normalizeFontFamily(rawFamily);
  const key = family.toLowerCase();

  const hit = ttfCache.get(key);
  if (hit) {
    // Refresh LRU order
    ttfCache.delete(key);
    ttfCache.set(key, hit);
    return hit;
  }

  const css = await fetchCss2WithTtf(family);
  if (css) {
    const faceBlocks = css.split("@font-face");
    let regularUrl: string | null = null;
    let boldUrl: string | null = null;

    for (const block of faceBlocks) {
      const urlMatch = block.match(/url\((https:\/\/[^)]+\.ttf)\)/);
      if (!urlMatch?.[1]) continue;
      if (block.includes("font-weight: 700")) {
        boldUrl = urlMatch[1];
      } else if (block.includes("font-weight: 400") || !regularUrl) {
        regularUrl = urlMatch[1];
      }
    }

    if (regularUrl) {
      const regular = await downloadTtf(regularUrl);
      if (regular) {
        const bold = boldUrl ? (await downloadTtf(boldUrl)) ?? regular : regular;
        const pair: LoadedFontPair = { family, regular, bold };
        if (ttfCache.size >= MAX_CACHED_TTF_FAMILIES) {
          const oldest = ttfCache.keys().next().value;
          if (oldest) ttfCache.delete(oldest);
        }
        ttfCache.set(key, pair);
        return pair;
      }
    }
  }

  return loadSystemFallbackPair(family);
}
