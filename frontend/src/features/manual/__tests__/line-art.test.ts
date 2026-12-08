import { describe, expect, it } from "vitest";
import { applySobelLineArt } from "@/features/manual/lib/line-art";

describe("Sobel line-art converter", () => {
  it("converts sharp contrast boundaries into crisp black-on-white line art", () => {
    const w = 6;
    const h = 6;
    const rgba = new Uint8ClampedArray(w * h * 4);

    // Left half black (0,0,0), right half white (255,255,255)
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const off = (y * w + x) * 4;
        const val = x < 3 ? 0 : 255;
        rgba[off] = val;
        rgba[off + 1] = val;
        rgba[off + 2] = val;
        rgba[off + 3] = 255;
      }
    }

    const out = applySobelLineArt(rgba, w, h, 38);

    // Flat left region (1,2) has no edge -> white background
    const flatOff = (2 * w + 1) * 4;
    expect(out[flatOff]).toBe(255);
    expect(out[flatOff + 1]).toBe(255);
    expect(out[flatOff + 2]).toBe(255);

    // Boundary column (x=2 or x=3) has strong edge -> dark line ink
    const edgeOff = (2 * w + 2) * 4;
    expect(out[edgeOff]!).toBeLessThan(80);
    expect(out[edgeOff]).toBe(out[edgeOff + 1]);
    expect(out[edgeOff + 1]).toBe(out[edgeOff + 2]);
  });
});
