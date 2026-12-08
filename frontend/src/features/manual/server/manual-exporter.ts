import fontkit from "@pdf-lib/fontkit";
import * as opentype from "opentype.js";
import { PDFDocument, degrees, rgb, type PDFImage, type PDFPage } from "pdf-lib";
import type { ProductManual } from "@/features/manual/schemas/manual.schema";
import { fetchGoogleFontTtfs } from "@/features/manual/server/google-fonts";

const CM_TO_PT = 28.3464567;
export const PANEL_WIDTH_CM = 6;
export const PANEL_HEIGHT_CM = 6.5;
export const PANEL_W = PANEL_WIDTH_CM * CM_TO_PT; // ~170.08 pt
export const PANEL_H = PANEL_HEIGHT_CM * CM_TO_PT; // ~184.25 pt
const PADDING = 10;

interface PanelBlock {
  kind: "heading" | "subheading" | "body" | "bullet" | "kv" | "image-note";
  text: string;
  value?: string;
}

export interface CompiledPanel {
  index: number;
  title: string;
  blocks: PanelBlock[];
  imageKind?: "product" | "qr";
}

export interface SheetGeometry {
  cols: number;
  rows: number;
  widthPt: number;
  heightPt: number;
  widthCm: number;
  heightCm: number;
}

export function getSheetGeometry(layout: ProductManual["layout"]): SheetGeometry {
  switch (layout) {
    case "8-panel-strip":
      return {
        cols: 8,
        rows: 1,
        widthPt: 8 * PANEL_W,
        heightPt: PANEL_H,
        widthCm: 8 * PANEL_WIDTH_CM,
        heightCm: PANEL_HEIGHT_CM,
      };
    case "8-panel-folded":
      return {
        cols: 4,
        rows: 2,
        widthPt: 4 * PANEL_W,
        heightPt: 2 * PANEL_H,
        widthCm: 4 * PANEL_WIDTH_CM,
        heightCm: 2 * PANEL_HEIGHT_CM,
      };
    case "12-panel-folded":
      return {
        cols: 6,
        rows: 2,
        widthPt: 6 * PANEL_W,
        heightPt: 2 * PANEL_H,
        widthCm: 6 * PANEL_WIDTH_CM,
        heightCm: 2 * PANEL_HEIGHT_CM,
      };
  }
}

/**
 * Compiles structured manual data into exact 8 or 12 print panels matching
 * the Audiocular print booklet layouts.
 */
export function buildManualPanels(manual: ProductManual): CompiledPanel[] {
  const basePanels: CompiledPanel[] = [
    {
      index: 1,
      title: manual.brandName,
      imageKind: manual.productImageDataUrl ? "product" : undefined,
      blocks: [
        { kind: "heading", text: manual.brandName },
        { kind: "subheading", text: manual.welcomeLine },
        { kind: "heading", text: manual.productName },
        ...(manual.productSubtitle ? [{ kind: "body" as const, text: manual.productSubtitle }] : []),
      ],
    },
    {
      index: 2,
      title: "Brand Story",
      blocks: [
        { kind: "heading", text: "Brand Story" },
        { kind: "body", text: manual.brandStory || "Crafted for pure, uncompromised audio." },
      ],
    },
    {
      index: 3,
      title: "Product Overview",
      blocks: [
        { kind: "heading", text: manual.productName },
        ...(manual.productSubtitle
          ? [{ kind: "subheading" as const, text: manual.productSubtitle }]
          : []),
        { kind: "body", text: manual.overview },
        ...manual.keyFeatures.slice(0, 5).map((f) => ({ kind: "bullet" as const, text: f })),
      ],
    },
    {
      index: 4,
      title: "Controls & Connections",
      imageKind: manual.productImageDataUrl ? "product" : undefined,
      blocks: [
        { kind: "heading", text: "Controls & Connections" },
        ...manual.callouts.map((c) => ({
          kind: "kv" as const,
          text: c.label,
          value: c.target,
        })),
      ],
    },
    {
      index: 5,
      title: manual.appTitle || "Companion App",
      imageKind: manual.qrImageDataUrl ? "qr" : undefined,
      blocks: [
        { kind: "heading", text: manual.appTitle || "Companion App" },
        { kind: "body", text: manual.appDescription },
        ...(manual.appUrl ? [{ kind: "subheading" as const, text: manual.appUrl }] : []),
      ],
    },
    {
      index: 6,
      title: "Usage & Troubleshooting",
      blocks: [
        { kind: "heading", text: "Usage" },
        ...manual.usageSteps.slice(0, 4).map((s) => ({ kind: "bullet" as const, text: s })),
        { kind: "subheading", text: "Troubleshooting" },
        ...manual.troubleshooting.slice(0, 4).map((t) => ({ kind: "bullet" as const, text: t })),
      ],
    },
    {
      index: 7,
      title: "Technical Specifications",
      blocks: [
        { kind: "heading", text: "Technical Specifications" },
        ...manual.specifications.slice(0, 10).map((s) => ({
          kind: "kv" as const,
          text: s.label,
          value: s.value,
        })),
      ],
    },
    {
      index: 8,
      title: "Package Contents",
      blocks: [
        { kind: "heading", text: "Package Contents" },
        ...manual.packageContents.map((p) => ({ kind: "bullet" as const, text: p })),
        { kind: "subheading", text: "Customer Care" },
        {
          kind: "body",
          text: manual.customerCareEmail ? `Email: ${manual.customerCareEmail}` : "",
        },
      ],
    },
  ];

  if (manual.layout !== "12-panel-folded") {
    return basePanels;
  }

  return [
    ...basePanels,
    {
      index: 9,
      title: "Quick Start",
      blocks: [
        { kind: "heading", text: "Quick Start" },
        ...manual.usageSteps.map((s, idx) => ({
          kind: "bullet" as const,
          text: `Step ${idx + 1}: ${s}`,
        })),
      ],
    },
    {
      index: 10,
      title: "Key Highlights",
      blocks: [
        { kind: "heading", text: "Key Features" },
        ...manual.keyFeatures.map((f) => ({ kind: "bullet" as const, text: f })),
      ],
    },
    {
      index: 11,
      title: "Troubleshooting Guide",
      blocks: [
        { kind: "heading", text: "Troubleshooting" },
        ...manual.troubleshooting.map((t) => ({ kind: "bullet" as const, text: t })),
      ],
    },
    {
      index: 12,
      title: "Care & Listening Safety",
      blocks: [
        { kind: "heading", text: "Care & Safety" },
        ...manual.safetyNotes.map((n) => ({ kind: "bullet" as const, text: n })),
        ...(manual.customerCareEmail
          ? [{ kind: "subheading" as const, text: `Support: ${manual.customerCareEmail}` }]
          : []),
      ],
    },
  ];
}

const parsedOpentypeCache = new Map<string, { regular: opentype.Font; bold: opentype.Font }>();

async function loadGoogleOpentypeFonts(
  fontFamily: string
): Promise<{ regular: opentype.Font; bold: opentype.Font }> {
  const key = fontFamily.trim().toLowerCase();
  const hit = parsedOpentypeCache.get(key);
  if (hit) return hit;

  const ttfPair = await fetchGoogleFontTtfs(fontFamily);
  const regular = opentype.parse(
    ttfPair.regular.buffer.slice(
      ttfPair.regular.byteOffset,
      ttfPair.regular.byteOffset + ttfPair.regular.byteLength
    )
  );
  const bold = opentype.parse(
    ttfPair.bold.buffer.slice(
      ttfPair.bold.byteOffset,
      ttfPair.bold.byteOffset + ttfPair.bold.byteLength
    )
  );
  const pair = { regular, bold };
  if (parsedOpentypeCache.size >= 30) {
    const oldest = parsedOpentypeCache.keys().next().value;
    if (oldest) parsedOpentypeCache.delete(oldest);
  }
  parsedOpentypeCache.set(key, pair);
  return pair;
}

function getPanelScaleMultiplier(
  panel: CompiledPanel,
  scale: "compact" | "normal" | "large",
  autoFit: boolean
): number {
  const base = scale === "compact" ? 0.88 : scale === "large" ? 1.12 : 1;
  if (!autoFit) return base;
  const totalChars = panel.blocks
    .map((b) => b.text.length + (b.value?.length ?? 0))
    .reduce((a, b) => a + b, 0);
  if (totalChars > 460) return base * 0.82;
  if (totalChars > 300) return base * 0.91;
  if (totalChars < 100) return base * 1.08;
  return base;
}

function pathToExplicitCubicSvg(path: opentype.Path): string {
  const parts: string[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  for (const cmd of path.commands) {
    if (cmd.type === "M") {
      cx = cmd.x;
      cy = cmd.y;
      sx = cx;
      sy = cy;
      parts.push(`M ${cx.toFixed(2)} ${cy.toFixed(2)}`);
    } else if (cmd.type === "L") {
      cx = cmd.x;
      cy = cmd.y;
      parts.push(`L ${cx.toFixed(2)} ${cy.toFixed(2)}`);
    } else if (cmd.type === "C") {
      parts.push(
        `C ${cmd.x1.toFixed(2)} ${cmd.y1.toFixed(2)} ${cmd.x2.toFixed(2)} ${cmd.y2.toFixed(2)} ${cmd.x.toFixed(2)} ${cmd.y.toFixed(2)}`
      );
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === "Q") {
      const c1x = cx + (2 / 3) * (cmd.x1 - cx);
      const c1y = cy + (2 / 3) * (cmd.y1 - cy);
      const c2x = cmd.x + (2 / 3) * (cmd.x1 - cmd.x);
      const c2y = cmd.y + (2 / 3) * (cmd.y1 - cmd.y);
      parts.push(
        `C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${cmd.x.toFixed(2)} ${cmd.y.toFixed(2)}`
      );
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === "Z") {
      cx = sx;
      cy = sy;
      parts.push("Z");
    }
  }
  return parts.join(" ");
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.slice(0, maxChars);
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function embedOptionalImage(
  doc: PDFDocument,
  dataUrl: string | undefined
): Promise<PDFImage | null> {
  if (!dataUrl) return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!match || !match[1] || !match[2]) return null;
  const bytes = Buffer.from(match[2], "base64");
  if (match[1].toLowerCase() === "png") {
    return doc.embedPng(bytes);
  }
  if (match[1].toLowerCase() === "jpg" || match[1].toLowerCase() === "jpeg") {
    return doc.embedJpg(bytes);
  }
  return null;
}

function drawPanelImage(
  page: PDFPage,
  image: PDFImage,
  px: number,
  py: number,
  rotated: boolean
) {
  const boxW = 54;
  const boxH = 44;
  const scaled = image.scaleToFit(boxW, boxH);
  const lx = PANEL_W - PADDING - scaled.width;
  const ly = PANEL_H - PADDING - scaled.height;

  if (!rotated) {
    page.drawImage(image, {
      x: px + lx,
      y: py + PANEL_H - ly - scaled.height,
      width: scaled.width,
      height: scaled.height,
    });
  } else {
    page.drawImage(image, {
      x: px + PANEL_W - lx,
      y: py + ly + scaled.height,
      width: scaled.width,
      height: scaled.height,
      rotate: degrees(180),
    });
  }
}

/**
 * Exports either a standard searchable PDF or a fontless vector Curve PDF
 * where every glyph is outlined as Bezier path curves.
 */
function hexToPdfRgb(hex: string) {
  const clean = hex.replace(/^#/, "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if ([r, g, b].some(Number.isNaN)) {
    return rgb(0, 0, 0);
  }
  return rgb(r, g, b);
}

function hexToEpsRgb(hex: string): string {
  const clean = hex.replace(/^#/, "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if ([r, g, b].some(Number.isNaN)) {
    return "0 0 0";
  }
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

export async function generateManualPdf(
  manual: ProductManual,
  mode: "standard" | "curve",
  imposeBottomRow = true
): Promise<Uint8Array> {
  const geom = getSheetGeometry(manual.layout);
  const panels = buildManualPanels(manual);
  const theme = manual.theme ?? {
    backgroundColor: "#ffffff",
    textColor: "#000000",
    accentColor: "#000000",
    borderColor: "#1a1a1a",
  };
  const bgRgb = hexToPdfRgb(theme.backgroundColor);
  const textRgb = hexToPdfRgb(theme.textColor);
  const accentRgb = hexToPdfRgb(theme.accentColor);
  const borderRgb = hexToPdfRgb(theme.borderColor);

  const doc = await PDFDocument.create();
  doc.setTitle(`${manual.productName} User Manual`);
  doc.setAuthor(manual.brandName);
  doc.setCreator("GenAI Studio Manual Workbench");

  const page = doc.addPage([geom.widthPt, geom.heightPt]);
  page.drawRectangle({
    x: 0,
    y: 0,
    width: geom.widthPt,
    height: geom.heightPt,
    color: bgRgb,
  });

  const typography = manual.typography ?? {
    fontFamily: "Inter",
    scale: "normal" as const,
    autoFit: true,
  };

  let stdRegular = null;
  let stdBold = null;
  let curveFonts: { regular: opentype.Font; bold: opentype.Font } | null = null;

  if (mode === "standard") {
    doc.registerFontkit(fontkit);
    const ttfPair = await fetchGoogleFontTtfs(typography.fontFamily);
    stdRegular = await doc.embedFont(ttfPair.regular);
    stdBold = await doc.embedFont(ttfPair.bold);
  } else {
    curveFonts = await loadGoogleOpentypeFonts(typography.fontFamily);
  }

  const productImg = await embedOptionalImage(doc, manual.productImageDataUrl);
  const qrImg = await embedOptionalImage(doc, manual.qrImageDataUrl);

  for (let i = 0; i < panels.length; i += 1) {
    const panel = panels[i];
    if (!panel) continue;

    const col = i % geom.cols;
    const rowFromTop = Math.floor(i / geom.cols);
    const px = col * PANEL_W;
    const py = geom.heightPt - (rowFromTop + 1) * PANEL_H;
    const rotated = imposeBottomRow && geom.rows === 2 && rowFromTop === 1;

    page.drawRectangle({
      x: px,
      y: py,
      width: PANEL_W,
      height: PANEL_H,
      borderColor: borderRgb,
      borderWidth: 0.6,
    });

    if (panel.imageKind === "product" && productImg) {
      drawPanelImage(page, productImg, px, py, rotated);
    } else if (panel.imageKind === "qr" && qrImg) {
      drawPanelImage(page, qrImg, px, py, rotated);
    }

    let cursorY = PADDING + 9;
    const maxW = PANEL_W - PADDING * 2;
    const scaleMult = getPanelScaleMultiplier(panel, typography.scale, typography.autoFit);

    for (const block of panel.blocks) {
      if (cursorY > PANEL_H - PADDING - 6) break;

      const baseSize =
        block.kind === "heading" ? 8.2 : block.kind === "subheading" ? 6.8 : 5.7;
      const fontSize = baseSize * scaleMult;
      const lineStep = fontSize * 1.32;
      const charsPerLine = Math.max(18, Math.floor(maxW / (fontSize * 0.52)));
      const lineColor =
        block.kind === "heading" || block.kind === "subheading" ? accentRgb : textRgb;

      const rawText =
        block.kind === "bullet"
          ? `• ${block.text}`
          : block.kind === "kv"
            ? `${block.text}: ${block.value ?? ""}`
            : block.text;

      const wrapped = wrapLines(rawText, charsPerLine);
      for (const line of wrapped) {
        if (cursorY > PANEL_H - PADDING - 4) break;
        const lx = PADDING;
        const ly = cursorY;

        const targetX = rotated ? px + PANEL_W - lx : px + lx;
        const targetY = rotated ? py + ly : py + PANEL_H - ly;

        if (mode === "standard" && stdRegular && stdBold) {
          const font =
            block.kind === "heading" || block.kind === "subheading" ? stdBold : stdRegular;
          page.drawText(line, {
            x: targetX,
            y: targetY,
            size: fontSize,
            font,
            color: lineColor,
            rotate: rotated ? degrees(180) : degrees(0),
          });
        } else if (mode === "curve" && curveFonts) {
          const glyphFont =
            block.kind === "heading" || block.kind === "subheading"
              ? curveFonts.bold
              : curveFonts.regular;
          const pathData = pathToExplicitCubicSvg(glyphFont.getPath(line, 0, 0, fontSize));
          if (pathData) {
            page.drawSvgPath(pathData, {
              x: targetX,
              y: targetY,
              color: lineColor,
              rotate: rotated ? degrees(180) : degrees(0),
            });
          }
        }
        cursorY += lineStep;
      }

      cursorY += block.kind === "heading" ? 3 : 1.5;
    }

    // Small panel index number in corner
    const numStr = `${panel.index}.`;
    const numX = rotated ? px + PADDING + 8 : px + PANEL_W - PADDING - 8;
    const numY = rotated ? py + PANEL_H - PADDING : py + PADDING;
    if (mode === "standard" && stdRegular) {
      page.drawText(numStr, {
        x: numX,
        y: numY,
        size: 5,
        font: stdRegular,
        color: textRgb,
        rotate: rotated ? degrees(180) : degrees(0),
      });
    } else if (mode === "curve" && curveFonts) {
      const numPath = pathToExplicitCubicSvg(curveFonts.regular.getPath(numStr, 0, 0, 5));
      if (numPath) {
        page.drawSvgPath(numPath, {
          x: numX,
          y: numY,
          color: textRgb,
          rotate: rotated ? degrees(180) : degrees(0),
        });
      }
    }
  }

  return doc.save();
}

/**
 * Exports a CorelDRAW-ready outlined vector SVG with exact `cm` artboard units
 * and `Layer 1` grouping so CorelDRAW opens it directly as editable curves.
 */
export async function generateManualSvg(
  manual: ProductManual,
  imposeBottomRow = true
): Promise<string> {
  const geom = getSheetGeometry(manual.layout);
  const panels = buildManualPanels(manual);
  const typography = manual.typography ?? {
    fontFamily: "Inter",
    scale: "normal" as const,
    autoFit: true,
  };
  const curveFonts = await loadGoogleOpentypeFonts(typography.fontFamily);
  const theme = manual.theme ?? {
    backgroundColor: "#ffffff",
    textColor: "#000000",
    accentColor: "#000000",
    borderColor: "#111111",
  };

  const fragments: string[] = [];
  fragments.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${geom.widthCm}cm" height="${geom.heightCm}cm" viewBox="0 0 ${geom.widthPt.toFixed(2)} ${geom.heightPt.toFixed(2)}">`
  );
  fragments.push(`<rect x="0" y="0" width="${geom.widthPt.toFixed(2)}" height="${geom.heightPt.toFixed(2)}" fill="${theme.backgroundColor}"/>`);
  fragments.push(`<g id="Layer 1">`);

  for (let i = 0; i < panels.length; i += 1) {
    const panel = panels[i];
    if (!panel) continue;
    const col = i % geom.cols;
    const row = Math.floor(i / geom.cols);
    const px = col * PANEL_W;
    const py = row * PANEL_H;
    const rotated = imposeBottomRow && geom.rows === 2 && row === 1;

    const transform = rotated
      ? `translate(${(px + PANEL_W).toFixed(2)}, ${(py + PANEL_H).toFixed(2)}) rotate(180)`
      : `translate(${px.toFixed(2)}, ${py.toFixed(2)})`;

    fragments.push(`<g id="panel-${panel.index}" transform="${transform}">`);
    fragments.push(
      `<rect x="0" y="0" width="${PANEL_W.toFixed(2)}" height="${PANEL_H.toFixed(2)}" fill="none" stroke="${theme.borderColor}" stroke-width="0.6"/>`
    );

    let cursorY = PADDING + 9;
    const maxW = PANEL_W - PADDING * 2;
    const scaleMult = getPanelScaleMultiplier(panel, typography.scale, typography.autoFit);

    for (const block of panel.blocks) {
      if (cursorY > PANEL_H - PADDING - 6) break;
      const baseSize =
        block.kind === "heading" ? 8.2 : block.kind === "subheading" ? 6.8 : 5.7;
      const fontSize = baseSize * scaleMult;
      const lineStep = fontSize * 1.32;
      const charsPerLine = Math.max(18, Math.floor(maxW / (fontSize * 0.52)));
      const fill =
        block.kind === "heading" || block.kind === "subheading"
          ? theme.accentColor
          : theme.textColor;
      const rawText =
        block.kind === "bullet"
          ? `• ${block.text}`
          : block.kind === "kv"
            ? `${block.text}: ${block.value ?? ""}`
            : block.text;

      for (const line of wrapLines(rawText, charsPerLine)) {
        if (cursorY > PANEL_H - PADDING - 4) break;
        const glyphFont =
          block.kind === "heading" || block.kind === "subheading"
            ? curveFonts.bold
            : curveFonts.regular;
        const d = glyphFont.getPath(line, PADDING, cursorY, fontSize).toPathData(2);
        if (d) {
          fragments.push(`<path d="${d}" fill="${fill}"/>`);
        }
        cursorY += lineStep;
      }
      cursorY += block.kind === "heading" ? 3 : 1.5;
    }

    fragments.push(`</g>`);
  }

  fragments.push(`</g></svg>`);
  return fragments.join("\n");
}

/**
 * Exports PostScript Level 2 EPS vector curves compatible with CorelDRAW & Illustrator.
 */
export async function generateManualEps(
  manual: ProductManual,
  imposeBottomRow = true
): Promise<string> {
  const geom = getSheetGeometry(manual.layout);
  const panels = buildManualPanels(manual);
  const typography = manual.typography ?? {
    fontFamily: "Inter",
    scale: "normal" as const,
    autoFit: true,
  };
  const curveFonts = await loadGoogleOpentypeFonts(typography.fontFamily);
  const theme = manual.theme ?? {
    backgroundColor: "#ffffff",
    textColor: "#000000",
    accentColor: "#000000",
    borderColor: "#1a1a1a",
  };

  const out: string[] = [
    "%!PS-Adobe-3.0 EPSF-3.0",
    `%%BoundingBox: 0 0 ${Math.ceil(geom.widthPt)} ${Math.ceil(geom.heightPt)}`,
    `%%Title: ${manual.productName} User Manual`,
    "%%Creator: GenAI Studio Manual Workbench",
    "%%EndComments",
    `${hexToEpsRgb(theme.backgroundColor)} setrgbcolor`,
    `0 0 ${geom.widthPt.toFixed(2)} ${geom.heightPt.toFixed(2)} rectfill`,
  ];

  for (let i = 0; i < panels.length; i += 1) {
    const panel = panels[i];
    if (!panel) continue;
    const col = i % geom.cols;
    const rowFromTop = Math.floor(i / geom.cols);
    const px = col * PANEL_W;
    const py = geom.heightPt - (rowFromTop + 1) * PANEL_H;
    const rotated = imposeBottomRow && geom.rows === 2 && rowFromTop === 1;

    out.push("gsave");
    out.push(`${px.toFixed(2)} ${py.toFixed(2)} translate`);
    if (rotated) {
      out.push(`${PANEL_W.toFixed(2)} ${PANEL_H.toFixed(2)} translate 180 rotate`);
    }
    out.push(`${hexToEpsRgb(theme.borderColor)} setrgbcolor 0.6 setlinewidth`);
    out.push(`0 0 ${PANEL_W.toFixed(2)} ${PANEL_H.toFixed(2)} rectstroke`);

    let cursorY = PADDING + 9;
    const maxW = PANEL_W - PADDING * 2;
    const scaleMult = getPanelScaleMultiplier(panel, typography.scale, typography.autoFit);

    for (const block of panel.blocks) {
      if (cursorY > PANEL_H - PADDING - 6) break;
      const baseSize =
        block.kind === "heading" ? 8.2 : block.kind === "subheading" ? 6.8 : 5.7;
      const fontSize = baseSize * scaleMult;
      const lineStep = fontSize * 1.32;
      const charsPerLine = Math.max(18, Math.floor(maxW / (fontSize * 0.52)));
      const colorCmd =
        block.kind === "heading" || block.kind === "subheading"
          ? hexToEpsRgb(theme.accentColor)
          : hexToEpsRgb(theme.textColor);
      out.push(`${colorCmd} setrgbcolor`);
      const rawText =
        block.kind === "bullet"
          ? `• ${block.text}`
          : block.kind === "kv"
            ? `${block.text}: ${block.value ?? ""}`
            : block.text;

      for (const line of wrapLines(rawText, charsPerLine)) {
        if (cursorY > PANEL_H - PADDING - 4) break;
        const glyphFont =
          block.kind === "heading" || block.kind === "subheading"
            ? curveFonts.bold
            : curveFonts.regular;
        const p = glyphFont.getPath(line, PADDING, 0, fontSize);
        const baselineY = PANEL_H - cursorY;
        const cmds: string[] = ["newpath"];
        let cx = 0;
        let cy = 0;
        let sx = 0;
        let sy = 0;
        for (const cmd of p.commands) {
          if (cmd.type === "M") {
            cx = cmd.x;
            cy = cmd.y;
            sx = cx;
            sy = cy;
            cmds.push(`${cx.toFixed(2)} ${(baselineY - cy).toFixed(2)} moveto`);
          } else if (cmd.type === "L") {
            cx = cmd.x;
            cy = cmd.y;
            cmds.push(`${cx.toFixed(2)} ${(baselineY - cy).toFixed(2)} lineto`);
          } else if (cmd.type === "C") {
            cmds.push(
              `${cmd.x1.toFixed(2)} ${(baselineY - cmd.y1).toFixed(2)} ${cmd.x2.toFixed(2)} ${(baselineY - cmd.y2).toFixed(2)} ${cmd.x.toFixed(2)} ${(baselineY - cmd.y).toFixed(2)} curveto`
            );
            cx = cmd.x;
            cy = cmd.y;
          } else if (cmd.type === "Q") {
            const c1x = cx + (2 / 3) * (cmd.x1 - cx);
            const c1y = cy + (2 / 3) * (cmd.y1 - cy);
            const c2x = cmd.x + (2 / 3) * (cmd.x1 - cmd.x);
            const c2y = cmd.y + (2 / 3) * (cmd.y1 - cmd.y);
            cmds.push(
              `${c1x.toFixed(2)} ${(baselineY - c1y).toFixed(2)} ${c2x.toFixed(2)} ${(baselineY - c2y).toFixed(2)} ${cmd.x.toFixed(2)} ${(baselineY - cmd.y).toFixed(2)} curveto`
            );
            cx = cmd.x;
            cy = cmd.y;
          } else if (cmd.type === "Z") {
            cx = sx;
            cy = sy;
            cmds.push("closepath");
          }
        }
        cmds.push("fill");
        out.push(cmds.join(" "));
        cursorY += lineStep;
      }
      cursorY += block.kind === "heading" ? 3 : 1.5;
    }

    out.push("grestore");
  }

  out.push("%%EOF");
  return out.join("\n");
}
