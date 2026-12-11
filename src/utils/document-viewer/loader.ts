const PDFJS_VERSION = "4.10.38";
const PPTXVIEW_VERSION = "1.2.0";

const PDFJS_SOURCES = [
  {
    module: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`,
    worker: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`,
  },
  {
    module: `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.mjs`,
    worker: `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.mjs`,
  },
];

const JSZIP_URLS = [
  "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
];

const CHARTJS_URLS = [
  "https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js",
];

const DOCX_PREVIEW_URLS = [
  "https://cdn.jsdelivr.net/npm/docx-preview@0.3.3/dist/docx-preview.min.js",
  "https://unpkg.com/docx-preview@0.3.3/dist/docx-preview.min.js",
];

const PPTXVIEW_UMD_URLS = [
  `https://cdn.jsdelivr.net/npm/pptxviewjs@${PPTXVIEW_VERSION}/dist/PptxViewJS.min.js`,
  `https://unpkg.com/pptxviewjs@${PPTXVIEW_VERSION}/dist/PptxViewJS.min.js`,
];

const PPTXVIEW_ESM_URLS = [
  `https://cdn.jsdelivr.net/npm/pptxviewjs@${PPTXVIEW_VERSION}/+esm`,
  `https://esm.sh/pptxviewjs@${PPTXVIEW_VERSION}`,
];

let pdfJsPromise: Promise<any> | null = null;
let jsZipPromise: Promise<any> | null = null;
let chartJsPromise: Promise<any> | null = null;
let docxPreviewPromise: Promise<any> | null = null;
let pptxViewPromise: Promise<any> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error(`Failed to load script: ${src}`));
    };
    document.head.appendChild(script);
  });
}

async function loadScriptChain(
  urls: string[],
  checkGlobal: () => boolean,
  label: string
): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error(`${label} can only be loaded in the browser.`);
  }
  if (checkGlobal()) return;

  let lastError: unknown = null;
  for (const url of urls) {
    try {
      await loadScript(url);
      if (checkGlobal()) return;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to load ${label} from CDN.`);
}

export function loadPdfJs(): Promise<any> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("PDF.js can only be loaded in the browser."));
  }
  if (pdfJsPromise) return pdfJsPromise;

  pdfJsPromise = (async () => {
    let lastError: unknown = null;
    for (const source of PDFJS_SOURCES) {
      try {
        const mod = await import(/* @vite-ignore */ source.module);
        if (mod?.GlobalWorkerOptions) {
          mod.GlobalWorkerOptions.workerSrc = source.worker;
        }
        return mod;
      } catch (err) {
        lastError = err;
      }
    }
    pdfJsPromise = null;
    throw lastError instanceof Error
      ? lastError
      : new Error("Failed to load PDF.js from CDN.");
  })();

  return pdfJsPromise;
}

export function loadJsZip(): Promise<any> {
  if (jsZipPromise) return jsZipPromise;

  jsZipPromise = loadScriptChain(
    JSZIP_URLS,
    () => Boolean((window as any).JSZip),
    "JSZip"
  )
    .then(() => (window as any).JSZip)
    .catch((err) => {
      jsZipPromise = null;
      throw err;
    });

  return jsZipPromise;
}

export function loadChartJs(): Promise<any> {
  if (chartJsPromise) return chartJsPromise;

  chartJsPromise = loadScriptChain(
    CHARTJS_URLS,
    () => Boolean((window as any).Chart),
    "Chart.js"
  )
    .then(() => (window as any).Chart)
    .catch((err) => {
      chartJsPromise = null;
      throw err;
    });

  return chartJsPromise;
}

export function loadDocxPreview(): Promise<any> {
  if (docxPreviewPromise) return docxPreviewPromise;

  docxPreviewPromise = (async () => {
    await loadJsZip();
    await loadScriptChain(
      DOCX_PREVIEW_URLS,
      () => Boolean((window as any).docx?.renderAsync),
      "docx-preview"
    );
    return (window as any).docx;
  })().catch((err) => {
    docxPreviewPromise = null;
    throw err;
  });

  return docxPreviewPromise;
}

export function loadPptxViewJs(): Promise<any> {
  if (pptxViewPromise) return pptxViewPromise;

  pptxViewPromise = (async () => {
    await Promise.all([loadJsZip(), loadChartJs()]);

    try {
      await loadScriptChain(
        PPTXVIEW_UMD_URLS,
        () => Boolean((window as any).PptxViewJS?.PPTXViewer),
        "PptxViewJS"
      );
      return (window as any).PptxViewJS;
    } catch {
      let lastError: unknown = null;
      for (const url of PPTXVIEW_ESM_URLS) {
        try {
          const mod = await import(/* @vite-ignore */ url);
          const resolved = mod?.PPTXViewer ? mod : mod?.default;
          if (resolved?.PPTXViewer) {
            return resolved;
          }
        } catch (err) {
          lastError = err;
        }
      }
      throw lastError instanceof Error
        ? lastError
        : new Error("Failed to load PptxViewJS from CDN.");
    }
  })().catch((err) => {
    pptxViewPromise = null;
    throw err;
  });

  return pptxViewPromise;
}
