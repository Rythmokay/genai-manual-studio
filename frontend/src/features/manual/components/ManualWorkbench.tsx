"use client";

import { useEffect, useState } from "react";
import {
  Download,
  History,
  Image as ImageIcon,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import type { SessionPayload } from "@/features/auth/schemas/auth.schema";
import { ChatSidebar } from "@/features/manual/components/ChatSidebar";
import { ManualSheetPreview } from "@/features/manual/components/ManualSheetPreview";
import { VersionHistoryPanel } from "@/features/manual/components/VersionHistoryPanel";
import { SAMPLE_MANUALS, type SampleManualEntry } from "@/features/manual/data/sample-manuals";
import { useManualHistory } from "@/features/manual/hooks/useManualHistory";
import { convertFileToLineArtDataUrl } from "@/features/manual/lib/line-art";
import type {
  ManualExportFormat,
  ManualFontScale,
  ManualLayoutMode,
  ProductManual,
} from "@/features/manual/schemas/manual.schema";
import { useAbortableRequest } from "@/features/studio/hooks/useAbortableRequest";
import { FontPicker } from "@/shared/components/FontPicker";
import { SelectMenu } from "@/shared/components/SelectMenu";
import { cn } from "@/shared/lib/cn";

type EditorTab = "none" | "cover" | "overview" | "specs" | "usage";

interface ManualWorkbenchProps {
  session: SessionPayload;
}

interface ParsedApiResponse {
  fileName: string;
  fileType: "pdf" | "cdr" | "text";
  pageCount: number;
  extractedText: string;
  previewDataUrl?: string;
  suggestedPatch: Partial<ProductManual>;
  warnings: string[];
}

export function ManualWorkbench({ session }: ManualWorkbenchProps) {
  const { createSignal } = useAbortableRequest();

  const {
    current: manual,
    activeRevision,
    revisions,
    canUndo,
    canRedo,
    commit,
    undo,
    redo,
    restoreRevision,
    jumpToIndex,
  } = useManualHistory(SAMPLE_MANUALS[0]!.manual, session.loginId);

  const [samples, setSamples] = useState<SampleManualEntry[]>(SAMPLE_MANUALS);
  const [selectedSampleId, setSelectedSampleId] = useState(SAMPLE_MANUALS[0]!.id);
  const [editorTab, setEditorTab] = useState<EditorTab>("none");
  const [showHistory, setShowHistory] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [imposeBottomRow, setImposeBottomRow] = useState(true);

  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedText, setUploadedText] = useState("");
  const [rawPaste, setRawPaste] = useState("");
  const [lastProductFile, setLastProductFile] = useState<File | null>(null);
  const [lineThreshold, setLineThreshold] = useState(38);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<ManualExportFormat | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/manual/samples", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { samples?: SampleManualEntry[] } | null) => {
        if (data?.samples?.length) {
          setSamples(data.samples);
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
    };
  }, []);

  function applyPatch(patch: Partial<ProductManual>, summary = "Updated manual"): number {
    const ver = commit(
      (prev) => ({
        ...prev,
        ...patch,
        theme: patch.theme ? { ...prev.theme, ...patch.theme } : prev.theme,
        typography: patch.typography
          ? {
              fontFamily: patch.typography.fontFamily ?? prev.typography?.fontFamily ?? "sans",
              scale: patch.typography.scale ?? prev.typography?.scale ?? "normal",
              autoFit: patch.typography.autoFit ?? prev.typography?.autoFit ?? true,
            }
          : prev.typography,
        keyFeatures: patch.keyFeatures ?? prev.keyFeatures,
        specifications: patch.specifications ?? prev.specifications,
        troubleshooting: patch.troubleshooting ?? prev.troubleshooting,
        usageSteps: patch.usageSteps ?? prev.usageSteps,
        packageContents: patch.packageContents ?? prev.packageContents,
      }),
      "ai-chat",
      summary
    );
    setStatusMsg(`${summary} (v${ver})`);
    return ver;
  }

  async function feedTextToAi(rawText: string, sourceLabel: string) {
    if (!rawText.trim()) return;
    setStatusMsg(`Feeding "${sourceLabel}" to AI template engine...`);
    const signal = createSignal();
    try {
      const res = await fetch("/api/genai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "chat",
          prompt: `Feed this product text into the manual template panels, replace all Lorem Ipsum placeholders, and adjust typography scale/font accordingly:\n\n${rawText.slice(0, 6000)}`,
          manual,
          uploadedExcerpt: rawText.slice(0, 6000),
        }),
        signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        reply?: string;
        suggestedPatch?: Partial<ProductManual>;
      };
      if (data.suggestedPatch && Object.keys(data.suggestedPatch).length > 0) {
        applyPatch(data.suggestedPatch, `AI placed content from ${sourceLabel}`);
      }
    } catch {
      // Fallback already applied by parser if offline
    }
  }

  function updateManualField<K extends keyof ProductManual>(
    field: K,
    value: ProductManual[K],
    summary: string
  ) {
    commit((prev) => ({ ...prev, [field]: value }), "edit", summary);
  }

  async function handleFileUpload(file: File) {
    setErrorMsg(null);
    setStatusMsg(null);
    setUploading(true);

    const signal = createSignal();
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/manual/parse", {
        method: "POST",
        body: formData,
        signal,
      });
      const data = (await res.json()) as ParsedApiResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to parse file.");
      }

      setUploadedFileName(data.fileName);
      setUploadedText(data.extractedText);

      if (data.suggestedPatch && Object.keys(data.suggestedPatch).length > 0) {
        commit(
          (prev) => ({
            ...prev,
            ...data.suggestedPatch,
            productImageDataUrl: data.previewDataUrl ?? prev.productImageDataUrl,
          }),
          "upload",
          `Imported ${data.fileName}`
        );
      }
      if (data.extractedText.trim().length > 20) {
        await feedTextToAi(data.extractedText, data.fileName);
      } else {
        setStatusMsg(`Parsed "${data.fileName}" (${data.pageCount} page).`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setErrorMsg(msg);
      throw err;
    } finally {
      setUploading(false);
    }
  }

  async function handleParsePastedContent() {
    if (!rawPaste.trim()) return;
    setErrorMsg(null);
    setUploading(true);
    const signal = createSignal();
    try {
      const res = await fetch("/api/manual/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: "pasted-content.txt", content: rawPaste }),
        signal,
      });
      const data = (await res.json()) as ParsedApiResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error ?? "Failed to parse content.");
        return;
      }
      setUploadedFileName("pasted-content.txt");
      setUploadedText(data.extractedText);
      if (data.suggestedPatch) {
        commit(
          (prev) => ({ ...prev, ...data.suggestedPatch }),
          "upload",
          "Parsed pasted product content"
        );
      }
      setShowPasteBox(false);
      await feedTextToAi(rawPaste, "pasted content");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setErrorMsg("Failed to parse pasted content.");
    } finally {
      setUploading(false);
    }
  }

  async function handleProductLineArtUpload(file: File, threshold = lineThreshold) {
    setErrorMsg(null);
    setUploading(true);
    try {
      const lineArtUrl = await convertFileToLineArtDataUrl(file, threshold);
      setLastProductFile(file);
      commit(
        (prev) => ({ ...prev, productImageDataUrl: lineArtUrl }),
        "upload",
        `Converted ${file.name} to line art`
      );
      setStatusMsg(`Converted "${file.name}" to monochrome line art.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Line-art conversion failed.");
    } finally {
      setUploading(false);
    }
  }

  function handleQrUpload(file: File) {
    if (file.size > 1_500_000) {
      setErrorMsg("QR image must be under 1.5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        commit(
          (prev) => ({ ...prev, qrImageDataUrl: reader.result as string }),
          "upload",
          `Attached QR ${file.name}`
        );
        setStatusMsg("Attached QR code.");
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleExport(format: ManualExportFormat) {
    setErrorMsg(null);
    setExportingFormat(format);

    const signal = createSignal();
    try {
      const res = await fetch("/api/manual/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, imposeBottomRow, manual }),
        signal,
      });

      if (!res.ok) {
        const errBody = (await res.json()) as { error?: string };
        setErrorMsg(errBody.error ?? "Export failed.");
        return;
      }

      const blob = await res.blob();
      const disp = res.headers.get("Content-Disposition") ?? "";
      const match = disp.match(/filename="([^"]+)"/);
      const fileName = match?.[1] ?? `manual.${format}`;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setStatusMsg(`Exported ${fileName}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setErrorMsg("Export failed.");
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] xl:grid-cols-[1fr_410px]">
      {/* Left-hand side: Streamlined Manual Workbench */}
      <section className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
        {/* Top Controls: Template, Layout, Font, Version Control, Exports */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/15 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <SelectMenu
              label="Template"
              value={selectedSampleId}
              options={samples.map((s) => ({ value: s.id, label: s.title }))}
              onChange={(val) => {
                const found = samples.find((s) => s.id === val);
                if (found) {
                  setSelectedSampleId(found.id);
                  setUploadedFileName(found.fileName);
                  commit(found.manual, "sample", `Loaded ${found.title}`);
                  setStatusMsg(`Loaded ${found.title}`);
                }
              }}
            />

            <SelectMenu<ManualLayoutMode>
              label="Layout format"
              value={manual.layout}
              options={[
                { value: "8-panel-strip", label: "8-Panel Strip" },
                { value: "8-panel-folded", label: "8-Panel Folded (6×6.5cm)" },
                { value: "12-panel-folded", label: "12-Panel Folded (6×6.5cm)" },
              ]}
              onChange={(val) =>
                updateManualField("layout", val, `Layout -> ${val}`)
              }
            />

            <FontPicker
              value={manual.typography?.fontFamily ?? "Inter"}
              onChange={(val) =>
                updateManualField(
                  "typography",
                  {
                    fontFamily: val,
                    scale: manual.typography?.scale ?? "normal",
                    autoFit: manual.typography?.autoFit ?? true,
                  },
                  `Font -> ${val}`
                )
              }
            />

            <SelectMenu<ManualFontScale>
              label="Font scale"
              value={manual.typography?.scale ?? "normal"}
              options={[
                { value: "compact", label: "Size: Compact" },
                { value: "normal", label: "Size: Normal" },
                { value: "large", label: "Size: Large" },
              ]}
              onChange={(val) =>
                updateManualField(
                  "typography",
                  {
                    fontFamily: manual.typography?.fontFamily ?? "sans",
                    scale: val,
                    autoFit: manual.typography?.autoFit ?? true,
                  },
                  `Font scale -> ${val}`
                )
              }
            />

            <div className="flex items-center gap-1 border-l border-white/15 pl-2">
              <button
                type="button"
                disabled={!canUndo}
                onClick={undo}
                title="Undo"
                aria-label="Undo"
                className="rounded-lg border border-white/15 bg-black p-1.5 text-white transition hover:border-white disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={redo}
                title="Redo"
                aria-label="Redo"
                className="rounded-lg border border-white/15 bg-black p-1.5 text-white transition hover:border-white disabled:opacity-35"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs transition",
                  showHistory
                    ? "border-white bg-white text-black"
                    : "border-white/20 bg-black text-white hover:border-white"
                )}
              >
                <History className="h-3.5 w-3.5" />
                v{activeRevision.version} ({revisions.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { format: "pdf", label: "PDF" },
                { format: "curve-pdf", label: "Curve PDF" },
                { format: "svg", label: "Corel .svg" },
                { format: "eps", label: ".eps" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.format}
                type="button"
                disabled={exportingFormat !== null}
                onClick={() => void handleExport(btn.format)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-black px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white hover:text-black disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingFormat === btn.format ? "..." : btn.label}
              </button>
            ))}
          </div>
        </div>

        {(statusMsg || errorMsg) && (
          <div
            role={errorMsg ? "alert" : "status"}
            className="rounded-lg border border-white/20 bg-surface px-3 py-1.5 text-xs text-white"
          >
            {errorMsg ?? statusMsg}
          </div>
        )}

        {/* Version Control Timeline Drawer */}
        {showHistory && (
          <VersionHistoryPanel
            revisions={revisions}
            activeId={activeRevision.id}
            onJumpToIndex={jumpToIndex}
            onRestore={(revId) => {
              restoreRevision(revId);
              setStatusMsg("Restored version.");
            }}
          />
        )}

        {/* Compact Upload & Line-Art Assets Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-surface px-3.5 py-2.5">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-black px-3 py-1.5 text-xs text-white transition hover:border-white">
            <Upload className="h-3.5 w-3.5" />
            <span>{uploading ? "Processing..." : "Upload PDF / CDR / Text"}</span>
            <input
              type="file"
              accept=".pdf,.cdr,.txt,.md,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileUpload(file);
                e.target.value = "";
              }}
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-black px-3 py-1.5 text-xs text-white transition hover:border-white">
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Upload Line-Art Photo</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleProductLineArtUpload(file);
                e.target.value = "";
              }}
            />
          </label>

          {lastProductFile && (
            <label className="flex items-center gap-2 rounded-lg border border-white/15 bg-black px-2.5 py-1 text-[11px] text-muted">
              <span>Line weight</span>
              <input
                type="range"
                min={15}
                max={85}
                value={lineThreshold}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setLineThreshold(val);
                  void handleProductLineArtUpload(lastProductFile, val);
                }}
                className="w-20 accent-white"
              />
            </label>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-black px-3 py-1.5 text-xs text-muted transition hover:border-white hover:text-white">
            <span>QR Image</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleQrUpload(file);
                e.target.value = "";
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="rounded-lg border border-white/15 bg-black px-3 py-1.5 text-xs text-muted transition hover:border-white hover:text-white"
          >
            {showPasteBox ? "Close Paste" : "Paste Content"}
          </button>
        </div>

        {showPasteBox && (
          <div className="rounded-xl border border-white/15 bg-surface p-3.5">
            <textarea
              rows={4}
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              placeholder={"Product Name: AUDIOCULAR - PRO\nDAC Chipset: CS43198\nImpedance: 32 Ohm"}
              className="w-full rounded-lg border border-white/15 bg-black p-2.5 font-mono text-xs text-white placeholder:text-neutral-600 focus:border-white focus:outline-none"
            />
            <button
              type="button"
              disabled={uploading || !rawPaste.trim()}
              onClick={() => void handleParsePastedContent()}
              className="mt-2 rounded-lg bg-white px-3.5 py-1.5 text-xs font-medium text-black hover:bg-neutral-200 disabled:opacity-40"
            >
              Apply Pasted Content
            </button>
          </div>
        )}

        {/* Focused Single-Section Editor Tabs (keeps preview visible) */}
        <div className="rounded-xl border border-white/15 bg-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "cover", label: "Cover & Story" },
                  { id: "overview", label: "Overview & Features" },
                  { id: "specs", label: "Specs Table" },
                  { id: "usage", label: "Usage & Care" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEditorTab((prev) => (prev === tab.id ? "none" : tab.id))}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs transition",
                    editorTab === tab.id
                      ? "bg-white font-medium text-black"
                      : "border border-white/15 bg-black text-muted hover:text-white"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {editorTab !== "none" && (
              <button
                type="button"
                onClick={() => setEditorTab("none")}
                className="text-[11px] text-muted hover:text-white"
              >
                Collapse
              </button>
            )}
          </div>

          {editorTab === "cover" && (
            <div className="mt-3 grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
              <FieldInput
                label="Brand Name"
                value={manual.brandName}
                onChange={(v) => updateManualField("brandName", v, "Edited Brand Name")}
              />
              <FieldInput
                label="Product Name"
                value={manual.productName}
                onChange={(v) => updateManualField("productName", v, "Edited Product Name")}
              />
              <FieldInput
                label="Subtitle"
                value={manual.productSubtitle}
                onChange={(v) => updateManualField("productSubtitle", v, "Edited Subtitle")}
              />
              <FieldInput
                label="Customer Care Email"
                value={manual.customerCareEmail}
                onChange={(v) => updateManualField("customerCareEmail", v, "Edited Email")}
              />
              <div className="sm:col-span-2">
                <FieldTextarea
                  label="Brand Story"
                  value={manual.brandStory}
                  onChange={(v) => updateManualField("brandStory", v, "Edited Brand Story")}
                />
              </div>
            </div>
          )}

          {editorTab === "overview" && (
            <div className="mt-3 grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
              <FieldTextarea
                label="Product Overview"
                value={manual.overview}
                onChange={(v) => updateManualField("overview", v, "Edited Overview")}
              />
              <FieldTextarea
                label="Key Features (one per line)"
                value={manual.keyFeatures.join("\n")}
                onChange={(v) =>
                  updateManualField(
                    "keyFeatures",
                    v.split("\n").map((s) => s.trim()).filter(Boolean),
                    "Edited Key Features"
                  )
                }
              />
            </div>
          )}

          {editorTab === "specs" && (
            <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    updateManualField(
                      "specifications",
                      [...manual.specifications, { label: "Parameter", value: "Value" }],
                      "Added spec row"
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-white/20 bg-black px-2 py-1 text-[11px] text-white hover:border-white"
                >
                  <Plus className="h-3 w-3" />
                  Add Spec
                </button>
              </div>
              {manual.specifications.map((row, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={row.label}
                    onChange={(e) =>
                      updateManualField(
                        "specifications",
                        manual.specifications.map((r, i) =>
                          i === idx ? { ...r, label: e.target.value } : r
                        ),
                        `Edited spec ${row.label}`
                      )
                    }
                    className="w-1/3 rounded border border-white/15 bg-black px-2.5 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                  />
                  <input
                    type="text"
                    value={row.value}
                    onChange={(e) =>
                      updateManualField(
                        "specifications",
                        manual.specifications.map((r, i) =>
                          i === idx ? { ...r, value: e.target.value } : r
                        ),
                        `Edited spec ${row.label}`
                      )
                    }
                    className="flex-1 rounded border border-white/15 bg-black px-2.5 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Remove spec row"
                    onClick={() =>
                      updateManualField(
                        "specifications",
                        manual.specifications.filter((_, i) => i !== idx),
                        `Removed spec ${row.label}`
                      )
                    }
                    className="rounded border border-white/15 bg-black px-2 text-muted hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {editorTab === "usage" && (
            <div className="mt-3 grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
              <FieldTextarea
                label="Usage Steps (one per line)"
                value={manual.usageSteps.join("\n")}
                onChange={(v) =>
                  updateManualField(
                    "usageSteps",
                    v.split("\n").map((s) => s.trim()).filter(Boolean),
                    "Edited Usage Steps"
                  )
                }
              />
              <FieldTextarea
                label="Troubleshooting (one per line)"
                value={manual.troubleshooting.join("\n")}
                onChange={(v) =>
                  updateManualField(
                    "troubleshooting",
                    v.split("\n").map((s) => s.trim()).filter(Boolean),
                    "Edited Troubleshooting"
                  )
                }
              />
            </div>
          )}
        </div>

        {/* Complete Live Print Sheet */}
        <div className="rounded-xl border border-white/15 bg-surface p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Complete Product Manual Sheet</h2>
            {manual.layout !== "8-panel-strip" && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-white">
                <input
                  type="checkbox"
                  checked={imposeBottomRow}
                  onChange={(e) => setImposeBottomRow(e.target.checked)}
                  className="accent-white"
                />
                180° Fold Imposition
              </label>
            )}
          </div>

          <ManualSheetPreview manual={manual} imposeBottomRow={imposeBottomRow} />
        </div>
      </section>

      {/* Right-hand side: Fixed Viewport Sidebar Chatbot */}
      <ChatSidebar
        loginId={session.loginId}
        manual={manual}
        uploadedFileName={uploadedFileName}
        uploadedText={uploadedText}
        onApplyPatch={applyPatch}
        onUndo={undo}
        onUploadFile={handleFileUpload}
      />
    </div>
  );
}

function FieldInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs text-muted">{label}</label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/15 bg-black px-3 py-1.5 text-xs text-white focus:border-white focus:outline-none"
      />
    </div>
  );
}

function FieldTextarea({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs text-muted">{label}</label>
      <textarea
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/15 bg-black p-2 text-xs text-white focus:border-white focus:outline-none"
      />
    </div>
  );
}
