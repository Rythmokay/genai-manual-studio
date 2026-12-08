"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProductManual } from "@/features/manual/schemas/manual.schema";

export type RevisionSource =
  | "initial"
  | "sample"
  | "upload"
  | "edit"
  | "ai-chat"
  | "restore";

export interface ManualRevision {
  id: string;
  version: number;
  timestamp: number;
  source: RevisionSource;
  summary: string;
  changedFields: string[];
  snapshot: ProductManual;
}

const MAX_REVISIONS = 40;

function diffManualFields(prev: ProductManual, next: ProductManual): string[] {
  const keys = Object.keys(next) as Array<keyof ProductManual>;
  const changed: string[] = [];
  for (const key of keys) {
    if (JSON.stringify(prev[key]) !== JSON.stringify(next[key])) {
      changed.push(key);
    }
  }
  return changed;
}

interface PersistedState {
  revisions: ManualRevision[];
  cursor: number;
  nextVersion: number;
}

function loadPersistedHistory(storageKey: string): PersistedState | null {
  if (typeof window === "undefined" || typeof window.localStorage?.getItem !== "function") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedState;
    if (!Array.isArray(parsed.revisions) || parsed.revisions.length === 0) {
      return null;
    }
    const safeCursor = Math.min(
      Math.max(0, parsed.cursor ?? parsed.revisions.length - 1),
      parsed.revisions.length - 1
    );
    return {
      revisions: parsed.revisions.slice(-MAX_REVISIONS),
      cursor: safeCursor,
      nextVersion: parsed.nextVersion ?? parsed.revisions.length + 1,
    };
  } catch {
    return null;
  }
}

function savePersistedHistory(storageKey: string, state: PersistedState): void {
  if (typeof window === "undefined" || typeof window.localStorage?.setItem !== "function") {
    return;
  }
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // If localStorage quota is exceeded (e.g. multiple large images), trim older revisions
    try {
      const trimmed = {
        ...state,
        revisions: state.revisions.slice(-10),
        cursor: Math.min(state.cursor, 9),
      };
      window.localStorage.setItem(storageKey, JSON.stringify(trimmed));
    } catch {
      // Ignore storage failures gracefully
    }
  }
}

export function useManualHistory(initialManual: ProductManual, ownerId: string) {
  const storageKey = `genai_manual_history_v2:${ownerId}`;

  const [state, setState] = useState<PersistedState>(() => {
    const restored = loadPersistedHistory(storageKey);
    if (restored) return restored;
    return {
      revisions: [
        {
          id: "rev-1",
          version: 1,
          timestamp: Date.now(),
          source: "initial",
          summary: `Initialized ${initialManual.productName}`,
          changedFields: [],
          snapshot: initialManual,
        },
      ],
      cursor: 0,
      nextVersion: 2,
    };
  });

  useEffect(() => {
    savePersistedHistory(storageKey, state);
  }, [storageKey, state]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/manual/history", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { revisions?: ManualRevision[] } | null) => {
        if (data?.revisions && data.revisions.length > 0) {
          setState((prev) => {
            if (data.revisions!.length <= prev.revisions.length) return prev;
            const latest = data.revisions![data.revisions!.length - 1]!;
            return {
              revisions: data.revisions!.slice(-MAX_REVISIONS),
              cursor: data.revisions!.length - 1,
              nextVersion: latest.version + 1,
            };
          });
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
    };
  }, []);

  function syncRevisionToServer(rev: ManualRevision) {
    if (typeof fetch !== "function") return;
    fetch("/api/manual/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rev),
    }).catch(() => {});
  }

  const activeRevision = state.revisions[state.cursor] ?? state.revisions[0]!;
  const current = activeRevision.snapshot;
  const canUndo = state.cursor > 0;
  const canRedo = state.cursor < state.revisions.length - 1;

  const commit = useCallback(
    (
      nextOrUpdater: ProductManual | ((prev: ProductManual) => ProductManual),
      source: RevisionSource,
      summary: string
    ): number => {
      let recordedVersion = state.nextVersion;
      setState((prev) => {
        const currentRev = prev.revisions[prev.cursor] ?? prev.revisions[0]!;
        const nextSnapshot =
          typeof nextOrUpdater === "function"
            ? nextOrUpdater(currentRev.snapshot)
            : nextOrUpdater;

        const changedFields = diffManualFields(currentRev.snapshot, nextSnapshot);
        if (changedFields.length === 0) {
          recordedVersion = currentRev.version;
          return prev;
        }

        recordedVersion = prev.nextVersion;
        const newRev: ManualRevision = {
          id: `rev-${prev.nextVersion}-${Date.now()}`,
          version: prev.nextVersion,
          timestamp: Date.now(),
          source,
          summary,
          changedFields,
          snapshot: nextSnapshot,
        };

        // Append non-destructively so all changes remain recorded in history
        syncRevisionToServer(newRev);
        const nextRevisions = [...prev.revisions, newRev].slice(-MAX_REVISIONS);
        return {
          revisions: nextRevisions,
          cursor: nextRevisions.length - 1,
          nextVersion: prev.nextVersion + 1,
        };
      });
      return recordedVersion;
    },
    [state.nextVersion]
  );

  const undo = useCallback(() => {
    setState((prev) => {
      if (prev.cursor <= 0) return prev;
      return { ...prev, cursor: prev.cursor - 1 };
    });
  }, []);

  const redo = useCallback(() => {
    setState((prev) => {
      if (prev.cursor >= prev.revisions.length - 1) return prev;
      return { ...prev, cursor: prev.cursor + 1 };
    });
  }, []);

  const restoreRevision = useCallback((revisionId: string) => {
    setState((prev) => {
      const targetIndex = prev.revisions.findIndex((r) => r.id === revisionId);
      if (targetIndex === -1) return prev;
      const target = prev.revisions[targetIndex]!;
      const currentRev = prev.revisions[prev.cursor] ?? prev.revisions[0]!;
      const changedFields = diffManualFields(currentRev.snapshot, target.snapshot);

      if (changedFields.length === 0) {
        return { ...prev, cursor: targetIndex };
      }

      const restoredRev: ManualRevision = {
        id: `rev-${prev.nextVersion}-${Date.now()}`,
        version: prev.nextVersion,
        timestamp: Date.now(),
        source: "restore",
        summary: `Restored to v${target.version} (${target.summary})`,
        changedFields,
        snapshot: target.snapshot,
      };
      syncRevisionToServer(restoredRev);
      const nextRevisions = [...prev.revisions, restoredRev].slice(-MAX_REVISIONS);
      return {
        revisions: nextRevisions,
        cursor: nextRevisions.length - 1,
        nextVersion: prev.nextVersion + 1,
      };
    });
  }, []);

  const jumpToIndex = useCallback((index: number) => {
    setState((prev) => {
      if (index < 0 || index >= prev.revisions.length) return prev;
      return { ...prev, cursor: index };
    });
  }, []);

  const clearHistory = useCallback((freshManual: ProductManual) => {
    setState({
      revisions: [
        {
          id: "rev-1",
          version: 1,
          timestamp: Date.now(),
          source: "initial",
          summary: `Reset to ${freshManual.productName}`,
          changedFields: [],
          snapshot: freshManual,
        },
      ],
      cursor: 0,
      nextVersion: 2,
    });
  }, []);

  return {
    current,
    activeRevision,
    revisions: state.revisions,
    cursor: state.cursor,
    canUndo,
    canRedo,
    commit,
    undo,
    redo,
    restoreRevision,
    jumpToIndex,
    clearHistory,
  };
}
