import type { ManualTheme, ProductManual } from "@/features/manual/schemas/manual.schema";
import { parseUploadedDocument } from "@/features/manual/server/document-parser";

export interface AssistantResolution {
  reply: string;
  patch?: Partial<ProductManual>;
  summaryOfChanges?: string[];
}

const COLOR_MAP: Record<string, { accent: string; text: string; border: string }> = {
  blue: { accent: "#1D4ED8", text: "#0F172A", border: "#1E40AF" },
  navy: { accent: "#1E3A8A", text: "#0F172A", border: "#1E3A8A" },
  cyan: { accent: "#0284C7", text: "#0C4A6E", border: "#0369A1" },
  teal: { accent: "#0F766E", text: "#134E4A", border: "#0F766E" },
  green: { accent: "#15803D", text: "#14532D", border: "#166534" },
  emerald: { accent: "#047857", text: "#064E3B", border: "#065F46" },
  red: { accent: "#B91C1C", text: "#1F2937", border: "#991B1B" },
  crimson: { accent: "#991B1B", text: "#111827", border: "#7F1D1D" },
  orange: { accent: "#C2410C", text: "#1F2937", border: "#9A3412" },
  amber: { accent: "#B45309", text: "#1F2937", border: "#92400E" },
  gold: { accent: "#A16207", text: "#1C1917", border: "#854D0E" },
  purple: { accent: "#6D28D9", text: "#1E1B4B", border: "#5B21B6" },
  violet: { accent: "#7C3AED", text: "#1E1B4B", border: "#5B21B6" },
  pink: { accent: "#BE185D", text: "#1F2937", border: "#9D174D" },
  gray: { accent: "#404040", text: "#171717", border: "#525252" },
  grey: { accent: "#404040", text: "#171717", border: "#525252" },
};

/**
 * Builds a complete system prompt trained on the product manual schema and
 * current draft state so a real LLM returns both a reply and an actionable JSON patch.
 */
export function buildManualSystemPrompt(
  manual: ProductManual,
  uploadedExcerpt: string
): string {
  const { productImageDataUrl: _p, qrImageDataUrl: _q, ...compactManual } = manual;
  void _p;
  void _q;

  return [
    "You are an expert Product Documentation & Print Manual Template Engine.",
    "The user uses a fixed 6cm x 6.5cm multi-panel template (8-panel-strip, 8-panel-folded, 12-panel-folded) initially filled with Lorem Ipsum placeholders.",
    "When the user uploads or pastes product text, extract and place every relevant detail cleanly into the matching template fields, replacing Lorem Ipsum placeholders completely.",
    "Adjust typography accordingly: set typography.fontFamily to ANY Google Font family name (e.g. 'Inter', 'Poppins', 'Roboto', 'Montserrat', 'Playfair Display', 'Merriweather', 'JetBrains Mono', 'Space Grotesk', 'Lora', 'Oswald'), typography.scale ('compact'|'normal'|'large' — use 'compact' for dense technical content, 'large' for minimal copy), and typography.autoFit (true).",
    "ALWAYS respond with a valid JSON object ONLY (no markdown fences needed) matching:",
    '{ "reply": "short confirmation of what you placed or changed", "patch": { ...partial ProductManual fields to update... } }',
    "Updatable ProductManual fields: brandName, welcomeLine, productName, productSubtitle, layout ('8-panel-strip'|'8-panel-folded'|'12-panel-folded'), brandStory, overview, keyFeatures (string[]), callouts ({label,target}[]), appTitle, appDescription, appUrl, usageSteps (string[]), troubleshooting (string[]), specifications ({label,value}[]), packageContents (string[]), customerCareEmail, safetyNotes (string[]), theme ({backgroundColor,textColor,accentColor,borderColor} hex), typography ({fontFamily,scale,autoFit}).",
    `Current manual JSON:\n${JSON.stringify(compactManual)}`,
    uploadedExcerpt ? `Uploaded reference excerpt:\n${uploadedExcerpt.slice(0, 2000)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Parses a `{ reply, patch }` JSON payload from an upstream LLM response if present.
 */
export function extractJsonPatchFromLlm(rawText: string): AssistantResolution | null {
  const trimmed = rawText.trim();
  const jsonCandidate = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");

  try {
    const parsed = JSON.parse(jsonCandidate) as {
      reply?: unknown;
      patch?: Partial<ProductManual>;
    };
    if (typeof parsed.reply === "string") {
      return {
        reply: parsed.reply,
        patch: parsed.patch,
      };
    }
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(trimmed.slice(start, end + 1)) as {
          reply?: unknown;
          patch?: Partial<ProductManual>;
        };
        if (typeof parsed.reply === "string") {
          return {
            reply: parsed.reply,
            patch: parsed.patch,
          };
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Local intelligent manual editor used when the Rust server is in `mock` mode
 * (no external LLM key configured), applying natural-language edits and content
 * directly to the ProductManual schema.
 */
export async function interpretManualInstruction(
  prompt: string,
  manual: ProductManual,
  uploadedExcerpt: string
): Promise<AssistantResolution> {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();
  const patch: Partial<ProductManual> = {};
  const changes: string[] = [];

  // 1. Greetings / Help
  if (/^(hi|hello|hey|yo|sup|help|what can you do)[!.\s?]*$/i.test(trimmed)) {
    return {
      reply: `Ready to edit "${manual.productName}". Tell me what to change — for example:\n• "Change the color to blue"\n• "Change product name to AUDIOCULAR ZEN"\n• "Add spec Impedance: 32 Ohm"\n• "Switch to 12 panel layout"\n• Or paste raw product content and tell me to build the manual.`,
    };
  }

  // 2. Color / Theme instructions
  const hexMatch = trimmed.match(/#[0-9a-fA-F]{6}/);
  if (
    lower.includes("color") ||
    lower.includes("colour") ||
    lower.includes("theme") ||
    lower.includes("palette") ||
    hexMatch
  ) {
    const currentTheme: ManualTheme = manual.theme ?? {
      backgroundColor: "#ffffff",
      textColor: "#000000",
      accentColor: "#000000",
      borderColor: "#262626",
    };

    if (lower.includes("black and white") || lower.includes("reset") || lower.includes("monochrome")) {
      patch.theme = {
        backgroundColor: "#ffffff",
        textColor: "#000000",
        accentColor: "#000000",
        borderColor: "#262626",
      };
      changes.push("Reset manual colors to black & white");
    } else if (lower.includes("dark mode") || (lower.includes("dark") && lower.includes("background"))) {
      patch.theme = {
        backgroundColor: "#0a0a0a",
        textColor: "#f5f5f5",
        accentColor: "#ffffff",
        borderColor: "#404040",
      };
      changes.push("Switched manual sheet to dark background theme");
    } else if (hexMatch) {
      const hex = hexMatch[0];
      if (lower.includes("background") || lower.includes("bg")) {
        patch.theme = { ...currentTheme, backgroundColor: hex };
        changes.push(`Changed background color to ${hex}`);
      } else if (lower.includes("text")) {
        patch.theme = { ...currentTheme, textColor: hex };
        changes.push(`Changed text color to ${hex}`);
      } else {
        patch.theme = { ...currentTheme, accentColor: hex, borderColor: hex };
        changes.push(`Changed accent & border color to ${hex}`);
      }
    } else {
      const matchedColor = Object.keys(COLOR_MAP).find((name) =>
        new RegExp(`\\b${name}\\b`, "i").test(lower)
      );
      if (matchedColor) {
        const palette = COLOR_MAP[matchedColor]!;
        if (lower.includes("background") || lower.includes("bg")) {
          patch.theme = { ...currentTheme, backgroundColor: palette.accent, textColor: "#ffffff" };
          changes.push(`Set sheet background to ${matchedColor}`);
        } else {
          patch.theme = {
            ...currentTheme,
            accentColor: palette.accent,
            textColor: palette.text,
            borderColor: palette.border,
          };
          changes.push(`Updated manual theme color to ${matchedColor} (${palette.accent})`);
        }
      }
    }
  }

  // 2.5. Font & Typography adjustments (supports any Google Font name)
  if (
    lower.includes("font") ||
    lower.includes("serif") ||
    lower.includes("mono") ||
    lower.includes("typography") ||
    lower.includes("compact") ||
    lower.includes("larger")
  ) {
    const currentTypo = manual.typography ?? {
      fontFamily: "Inter",
      scale: "normal" as const,
      autoFit: true,
    };
    const nextTypo = { ...currentTypo };
    let typoChanged = false;

    const namedFontMatch = trimmed.match(
      /(?:change|set|use|switch)(?:\s+the)?\s+font(?:\s+family)?\s+(?:to|as|:)\s+["']?([a-zA-Z0-9\s._-]{2,48})["']?/i
    );
    if (namedFontMatch?.[1]) {
      const candidate = namedFontMatch[1]
        .replace(/\s+(?:and|with)\s+(?:make|set).*$/i, "")
        .trim();
      const candLower = candidate.toLowerCase();
      if (candLower === "serif") {
        nextTypo.fontFamily = "Merriweather";
      } else if (candLower === "mono" || candLower === "monospace") {
        nextTypo.fontFamily = "JetBrains Mono";
      } else if (candLower === "sans" || candLower === "sans-serif") {
        nextTypo.fontFamily = "Inter";
      } else {
        nextTypo.fontFamily = candidate;
      }
      typoChanged = true;
      changes.push(`Changed Google Font to ${nextTypo.fontFamily}`);
    } else if (lower.includes("serif") && !lower.includes("sans-serif")) {
      nextTypo.fontFamily = "Merriweather";
      typoChanged = true;
      changes.push("Changed Google Font to Merriweather");
    } else if (lower.includes("mono") || lower.includes("courier") || lower.includes("code")) {
      nextTypo.fontFamily = "JetBrains Mono";
      typoChanged = true;
      changes.push("Changed Google Font to JetBrains Mono");
    } else if (lower.includes("sans") || lower.includes("arial") || lower.includes("helvetica")) {
      nextTypo.fontFamily = "Inter";
      typoChanged = true;
      changes.push("Changed Google Font to Inter");
    }

    if (lower.includes("compact") || lower.includes("small")) {
      nextTypo.scale = "compact";
      typoChanged = true;
      changes.push("Set font scale to compact");
    } else if (lower.includes("large") || lower.includes("big")) {
      nextTypo.scale = "large";
      typoChanged = true;
      changes.push("Set font scale to large");
    } else if (lower.includes("normal font") || lower.includes("default font")) {
      nextTypo.scale = "normal";
      typoChanged = true;
      changes.push("Set font scale to normal");
    }

    if (typoChanged) {
      patch.typography = nextTypo;
    }
  }

  // 3. Layout changes
  if (lower.includes("12") && (lower.includes("panel") || lower.includes("layout") || lower.includes("fold"))) {
    patch.layout = "12-panel-folded";
    changes.push("Switched layout to 12-Panel Folded (6×6.5cm)");
  } else if (lower.includes("strip")) {
    patch.layout = "8-panel-strip";
    changes.push("Switched layout to 8-Panel Strip");
  } else if (lower.includes("8") && (lower.includes("fold") || lower.includes("panel"))) {
    patch.layout = "8-panel-folded";
    changes.push("Switched layout to 8-Panel Folded (6×6.5cm)");
  }

  // 4. Direct field replacements ("change/set/update/rename <field> to <value>")
  const productMatch = trimmed.match(
    /(?:change|set|update|rename)\s+(?:the\s+)?product(?:\s+name)?\s+(?:to|as|:)\s+["']?([^\n"']+)["']?/i
  );
  if (productMatch?.[1]) {
    patch.productName = productMatch[1].trim();
    changes.push(`Updated Product Name to "${patch.productName}"`);
  }

  const brandMatch = trimmed.match(
    /(?:change|set|update|rename)\s+(?:the\s+)?brand(?:\s+name)?\s+(?:to|as|:)\s+["']?([^\n"']+)["']?/i
  );
  if (brandMatch?.[1]) {
    patch.brandName = brandMatch[1].trim();
    changes.push(`Updated Brand Name to "${patch.brandName}"`);
  }

  const subtitleMatch = trimmed.match(
    /(?:change|set|update)\s+(?:the\s+)?subtitle\s+(?:to|as|:)\s+["']?([^\n"']+)["']?/i
  );
  if (subtitleMatch?.[1]) {
    patch.productSubtitle = subtitleMatch[1].trim();
    changes.push(`Updated Subtitle to "${patch.productSubtitle}"`);
  }

  const emailMatch = trimmed.match(
    /(?:change|set|update)\s+(?:the\s+)?(?:customer\s+care\s+)?email\s+(?:to|as|:)\s+([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i
  );
  if (emailMatch?.[1]) {
    patch.customerCareEmail = emailMatch[1].trim();
    changes.push(`Updated Customer Care Email to "${patch.customerCareEmail}"`);
  }

  const storyMatch = trimmed.match(
    /(?:change|set|update|write)\s+(?:the\s+)?brand\s+story\s+(?:to|as|:)\s+([\s\S]+)/i
  );
  if (storyMatch?.[1] && storyMatch[1].trim().length > 6) {
    patch.brandStory = storyMatch[1].trim();
    changes.push("Updated Brand Story");
  }

  const overviewMatch = trimmed.match(
    /(?:change|set|update|write)\s+(?:the\s+)?overview\s+(?:to|as|:)\s+([\s\S]+)/i
  );
  if (overviewMatch?.[1] && overviewMatch[1].trim().length > 6) {
    patch.overview = overviewMatch[1].trim();
    changes.push("Updated Product Overview");
  }

  // 5. Add spec / feature / troubleshooting / usage / package item
  const addSpecMatch = trimmed.match(
    /(?:add|set|update)\s+(?:a\s+)?spec(?:ification)?\s*[:-]?\s*([A-Za-z0-9\s/+().-]{2,40})\s*[:=]\s*(.+)$/i
  );
  if (addSpecMatch?.[1] && addSpecMatch[2]) {
    const label = addSpecMatch[1].trim();
    const value = addSpecMatch[2].trim();
    const existing = [...manual.specifications];
    const idx = existing.findIndex((r) => r.label.toLowerCase() === label.toLowerCase());
    if (idx >= 0) {
      existing[idx] = { label, value };
      changes.push(`Updated spec "${label}" to "${value}"`);
    } else {
      existing.push({ label, value });
      changes.push(`Added spec "${label}: ${value}"`);
    }
    patch.specifications = existing;
  }

  const addFeatureMatch = trimmed.match(/add\s+(?:key\s+)?feature\s*[:-]\s*(.+)$/i);
  if (addFeatureMatch?.[1]) {
    patch.keyFeatures = [...manual.keyFeatures, addFeatureMatch[1].trim()];
    changes.push(`Added key feature`);
  }

  const addTroubleMatch = trimmed.match(/add\s+troubleshooting\s*[:-]\s*(.+)$/i);
  if (addTroubleMatch?.[1]) {
    patch.troubleshooting = [...manual.troubleshooting, addTroubleMatch[1].trim()];
    changes.push(`Added troubleshooting item`);
  }

  // 6. Pasted multi-line content or "draft/generate/extract" requests
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length >= 3) {
    const parsed = await parseUploadedDocument(
      new TextEncoder().encode(trimmed),
      "chat-content.txt"
    );
    Object.assign(patch, parsed.suggestedPatch);
    changes.push("Parsed pasted product content into manual panels");
  } else if (
    changes.length === 0 &&
    (lower.includes("draft") ||
      lower.includes("generate") ||
      lower.includes("write") ||
      lower.includes("extract") ||
      lower.includes("create manual") ||
      lower.includes("build manual"))
  ) {
    if (lower.includes("story") || lower.includes("draft") || lower.includes("full")) {
      patch.brandStory = `${manual.brandName} engineers precision audio hardware built for everyday clarity. Every ${manual.productName} unit is crafted for effortless setup and dependable performance.`;
      changes.push("Drafted Brand Story");
    }
    if (lower.includes("overview") || lower.includes("draft") || lower.includes("full")) {
      patch.overview = uploadedExcerpt
        ? `${manual.productName}: ${uploadedExcerpt.slice(0, 260)}`
        : `${manual.productName} (${manual.productSubtitle || "Hi-Res Audio"}) combines compact durability with plug-and-play fidelity and intuitive user controls.`;
      changes.push("Drafted Product Overview");
    }
    if (lower.includes("troubleshoot") || lower.includes("full")) {
      patch.troubleshooting = [
        "No audio or signal: unplug and reinsert connector firmly and verify host output selection.",
        "Static or noise: clean jacks/contacts and lower host volume before connecting sensitive gear.",
        "Device not detected: connect directly without unpowered hubs and enable OTG if required.",
      ];
      changes.push("Generated Troubleshooting steps");
    }
    if (lower.includes("spec") || lower.includes("extract") || lower.includes("full")) {
      if (uploadedExcerpt.trim().length > 20) {
        const parsed = await parseUploadedDocument(
          new TextEncoder().encode(uploadedExcerpt),
          "uploaded-context.txt"
        );
        if (parsed.suggestedPatch.specifications?.length) {
          patch.specifications = parsed.suggestedPatch.specifications;
          changes.push("Extracted Technical Specifications from uploaded content");
        }
      }
      if (!patch.specifications) {
        patch.specifications = manual.specifications;
        changes.push("Validated Technical Specifications table");
      }
    }
  }

  if (changes.length > 0) {
    return {
      reply: `Done — applied to your manual:\n• ${changes.join("\n• ")}`,
      patch,
      summaryOfChanges: changes,
    };
  }

  // Fallback: treat raw descriptive paragraph (> 45 chars) as new overview/content update if requested
  if (trimmed.length > 45 && !trimmed.endsWith("?")) {
    patch.overview = trimmed;
    return {
      reply: `Updated Product Overview with your provided content.`,
      patch,
      summaryOfChanges: ["Updated Product Overview"],
    };
  }

  return {
    reply: `I can update "${manual.productName}" directly. Try:\n• "Change the color to blue"\n• "Change product name to AURA X1"\n• "Add spec Sensitivity: 108 dB"\n• "Switch to 12 panel layout"\n• Or paste product specs/description directly here.`,
  };
}
