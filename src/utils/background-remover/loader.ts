export interface ModelLoadProgress {
  status: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

export interface LoadedBiRefNet {
  model: any;
  processor: any;
  RawImage: any;
  device: "webgpu" | "wasm";
  dtype: "fp16" | "fp32";
}

const MODEL_ID = "studioludens/birefnet-lite-512";

const TRANSFORMERS_CDN_URLS = [
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/+esm",
  "https://esm.sh/@huggingface/transformers@3",
];

let transformersPromise: Promise<any> | null = null;
let loadedSessionPromise: Promise<LoadedBiRefNet> | null = null;

async function loadTransformersLib(): Promise<any> {
  if (typeof window === "undefined") {
    throw new Error("Transformers.js can only be loaded in the browser.");
  }
  if (transformersPromise) return transformersPromise;

  transformersPromise = (async () => {
    let lastError: unknown = null;
    for (const url of TRANSFORMERS_CDN_URLS) {
      try {
        const mod = await import(/* @vite-ignore */ url);
        if (mod?.env) {
          mod.env.allowLocalModels = false;
          mod.env.useBrowserCache = true;
        }
        return mod;
      } catch (err) {
        lastError = err;
      }
    }
    transformersPromise = null;
    throw lastError instanceof Error
      ? lastError
      : new Error("Failed to load Transformers.js from CDN.");
  })();

  return transformersPromise;
}

async function hasWebGPU(): Promise<boolean> {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    return false;
  }
  try {
    const adapter = await (navigator as any).gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

export async function isModelCached(): Promise<boolean> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return false;
  }
  try {
    const cache = await caches.open("transformers-cache");
    const keys = await cache.keys();
    return keys.some(
      (req) => req.url.includes(MODEL_ID) && req.url.endsWith(".onnx")
    );
  } catch {
    return false;
  }
}

export async function clearModelCache(): Promise<void> {
  loadedSessionPromise = null;
  if (typeof window === "undefined" || !("caches" in window)) {
    return;
  }
  try {
    const cache = await caches.open("transformers-cache");
    const keys = await cache.keys();
    await Promise.all(
      keys
        .filter((req) => req.url.includes(MODEL_ID))
        .map((req) => cache.delete(req))
    );
  } catch (err) {
    console.warn("Failed to clear model cache:", err);
  }
}

export function loadBiRefNet(
  onProgress?: (info: ModelLoadProgress) => void
): Promise<LoadedBiRefNet> {
  if (loadedSessionPromise) {
    return loadedSessionPromise;
  }

  loadedSessionPromise = (async () => {
    const { AutoModel, AutoProcessor, RawImage } = await loadTransformersLib();

    const progress_callback = (info: ModelLoadProgress) => {
      onProgress?.(info);
    };

    const processor = await AutoProcessor.from_pretrained(MODEL_ID, {
      progress_callback,
    });

    const webgpuAvailable = await hasWebGPU();
    if (webgpuAvailable) {
      try {
        const model = await AutoModel.from_pretrained(MODEL_ID, {
          dtype: "fp16",
          device: "webgpu",
          progress_callback,
        });
        return {
          model,
          processor,
          RawImage,
          device: "webgpu",
          dtype: "fp16",
        };
      } catch (err) {
        console.warn("WebGPU initialization failed, falling back to WASM:", err);
      }
    }

    const model = await AutoModel.from_pretrained(MODEL_ID, {
      dtype: "fp32",
      device: "wasm",
      progress_callback,
    });

    return {
      model,
      processor,
      RawImage,
      device: "wasm",
      dtype: "fp32",
    };
  })().catch((err) => {
    loadedSessionPromise = null;
    throw err;
  });

  return loadedSessionPromise;
}
