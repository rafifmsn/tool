import { describe, test, expect } from "vitest";
import {
  clampZoom,
  computeFitScale,
  detectDocumentFormat,
} from "../src/utils/document-viewer/types";
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
} from "../src/utils/document-viewer/session";

describe("Document Viewer Utilities", () => {
  test("detectDocumentFormat resolves pdf, docx, and pptx by extension or MIME", () => {
    expect(detectDocumentFormat("notes.pdf")).toBe("pdf");
    expect(detectDocumentFormat("REPORT.DOCX")).toBe("docx");
    expect(detectDocumentFormat("deck.final.pptx")).toBe("pptx");
    expect(detectDocumentFormat("legacy.doc")).toBeNull();
    expect(detectDocumentFormat("legacy.ppt")).toBeNull();
    expect(detectDocumentFormat("file-without-ext", "application/pdf")).toBe(
      "pdf"
    );
    expect(
      detectDocumentFormat(
        "upload",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      )
    ).toBe("docx");
    expect(
      detectDocumentFormat(
        "slides",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
      )
    ).toBe("pptx");
  });

  test("clampZoom bounds values between 0.25 and 4.0", () => {
    expect(clampZoom(0.1)).toBe(0.25);
    expect(clampZoom(5.5)).toBe(4);
    expect(clampZoom(1.333)).toBe(1.33);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  test("computeFitScale calculates single and two-page scales", () => {
    const singleWidth = computeFitScale(600, 800, 632, 900, "fit-width", 1);
    expect(singleWidth).toBe(1);

    const twoPageWidth = computeFitScale(600, 800, 1252, 900, "fit-width", 2);
    expect(twoPageWidth).toBe(1);

    const fitPage = computeFitScale(600, 800, 1200, 432, "fit-page", 1);
    expect(fitPage).toBe(0.5);
  });

  test("arrayBufferToBase64 and base64ToArrayBuffer round-trip binary data", () => {
    const original = new Uint8Array([0, 1, 127, 128, 254, 255, 42, 99]);
    const encoded = arrayBufferToBase64(original.buffer);
    const decoded = new Uint8Array(base64ToArrayBuffer(encoded));
    expect(Array.from(decoded)).toEqual(Array.from(original));
  });
});
