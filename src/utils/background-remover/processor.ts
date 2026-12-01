import type { LoadedBiRefNet } from "./loader";

export interface RemovalResult {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  durationMs: number;
}

export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function logitsToRgbaMask(
  logits: ArrayLike<number>,
  width: number,
  height: number
): Uint8ClampedArray {
  const pixelCount = width * height;
  const rgba = new Uint8ClampedArray(pixelCount * 4);
  for (let i = 0; i < pixelCount; i++) {
    const alpha = Math.round(sigmoid(logits[i]) * 255);
    const offset = i * 4;
    rgba[offset] = 255;
    rgba[offset + 1] = 255;
    rgba[offset + 2] = 255;
    rgba[offset + 3] = alpha;
  }
  return rgba;
}

export function extractOutputTensor(output: Record<string, any> | null | undefined): {
  dims: number[];
  data: ArrayLike<number>;
} {
  const tensor =
    output?.logits ??
    output?.output_image ??
    output?.output ??
    output?.alphas ??
    Object.values(output ?? {}).find(
      (v: any) => v && Array.isArray(v.dims) && v.data != null
    );

  if (!tensor || !Array.isArray(tensor.dims) || tensor.data == null) {
    const keys = Object.keys(output ?? {}).join(", ") || "none";
    throw new Error(`Unexpected model output keys: ${keys}`);
  }

  return tensor;
}

export async function removeBackground(
  img: HTMLImageElement,
  session: LoadedBiRefNet
): Promise<RemovalResult> {
  const start = performance.now();
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sourceCtx = sourceCanvas.getContext("2d");
  if (!sourceCtx) {
    throw new Error("Could not initialize 2D canvas context.");
  }
  sourceCtx.drawImage(img, 0, 0, width, height);

  const rawImage = session.RawImage.fromCanvas(sourceCanvas);
  const { pixel_values } = await session.processor(rawImage);
  const output = await session.model({ input_image: pixel_values });
  const logits = extractOutputTensor(output);

  const dims: number[] = logits.dims;
  const maskHeight = dims[dims.length - 2];
  const maskWidth = dims[dims.length - 1];
  const rgbaMask = logitsToRgbaMask(logits.data, maskWidth, maskHeight);

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = maskWidth;
  maskCanvas.height = maskHeight;
  const maskCtx = maskCanvas.getContext("2d");
  if (!maskCtx) {
    throw new Error("Could not initialize mask canvas context.");
  }
  maskCtx.putImageData(new ImageData(rgbaMask, maskWidth, maskHeight), 0, 0);

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outCtx = outputCanvas.getContext("2d");
  if (!outCtx) {
    throw new Error("Could not initialize output canvas context.");
  }

  outCtx.drawImage(img, 0, 0, width, height);
  outCtx.globalCompositeOperation = "destination-in";
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = "high";
  outCtx.drawImage(maskCanvas, 0, 0, width, height);
  outCtx.globalCompositeOperation = "source-over";

  const dataUrl = outputCanvas.toDataURL("image/png");
  const durationMs = Math.round(performance.now() - start);

  return {
    canvas: outputCanvas,
    dataUrl,
    durationMs,
  };
}

export function exportProcessedCanvas(
  sourceCanvas: HTMLCanvasElement,
  format: "png" | "jpg" | "webp",
  filename: string,
  backgroundColor?: string,
  quality: number = 0.9
): void {
  const safeName = (filename || "removed-bg").trim() || "removed-bg";
  let targetCanvas = sourceCanvas;

  if (format === "jpg" || (backgroundColor && backgroundColor !== "transparent")) {
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = sourceCanvas.width;
    tempCanvas.height = sourceCanvas.height;
    const ctx = tempCanvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle =
        backgroundColor && backgroundColor !== "transparent"
          ? backgroundColor
          : "#ffffff";
      ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
      ctx.drawImage(sourceCanvas, 0, 0);
      targetCanvas = tempCanvas;
    }
  }

  const mimeMap = {
    png: "image/png",
    jpg: "image/jpeg",
    webp: "image/webp",
  } as const;
  const mime = mimeMap[format];
  const clampedQuality = format === "png" ? undefined : Math.min(1, Math.max(0.1, quality));

  targetCanvas.toBlob(
    (blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `${safeName}.${format}`;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    mime,
    clampedQuality
  );
}
