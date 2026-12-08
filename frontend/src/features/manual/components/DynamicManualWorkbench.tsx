"use client";

import dynamic from "next/dynamic";
import type { SessionPayload } from "@/features/auth/schemas/auth.schema";

interface DynamicManualWorkbenchProps {
  session: SessionPayload;
}

export const DynamicManualWorkbench = dynamic<DynamicManualWorkbenchProps>(
  () => import("./ManualWorkbench").then((mod) => mod.ManualWorkbench),
  {
    ssr: false,
    loading: () => (
      <div className="grid min-h-[calc(100vh-3.5rem)] grid-cols-1 lg:grid-cols-[1fr_390px]" aria-hidden="true">
        <div className="p-6">
          <div className="h-96 animate-pulse rounded-xl border border-white/10 bg-surface" />
        </div>
        <div className="border-l border-white/15 bg-[#050505] p-4">
          <div className="h-full animate-pulse rounded-xl border border-white/10 bg-surface" />
        </div>
      </div>
    ),
  }
);
