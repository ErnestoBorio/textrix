/**
 * Touch controls: swipes and taps only, no on-screen buttons.
 *
 * Playing:
 *   - drag left/right: move the piece one column per column-width of finger travel
 *   - drag down and hold: soft drop while the finger stays down
 *   - quick flick down: keep soft-dropping until the piece lands
 *   - tap: rotate
 *   In 2P, touches that start on the left half drive 1UP, the right half 2UP.
 * Menu: tap an option to pick it, tap anywhere else to start.
 * Round over: tap to play again, swipe up for the main menu.
 */

import { TILE } from '../config.js';

const TAP_MAX_MS = 250;
const FLICK_MIN_SPEED = 0.8; // px per ms, downward
const MIN_STEP_PX = 16; // finger travel per column, at least

export class TouchControls {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} game the Game instance (screen, menuState, boards, inputs, ...)
   */
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.touches = new Map(); // identifier -> gesture state
    this.flicks = [null, null]; // per player: piece being flick-dropped

    const opts = { passive: false };
    canvas.addEventListener('touchstart', (e) => this._onStart(e), opts);
    canvas.addEventListener('touchmove', (e) => this._onMove(e), opts);
    canvas.addEventListener('touchend', (e) => this._onEnd(e), opts);
    canvas.addEventListener('touchcancel', (e) => this._onEnd(e, true), opts);
  }

  // Called every frame: a flick keeps soft-dropping until that piece has landed.
  update() {
    const g = this.game;
    for (let p = 0; p < this.flicks.length; p++) {
      const piece = this.flicks[p];
      if (!piece) continue;
      const board = g.boards[p];
      if (!board || board.activePiece !== piece) {
        this.flicks[p] = null;
        if (g.inputs[p]) g.inputs[p].downHeld = false;
      } else {
        g.inputs[p].downHeld = true;
      }
    }
  }

  _cellPx() {
    const rect = this.canvas.getBoundingClientRect();
    const scale = rect.width / this.canvas.width || 1;
    return Math.max(MIN_STEP_PX, TILE * scale);
  }

  _toLogical(t) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((t.clientX - rect.left) / rect.width) * this.canvas.width,
      y: ((t.clientY - rect.top) / rect.height) * this.canvas.height,
      half: t.clientX - rect.left < rect.width / 2 ? 0 : 1,
    };
  }

  _onStart(e) {
    e.preventDefault();
    this.game.audio.unlock();
    for (const t of e.changedTouches) {
      const pos = this._toLogical(t);
      this.touches.set(t.identifier, {
        x0: t.clientX,
        y0: t.clientY,
        stepX: t.clientX,
        t0: performance.now(),
        mode: null, // null | 'h' | 'down'
        player: this.game.menuState.mode === 2 ? pos.half : 0,
        logical: pos,
      });
    }
  }

  _playable() {
    const g = this.game;
    return g.screen === 'playing' && !g.paused && !g.autoPaused && !g.confirmQuit && !g._isRoundEnded();
  }

  _onMove(e) {
    e.preventDefault();
    if (!this._playable()) return;
    const step = this._cellPx();
    for (const t of e.changedTouches) {
      const s = this.touches.get(t.identifier);
      if (!s) continue;
      const board = this.game.boards[s.player];
      const inp = this.game.inputs[s.player];
      if (!board || !inp) continue;

      const dxTotal = t.clientX - s.x0;
      const dyTotal = t.clientY - s.y0;

      if (s.mode !== 'down') {
        let dx = t.clientX - s.stepX;
        while (Math.abs(dx) >= step) {
          const dir = Math.sign(dx);
          board.moveHorizontal(dir);
          s.stepX += dir * step;
          dx = t.clientX - s.stepX;
          s.mode = 'h';
        }
      }
      if (s.mode === null && dyTotal > step && dyTotal > Math.abs(dxTotal) * 1.5) {
        s.mode = 'down';
        inp.downHeld = true;
      }
    }
  }

  _onEnd(e, cancelled = false) {
    e.preventDefault();
    const g = this.game;
    for (const t of e.changedTouches) {
      const s = this.touches.get(t.identifier);
      this.touches.delete(t.identifier);
      if (!s || cancelled) continue;

      const dt = performance.now() - s.t0;
      const dx = t.clientX - s.x0;
      const dy = t.clientY - s.y0;
      const step = this._cellPx();
      const isTap = s.mode === null && dt < TAP_MAX_MS && Math.hypot(dx, dy) < step * 0.75;
      const swipedUp = -dy > step * 2 && -dy > Math.abs(dx) * 1.5;

      if (g.screen === 'menu') {
        if (isTap) g.handleMenuTap(s.logical.x, s.logical.y);
        continue;
      }
      if (g.screen === 'playing' && g._isRoundEnded()) {
        if (swipedUp) g.handleRoundEndAction('menu');
        else if (isTap) g.handleRoundEndAction('rematch');
        continue;
      }
      if (!this._playable()) continue;

      const board = g.boards[s.player];
      const inp = g.inputs[s.player];
      if (!board || !inp) continue;

      if (s.mode === 'down') {
        const speed = dy / Math.max(1, dt);
        if (speed >= FLICK_MIN_SPEED && board.activePiece) {
          this.flicks[s.player] = board.activePiece;
        } else {
          inp.downHeld = false;
        }
      } else if (isTap) {
        board.flipActivePiece();
      }
    }
  }
}
