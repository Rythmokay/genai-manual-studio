"use client";

import { useEffect, useState } from "react";
import type { ProductManual } from "@/features/manual/schemas/manual.schema";
import { ensureGoogleFontStylesheet } from "@/shared/components/FontPicker";
import { cn } from "@/shared/lib/cn";

interface ManualSheetPreviewProps {
  manual: ProductManual;
  imposeBottomRow: boolean;
}

interface PreviewPanel {
  index: number;
  title: string;
  charCount: number;
  body: React.ReactNode;
}

function computePanelFontScale(
  charCount: number,
  baseScale: "compact" | "normal" | "large",
  autoFit: boolean
): number {
  const base = baseScale === "compact" ? 0.88 : baseScale === "large" ? 1.12 : 1;
  if (!autoFit) return base;
  if (charCount > 480) return base * 0.8;
  if (charCount > 320) return base * 0.9;
  if (charCount < 110) return base * 1.08;
  return base;
}

export function ManualSheetPreview({ manual, imposeBottomRow }: ManualSheetPreviewProps) {
  const [zoom, setZoom] = useState<"fit" | "100">("fit");
  const isStrip = manual.layout === "8-panel-strip";
  const isTwelve = manual.layout === "12-panel-folded";
  const cols = isStrip ? 8 : isTwelve ? 6 : 4;

  const theme = manual.theme ?? {
    backgroundColor: "#ffffff",
    textColor: "#000000",
    accentColor: "#000000",
    borderColor: "#262626",
  };

  const typography = manual.typography ?? {
    fontFamily: "Inter",
    scale: "normal" as const,
    autoFit: true,
  };

  const resolvedFontFamily =
    typography.fontFamily === "sans"
      ? "Inter"
      : typography.fontFamily === "serif"
        ? "Merriweather"
        : typography.fontFamily === "mono"
          ? "JetBrains Mono"
          : typography.fontFamily || "Inter";

  useEffect(() => {
    ensureGoogleFontStylesheet(resolvedFontFamily);
  }, [resolvedFontFamily]);

  const headingStyle = { color: theme.accentColor };

  const panels: PreviewPanel[] = [
    {
      index: 1,
      title: manual.brandName,
      charCount:
        manual.brandName.length +
        manual.welcomeLine.length +
        manual.productName.length +
        manual.productSubtitle.length,
      body: (
        <div className="flex h-full flex-col items-center justify-between text-center">
          <div>
            <p className="text-[10px] font-bold tracking-widest" style={headingStyle}>
              {manual.brandName}
            </p>
            <p className="mt-1 text-[8px] opacity-80">{manual.welcomeLine}</p>
          </div>
          {manual.productImageDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={manual.productImageDataUrl}
              alt={manual.productName}
              className="my-1 max-h-16 max-w-full object-contain"
            />
          ) : (
            <div
              className="my-2 flex h-14 w-20 items-center justify-center border border-dashed text-[7px] opacity-60"
              style={{ borderColor: theme.borderColor }}
            >
              LINE ART
            </div>
          )}
          <div>
            <p className="text-[9px] font-bold" style={headingStyle}>
              {manual.productName}
            </p>
            <p className="text-[7px] opacity-75">{manual.productSubtitle}</p>
          </div>
        </div>
      ),
    },
    {
      index: 2,
      title: "Brand Story",
      charCount: manual.brandStory.length,
      body: (
        <div>
          <p className="text-center text-[9px] font-bold" style={headingStyle}>
            Brand Story
          </p>
          <p className="mt-1.5 text-[7px] leading-[1.35] opacity-90">
            {manual.brandStory || "Lorem ipsum dolor sit amet."}
          </p>
        </div>
      ),
    },
    {
      index: 3,
      title: manual.productName,
      charCount:
        manual.overview.length + manual.keyFeatures.slice(0, 4).join(" ").length,
      body: (
        <div>
          <p className="text-center text-[8.5px] font-bold" style={headingStyle}>
            {manual.productName}
          </p>
          <p className="text-center text-[7px] opacity-75">{manual.productSubtitle}</p>
          <p className="mt-1 text-[6.8px] leading-[1.3] opacity-90">{manual.overview}</p>
          {manual.keyFeatures.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-3 text-[6.5px] opacity-90">
              {manual.keyFeatures.slice(0, 4).map((feat, idx) => (
                <li key={idx}>{feat}</li>
              ))}
            </ul>
          )}
        </div>
      ),
    },
    {
      index: 4,
      title: "Controls & Connections",
      charCount: manual.callouts.map((c) => c.label + c.target).join(" ").length,
      body: (
        <div className="space-y-1">
          <p className="text-[8.5px] font-bold" style={headingStyle}>
            Controls &amp; Connections
          </p>
          {manual.productImageDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={manual.productImageDataUrl}
              alt="Diagram"
              className="mx-auto max-h-12 object-contain"
            />
          )}
          <div className="space-y-0.5 text-[6.5px]">
            {manual.callouts.map((c, idx) => (
              <div
                key={idx}
                className="border-b border-dotted pb-0.5"
                style={{ borderColor: theme.borderColor }}
              >
                <span className="font-semibold" style={headingStyle}>
                  {c.label}:
                </span>{" "}
                {c.target}
              </div>
            ))}
          </div>
        </div>
      ),
    },
    {
      index: 5,
      title: manual.appTitle,
      charCount: manual.appTitle.length + manual.appDescription.length,
      body: (
        <div className="flex h-full flex-col justify-between">
          <div>
            <p className="text-center text-[8.5px] font-bold" style={headingStyle}>
              {manual.appTitle || "Companion App"}
            </p>
            <p className="mt-1 text-[6.8px] leading-[1.3] opacity-90">
              {manual.appDescription}
            </p>
          </div>
          <div className="flex flex-col items-center">
            {manual.qrImageDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={manual.qrImageDataUrl} alt="QR Code" className="h-12 w-12 object-contain" />
            ) : (
              <div
                className="flex h-11 w-11 items-center justify-center border text-[6px] opacity-60"
                style={{ borderColor: theme.borderColor }}
              >
                QR CODE
              </div>
            )}
            <p className="mt-0.5 font-mono text-[6px]" style={headingStyle}>
              {manual.appUrl}
            </p>
          </div>
        </div>
      ),
    },
    {
      index: 6,
      title: "Usage & Troubleshooting",
      charCount:
        manual.usageSteps.slice(0, 3).join(" ").length +
        manual.troubleshooting.slice(0, 3).join(" ").length,
      body: (
        <div className="space-y-1 text-[6.5px] leading-[1.28]">
          <p className="text-[8px] font-bold" style={headingStyle}>
            Usage
          </p>
          <ul className="list-disc pl-3">
            {manual.usageSteps.slice(0, 3).map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ul>
          <p className="pt-0.5 text-[8px] font-bold" style={headingStyle}>
            Troubleshooting
          </p>
          <ul className="list-disc pl-3">
            {manual.troubleshooting.slice(0, 3).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      ),
    },
    {
      index: 7,
      title: "Technical Specifications",
      charCount: manual.specifications
        .slice(0, 9)
        .map((r) => r.label + r.value)
        .join(" ").length,
      body: (
        <div>
          <p className="mb-1 text-[8px] font-bold" style={headingStyle}>
            Technical Specifications
          </p>
          <table className="w-full border-collapse text-[6px]">
            <tbody>
              {manual.specifications.slice(0, 9).map((row, idx) => (
                <tr
                  key={idx}
                  className="border-b"
                  style={{ borderColor: `${theme.borderColor}40` }}
                >
                  <td className="py-0.5 pr-1 font-semibold">{row.label}</td>
                  <td className="py-0.5 text-right">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ),
    },
    {
      index: 8,
      title: "Package Contents",
      charCount: manual.packageContents.join(" ").length + manual.customerCareEmail.length,
      body: (
        <div className="flex h-full flex-col justify-between text-[6.8px]">
          <div>
            <p className="text-[8.5px] font-bold" style={headingStyle}>
              Package Contents
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-3">
              {manual.packageContents.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
          <div
            className="border-t pt-1 text-center"
            style={{ borderColor: `${theme.borderColor}55` }}
          >
            <p className="font-bold" style={headingStyle}>
              Customer Care
            </p>
            <p>{manual.customerCareEmail}</p>
          </div>
        </div>
      ),
    },
  ];

  if (isTwelve) {
    panels.push(
      {
        index: 9,
        title: "Quick Start",
        charCount: manual.usageSteps.join(" ").length,
        body: (
          <div className="text-[6.8px]">
            <p className="text-[8.5px] font-bold" style={headingStyle}>
              Quick Start
            </p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-3">
              {manual.usageSteps.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ol>
          </div>
        ),
      },
      {
        index: 10,
        title: "Key Features",
        charCount: manual.keyFeatures.join(" ").length,
        body: (
          <div className="text-[6.8px]">
            <p className="text-[8.5px] font-bold" style={headingStyle}>
              Key Features
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-3">
              {manual.keyFeatures.map((f, idx) => (
                <li key={idx}>{f}</li>
              ))}
            </ul>
          </div>
        ),
      },
      {
        index: 11,
        title: "Troubleshooting Guide",
        charCount: manual.troubleshooting.join(" ").length,
        body: (
          <div className="text-[6.5px]">
            <p className="text-[8.5px] font-bold" style={headingStyle}>
              Troubleshooting
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-3">
              {manual.troubleshooting.map((t, idx) => (
                <li key={idx}>{t}</li>
              ))}
            </ul>
          </div>
        ),
      },
      {
        index: 12,
        title: "Care & Listening Safety",
        charCount: manual.safetyNotes.join(" ").length,
        body: (
          <div className="text-[6.8px]">
            <p className="text-[8.5px] font-bold" style={headingStyle}>
              Care &amp; Safety
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-3">
              {manual.safetyNotes.map((n, idx) => (
                <li key={idx}>{n}</li>
              ))}
            </ul>
          </div>
        ),
      }
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted">
        <span>
          Sheet: {cols * 6} cm × {(isStrip ? 1 : 2) * 6.5} cm &bull; {panels.length} panels &bull;{" "}
          {resolvedFontFamily} ({typography.scale}
          {typography.autoFit ? ", auto-fit" : ""})
        </span>
        <div className="flex items-center gap-1 rounded border border-white/15 bg-black p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => setZoom("fit")}
            className={cn(
              "rounded px-2 py-0.5 transition",
              zoom === "fit" ? "bg-white text-black" : "text-muted hover:text-white"
            )}
          >
            Fit
          </button>
          <button
            type="button"
            onClick={() => setZoom("100")}
            className={cn(
              "rounded px-2 py-0.5 transition",
              zoom === "100" ? "bg-white text-black" : "text-muted hover:text-white"
            )}
          >
            100%
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-white/15 bg-neutral-950 p-3">
        <div
          className="grid shadow-2xl"
          style={{
            backgroundColor: theme.backgroundColor,
            color: theme.textColor,
            fontFamily: `"${resolvedFontFamily}", sans-serif`,
            gridTemplateColumns:
              zoom === "fit"
                ? `repeat(${cols}, minmax(0, 1fr))`
                : `repeat(${cols}, minmax(168px, 168px))`,
            width: zoom === "fit" ? "100%" : `${cols * 168}px`,
            minWidth: zoom === "fit" ? `${Math.min(cols, 4) * 140}px` : `${cols * 168}px`,
          }}
        >
          {panels.map((panel, i) => {
            const row = Math.floor(i / cols);
            const flip = imposeBottomRow && !isStrip && row === 1;
            const scaleFactor = computePanelFontScale(
              panel.charCount,
              typography.scale,
              typography.autoFit
            );
            return (
              <div
                key={panel.index}
                className={cn(
                  "relative min-h-[182px] overflow-hidden border p-2.5",
                  flip && "rotate-180"
                )}
                style={{
                  borderColor: theme.borderColor,
                  fontSize: `${scaleFactor * 100}%`,
                }}
              >
                {panel.body}
                <span
                  className="absolute bottom-1 right-1.5 font-mono text-[7px] opacity-60"
                  style={{ color: theme.textColor }}
                >
                  {panel.index}.
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
