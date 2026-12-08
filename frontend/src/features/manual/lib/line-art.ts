const MAX_LINE_ART_DIM = 640;

/**
 * Pure pixel-buffer Sobel edge detector converting an RGBA image into
 * crisp black-on-white technical line art suitable for print manuals.
 */
export function applySobelLineArt(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 38
): Uint8ClampedArray {
  const pixelCount = width * height;
  const lum = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i += 1) {
    const off = i * 4;
    const r = rgba[off] ?? 255;
    const g = rgba[off + 1] ?? 255;
    const b = rgba[off + 2] ?? 255;
    const a = (rgba[off + 3] ?? 255) / 255;
    // Composite against white background so transparent PNGs stay clean white
    const gray = (0.299 * r + 0.587 * g + 0.114 * b) * a + 255 * (1 - a);
    lum[i] = gray;
  }

  const out = new Uint8ClampedArray(rgba.length);
  out.fill(255);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      const tl = lum[(y - 1) * width + (x - 1)] ?? 255;
      const tc = lum[(y - 1) * width + x] ?? 255;
      const tr = lum[(y - 1) * width + (x + 1)] ?? 255;
      const ml = lum[y * width + (x - 1)] ?? 255;
      const mr = lum[y * width + (x + 1)] ?? 255;
      const bl = lum[(y + 1) * width + (x - 1)] ?? 255;
      const bc = lum[(y + 1) * width + x] ?? 255;
      const br = lum[(y + 1) * width + (x + 1)] ?? 255;

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.sqrt(gx * gx + gy * gy) * 0.5;

      // Preserve crisp dark details alongside edge strokes
      const isEdge = mag >= threshold;
      const ink = isEdge ? Math.max(0, Math.round(255 - (mag - threshold) * 5)) : 255;

      const off = idx * 4;
      out[off] = ink;
      out[off + 1] = ink;
      out[off + 2] = ink;
      out[off + 3] = 255;
    }
  }

  return out;
}

/**
 * Browser helper: decodes an uploaded image, scales it to a bounded canvas,
 * converts it to pure black-and-white technical line art, and cleans up resources.
 */
export async function convertFileToLineArtDataUrl(
  file: File,
  threshold = 38
): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Image must be under 5 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to decode image."));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_LINE_ART_DIM / Math.max(img.width, img.height));
    const width = Math.max(3, Math.round(img.width * scale));
    const height = Math.max(3, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable.");
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const imageData = ctx.getImageData(0, 0, width, height);
    const lineArtPixels = applySobelLineArt(imageData.data, width, height, threshold);
    imageData.data.set(lineArtPixels);
    ctx.putImageData(imageData, 0, 0);

    const pngUrl = canvas.toDataURL("image/png");
    canvas.width = 0;
    canvas.height = 0;
    return pngUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
