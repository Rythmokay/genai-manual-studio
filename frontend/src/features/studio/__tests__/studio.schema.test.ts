import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAbortableRequest } from "@/features/studio/hooks/useAbortableRequest";
import { chatRequestSchema, ragRequestSchema } from "@/features/studio/schemas/studio.schema";

describe("studio schemas and request lifecycle", () => {
  it("validates chat and RAG discriminated union payloads", () => {
    expect(chatRequestSchema.safeParse({ mode: "agent", prompt: "Check time" }).success).toBe(true);
    expect(chatRequestSchema.safeParse({ mode: "chat", prompt: "   " }).success).toBe(false);

    expect(
      ragRequestSchema.safeParse({
        action: "ingest",
        sourceId: "doc.md",
        text: "Sufficient document content for chunking.",
      }).success
    ).toBe(true);

    expect(
      ragRequestSchema.safeParse({
        action: "query",
        question: "What is inside?",
      }).success
    ).toBe(true);
  });

  it("aborts in-flight AbortSignal cleanly on unmount to prevent memory leaks", () => {
    const { result, unmount } = renderHook(() => useAbortableRequest());
    const signal = result.current.createSignal();
    expect(signal.aborted).toBe(false);

    unmount();
    expect(signal.aborted).toBe(true);
  });
});
