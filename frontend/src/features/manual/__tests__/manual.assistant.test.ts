import { describe, expect, it } from "vitest";
import { SAMPLE_MANUALS } from "@/features/manual/data/sample-manuals";
import {
  buildManualSystemPrompt,
  extractJsonPatchFromLlm,
  interpretManualInstruction,
} from "@/features/manual/server/manual-assistant";

describe("manual AI assistant interpreter and system prompt", () => {
  const baseManual = SAMPLE_MANUALS[0]!.manual;

  it("changes manual theme color to blue on natural-language instruction", async () => {
    const res = await interpretManualInstruction(
      "can u change the color to blue",
      baseManual,
      ""
    );
    expect(res.patch?.theme?.accentColor).toBe("#1D4ED8");
    expect(res.reply).toMatch(/blue/i);
  });

  it("updates product name, specs, and layout directly from chat instructions", async () => {
    const nameRes = await interpretManualInstruction(
      "change product name to AUDIOCULAR ZEN",
      baseManual,
      ""
    );
    expect(nameRes.patch?.productName).toBe("AUDIOCULAR ZEN");

    const specRes = await interpretManualInstruction(
      "add spec Impedance: 32 Ohm",
      baseManual,
      ""
    );
    expect(
      specRes.patch?.specifications?.some(
        (s) => s.label === "Impedance" && s.value === "32 Ohm"
      )
    ).toBe(true);

    const layoutRes = await interpretManualInstruction(
      "switch to 12 panel layout",
      baseManual,
      ""
    );
    expect(layoutRes.patch?.layout).toBe("12-panel-folded");

    const fontRes = await interpretManualInstruction(
      "change font to Playfair Display and make font compact",
      baseManual,
      ""
    );
    expect(fontRes.patch?.typography?.fontFamily).toBe("Playfair Display");
    expect(fontRes.patch?.typography?.scale).toBe("compact");
  });

  it("builds a schema-trained system prompt and extracts JSON patches from LLM output", () => {
    const sys = buildManualSystemPrompt(baseManual, "Sample uploaded spec text");
    expect(sys).toContain("ProductManual");
    expect(sys).toContain("Sample uploaded spec text");

    const parsed = extractJsonPatchFromLlm(
      '```json\n{"reply":"Updated color to blue.","patch":{"theme":{"backgroundColor":"#ffffff","textColor":"#0f172a","accentColor":"#1d4ed8","borderColor":"#1e40af"}}}\n```'
    );
    expect(parsed?.reply).toBe("Updated color to blue.");
    expect(parsed?.patch?.theme?.accentColor).toBe("#1d4ed8");
  });
});
