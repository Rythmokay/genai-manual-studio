import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { SAMPLE_MANUALS } from "@/features/manual/data/sample-manuals";
import { useManualHistory } from "@/features/manual/hooks/useManualHistory";

describe("useManualHistory version control", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("records revisions, supports undo/redo, and restores older snapshots non-destructively", () => {
    const base = SAMPLE_MANUALS[0]!.manual;
    const { result } = renderHook(() => useManualHistory(base, "test-user"));

    expect(result.current.activeRevision.version).toBe(1);
    expect(result.current.revisions).toHaveLength(1);

    act(() => {
      result.current.commit(
        (prev) => ({ ...prev, productName: "V2 PRODUCT" }),
        "edit",
        "Renamed product"
      );
    });
    expect(result.current.current.productName).toBe("V2 PRODUCT");
    expect(result.current.activeRevision.version).toBe(2);

    act(() => {
      result.current.commit(
        (prev) => ({ ...prev, brandName: "KIRA" }),
        "ai-chat",
        "AI: Renamed brand"
      );
    });
    expect(result.current.revisions).toHaveLength(3);
    expect(result.current.activeRevision.changedFields).toContain("brandName");

    act(() => {
      result.current.undo();
    });
    expect(result.current.activeRevision.version).toBe(2);
    expect(result.current.current.brandName).toBe(base.brandName);

    act(() => {
      result.current.redo();
    });
    expect(result.current.activeRevision.version).toBe(3);
    expect(result.current.current.brandName).toBe("KIRA");

    // Non-destructive restore back to v1 keeps all 4 revisions recorded
    const v1Id = result.current.revisions[0]!.id;
    act(() => {
      result.current.restoreRevision(v1Id);
    });
    expect(result.current.revisions).toHaveLength(4);
    expect(result.current.activeRevision.version).toBe(4);
    expect(result.current.current.productName).toBe(base.productName);
  });
});
