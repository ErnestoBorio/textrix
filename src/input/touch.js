/**
 * Touch controls: swipes and taps, plus the on-screen buttons the renderer draws
 * (Renderer.hitAreas).
 *
 * Playing:
 *   - drag left/right: move the piece one column per column-width of finger travel
 *   - drag down and hold: soft drop until the finger lifts or the piece lands
 *   - tap: rotate
 *   In 2P, touches that start on the left half drive 1UP, the right half 2UP.
 * Menu: tap an option to pick it, tap outside the box to start.
 * Tutorial: once a lesson is done, a tap goes on to the next one.
 * Round over: tap to play again, swipe up for the main menu.
 */

import { TILE } from '../config.js';

const TAP_MAX_MS = 250;
const MIN_STEP_PX = 16; // finger travel per column, at least

export class TouchControls {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} game the TextrixApp instance (screen, menuState, boards, inputs, ...)
   */
  constructor(canvas, game) {
    this.game = game;
    this.touches = new Map(); // identifier -> gesture state

    const opts = { passive: false };
    canvas.addEventListener('touchstart', (e) => this._onStart(e), opts);
    canvas.addEventListener('touchmove', (e) => this._onMove(e), opts);
    canvas.addEventListener('touchend', (e) => this._onEnd(e), opts);
    canvas.addEventListener('touchcancel', (e) => this._onEnd(e, true), opts);
  }

  /** Called every frame: a held soft drop ends with the piece it was started on. */
  update() {
    for (const s of this.touches.values()) {
      if (s.mode !== 'down') continue;
      const board = this.game.boards[s.player];
      if (!board || board.activePiece !== s.piece) this._stopDrop(s);
    }
  }

  _stopDrop(s) {
    s.mode = 'done';
    this.game.inputs[s.player].downHeld = false;
  }

  _cellPx() {
    return Math.max(MIN_STEP_PX, TILE * this.game.display.pixelScale);
  }

  _playable() {
    const g = this.game;
    return g.screen === 'playing' && !g.paused && !g.autoPaused && !g.confirmQuit && !g._isRoundEnded();
  }

  _onStart(e) {
    e.preventDefault();
    const g = this.game;
    g.setTouchMode(true);
    g.audio.unlock();
    // preventDefault keeps a blurred page (e.g. inside an iframe) from regaining focus, so resume here
    const resumed = g.autoPaused;
    if (resumed) {
      window.focus();
      g._setAutoPaused(false);
    }
    for (const t of e.changedTouches) {
      const pos = g.display.toFrame(t.clientX, t.clientY);
      this.touches.set(t.identifier, {
        x0: t.clientX,
        y0: t.clientY,
        stepX: t.clientX,
        t0: performance.now(),
        mode: resumed ? 'done' : null, // null | 'h' | 'down' | 'done'
        player: g.screen === 'playing' && g.boards.length === 2 && pos.x >= g.frame.width / 2 ? 1 : 0,
        piece: null,
        area: g.renderer.hitAt(pos.x, pos.y),
        screen: g.screen,
        canEnd: g.canLeaveRound(),
      });
    }
  }

  _onMove(e) {
    e.preventDefault();
    if (!this._playable()) return;
    const step = this._cellPx();
    for (const t of e.changedTouches) {
      const s = this.touches.get(t.identifier);
      if (!s || s.screen !== 'playing' || s.mode === 'down' || s.mode === 'done') continue;
      const board = this.game.boards[s.player];
      if (!board) continue;

      let dx = t.clientX - s.stepX;
      while (Math.abs(dx) >= step) {
        const dir = Math.sign(dx);
        board.moveHorizontal(dir);
        s.stepX += dir * step;
        dx = t.clientX - s.stepX;
        s.mode = 'h';
      }

      const dxTotal = t.clientX - s.x0;
      const dyTotal = t.clientY - s.y0;
      if (s.mode === null && board.activePiece && dyTotal > step && dyTotal > Math.abs(dxTotal) * 1.5) {
        s.mode = 'down';
        s.piece = board.activePiece;
        this.game.inputs[s.player].downHeld = true;
      }
    }
  }

  _onEnd(e, cancelled = false) {
    e.preventDefault();
    const g = this.game;
    g.audio.unlock(); // iOS only allows sound to start when the finger lifts
    for (const t of e.changedTouches) {
      const s = this.touches.get(t.identifier);
      this.touches.delete(t.identifier);
      if (!s) continue;
      if (s.mode === 'down') this._stopDrop(s);
      if (cancelled || s.mode === 'done' || s.screen !== g.screen) continue;

      const dx = t.clientX - s.x0;
      const dy = t.clientY - s.y0;
      const step = this._cellPx();
      const still = s.mode === null && Math.hypot(dx, dy) < step * 0.75;
      const isTap = still && performance.now() - s.t0 < TAP_MAX_MS;

      if (s.area) {
        if (still) g.activateArea(s.area);
      } else if (g.screen === 'menu') {
        if (isTap) g.startFromMenu();
      } else if (g._isRoundEnded()) {
        if (!s.canEnd) continue; // finger was still playing when the round ended
        if (-dy > step * 2 && -dy > Math.abs(dx) * 1.5) g._returnToMenu();
        else if (isTap) g.playAgain();
      } else if (isTap && this._playable()) {
        if (!g.continueTutorial()) g.boards[s.player]?.flipActivePiece();
      }
    }
  }
}
