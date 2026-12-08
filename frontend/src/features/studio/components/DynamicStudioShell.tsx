"use client";

import dynamic from "next/dynamic";
import type { SessionPayload } from "@/features/auth/schemas/auth.schema";

interface DynamicStudioShellProps {
  session: SessionPayload;
}

export const DynamicStudioShell = dynamic<DynamicStudioShellProps>(
  () => import("./StudioShell").then((mod) => mod.StudioShell),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-6 lg:grid-cols-12" aria-hidden="true">
        <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-surface lg:col-span-4" />
        <div className="h-96 animate-pulse rounded-2xl border border-white/10 bg-surface lg:col-span-8" />
      </div>
    ),
  }
);
