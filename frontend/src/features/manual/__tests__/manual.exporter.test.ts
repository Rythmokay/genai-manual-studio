import fs from "fs";
import path from "path";
import { PDFDocument, PDFDict, PDFName } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { SAMPLE_MANUALS } from "@/features/manual/data/sample-manuals";
import { productManualSchema } from "@/features/manual/schemas/manual.schema";
import { parseUploadedDocument } from "@/features/manual/server/document-parser";
import {
  generateManualEps,
  generateManualPdf,
  generateManualSvg,
} from "@/features/manual/server/manual-exporter";

describe("manual schema, parser, and vector exporters", () => {
  it("validates all 4 sample manuals against productManualSchema", () => {
    for (const sample of SAMPLE_MANUALS) {
      expect(productManualSchema.safeParse(sample.manual).success).toBe(true);
    }
  });

  it("exports standard PDF and fontless vector Curve PDF", async () => {
    const finch = SAMPLE_MANUALS.find((s) => s.id === "folded-8")!.manual;

    const countFonts = async (bytes: Uint8Array) => {
      const loaded = await PDFDocument.load(bytes);
      let fonts = 0;
      for (const [, obj] of loaded.context.enumerateIndirectObjects()) {
        if (obj instanceof PDFDict && obj.get(PDFName.of("Type")) === PDFName.of("Font")) {
          fonts += 1;
        }
      }
      return fonts;
    };

    const standardBytes = await generateManualPdf(finch, "standard", true);
    expect(Buffer.from(standardBytes).toString("latin1").startsWith("%PDF-")).toBe(true);
    expect(await countFonts(standardBytes)).toBeGreaterThan(0);

    const curveBytes = await generateManualPdf(finch, "curve", true);
    expect(Buffer.from(curveBytes).toString("latin1").startsWith("%PDF-")).toBe(true);
    expect(await countFonts(curveBytes)).toBe(0);

    const serifCurve = await generateManualPdf(
      { ...finch, typography: { fontFamily: "serif", scale: "compact", autoFit: true } },
      "curve",
      true
    );
    expect(Buffer.from(serifCurve).toString("latin1").startsWith("%PDF-")).toBe(true);
    expect(await countFonts(serifCurve)).toBe(0);
  });

  it("exports CorelDRAW-compatible outlined SVG and EPS curves", async () => {
    const aura = SAMPLE_MANUALS.find((s) => s.id === "folded-12")!.manual;

    const svg = await generateManualSvg(aura, true);
    expect(svg).toContain('width="36cm"');
    expect(svg).toContain('height="13cm"');
    expect(svg).toContain('id="Layer 1"');
    expect(svg).toContain("<path d=");

    const eps = await generateManualEps(aura, true);
    expect(eps.startsWith("%!PS-Adobe-3.0 EPSF-3.0")).toBe(true);
    expect(eps).toContain("%%EOF");
  });

  it("parses pasted product spec text and extracts Weaver CDR archive metadata", async () => {
    const parsedText = await parseUploadedDocument(
      new TextEncoder().encode(
        "AUDIOCULAR - TEST\nDAC Chipset: CS43198\nImpedance: 32 Ohm\nEmail: care@audiocular.com"
      ),
      "specs.txt"
    );
    expect(parsedText.suggestedPatch.productName).toBe("AUDIOCULAR - TEST");
    expect(parsedText.suggestedPatch.customerCareEmail).toBe("care@audiocular.com");
    expect(parsedText.suggestedPatch.specifications?.length).toBeGreaterThanOrEqual(2);

    const cdrPath = path.resolve(process.cwd(), "..", "Weaver User Manual (Curve).cdr");
    if (fs.existsSync(cdrPath)) {
      const cdrBytes = new Uint8Array(fs.readFileSync(cdrPath));
      const parsedCdr = await parseUploadedDocument(cdrBytes, "Weaver User Manual (Curve).cdr");
      expect(parsedCdr.fileType).toBe("cdr");
      expect(parsedCdr.previewDataUrl).toMatch(/^data:image\/png;base64,/);
    }
  });
});
