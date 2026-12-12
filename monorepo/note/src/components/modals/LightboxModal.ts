/**
 * LightboxModal — image lightbox with dark overlay.
 */

export class LightboxModal {
  private overlay: HTMLElement;
  private onClose: () => void;

  constructor(imageUrl: string, onClose: () => void) {
    this.onClose = onClose;

    this.overlay = document.createElement("div");
    this.overlay.className =
      "fixed inset-0 z-50 flex items-center justify-center bg-black/80 fade-in";
    this.overlay.addEventListener("click", (e) => {
      if (e.target === this.overlay) this.close();
    });

    // Escape key
    this.overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.close();
    });

    const img = document.createElement("img");
    img.className =
      "animate-in max-h-[90vh] max-w-[90vw] rounded-lg shadow-2xl object-contain";
    img.src = imageUrl;
    img.alt = "Preview";

    // Close button
    const closeBtn = document.createElement("button");
    closeBtn.className =
      "absolute top-4 right-4 icon-btn bg-popover w-8 h-8 rounded-full";
    closeBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 10.587l4.95-4.95l1.414 1.414l-4.95 4.95l4.95 4.95l-1.415 1.414l-4.95-4.95l-4.949 4.95l-1.414-1.415l4.95-4.95l-4.95-4.95L7.05 5.638z"/></svg>';
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.addEventListener("click", () => this.close());

    this.overlay.appendChild(img);
    this.overlay.appendChild(closeBtn);
    document.body.appendChild(this.overlay);
    this.overlay.focus();
  }

  close() {
    this.overlay.remove();
    this.onClose();
  }
}
