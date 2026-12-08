import JSZip from "jszip";
import { extractText, getDocumentProxy } from "unpdf";
import type { ProductManual } from "@/features/manual/schemas/manual.schema";

export interface ParsedUploadResult {
  fileName: string;
  fileType: "pdf" | "cdr" | "text";
  pageCount: number;
  extractedText: string;
  previewDataUrl?: string;
  suggestedPatch: Partial<ProductManual>;
  warnings: string[];
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Parses an uploaded PDF, CorelDRAW (.cdr), or text/markdown/JSON spec file
 * and produces extracted text + heuristic manual field suggestions.
 */
export async function parseUploadedDocument(
  buffer: Uint8Array,
  fileName: string
): Promise<ParsedUploadResult> {
  if (buffer.byteLength === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds the 10 MB safety limit.");
  }

  const lower = fileName.toLowerCase();
  const warnings: string[] = [];

  if (lower.endsWith(".pdf")) {
    const pdf = await getDocumentProxy(buffer);
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    const cleaned = text.trim();

    if (cleaned.length < 40) {
      warnings.push(
        "This PDF appears to use vector-outlined curves (very little selectable text). Use the sidebar AI Assistant or load a sample template to fill panels."
      );
    }

    return {
      fileName,
      fileType: "pdf",
      pageCount: totalPages,
      extractedText: cleaned,
      suggestedPatch: extractHeuristicPatch(cleaned, fileName),
      warnings,
    };
  }

  if (lower.endsWith(".cdr")) {
    const zip = await JSZip.loadAsync(buffer);
    const previewFile = zip.file("previews/thumbnail.png") ?? zip.file("previews/page1.png");
    let previewDataUrl: string | undefined;
    if (previewFile) {
      const pngBase64 = await previewFile.async("base64");
      previewDataUrl = `data:image/png;base64,${pngBase64}`;
    }

    const metaFile = zip.file("META-INF/metadata.xml");
    const metaXml = metaFile ? await metaFile.async("string") : "";
    const versionMatch = metaXml.match(/<cdr:CoreVersion>(\d+)<\/cdr:CoreVersion>/);
    const coreVersion = versionMatch?.[1] ?? "unknown";

    warnings.push(
      `Loaded CorelDRAW (.cdr) archive (CoreVersion ${coreVersion}). CorelDRAW curve geometry is binary; preview thumbnail and metadata were extracted.`
    );

    const baseTitle = fileName.replace(/\.cdr$/i, "").replace(/\(curve\)/i, "").trim();
    return {
      fileName,
      fileType: "cdr",
      pageCount: 1,
      extractedText: `CorelDRAW Archive: ${fileName}\nCoreVersion: ${coreVersion}\nMetadata extracted from META-INF/metadata.xml.`,
      previewDataUrl,
      suggestedPatch: {
        productName: baseTitle.toUpperCase(),
      },
      warnings,
    };
  }

  if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".json")) {
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(buffer).trim();
    return {
      fileName,
      fileType: "text",
      pageCount: 1,
      extractedText: decoded,
      suggestedPatch: extractHeuristicPatch(decoded, fileName),
      warnings,
    };
  }

  throw new Error("Unsupported file type. Upload .pdf, .cdr, .txt, .md, or .json.");
}

function extractHeuristicPatch(rawText: string, fileName: string): Partial<ProductManual> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^-+$/.test(l));

  const patch: Partial<ProductManual> = {};
  if (lines[0]) {
    patch.productName = lines[0].slice(0, 80);
  } else {
    patch.productName = fileName.replace(/\.[^.]+$/, "").slice(0, 80);
  }

  const specs: Array<{ label: string; value: string }> = [];
  const bullets: string[] = [];

  for (const line of lines.slice(1)) {
    const kv = line.match(/^([A-Za-z0-9\s/+().-]{2,36})\s*[:\-]\s*(.{1,140})$/);
    if (kv && kv[1] && kv[2]) {
      specs.push({ label: kv[1].trim(), value: kv[2].trim() });
    } else if (line.startsWith("•") || line.startsWith("-") || line.startsWith("*")) {
      bullets.push(line.replace(/^[•\-*]\s*/, ""));
    }
  }

  if (specs.length > 0) {
    patch.specifications = specs.slice(0, 15);
  }
  if (bullets.length > 0) {
    patch.keyFeatures = bullets.slice(0, 8);
  }

  const emailMatch = rawText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (emailMatch) {
    patch.customerCareEmail = emailMatch[0];
  }

  if (lines.length > 2) {
    patch.overview = lines.slice(0, 6).join(" ").slice(0, 800);
  }

  return patch;
}
