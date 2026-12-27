/**
 * Puts the game's low-res frame on a full-page canvas, as large as fits while
 * keeping its aspect ratio, centered, with black letterbox bars around it.
 *
 * Scaling is "sharp bilinear": the frame is first enlarged with nearest-neighbor
 * to the next whole multiple at or above the target size, then shrunk with
 * bilinear filtering to the exact size. Pixels stay square and evenly sized,
 * with at most a 1px soft edge, instead of the uneven widths plain
 * nearest-neighbor gives at fractional scales.
 */
export class Display {
  /**
   * @param {HTMLCanvasElement} screen the on-page canvas
   * @param {HTMLCanvasElement} frame the offscreen canvas the renderer draws into
   */
  constructor(screen, frame) {
    this.screen = screen;
    this.frame = frame;
    this.ctx = screen.getContext('2d', { alpha: false });
    this.mid = document.createElement('canvas');
    this.midCtx = this.mid.getContext('2d', { alpha: false });
    this.reserveSides = 0; // CSS px kept free on each side (debug panel), so the frame stays centered
    this.view = { x: 0, y: 0, w: 1, h: 1 }; // where the frame lands, in CSS px
    this.dpr = 1;
  }

  // Size the page canvas to the visible viewport in device pixels.
  resize() {
    const vw = Math.min(window.innerWidth, document.documentElement.clientWidth || Infinity, window.visualViewport?.width || Infinity);
    const vh = Math.min(window.innerHeight, window.visualViewport?.height || Infinity);
    this.dpr = window.devicePixelRatio || 1;
    this.cssW = Math.max(1, Math.floor(vw));
    this.cssH = Math.max(1, Math.floor(vh));
    this.screen.style.width = `${this.cssW}px`;
    this.screen.style.height = `${this.cssH}px`;
    const w = Math.round(this.cssW * this.dpr);
    const h = Math.round(this.cssH * this.dpr);
    if (this.screen.width !== w || this.screen.height !== h) {
      this.screen.width = w;
      this.screen.height = h;
    }
  }

  /** Part of the page the frame may use, in CSS px. */
  area() {
    // In narrow windows the frame keeps at least half the width, even if it goes under the panel
    const x = Math.min(this.reserveSides, this.cssW / 4);
    return { x, w: Math.max(1, this.cssW - x * 2), h: this.cssH };
  }

  present() {
    const fw = this.frame.width;
    const fh = this.frame.height;
    const { x: areaX, w: areaW } = this.area();
    const scale = Math.min(areaW / fw, this.cssH / fh);
    const vw = fw * scale;
    const vh = fh * scale;
    this.view = { x: areaX + (areaW - vw) / 2, y: (this.cssH - vh) / 2, w: vw, h: vh };

    // Destination in device pixels, snapped to whole pixels
    const dx = Math.round(this.view.x * this.dpr);
    const dy = Math.round(this.view.y * this.dpr);
    const dw = Math.round(vw * this.dpr);
    const dh = Math.round(vh * this.dpr);

    const ctx = this.ctx;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, this.screen.width, this.screen.height);

    const k = Math.max(1, Math.ceil(dw / fw));
    if (k * fw === dw && k * fh === dh) {
      // Exact whole-number scale: nearest-neighbor straight to the screen
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.frame, dx, dy, dw, dh);
      return;
    }

    // 1. Nearest-neighbor up to k x
    if (this.mid.width !== fw * k || this.mid.height !== fh * k) {
      this.mid.width = fw * k;
      this.mid.height = fh * k;
    }
    this.midCtx.imageSmoothingEnabled = false;
    this.midCtx.drawImage(this.frame, 0, 0, fw * k, fh * k);
    // 2. Bilinear down to the exact size
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.mid, dx, dy, dw, dh);
  }

  /** Page coordinates -> frame (logical) coordinates. */
  toFrame(clientX, clientY) {
    const rect = this.screen.getBoundingClientRect();
    const v = this.view;
    const x = ((clientX - rect.left - v.x) / v.w) * this.frame.width;
    const y = ((clientY - rect.top - v.y) / v.h) * this.frame.height;
    return { x, y };
  }

  /** CSS pixels per frame pixel. */
  get pixelScale() {
    return this.view.w / this.frame.width;
  }
}
