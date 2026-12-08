"use client";

import { History, RotateCcw } from "lucide-react";
import type { ManualRevision } from "@/features/manual/hooks/useManualHistory";
import { cn } from "@/shared/lib/cn";

interface VersionHistoryPanelProps {
  revisions: ManualRevision[];
  activeId: string;
  onJumpToIndex: (index: number) => void;
  onRestore: (revisionId: string) => void;
}

export function VersionHistoryPanel({
  revisions,
  activeId,
  onJumpToIndex,
  onRestore,
}: VersionHistoryPanelProps) {
  const ordered = revisions
    .map((rev, originalIndex) => ({ rev, originalIndex }))
    .reverse();

  return (
    <div className="rounded-xl border border-white/15 bg-surface p-4">
      <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <History className="h-4 w-4" />
          <span>Version History ({revisions.length} recorded)</span>
        </div>
        <span className="font-mono text-[11px] text-muted">
          Click any version to preview or restore
        </span>
      </div>

      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {ordered.map(({ rev, originalIndex }) => {
          const isActive = rev.id === activeId;
          const timeStr = new Date(rev.timestamp).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          });

          return (
            <div
              key={rev.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition",
                isActive
                  ? "border-white bg-white/10 text-white"
                  : "border-white/10 bg-black text-neutral-300 hover:border-white/30"
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="rounded border border-white/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    v{rev.version}
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                    {rev.source}
                  </span>
                  <span className="font-mono text-[10px] text-muted">{timeStr}</span>
                  {isActive && (
                    <span className="font-mono text-[10px] text-white">● current</span>
                  )}
                </div>
                <p className="mt-1 truncate text-xs text-white">{rev.summary}</p>
                {rev.changedFields.length > 0 && (
                  <p className="mt-0.5 truncate font-mono text-[10px] text-muted">
                    changed: {rev.changedFields.join(", ")}
                  </p>
                )}
              </div>

              {!isActive && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onJumpToIndex(originalIndex)}
                    className="rounded border border-white/20 bg-black px-2 py-1 text-[11px] text-white transition hover:border-white"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => onRestore(rev.id)}
                    className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-medium text-black transition hover:bg-neutral-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
