export type DocumentFormat = "pdf" | "docx" | "pptx";

export type ZoomMode = "fit-width" | "fit-page" | "custom";

export type ViewLayout = "single" | "two-page";

export interface DocumentRenderCallbacks {
  onProgress?: (message: string) => void;
}

export interface DocumentRenderer {
  readonly format: DocumentFormat;
  readonly pageCount: number;
  render(
    stageEl: HTMLElement,
    zoomMode: ZoomMode,
    zoomScale: number,
    layout: ViewLayout,
    callbacks?: DocumentRenderCallbacks
  ): Promise<void>;
  setZoom(
    zoomMode: ZoomMode,
    zoomScale: number,
    layout: ViewLayout
  ): Promise<number>;
  getEffectiveScale(): number;
  getPageElements(): HTMLElement[];
  destroy(): void;
}

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4.0;
export const ZOOM_STEP = 0.25;

const EXTENSION_MAP: Record<string, DocumentFormat> = {
  pdf: "pdf",
  docx: "docx",
  pptx: "pptx",
};

const MIME_MAP: Record<string, DocumentFormat> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    "pptx",
};

export function detectDocumentFormat(
  filename: string,
  mimeType?: string
): DocumentFormat | null {
  const trimmed = filename.trim().toLowerCase();
  const dotIdx = trimmed.lastIndexOf(".");
  if (dotIdx !== -1 && dotIdx < trimmed.length - 1) {
    const ext = trimmed.slice(dotIdx + 1);
    if (ext in EXTENSION_MAP) {
      return EXTENSION_MAP[ext];
    }
  }
  if (mimeType && mimeType.toLowerCase() in MIME_MAP) {
    return MIME_MAP[mimeType.toLowerCase()];
  }
  return null;
}

export function clampZoom(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(scale * 100) / 100));
}

export function computeFitScale(
  pageWidth: number,
  pageHeight: number,
  containerWidth: number,
  containerHeight: number,
  mode: "fit-width" | "fit-page",
  columns: 1 | 2
): number {
  if (
    pageWidth <= 0 ||
    pageHeight <= 0 ||
    containerWidth <= 0 ||
    containerHeight <= 0
  ) {
    return 1;
  }

  const gap = columns === 2 ? 20 : 0;
  const paddingX = 32;
  const paddingY = 32;
  const availableWidth = Math.max(120, (containerWidth - paddingX - gap) / columns);
  const availableHeight = Math.max(120, containerHeight - paddingY);

  const widthScale = availableWidth / pageWidth;
  if (mode === "fit-width") {
    return clampZoom(widthScale);
  }

  const heightScale = availableHeight / pageHeight;
  return clampZoom(Math.min(widthScale, heightScale));
}
