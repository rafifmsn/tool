import { loadDocxPreview, loadPdfJs, loadPptxViewJs } from "./loader";
import {
  clampZoom,
  computeFitScale,
  type DocumentFormat,
  type DocumentRenderCallbacks,
  type DocumentRenderer,
  type ViewLayout,
  type ZoomMode,
} from "./types";

function getColumns(layout: ViewLayout, stageEl: HTMLElement): 1 | 2 {
  if (layout === "two-page" && stageEl.clientWidth >= 768) {
    return 2;
  }
  return 1;
}

function applyGridClass(gridEl: HTMLElement, columns: 1 | 2): void {
  gridEl.classList.toggle("doc-grid-two", columns === 2);
}

class PdfRenderer implements DocumentRenderer {
  readonly format: DocumentFormat = "pdf";
  private buffer: ArrayBuffer;
  private pdfDoc: any = null;
  private stageEl: HTMLElement | null = null;
  private gridEl: HTMLElement | null = null;
  private pageEls: HTMLElement[] = [];
  private baseDims: Array<{ width: number; height: number }> = [];
  private renderedScale = new Map<number, number>();
  private activeTasks = new Map<number, any>();
  private observer: IntersectionObserver | null = null;
  private effectiveScale = 1;
  private destroyed = false;

  constructor(buffer: ArrayBuffer) {
    this.buffer = buffer;
  }

  get pageCount(): number {
    return this.pdfDoc?.numPages ?? 0;
  }

  getEffectiveScale(): number {
    return this.effectiveScale;
  }

  getPageElements(): HTMLElement[] {
    return this.pageEls;
  }

  async render(
    stageEl: HTMLElement,
    zoomMode: ZoomMode,
    zoomScale: number,
    layout: ViewLayout,
    callbacks?: DocumentRenderCallbacks
  ): Promise<void> {
    this.stageEl = stageEl;
    callbacks?.onProgress?.("Loading PDF engine...");
    const pdfjsLib = await loadPdfJs();
    if (this.destroyed) return;

    callbacks?.onProgress?.("Parsing PDF document...");
    const loadingTask = pdfjsLib.getDocument({ data: this.buffer.slice(0) });
    this.pdfDoc = await loadingTask.promise;
    if (this.destroyed) {
      this.pdfDoc.destroy?.();
      return;
    }

    const total = this.pdfDoc.numPages;
    const firstPage = await this.pdfDoc.getPage(1);
    const firstVp = firstPage.getViewport({ scale: 1 });
    this.baseDims = Array.from({ length: total }, () => ({
      width: firstVp.width,
      height: firstVp.height,
    }));

    stageEl.innerHTML = "";
    const grid = document.createElement("div");
    grid.className = "doc-pages-grid";
    this.gridEl = grid;

    this.pageEls = [];
    for (let i = 1; i <= total; i++) {
      const pageWrap = document.createElement("div");
      pageWrap.className = "doc-page";
      pageWrap.dataset.page = String(i);

      const canvas = document.createElement("canvas");
      canvas.className = "block w-full h-full";
      pageWrap.appendChild(canvas);

      grid.appendChild(pageWrap);
      this.pageEls.push(pageWrap);
    }

    stageEl.appendChild(grid);

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const pageNum = Number((entry.target as HTMLElement).dataset.page);
          if (pageNum >= 1) {
            void this.renderPage(pageNum);
          }
        }
      },
      {
        root: stageEl,
        rootMargin: "600px 0px",
        threshold: 0.01,
      }
    );

    for (const el of this.pageEls) {
      this.observer.observe(el);
    }

    await this.setZoom(zoomMode, zoomScale, layout);
  }

  async setZoom(
    zoomMode: ZoomMode,
    zoomScale: number,
    layout: ViewLayout
  ): Promise<number> {
    if (!this.stageEl || !this.gridEl || this.baseDims.length === 0) {
      return this.effectiveScale;
    }

    const columns = getColumns(layout, this.stageEl);
    applyGridClass(this.gridEl, columns);

    const refDim = this.baseDims[0];
    const nextScale =
      zoomMode === "custom"
        ? clampZoom(zoomScale)
        : computeFitScale(
            refDim.width,
            refDim.height,
            this.stageEl.clientWidth,
            this.stageEl.clientHeight,
            zoomMode,
            columns
          );

    this.effectiveScale = nextScale;

    for (let i = 0; i < this.pageEls.length; i++) {
      const dim = this.baseDims[i];
      const el = this.pageEls[i];
      el.style.width = `${Math.round(dim.width * nextScale)}px`;
      el.style.height = `${Math.round(dim.height * nextScale)}px`;
    }

    this.renderedScale.clear();
    this.cancelAllRenderTasks();

    const visiblePages = this.getVisiblePageNumbers();
    await Promise.all(visiblePages.map((p) => this.renderPage(p)));

    return this.effectiveScale;
  }

  private getVisiblePageNumbers(): number[] {
    if (!this.stageEl) return [1];
    const stageRect = this.stageEl.getBoundingClientRect();
    const margin = 600;
    const result: number[] = [];

    for (let i = 0; i < this.pageEls.length; i++) {
      const rect = this.pageEls[i].getBoundingClientRect();
      if (
        rect.bottom >= stageRect.top - margin &&
        rect.top <= stageRect.bottom + margin
      ) {
        result.push(i + 1);
      }
    }

    return result.length > 0 ? result : [1];
  }

  private async renderPage(pageNum: number): Promise<void> {
    if (this.destroyed || !this.pdfDoc) return;
    const targetScale = this.effectiveScale;
    if (this.renderedScale.get(pageNum) === targetScale) return;

    const existingTask = this.activeTasks.get(pageNum);
    if (existingTask) {
      try {
        existingTask.cancel();
      } catch {
        // Ignore cancellation errors
      }
      this.activeTasks.delete(pageNum);
    }

    try {
      const page = await this.pdfDoc.getPage(pageNum);
      if (this.destroyed || targetScale !== this.effectiveScale) return;

      const baseVp = page.getViewport({ scale: 1 });
      this.baseDims[pageNum - 1] = {
        width: baseVp.width,
        height: baseVp.height,
      };

      const el = this.pageEls[pageNum - 1];
      if (!el) return;

      const cssWidth = Math.round(baseVp.width * targetScale);
      const cssHeight = Math.round(baseVp.height * targetScale);
      el.style.width = `${cssWidth}px`;
      el.style.height = `${cssHeight}px`;

      const canvas = el.querySelector("canvas");
      if (!canvas) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: targetScale * dpr });

      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const task = page.render({ canvasContext: ctx, viewport });
      this.activeTasks.set(pageNum, task);
      await task.promise;

      if (this.activeTasks.get(pageNum) === task) {
        this.activeTasks.delete(pageNum);
        this.renderedScale.set(pageNum, targetScale);
      }
    } catch (err: any) {
      if (err?.name !== "RenderingCancelledException") {
        console.warn(`PDF page ${pageNum} render warning:`, err);
      }
    }
  }

  private cancelAllRenderTasks(): void {
    for (const task of this.activeTasks.values()) {
      try {
        task.cancel();
      } catch {
        // Ignore
      }
    }
    this.activeTasks.clear();
  }

  destroy(): void {
    this.destroyed = true;
    this.observer?.disconnect();
    this.observer = null;
    this.cancelAllRenderTasks();
    this.renderedScale.clear();
    if (this.pdfDoc) {
      this.pdfDoc.destroy?.();
      this.pdfDoc = null;
    }
    if (this.stageEl) {
      this.stageEl.innerHTML = "";
    }
    this.pageEls = [];
  }
}

class DocxRenderer implements DocumentRenderer {
  readonly format: DocumentFormat = "docx";
  private buffer: ArrayBuffer;
  private stageEl: HTMLElement | null = null;
  private gridEl: HTMLElement | null = null;
  private pageEls: HTMLElement[] = [];
  private sections: Array<{
    section: HTMLElement;
    naturalWidth: number;
    naturalHeight: number;
  }> = [];
  private effectiveScale = 1;
  private destroyed = false;

  constructor(buffer: ArrayBuffer) {
    this.buffer = buffer;
  }

  get pageCount(): number {
    return this.pageEls.length;
  }

  getEffectiveScale(): number {
    return this.effectiveScale;
  }

  getPageElements(): HTMLElement[] {
    return this.pageEls;
  }

  async render(
    stageEl: HTMLElement,
    zoomMode: ZoomMode,
    zoomScale: number,
    layout: ViewLayout,
    callbacks?: DocumentRenderCallbacks
  ): Promise<void> {
    this.stageEl = stageEl;
    callbacks?.onProgress?.("Loading DOCX engine...");
    const docx = await loadDocxPreview();
    if (this.destroyed) return;

    callbacks?.onProgress?.("Rendering Word document...");
    stageEl.innerHTML = "";

    const styleHost = document.createElement("div");
    styleHost.className = "hidden";
    const tempHost = document.createElement("div");
    tempHost.className = "docx-temp-host";
    stageEl.appendChild(styleHost);
    stageEl.appendChild(tempHost);

    await docx.renderAsync(this.buffer.slice(0), tempHost, styleHost, {
      className: "docx",
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      useBase64URL: true,
    });

    if (this.destroyed) return;

    const foundSections = Array.from(
      tempHost.querySelectorAll<HTMLElement>("section.docx")
    );
    const rawPages = foundSections.length > 0 ? foundSections : [tempHost];

    const grid = document.createElement("div");
    grid.className = "doc-pages-grid";
    this.gridEl = grid;

    this.pageEls = [];
    this.sections = [];

    for (let i = 0; i < rawPages.length; i++) {
      const sec = rawPages[i];
      const rect = sec.getBoundingClientRect();
      const naturalWidth = Math.max(300, Math.round(rect.width || 794));
      const naturalHeight = Math.max(200, Math.round(rect.height || 1123));

      sec.style.margin = "0";
      sec.style.boxShadow = "none";
      sec.style.transformOrigin = "top left";
      sec.style.width = `${naturalWidth}px`;
      sec.style.minHeight = `${naturalHeight}px`;

      const pageWrap = document.createElement("div");
      pageWrap.className = "doc-page doc-page-docx";
      pageWrap.dataset.page = String(i + 1);
      pageWrap.appendChild(sec);

      grid.appendChild(pageWrap);
      this.pageEls.push(pageWrap);
      this.sections.push({ section: sec, naturalWidth, naturalHeight });
    }

    if (foundSections.length > 0) {
      tempHost.remove();
    }
    stageEl.appendChild(grid);

    await this.setZoom(zoomMode, zoomScale, layout);
  }

  async setZoom(
    zoomMode: ZoomMode,
    zoomScale: number,
    layout: ViewLayout
  ): Promise<number> {
    if (!this.stageEl || !this.gridEl || this.sections.length === 0) {
      return this.effectiveScale;
    }

    const columns = getColumns(layout, this.stageEl);
    applyGridClass(this.gridEl, columns);

    const ref = this.sections[0];
    const nextScale =
      zoomMode === "custom"
        ? clampZoom(zoomScale)
        : computeFitScale(
            ref.naturalWidth,
            ref.naturalHeight,
            this.stageEl.clientWidth,
            this.stageEl.clientHeight,
            zoomMode,
            columns
          );

    this.effectiveScale = nextScale;

    for (let i = 0; i < this.sections.length; i++) {
      const item = this.sections[i];
      const wrap = this.pageEls[i];
      item.section.style.transform = `scale(${nextScale})`;
      wrap.style.width = `${Math.round(item.naturalWidth * nextScale)}px`;
      wrap.style.height = `${Math.round(item.naturalHeight * nextScale)}px`;
    }

    return this.effectiveScale;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.stageEl) {
      this.stageEl.innerHTML = "";
    }
    this.pageEls = [];
    this.sections = [];
  }
}

class PptxRenderer implements DocumentRenderer {
  readonly format: DocumentFormat = "pptx";
  private buffer: ArrayBuffer;
  private filename: string;
  private stageEl: HTMLElement | null = null;
  private gridEl: HTMLElement | null = null;
  private pageEls: HTMLElement[] = [];
  private slideWidth = 1280;
  private slideHeight = 720;
  private effectiveScale = 1;
  private destroyed = false;

  constructor(buffer: ArrayBuffer, filename: string) {
    this.buffer = buffer;
    this.filename = filename;
  }

  get pageCount(): number {
    return this.pageEls.length;
  }

  getEffectiveScale(): number {
    return this.effectiveScale;
  }

  getPageElements(): HTMLElement[] {
    return this.pageEls;
  }

  async render(
    stageEl: HTMLElement,
    zoomMode: ZoomMode,
    zoomScale: number,
    layout: ViewLayout,
    callbacks?: DocumentRenderCallbacks
  ): Promise<void> {
    this.stageEl = stageEl;
    callbacks?.onProgress?.("Loading PPTX engine...");
    const PptxViewJS = await loadPptxViewJs();
    if (this.destroyed) return;

    callbacks?.onProgress?.("Parsing PowerPoint slides...");
    const scratch = document.createElement("canvas");
    scratch.width = this.slideWidth;
    scratch.height = this.slideHeight;

    const viewer = new PptxViewJS.PPTXViewer({ canvas: scratch });
    try {
      const file = new File([this.buffer.slice(0)], this.filename, {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      });

      await viewer.loadFile(file);
      if (this.destroyed) return;

      const total =
        typeof viewer.getSlideCount === "function"
          ? Math.max(1, viewer.getSlideCount())
          : 1;

      stageEl.innerHTML = "";
      const grid = document.createElement("div");
      grid.className = "doc-pages-grid";
      this.gridEl = grid;
      this.pageEls = [];

      for (let i = 0; i < total; i++) {
        if (this.destroyed) return;
        callbacks?.onProgress?.(`Rendering slide ${i + 1} of ${total}...`);

        const slideCanvas = document.createElement("canvas");
        slideCanvas.width = this.slideWidth;
        slideCanvas.height = this.slideHeight;
        slideCanvas.className = "block w-full h-full";

        if (typeof viewer.renderSlide === "function") {
          await viewer.renderSlide(i, slideCanvas);
        } else {
          if (i > 0 && typeof viewer.nextSlide === "function") {
            await viewer.nextSlide(scratch);
          } else if (typeof viewer.render === "function") {
            await viewer.render(scratch);
          }
          slideCanvas.width = scratch.width;
          slideCanvas.height = scratch.height;
          const ctx = slideCanvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(scratch, 0, 0);
          }
        }

        if (i === 0 && slideCanvas.width > 0 && slideCanvas.height > 0) {
          this.slideWidth = slideCanvas.width;
          this.slideHeight = slideCanvas.height;
        }

        const pageWrap = document.createElement("div");
        pageWrap.className = "doc-page";
        pageWrap.dataset.page = String(i + 1);
        pageWrap.appendChild(slideCanvas);

        grid.appendChild(pageWrap);
        this.pageEls.push(pageWrap);
      }

      stageEl.appendChild(grid);
      await this.setZoom(zoomMode, zoomScale, layout);
    } finally {
      viewer.destroy?.();
    }
  }

  async setZoom(
    zoomMode: ZoomMode,
    zoomScale: number,
    layout: ViewLayout
  ): Promise<number> {
    if (!this.stageEl || !this.gridEl || this.pageEls.length === 0) {
      return this.effectiveScale;
    }

    const columns = getColumns(layout, this.stageEl);
    applyGridClass(this.gridEl, columns);

    const nextScale =
      zoomMode === "custom"
        ? clampZoom(zoomScale)
        : computeFitScale(
            this.slideWidth,
            this.slideHeight,
            this.stageEl.clientWidth,
            this.stageEl.clientHeight,
            zoomMode,
            columns
          );

    this.effectiveScale = nextScale;

    const w = Math.round(this.slideWidth * nextScale);
    const h = Math.round(this.slideHeight * nextScale);
    for (const el of this.pageEls) {
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
    }

    return this.effectiveScale;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.stageEl) {
      this.stageEl.innerHTML = "";
    }
    this.pageEls = [];
  }
}

export function createDocumentRenderer(
  format: DocumentFormat,
  buffer: ArrayBuffer,
  filename: string
): DocumentRenderer {
  switch (format) {
    case "pdf":
      return new PdfRenderer(buffer);
    case "docx":
      return new DocxRenderer(buffer);
    case "pptx":
      return new PptxRenderer(buffer, filename);
  }
}
