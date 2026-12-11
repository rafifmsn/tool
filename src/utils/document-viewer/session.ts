import type { DocumentFormat, ViewLayout, ZoomMode } from "./types";

const SESSION_KEY = "document-viewer-session";
const MAX_PERSIST_BYTES = 3.5 * 1024 * 1024;

interface SerializedSessionDocument {
  name: string;
  format: DocumentFormat;
  dataBase64: string;
  page: number;
  zoomMode: ZoomMode;
  zoomScale: number;
  viewLayout: ViewLayout;
}

export interface SessionDocument {
  name: string;
  format: DocumentFormat;
  buffer: ArrayBuffer;
  page: number;
  zoomMode: ZoomMode;
  zoomScale: number;
  viewLayout: ViewLayout;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function saveSessionDocument(doc: SessionDocument): boolean {
  if (typeof sessionStorage === "undefined") return false;
  if (doc.buffer.byteLength > MAX_PERSIST_BYTES) {
    sessionStorage.removeItem(SESSION_KEY);
    return false;
  }

  try {
    const payload: SerializedSessionDocument = {
      name: doc.name,
      format: doc.format,
      dataBase64: arrayBufferToBase64(doc.buffer),
      page: doc.page,
      zoomMode: doc.zoomMode,
      zoomScale: doc.zoomScale,
      viewLayout: doc.viewLayout,
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
    return true;
  } catch {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
    return false;
  }
}

export function loadSessionDocument(): SessionDocument | null {
  if (typeof sessionStorage === "undefined") return null;

  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SerializedSessionDocument>;
    if (!parsed?.name || !parsed?.format || typeof parsed.dataBase64 !== "string") {
      return null;
    }

    return {
      name: parsed.name,
      format: parsed.format,
      buffer: base64ToArrayBuffer(parsed.dataBase64),
      page: typeof parsed.page === "number" && parsed.page >= 1 ? parsed.page : 1,
      zoomMode: parsed.zoomMode ?? "fit-width",
      zoomScale: typeof parsed.zoomScale === "number" ? parsed.zoomScale : 1,
      viewLayout: parsed.viewLayout === "two-page" ? "two-page" : "single",
    };
  } catch {
    return null;
  }
}

export function updateSessionState(
  patch: Partial<Pick<SessionDocument, "page" | "zoomMode" | "zoomScale" | "viewLayout">>
): void {
  if (typeof sessionStorage === "undefined") return;

  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as SerializedSessionDocument;
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        ...parsed,
        ...patch,
      })
    );
  } catch {
    // Non-fatal
  }
}
