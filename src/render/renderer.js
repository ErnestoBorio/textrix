import {
  TILE,
  UI_TILE,
  COLS,
  ROWS,
  BOARD_W,
  BOARD_H,
  CANVAS_1P_W,
  CANVAS_1P_H,
  CANVAS_2P_W,
  CANVAS_2P_H,
  PORTRAIT_W,
  PORTRAIT_MIN_H,
  PORTRAIT_MAX_H,
  PORTRAIT_MENU_W,
  PORTRAIT_MENU_MIN_H,
  PORTRAIT_MENU_MAX_H,
  NEXT_QUEUE_SIZE,
  HINT_DELAY,
} from '../config.js';
import { PIECE_TYPES } from '../data/palettes.js';
import { LANGUAGES, ENABLED_LANGUAGES } from '../data/languages.js';
import { tutorialFor } from '../data/lessons.js';
import { SpriteBank, DANGER_BAR, drawGlyph7x7, drawText, drawMicroText, drawLanguageFlag } from './sprites.js';
import { VERSION } from '../version.js';

const LOGO_WORD = 'TEXTRIX';
const MENU_URL = 'https://drean64.itch.io';
const DANGER_TAPE = `DANGER${DANGER_BAR}${DANGER_BAR}${DANGER_BAR}`;

// Scarce menu-background Easter egg words (strictly <= 5 chars) that drift in
// slightly misaligned so they look like funny coincidences
const MENU_EASTER_WORDS = [
  'OOPS', 'NOPE', 'BOOP', 'BEEP', 'MEOW', 'WOOF', 'BONK', 'WHOA', 'YIKES',
  'TACO', 'PIZZA', 'BACON', 'DONUT', 'DUCK', 'NERD', 'PIXEL', 'RETRO',
  'DREAN', 'C64', 'POKE', 'PEEK', 'BYTE', 'PSST', 'SHHH', 'HELLO', 'PLAY',
  'ENTER', 'SUS', 'HAHA', 'YAWN', 'BRUH', 'OINK', 'WINK', 'NOOB', 'MAGIC',
  'GHOST', 'ALIEN', 'CHEAT', 'HACK', 'LURK', 'ZAP', 'DERP', 'HIYA',
];

/**
 * Pixel-art renderer for Title Menu, 1-Player Arcade, 2-Player Versus,
 * Pause, and Game Over screens. Uses assets/fantasy.png (8x8 cells) for all
 * screen text and 7x7 slices inside 11x11 beveled letter blocks.
 */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.ctx.imageSmoothingEnabled = false;
    this.sprites = new SpriteBank();
    this.time = 0;

    // Set by the app: free screen area in CSS px, and whether the player is using touch
    this.viewport = { w: CANVAS_1P_W, h: CANVAS_1P_H };
    this.touch = false;
    // Tappable/clickable areas of the last drawn frame, in frame px: { id, x, y, w, h, ... }
    this.hitAreas = [];
    this.menuSize = { w: CANVAS_1P_W, h: CANVAS_1P_H };

    // Animated decorative blocks for title screen (placed in non-overlapping columns initially)
    this.menuFloaters = Array.from({ length: 14 }, (_, i) => ({
      x: 8 + i * 22 + Math.floor(Math.random() * 6),
      y: ((i * 37) % (CANVAS_1P_H - TILE)),
      vy: 10 + (i % 4) * 3,
      color: PIECE_TYPES[i % PIECE_TYPES.length],
      letter: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)],
    }));

    // Scarce misaligned Easter-egg word clusters drifting across the menu background
    this.menuEasterBlocks = [];
    this.menuEasterTimer = 5 + Math.random() * 5;
    this.lastEasterWord = '';

    // Cached random full-board decoy letters shown while paused (prevents peeking/studying)
    this.pauseDecoys = new Map();
    this.menuUrlHover = false;
  }

  _getPauseDecoyGrid(key) {
    let grid = this.pauseDecoys.get(key);
    if (!grid) {
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      grid = Array.from({ length: ROWS }, () =>
        Array.from({ length: COLS }, () => ({
          letter: letters[Math.floor(Math.random() * letters.length)],
          colorId: PIECE_TYPES[Math.floor(Math.random() * PIECE_TYPES.length)],
        }))
      );
      this.pauseDecoys.set(key, grid);
    }
    return grid;
  }

  /** Upright windows get the portrait layouts (menu and 1P). */
  isPortrait() {
    return this.viewport.h > this.viewport.w;
  }

  // Portrait frames have a fixed width; the height follows the screen's shape within limits
  _portraitHeight(w, minH, maxH) {
    return Math.max(minH, Math.min(maxH, Math.floor(w * this.viewport.h / this.viewport.w)));
  }

  _addHit(id, x, y, w, h, extra = null) {
    this.hitAreas.push({ id, x, y, w, h, ...extra });
  }

  /** Topmost hit area at a frame position, or null. */
  hitAt(x, y) {
    for (let i = this.hitAreas.length - 1; i >= 0; i--) {
      const a = this.hitAreas[i];
      if (x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) return a;
    }
    return null;
  }

  _drawButton(id, label, x, y, w, h, color = '#d2dcf5') {
    this._drawPanel(x, y, w, h, '#4a70a8', '#1b2a4a');
    drawText(this.ctx, label, x + w / 2, y + Math.floor((h - 8) / 2), color, 'center', '#000000');
    this._addHit(id, x, y, w, h);
  }

  setLogicalSize(w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.ctx.imageSmoothingEnabled = false;
    }
  }

  _drawTiledBackground(w, h) {
    const tile = this.sprites.bgPatternTile;
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        this.ctx.drawImage(tile, x, y);
      }
    }
  }

  _drawPanel(x, y, w, h, borderColor = '#32416b', bgColor = '#0a0e1a') {
    const ctx = this.ctx;
    ctx.fillStyle = bgColor;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = borderColor;
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
    // Corner accent pixels
    ctx.fillStyle = '#6f87c7';
    ctx.fillRect(x, y, 2, 1);
    ctx.fillRect(x, y, 1, 2);
    ctx.fillRect(x + w - 2, y, 2, 1);
    ctx.fillRect(x + w - 1, y, 1, 2);
    ctx.fillRect(x, y + h - 1, 2, 1);
    ctx.fillRect(x, y + h - 2, 1, 2);
    ctx.fillRect(x + w - 2, y + h - 1, 2, 1);
    ctx.fillRect(x + w - 1, y + h - 2, 1, 2);
  }

  _drawPlayfield(board, bx, by, paused = false, endLines = null) {
    const ctx = this.ctx;
    const shakeX = !paused && board.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    const shakeY = !paused && board.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    const ox = bx + shakeX;
    const oy = by + shakeY;

    // Outer 2px frame around the 88x220 well (spans y = oy-2 .. oy+BOARD_H+1, flush with HUD frames)
    ctx.fillStyle = '#253154';
    ctx.fillRect(ox - 2, oy - 2, BOARD_W + 4, BOARD_H + 4);
    const frameHighlight = board.incomingCurseNotice > 0 ? '#ff55a3' : '#536aa6';
    ctx.fillStyle = frameHighlight;
    ctx.fillRect(ox - 2, oy - 2, BOARD_W + 4, 1);
    ctx.fillRect(ox - 2, oy - 2, 1, BOARD_H + 4);
    ctx.fillStyle = board.incomingCurseNotice > 0 ? frameHighlight : '#32416b';
    ctx.fillRect(ox - 2, oy + BOARD_H + 1, BOARD_W + 4, 1);
    ctx.fillRect(ox + BOARD_W + 1, oy - 2, 1, BOARD_H + 4);

    // Well interior background
    ctx.fillStyle = '#070a12';
    ctx.fillRect(ox, oy, BOARD_W, BOARD_H);

    // When paused, mask the entire playfield with random letters up to the top
    if (paused) {
      const decoy = this._getPauseDecoyGrid(board.playerIndex);
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = decoy[r][c];
          const sprite = this.sprites.getBlockSprite(cell.colorId, cell.letter);
          ctx.drawImage(sprite, ox + c * TILE, oy + r * TILE);
        }
      }
      return;
    }

    // Subtle 11x11 grid alignment dots
    ctx.fillStyle = '#141c30';
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        ctx.fillRect(ox + c * TILE + 5, oy + r * TILE + 5, 1, 1);
      }
    }

    // Clip to playfield well for danger line, blocks & smooth falling pieces
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, BOARD_W, BOARD_H);
    ctx.clip();

    // 0. Descending 1-block-tall DANGER /// caution line (hidden after Game Over wipe so text sits cleanly in center)
    if (!(board.state === 'gameover' && board.gameOverCleared)) {
      this._drawDangerLine(board, ox, oy);
    }

    // Tutorial text, behind the blocks and the falling piece
    if (board.message) {
      const { y, lines } = board.message(this.touch);
      this._drawGridLines(ox + BOARD_W / 2, lines.map((l, i) => ({ ...l, y: oy + y + i * 11 })));
    }

    const isGameOverFlash = board.state === 'gameover' && !board.gameOverCleared && board.gameOverClearSet;
    const flashPhase = (board.state === 'clearing' || isGameOverFlash) && Math.floor(this.time * 18) % 2 === 0;
    // Only the matched words' letters flash; blasted neighbors and broken rocks just burst when the clear lands
    const flashSet = isGameOverFlash
      ? board.gameOverClearSet
      : (board.pendingClear ? board.pendingClear.wordCellSet : null);

    // 1. Placed grid blocks (strict 11x11 grid, plus brief damped rattle if just locked on impact)
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board.grid[r][c];
        if (!cell) continue;
        const key = `${r},${c}`;
        let colorId = cell.colorId;
        if (flashPhase && flashSet && flashSet.has(key)) colorId = 'FLASH';
        let sx = 0;
        if (cell.landShake > 0) {
          const st = (1 - cell.landShake) * 0.16;
          sx = Math.max(-1, Math.min(1, Math.round(Math.sin(st * 115) * cell.landShake)));
        }
        const sprite = this.sprites.getBlockSprite(colorId, cell.letter, cell.stoneVariant ?? (r * 7 + c * 3));
        ctx.drawImage(sprite, ox + c * TILE + sx, oy + r * TILE);
      }
    }

    // 2. Cascading falling blocks (smooth vertical drop)
    if (board.state === 'cascading') {
      for (const fb of board.fallingBlocks) {
        const sprite = this.sprites.getBlockSprite(fb.cell.colorId, fb.cell.letter, fb.cell.stoneVariant ?? fb.col);
        ctx.drawImage(sprite, ox + fb.col * TILE, oy + Math.round(fb.y));
      }
    }

    // Word hint for a stuck player, under the falling piece
    if (board.hint && board.activePiece && board.hint.age >= HINT_DELAY) this._drawHint(board.hint, ox, oy);

    // 3. Active falling 2-block vertical piece (with 3D Z-axis flip animation into camera)
    if (board.activePiece) {
      this._drawActivePiece(board.activePiece, ox, oy);
    }

    // 4. Pixel sparks
    for (const pt of board.particles) {
      const alpha = Math.max(0, 1 - pt.age / pt.maxAge);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(ox + pt.x), Math.round(oy + pt.y), 2, 2);
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // 5. In-playfield Game Over / Victory text (shown cleanly in the middle after all dropped letters are destroyed)
    if (board.state === 'gameover' && board.gameOverCleared) {
      const cx = ox + BOARD_W / 2;
      if (endLines) {
        this._drawGridLines(cx, [
          { ...endLines[0], y: oy + 100 },
          { ...endLines[1], y: oy + 112 },
        ]);
      } else if (this.touch) {
        this._drawGridLines(cx, [
          { text: 'GAME OVER', color: '#ff5c6c', y: oy + 78 },
          { text: 'TAP', color: '#a8ff78', y: oy + 102 },
          { text: 'TO RETRY', color: '#ffffff', y: oy + 112 },
          { text: 'SWIPE UP', color: '#5ce1f6', y: oy + 130 },
          { text: 'FOR MENU', color: '#ffffff', y: oy + 140 },
        ]);
      } else {
        this._drawGridLines(cx, [
          { text: 'GAME OVER', color: '#ff5c6c', y: oy + 78 },
          { text: 'ENTER', color: '#a8ff78', y: oy + 102 },
          { text: 'TO RETRY', color: '#ffffff', y: oy + 112 },
          { text: 'ESC', color: '#5ce1f6', y: oy + 130 },
          { text: 'FOR MENU', color: '#ffffff', y: oy + 140 },
        ]);
      }
    }
  }

  // Pulsing dotted outline around the hinted word: white on its letters, yellow where the piece goes
  _drawHint(hint, ox, oy) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.7 + 0.3 * Math.sin(hint.age * 6);
    for (const { r, c, empty, letter } of hint.cells) {
      // The tutorial also shows which letter goes where
      if (letter) drawGlyph7x7(ctx, letter, ox + c * TILE + 2, oy + r * TILE + 2, '#8c8250');
      ctx.fillStyle = empty ? '#ffe066' : '#ffffff'; // yellow would vanish on a yellow block
      const x = ox + c * TILE;
      const y = oy + r * TILE;
      for (let i = 0; i < TILE; i += 2) {
        ctx.fillRect(x + i, y, 1, 1);
        ctx.fillRect(x + i, y + TILE - 1, 1, 1);
        ctx.fillRect(x, y + i, 1, 1);
        ctx.fillRect(x + TILE - 1, y + i, 1, 1);
      }
    }
    ctx.restore();
  }

  // Centers a block of lines as a whole, keeping every line on the same 8px
  // character grid (shorter lines are centered by whole characters).
  _drawGridLines(cx, lines) {
    const cols = Math.max(...lines.map((l) => l.text.length));
    const left = Math.round(cx - (cols * UI_TILE - 1) / 2);
    for (const l of lines) {
      const x = left + Math.floor((cols - l.text.length) / 2) * UI_TILE;
      drawText(this.ctx, l.text, x, l.y, l.color, 'left', '#000000');
    }
  }

  /**
   * Draws the active 2-block vertical piece. When flipping (p.flipAnim > 0),
   * rotates the two letters around the horizontal center axis in Z (front block
   * swings toward the camera and scales up/brightens; back block swings away
   * behind it and scales down/darkens).
   */
  _drawActivePiece(p, ox, oy) {
    const ctx = this.ctx;
    const cellSprite = (cell) => {
      const colorId = cell.cursed ? 'CURSED' : (cell.colorId || p.type);
      return this.sprites.getBlockSprite(colorId, cell.letter);
    };


    // Brief damped impact shake (<= 1px) when a fast-falling piece collides with the floor or stack
    let landSx = 0;
    if (p.landShake > 0) {
      const st = (1 - p.landShake) * 0.16;
      landSx = Math.max(-1, Math.min(1, Math.round(Math.sin(st * 115) * p.landShake)));
    }

    if (!p.rotAnim || p.rotAnim <= 0 || !p.rotFromOffsets || p.cells.length < 2) {
      const py = Math.round(p.y);
      for (const cell of p.cells) {
        const dx = ox + (p.x + cell.dx) * TILE + landSx;
        const dy = oy + py + cell.dy * TILE;
        ctx.drawImage(cellSprite(cell), dx, dy);
      }
      return;
    }

    // Smooth 90-deg CW quarter-circle arc interpolation keeping letter sprites crisp & upright
    const t = 1 - p.rotAnim;
    const ease = 1 - (1 - t) * (1 - t);
    const arc = Math.sin(ease * Math.PI) * 0.2;
    for (let i = 0; i < p.cells.length; i++) {
      const cell = p.cells[i];
      const from = p.rotFromOffsets[i] || cell;
      const ddx = cell.dx - from.dx;
      const ddy = cell.dy - from.dy;
      // Perpendicular outward CW bow: (+ddy, -ddx)
      const curDx = from.dx + ddx * ease + ddy * arc;
      const curDy = from.dy + ddy * ease - ddx * arc;
      const dx = Math.round(ox + (p.x + curDx) * TILE) + landSx;
      const dy = Math.round(oy + p.y + curDy * TILE);
      ctx.drawImage(cellSprite(cell), dx, dy);
    }
  }

  /**
   * Draws floating word/score/bonus popups on top of all playfields, side panels,
   * and vertical meters so nothing ever occludes them.
   */
  _drawPopups(board, ox, oy) {
    const ctx = this.ctx;
    for (const pop of board.popups) {
      const progress = pop.age / pop.maxAge;
      const alpha = progress < 0.76 ? 1 : Math.max(0, 1 - (progress - 0.76) / 0.24);
      ctx.save();
      ctx.globalAlpha = alpha;

      const mainW = pop.text.length * 8;
      const subW = pop.subtext ? pop.subtext.length * 8 : 0;
      const boxW = Math.max(mainW, subW);

      const rawPx = Math.round(ox + pop.x);
      const px = Math.max(Math.ceil(boxW / 2) + 2, Math.min(this.canvas.width - Math.ceil(boxW / 2) - 2, rawPx));
      const py = Math.max(4, Math.round(oy + pop.y));

      const drawOutlined = (text, x, y, color) => {
        drawText(ctx, text, x - 1, y, '#000000', 'center');
        drawText(ctx, text, x + 1, y, '#000000', 'center');
        drawText(ctx, text, x, y - 1, '#000000', 'center');
        drawText(ctx, text, x, y + 1, '#000000', 'center');
        drawText(ctx, text, x, y, color, 'center', '#000000');
      };

      drawOutlined(pop.text, px, py, pop.color);
      if (pop.subtext) {
        drawOutlined(pop.subtext, px, py + 9, '#ffe066');
      }
      ctx.restore();
    }
  }

  _drawDangerLine(board, ox, oy) {
    const ctx = this.ctx;
    const lineY = oy + Math.round(board.dangerVisualY);
    const isAlert = board.isDangerAlert();

    let bgColor;
    let redColor;
    if (isAlert) {
      // Smooth boomerang cycling between vibrant yellow and pure white
      const wave = 0.5 - 0.5 * Math.cos((board.dangerCycle || 0) * 5.0);
      const r = Math.round(248 + wave * (255 - 248));
      const g = Math.round(202 + wave * (255 - 202));
      const b = Math.round(16 + wave * (255 - 16));
      bgColor = `rgb(${r}, ${g}, ${b})`;
      redColor = '#d91e30';
    } else {
      bgColor = '#000000';
      redColor = '#3f0b16'; // deeper dark burgundy on black while safe
    }

    // Yellow band fill inside 1px red border (all free space between, above, and below letters)
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox + 1, lineY + 1, BOARD_W - 2, TILE - 2);
    ctx.clip();

    ctx.fillStyle = bgColor;
    ctx.fillRect(ox + 1, lineY + 1, BOARD_W - 2, TILE - 2);

    // Repeating "DANGER///" centered at rest (DANGER in middle at ox+20..66, /// bars filling both sides)
    const period = DANGER_TAPE.length * UI_TILE;
    const shift = Math.floor(board.dangerScroll || 0);
    for (let rep = -2; rep <= 1; rep++) {
      const baseX = ox + 20 + shift + rep * period;
      for (let i = 0; i < DANGER_TAPE.length; i++) {
        const ch = DANGER_TAPE[i];
        const gx = baseX + i * UI_TILE;
        if (gx + UI_TILE <= ox || gx >= ox + BOARD_W) continue;
        // Draw cell 135 thick / hazard bars cleanly aligned with DANGER letters
        drawGlyph7x7(ctx, ch, gx, lineY + 2, redColor);
      }
    }
    ctx.restore();

    // Crisp 1px red border around the 1-block-tall danger band
    ctx.fillStyle = redColor;
    ctx.fillRect(ox, lineY, BOARD_W, 1);
    ctx.fillRect(ox, lineY + TILE - 1, BOARD_W, 1);
    ctx.fillRect(ox, lineY, 1, TILE);
    ctx.fillRect(ox + BOARD_W - 1, lineY, 1, TILE);
  }

  _drawUpcomingStrip(board, x, y, w, label = null, align = 'left', opts = {}) {
    const ctx = this.ctx;
    const queue = board.nextQueue || [];
    const count = queue.length;
    const accent = label === '2UP' ? '#a8ff78' : '#5ce1f6';
    const pieceH = TILE * 2;
    const stripH = pieceH + 8; // 30px tall to fit 2-block vertical pieces cleanly

    // Draw tray frame (2P draws one shared tray for both queues)
    if (opts.panel !== false) this._drawPanel(x, y, w, stripH, '#32416b', '#080c17');

    // Place label on the far side so the next piece sits directly beside the player's playfield
    if (label) {
      if (align === 'left') {
        drawText(ctx, label, x + w - 5, y + Math.floor((stripH - 8) / 2), accent, 'right', '#000000');
      } else {
        drawText(ctx, label, x + 5, y + Math.floor((stripH - 8) / 2), accent, 'left', '#000000');
      }
    }

    const tileY = y + 4;
    const gap = opts.gap ?? 5;
    const margin = opts.margin ?? 7;
    const nextX = opts.nextX ?? (align === 'left' ? x + margin : x + w - margin - TILE);
    const slide = board.queueSlide || 0;

    const slotX = (slotIdx) => (
      align === 'left'
        ? nextX + slotIdx * (TILE + gap)
        : nextX - slotIdx * (TILE + gap)
    );

    // Draw fixed highlight launch-bay frame around slot 0 (next 2-block piece to fall)
    ctx.fillStyle = accent;
    ctx.fillRect(nextX - 2, tileY - 2, TILE + 4, pieceH + 4);
    ctx.fillStyle = '#080c17';
    ctx.fillRect(nextX - 1, tileY - 1, TILE + 2, pieceH + 2);

    // Clip sliding pieces inside the tray track so newly entering pieces glide cleanly from the edge
    const labelPad = label ? label.length * 8 + 8 : 2;
    const clipLeft = label && align === 'right' ? x + labelPad : x + 2;
    const clipRight = label && align === 'left' ? x + w - labelPad : x + w - 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipLeft, y + 1, clipRight - clipLeft, stripH - 2);
    ctx.clip();

    // Hatch the pieces come out of, at the slot just past the last queued piece
    // opts.hatchShift pushes the hatch further from the queue (1P has room to spare)
    const hatchX = slotX(NEXT_QUEUE_SIZE) - 1 + (opts.hatchShift || 0) * (align === 'left' ? 1 : -1);
    this._drawHatchBack(hatchX, tileY - 1);
    // Doors and frame go under the pieces, so a new piece slides out over the frame
    this._drawHatchFront(hatchX, tileY - 1, slide, align === 'left' ? 1 : -1, opts.sidePanel !== false, opts.panelGap ?? 1);

    for (let i = 0; i < count; i++) {
      const piece = queue[i];
      // The newest piece comes out of the hatch opening
      const fromX = i === count - 1 ? hatchX + 1 : slotX(i + 1);
      const toX = slotX(i);
      const tx = Math.round(toX + (fromX - toX) * slide);

      for (const cell of piece.cells) {
        const colorId = cell.cursed ? 'CURSED' : (cell.colorId || piece.type);
        const sprite = this.sprites.getBlockSprite(colorId, cell.letter);
        ctx.drawImage(sprite, tx + cell.dx * TILE, tileY + cell.dy * TILE);
      }
    }

    ctx.restore();
  }

  // Dark mouth of the hatch, drawn behind the queued pieces.
  _drawHatchBack(x, y) {
    const ctx = this.ctx;
    const w = TILE + 2;
    const h = TILE * 2 + 2;
    ctx.fillStyle = '#05060c';
    ctx.fillRect(x, y, w, h);
    // Faint warm glow from deep inside
    ctx.fillStyle = '#1c1030';
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.fillStyle = '#2a1540';
    ctx.fillRect(x + 4, y + 6, w - 8, h - 12);
  }

  // Metal frame, shutter doors, hazard panel and lamp, drawn over the pieces.
  // `slide` goes 1 -> 0 while a new piece comes out; `dir` is 1 when pieces move left.
  _drawHatchFront(x, y, slide, dir, sidePanel = true, panelGap = 1) {
    const ctx = this.ctx;
    const w = TILE + 2;
    const h = TILE * 2 + 2;

    // Doors: shut when idle, swing open while a piece slides out, then shut again
    const open = slide > 0 ? Math.min(1, Math.sin(Math.PI * (1 - slide)) * 1.8) : 0;
    const half = Math.ceil(h / 2);
    const doorH = Math.round(half * (1 - open));
    if (doorH > 0) {
      for (const [dy, edge] of [[0, doorH - 1], [h - doorH, h - doorH]]) {
        ctx.fillStyle = '#4a5878';
        ctx.fillRect(x, y + dy, w, doorH);
        // Horizontal ribs, mirrored on the lower door so the seam looks centered
        ctx.fillStyle = '#36425e';
        for (let i = 2; i < doorH; i += 3) ctx.fillRect(x + 1, y + (dy === 0 ? i : h - 1 - i), w - 2, 1);
        // Lit leading edge where the doors meet
        ctx.fillStyle = '#ffd000';
        ctx.fillRect(x, y + edge, w, 1);
      }
    }

    // Frame: lintel, sill and two jambs with rivets
    const fx = x - 3;
    const fw = w + 6;
    ctx.fillStyle = '#6b7a99';
    ctx.fillRect(fx, y - 2, fw, 2);
    ctx.fillRect(fx, y + h, fw, 2);
    ctx.fillRect(fx, y - 2, 3, h + 4);
    ctx.fillRect(x + w, y - 2, 3, h + 4);
    ctx.fillStyle = '#9fb0d0';
    ctx.fillRect(fx, y - 2, fw, 1);
    ctx.fillRect(fx, y - 2, 1, h + 4);
    ctx.fillStyle = '#c8d4ec';
    for (const ry of [y + 2, y + h - 3]) {
      ctx.fillRect(fx + 1, ry, 1, 1);
      ctx.fillRect(x + w + 1, ry, 1, 1);
    }

    if (!sidePanel) return;

    // Hazard-striped side panel past the hatch, with a lamp on top
    this._drawHazardPanel(dir > 0 ? x + w + 3 + panelGap : fx - 11 - panelGap, y, 11, h, dir, open > 0);
  }

  // Black-and-yellow striped panel with a status lamp on top. `y`/`h` match the hatch.
  _drawHazardPanel(px, y, pw, h, dir, open) {
    const ctx = this.ctx;
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(px, y + 8, pw, h - 6);
    ctx.fillStyle = '#ffd000';
    const stripeH = h - 6;
    for (let j = 0; j < stripeH; j++) {
      for (let sx = 0; sx < pw; sx++) {
        if (((((dir > 0 ? sx + j : sx - j) % 8) + 8) % 8) < 4) {
          ctx.fillRect(px + sx, y + 8 + j, 1, 1);
        }
      }
    }
    ctx.fillStyle = '#6b7a99';
    ctx.fillRect(px, y + 6, pw, 2);
    ctx.fillRect(px, y + h + 1, pw, 1);
    // Lamp: green while a hatch is open, slow red blink when idle
    const lit = open || Math.floor(this.time * 1.5) % 2 === 0;
    // Match the lamp's width parity to the panel's so it sits exactly centered
    const lw = pw % 2 === 0 ? 6 : 5;
    const lx = px + (pw - lw) / 2;
    ctx.fillStyle = '#2a2f40';
    ctx.fillRect(lx, y - 1, lw, 6);
    ctx.fillStyle = open ? '#a8ff78' : (lit ? '#ff5c6c' : '#5a1f28');
    ctx.fillRect(lx + 1, y, lw - 2, 4);
    if (lit) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(lx + 1, y, 1, 1);
    }
  }

  _hasMenuOverlap(x, y, exclude = null) {
    const padX = TILE + 2;
    const padY = TILE + 2;
    for (const f of this.menuFloaters) {
      if (f === exclude) continue;
      if (Math.abs(x - f.x) < padX && Math.abs(y - f.y) < padY) return true;
    }
    for (const eb of this.menuEasterBlocks) {
      if (eb === exclude) continue;
      if (Math.abs(x - eb.x) < padX && Math.abs(y - eb.y) < padY) return true;
    }
    return false;
  }

  _spawnMenuEasterWord() {
    const pool = MENU_EASTER_WORDS;
    let word = pool[Math.floor(Math.random() * pool.length)];
    if (word === this.lastEasterWord && pool.length > 1) {
      word = pool[(pool.indexOf(word) + 1) % pool.length];
    }
    this.lastEasterWord = word;

    // Occasionally spell the Easter-egg word backwards (~35% chance)
    const letters = Math.random() < 0.35 ? word.split('').reverse().join('') : word;

    const avgStep = 14;
    const totalApproxW = letters.length * avgStep;
    const maxStartX = Math.max(14, this.menuSize.w - totalApproxW - 14);
    const baseVy = 12 + Math.random() * 4;

    // Try a few horizontal start positions to avoid spawning on top of existing blocks
    let bestStartX = 14 + Math.floor(Math.random() * Math.max(1, maxStartX - 14));
    for (let attempt = 0; attempt < 15; attempt++) {
      const candX = 14 + Math.floor(Math.random() * Math.max(1, maxStartX - 14));
      let clear = true;
      for (let i = 0; i < letters.length; i++) {
        if (this._hasMenuOverlap(candX + i * avgStep, -14)) {
          clear = false;
          break;
        }
      }
      if (clear) {
        bestStartX = candX;
        break;
      }
    }

    // Slight organic horizontal, vertical, and speed jitter so it feels like a coincidence
    let cursorX = bestStartX;
    for (let i = 0; i < letters.length; i++) {
      const jitterY = (Math.random() - 0.5) * 8;
      const jitterVy = (Math.random() - 0.5) * 1.1;
      const y = -16 + jitterY;
      this.menuEasterBlocks.push({
        x: cursorX,
        y,
        vy: baseVy + jitterVy,
        color: PIECE_TYPES[Math.floor(Math.random() * PIECE_TYPES.length)],
        letter: letters[i],
      });
      cursorX += TILE + 1 + Math.floor(Math.random() * 4); // uneven 12..15px spacing
    }
  }

  renderMenu(dt, menuState) {
    this.time += dt;
    this.hitAreas = [];
    const portrait = this.isPortrait();
    const W = portrait ? PORTRAIT_MENU_W : CANVAS_1P_W;
    const H = portrait ? this._portraitHeight(W, PORTRAIT_MENU_MIN_H, PORTRAIT_MENU_MAX_H) : CANVAS_1P_H;
    if (W !== this.menuSize.w || H !== this.menuSize.h) {
      // Screen turned or resized: spread the background blocks over the new frame
      for (const b of [...this.menuFloaters, ...this.menuEasterBlocks]) {
        b.x = Math.min(W - TILE - 2, b.x * W / this.menuSize.w);
        b.y = b.y * H / this.menuSize.h;
      }
      this.menuSize = { w: W, h: H };
    }
    this.setLogicalSize(W, H);
    const ctx = this.ctx;
    this._drawTiledBackground(W, H);

    // Vertical positions; in portrait the spare height goes around the content
    const top = portrait ? Math.floor((H - PORTRAIT_MENU_MIN_H) * 0.4) : 0;
    const logoY = portrait ? top + 24 : 15;
    const boxY = portrait ? top + 72 : 56;
    const rowH = portrait ? 34 : 24;
    const pillH = portrait ? 26 : 17;

    // Scarce Easter-egg word spawner
    if (this.menuEasterBlocks.length === 0) {
      this.menuEasterTimer -= dt;
      if (this.menuEasterTimer <= 0) {
        this._spawnMenuEasterWord();
        this.menuEasterTimer = 11 + Math.random() * 8; // scarce: every ~11-19s
      }
    }

    // Advance ambient blocks & Easter-egg word blocks
    for (const f of this.menuFloaters) {
      f.y += f.vy * dt;
      if (f.y > H + 4) {
        let newX = 8 + Math.floor(Math.random() * (W - TILE - 16));
        const newY = -TILE - 2;
        for (let attempt = 0; attempt < 20; attempt++) {
          const candX = 8 + Math.floor(Math.random() * (W - TILE - 16));
          if (!this._hasMenuOverlap(candX, newY, f)) {
            newX = candX;
            break;
          }
        }
        f.x = newX;
        f.y = newY;
        f.vy = 10 + Math.floor(Math.random() * 4) * 3;
        f.letter = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)];
        f.color = PIECE_TYPES[Math.floor(Math.random() * PIECE_TYPES.length)];
      }
    }

    for (let i = this.menuEasterBlocks.length - 1; i >= 0; i--) {
      const eb = this.menuEasterBlocks[i];
      eb.y += eb.vy * dt;
      if (eb.y > H + 4) {
        this.menuEasterBlocks.splice(i, 1);
      }
    }

    // Prevent any background letter from passing through or overlapping another
    const allBg = [...this.menuFloaters, ...this.menuEasterBlocks];
    allBg.sort((a, b) => b.y - a.y); // bottom-most first so chains resolve cleanly upward
    const minSep = TILE + 1;
    for (let i = 1; i < allBg.length; i++) {
      const upper = allBg[i];
      for (let j = 0; j < i; j++) {
        const lower = allBg[j];
        if (Math.abs(upper.x - lower.x) < minSep && upper.y + minSep > lower.y) {
          upper.y = lower.y - minSep;
          if (upper.vy > lower.vy) upper.vy = lower.vy;
        }
      }
    }

    // Draw all drifting background blocks
    ctx.save();
    ctx.globalAlpha = 0.25;
    for (const b of allBg) {
      const sprite = this.sprites.getBlockSprite(b.color, b.letter);
      ctx.drawImage(sprite, Math.round(b.x), Math.round(b.y));
    }
    ctx.restore();

    // Big beveled 28x28 header block logo: T E X T R I X waving smoothly
    const tileSz = this.sprites.titleTileSize || 28;
    const tileCount = this.sprites.titleTileCount || LOGO_WORD.length;
    const tileGap = 4;
    const tileStep = tileSz + tileGap;
    const logoTotalW = tileCount * tileStep - tileGap;
    const logoStartX = Math.floor((W - logoTotalW) / 2);
    const strip = this.sprites.titleStrip;
    const stripReady = strip && strip.complete && strip.naturalWidth > 0;
    for (let i = 0; i < tileCount; i++) {
      const bob = Math.round(Math.sin(this.time * 6.2 - i * 0.75) * 3);
      const lx = logoStartX + i * tileStep;
      const ly = logoY + bob;
      // Pixel-rounded drop shadow matching the tile silhouette
      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.fillRect(lx + 4, ly + 2, tileSz - 4, tileSz);
      ctx.fillRect(lx + 2, ly + 4, tileSz, tileSz - 4);
      ctx.fillRect(lx + 3, ly + 3, tileSz - 2, tileSz - 2);
      if (stripReady) {
        ctx.drawImage(strip, i * tileSz, 0, tileSz, tileSz, lx, ly, tileSz, tileSz);
      } else {
        const fallback = this.sprites.getBlockSprite(PIECE_TYPES[i % PIECE_TYPES.length], LOGO_WORD[i]);
        ctx.drawImage(fallback, lx, ly, tileSz, tileSz);
      }
    }

    const allRows = [
      {
        index: 0,
        id: 'mode',
        current: menuState.mode,
        options: [
          { label: '1 PLAYER', value: 1 },
          { label: '2 PLAYER VS', value: 2 },
        ],
      },
      {
        index: 1,
        id: 'lang',
        current: menuState.lang,
        options: ENABLED_LANGUAGES.map((code) => ({
          label: LANGUAGES[code].shortName,
          value: code,
          flag: code,
        })),
      },
      {
        index: 2,
        id: 'music',
        current: menuState.music,
        options: [
          { label: 'MUSIC', value: true },
          { label: 'SILENCE', value: false },
        ],
      },
      {
        index: 3,
        id: 'tutorial',
        current: null, // a button, not a setting
        options: [{ label: tutorialFor(menuState.lang).menuLabel, value: 'tutorial' }],
      },
    ];

    // Two boards don't fit on an upright phone, so the players row is left out there
    const optionRows = allRows.filter((row) => row.id !== 'mode' || menuState.offer2P);

    // Menu box, one line per option row
    const boxX = portrait ? 8 : 36;
    const boxW = W - boxX * 2;
    const boxH = 16 + (optionRows.length - 1) * rowH + pillH;
    this._drawPanel(boxX, boxY, boxW, boxH, '#3b4e82', 'rgba(10, 14, 26, 0.92)');
    this._addHit('box', boxX, boxY, boxW, boxH); // taps between options do nothing

    const showCursor = !this.touch; // the arrow only makes sense with a keyboard
    const roomy = showCursor && !portrait;
    const optAreaX = boxX + (roomy ? 20 : (showCursor ? 18 : 8));
    const optAreaW = boxW - (optAreaX - boxX) - (roomy ? 16 : 8);
    const optGap = roomy ? 12 : 8;

    for (let r = 0; r < optionRows.length; r++) {
      const row = optionRows[r];
      const py = boxY + 8 + r * rowH;
      const ph = pillH;
      const textY = py + Math.floor((ph - 7) / 2);
      const focused = showCursor && menuState.cursor === row.index;

      if (focused) {
        ctx.fillStyle = 'rgba(30, 44, 82, 0.65)';
        ctx.fillRect(boxX + 4, py - 2, boxW - 8, ph + 4);
        drawText(ctx, '→', boxX + 7, textY, '#5ce1f6', 'left', '#000000');
      }

      const count = row.options.length;
      const rowGap = count > 2 ? 4 : optGap;
      const pillW = Math.floor((optAreaW - rowGap * (count - 1)) / count);

      for (let oi = 0; oi < count; oi++) {
        const opt = row.options[oi];
        const px = optAreaX + oi * (pillW + rowGap);
        const isButton = row.id === 'tutorial';
        const isSelected = row.current === opt.value || (isButton && focused);

        let fill = '#0d1222';
        let border = '#1c2642';
        let textCol = '#5f7199';

        if (isSelected && focused) {
          fill = '#24528a';
          border = '#5ce1f6';
          textCol = '#ffe066';
        } else if (isSelected) {
          fill = '#1b355c';
          border = '#4a70a8';
          textCol = '#ffffff';
        } else if (isButton) {
          border = '#32416b';
          textCol = '#a8bce8';
        } else if (focused) {
          fill = '#10172b';
          border = '#27355c';
          textCol = '#8ca0cc';
        }

        ctx.fillStyle = fill;
        ctx.fillRect(px, py, pillW, ph);
        ctx.fillStyle = border;
        ctx.fillRect(px, py, pillW, 1);
        ctx.fillRect(px, py + ph - 1, pillW, 1);
        ctx.fillRect(px, py, 1, ph);
        ctx.fillRect(px + pillW - 1, py, 1, ph);
        // Reaches halfway to the next row, so options are easy to hit with a finger
        const reach = Math.floor((rowH - ph) / 2);
        this._addHit('option', px, py - reach, pillW, ph + reach * 2, { row: row.index, value: opt.value });

        if (opt.flag) {
          const flagAlpha = isSelected ? 1 : (focused ? 0.85 : 0.62);
          // Flag (11px), 3px gap and label, centered together
          const flagX = px + Math.floor((pillW - 14 - opt.label.length * 8) / 2);
          drawLanguageFlag(ctx, opt.flag, flagX, textY, flagAlpha);
          drawText(
            ctx,
            opt.label,
            flagX + 14,
            textY,
            textCol,
            'left',
            isSelected ? '#000000' : null
          );
        } else {
          drawText(
            ctx,
            opt.label,
            px + Math.floor(pillW / 2),
            textY,
            textCol,
            'center',
            isSelected ? '#000000' : null
          );
        }
      }
    }

    // Subtle start prompt below the menu frame
    const startY = portrait ? boxY + boxH + 24 : 178;
    const blink = Math.floor(this.time * 2.4) % 2 === 0;
    const startLabel = menuState.loading ? 'LOADING DICT...' : (this.touch
      ? 'TAP TO START'
      : (menuState.cursor === 3 ? `ENTER: ${tutorialFor(menuState.lang).menuLabel}` : 'PRESS ENTER TO START'));
    drawText(
      ctx,
      startLabel,
      W / 2,
      startY,
      menuState.loading ? '#ffe066' : (blink ? '#a8ff78' : '#5f9c60'),
      'center',
      '#000000'
    );

    const footY = H - 34;

    // Touch has no key legend during play, so the gestures are explained here
    if (this.touch) {
      const lines = portrait
        ? ['DRAG SIDEWAYS: MOVE', 'TAP: TURN', 'DRAG DOWN, HOLD: DROP']
        : ['DRAG:MOVE  TAP:TURN  DOWN:DROP'];
      const roomy = startY + 58 <= footY - 6;
      const y0 = startY + (roomy ? 26 : 13);
      lines.forEach((line, i) => drawText(ctx, line, W / 2, y0 + i * (roomy ? 12 : 10), '#8fa6db', 'center', '#000000'));
    }

    // Bottom centered footer lines
    drawText(ctx, '© 2026 DREAN64', W / 2, footY, '#6f87c7', 'center', '#000000');
    const urlCol = this.menuUrlHover ? '#5ce1f6' : '#6f87c7';
    drawText(ctx, 'HTTP://DREAN64.ITCH.IO', W / 2, footY + 12, urlCol, 'center', '#000000');
    if (this.menuUrlHover) {
      ctx.fillStyle = '#5ce1f6';
      ctx.fillRect(W / 2 - 88, footY + 20, 176, 1);
    }
    this._addHit('url', W / 2 - 90, footY + 9, 180, 13, { url: MENU_URL });
    this._drawVersionStamp(W, H);
    if (menuState.ask) this._drawTutorialQuestion(W, H, menuState);
  }

  // "New here?", asked before the first game
  _drawTutorialQuestion(w, h, menuState) {
    const ctx = this.ctx;
    const text = tutorialFor(menuState.lang);
    ctx.fillStyle = 'rgba(5, 8, 15, 0.72)';
    ctx.fillRect(0, 0, w, h);
    this.hitAreas = [];
    this._addHit('box', 0, 0, w, h); // nothing under the question reacts

    const bw = 204;
    const bh = 78;
    const bx = Math.floor((w - bw) / 2);
    const by = Math.floor((h - bh) / 2);
    this._drawPanel(bx, by, bw, bh, '#5ce1f6', '#0c1222');
    drawText(ctx, text.ask, w / 2, by + 12, '#ffe066', 'center', '#000000');
    const btnW = (bw - 24) / 2;
    [['tutorial', text.askTutorial, bx + 8], ['play', text.askPlay, bx + bw - 8 - btnW]].forEach(([id, label, x]) => {
      // With a keyboard one of the two is selected, and Enter picks it
      const dim = !this.touch && menuState.ask !== id;
      this._drawButton(`ask-${id}`, label, x, by + 32, btnW, 34, dim ? '#5f7199' : '#a8ff78');
      if (!this.touch && !dim) {
        ctx.strokeStyle = '#ffe066';
        ctx.strokeRect(x + 0.5, by + 32.5, btnW - 1, 33);
      }
    });
  }

  _drawVersionStamp(w, h) {
    drawMicroText(this.ctx, VERSION, w - 3, h - 7, '#5c70a3', 'right', '#000000');
  }

  render1P(dt, board, meta) {
    this.time += dt;
    this.hitAreas = [];
    if (this.isPortrait()) {
      this._render1PPortrait(board, meta);
      return;
    }
    this.setLogicalSize(CANVAS_1P_W, CANVAS_1P_H);
    const ctx = this.ctx;
    this._drawTiledBackground(CANVAS_1P_W, CANVAS_1P_H);

    // Symmetric 1P layout (320px = 14 + 88 + 14 + 88 + 14 + 88 + 14)
    const lx = 14;
    const boardX = 116;
    const rx = 218;

    // Left HUD panel (x: 14..102, y: 8..232, flush with playfield outer border)
    this._drawPanel(lx, 8, 88, 224);
    drawText(ctx, 'TEXTRIX', lx + 44, 16, '#5ce1f6', 'center', '#000000');
    drawText(ctx, LANGUAGES[meta.lang].name, lx + 44, 28, '#ffe066', 'center', '#000000');

    ctx.fillStyle = '#253154';
    ctx.fillRect(lx + 5, 40, 78, 1);

    drawText(ctx, 'LEVEL', lx + 6, 47, '#8fa6db');
    drawText(ctx, String(board.level), lx + 82, 47, '#ffffff', 'right', '#000000');

    drawText(ctx, 'WORDS', lx + 6, 61, '#8fa6db');
    drawText(ctx, String(board.wordsCount), lx + 82, 61, '#a8ff78', 'right', '#000000');

    drawText(ctx, 'CHAIN', lx + 6, 75, '#8fa6db');
    drawText(ctx, `x${Math.max(1, board.maxChain)}`, lx + 82, 75, '#ffe066', 'right', '#000000');


    // Compact controls reminder, or buttons when playing by touch
    ctx.fillStyle = '#253154';
    ctx.fillRect(lx + 5, 159, 78, 1);
    if (this.touch) {
      this._drawGameButtons(board.state === 'gameover', meta, [[lx + 5, 164], [lx + 5, 197]], 78, 30);
    } else {
      drawText(ctx, 'MOVE:←↑↓→', lx + 6, 171, '#96a8cf');
      drawText(ctx, meta.tutorial ? `${tutorialFor(meta.lang).skip}:ESC` : 'PAUSE: P', lx + 6, 189, '#6f87c7');
      drawText(ctx, meta.musicOn ? 'MUSIC: M' : 'MUTED: M', lx + 6, 205, meta.musicOn ? '#6f87c7' : '#4a5575');
    }

    if (!meta.paused && this.pauseDecoys.size > 0) {
      this.pauseDecoys.clear();
    }

    // Center 8x20 playfield (88x220 at x=116, y=10)
    this._drawPlayfield(board, boardX, 10, meta.paused);

    // Upcoming 2-block vertical pieces strip above the right HUD frame (y: 8..38, flush with playfield top border)
    this._drawUpcomingStrip(board, rx, 8, 88, null, 'left', { margin: 4, gap: 6, hatchShift: 1, panelGap: 3 });

    // Right HUD panel starts below the 30px upcoming strip (x: 218..306, y: 43..232, flush with playfield bottom border)
    this._drawPanel(rx, 43, 88, 189);
    drawText(ctx, 'SCORE', rx + 6, 51, '#8fa6db');
    drawText(ctx, String(board.score), rx + 82, 61, '#ffe066', 'right', '#000000');

    drawText(ctx, 'BEST', rx + 6, 74, '#8fa6db');
    drawText(ctx, String(Math.max(meta.highScore, board.score)), rx + 82, 84, '#d2dcf5', 'right', '#000000');

    ctx.fillStyle = '#253154';
    ctx.fillRect(rx + 5, 96, 78, 1);

    drawText(ctx, 'WORDS LOG', rx + 44, 102, '#5ce1f6', 'center');
    const maxLog = Math.min(4, board.recentWords.length);
    for (let i = 0; i < maxLog; i++) {
      const rw = board.recentWords[i];
      const ry = 114 + i * 20;
      drawText(ctx, rw.word.slice(0, 9), rx + 6, ry, i === 0 ? '#a8ff78' : '#d2dcf5');
      drawText(ctx, `+${rw.score}`, rx + 82, ry + 9, '#ffe066', 'right');
    }

    ctx.fillStyle = '#253154';
    ctx.fillRect(rx + 5, 196, 78, 1);
    drawText(ctx, 'LONGEST', rx + 44, 202, '#8fa6db', 'center');
    drawText(ctx, (board.longestWord || '-').slice(0, 9), rx + 44, 214, '#ffd000', 'center');

    // Floating popups drawn last so nothing ever occludes them
    if (!meta.paused) {
      this._drawPopups(board, boardX, 10);
    }

    this._drawPauseOverlay(CANVAS_1P_W, CANVAS_1P_H, meta);
  }

  /**
   * Upright 1P layout: next pieces and score on top, the playfield below with the
   * stats and buttons beside it, and the latest words underneath if there's room.
   */
  _render1PPortrait(board, meta) {
    const W = PORTRAIT_W;
    const H = this._portraitHeight(W, PORTRAIT_MIN_H, PORTRAIT_MAX_H);
    this.setLogicalSize(W, H);
    const ctx = this.ctx;
    this._drawTiledBackground(W, H);

    if (!meta.paused && this.pauseDecoys.size > 0) {
      this.pauseDecoys.clear();
    }

    // Words log rows that fit under the playfield; leftover height is split above and below
    const spare = H - PORTRAIT_MIN_H;
    const logRows = Math.max(0, Math.floor((spare - 11) / 10));
    const logH = logRows > 0 ? logRows * 10 + 7 : 0;
    const top = 4 + Math.floor((spare - (logRows > 0 ? logH + 4 : 0)) / 2);

    // Next pieces and score
    this._drawUpcomingStrip(board, 4, top, 76, null, 'left', { margin: 4, gap: 6, hatchShift: 1, sidePanel: false });
    this._drawPanel(84, top, 72, 30);
    drawText(ctx, 'SCORE', 88, top + 5, '#8fa6db');
    drawText(ctx, String(board.score), 152, top + 17, '#ffe066', 'right', '#000000');

    // Playfield (outer frame x: 4..96)
    const boardX = 6;
    const boardY = top + 36;
    this._drawPlayfield(board, boardX, boardY, meta.paused);

    // Stats column (x: 100..156), as tall as the playfield frame
    const cx = 100;
    const cw = 56;
    const cy = boardY - 2;
    this._drawPanel(cx, cy, cw, BOARD_H + 4);
    const stats = [
      ['LEVEL', String(board.level), '#ffffff'],
      ['WORDS', String(board.wordsCount), '#a8ff78'],
      ['CHAIN', `x${Math.max(1, board.maxChain)}`, '#ffe066'],
      ['BEST', String(Math.max(meta.highScore, board.score)), '#d2dcf5'],
    ];
    stats.forEach(([label, value, color], i) => {
      const y = cy + 7 + i * 34;
      drawText(ctx, label, cx + 4, y, '#8fa6db');
      drawText(ctx, value, cx + cw - 4, y + 11, color, 'right', '#000000');
      ctx.fillStyle = '#253154';
      ctx.fillRect(cx + 4, y + 25, cw - 8, 1);
    });
    this._drawGameButtons(board.state === 'gameover', meta, [[cx + 4, cy + 146], [cx + 4, cy + 184]], cw - 8, 34);

    if (logRows > 0) {
      const ly = boardY + BOARD_H + 6;
      this._drawPanel(4, ly, W - 8, logH);
      board.recentWords.slice(0, logRows).forEach((rw, i) => {
        drawText(ctx, rw.word.slice(0, 9), 9, ly + 4 + i * 10, i === 0 ? '#a8ff78' : '#d2dcf5');
        drawText(ctx, `+${rw.score}`, W - 9, ly + 4 + i * 10, '#ffe066', 'right');
      });
    }

    // Floating popups drawn last so nothing ever occludes them
    if (!meta.paused) {
      this._drawPopups(board, boardX, boardY);
    }
    this._drawPauseOverlay(W, H, meta);
  }

  // Pause (menu once the round is over) and music buttons, at the two given corners
  _drawGameButtons(roundEnded, meta, [first, second], w, h) {
    if (meta.tutorial) {
      const { skip } = tutorialFor(meta.lang);
      this._drawButton('skip', this.touch ? skip : 'ESC', first[0], first[1], w, h, '#5ce1f6');
    } else if (roundEnded) this._drawButton('menu', 'MENU', first[0], first[1], w, h, '#5ce1f6');
    else this._drawButton('pause', 'PAUSE', first[0], first[1], w, h);
    this._drawButton('music', meta.musicOn ? 'MUSIC' : 'MUTED', second[0], second[1], w, h, meta.musicOn ? '#d2dcf5' : '#5f7199');
  }

  render2P(dt, boards, versus, meta) {
    this.time += dt;
    this.hitAreas = [];
    this.setLogicalSize(CANVAS_2P_W, CANVAS_2P_H);
    const ctx = this.ctx;
    this._drawTiledBackground(CANVAS_2P_W, CANVAS_2P_H);

    if (!meta.paused && this.pauseDecoys.size > 0) {
      this.pauseDecoys.clear();
    }

    // Symmetric 2P layout (388px = 12 + 88 + 10 + 168 + 10 + 88 + 12)
    const p1X = 12;
    const hudX = p1X + BOARD_W + 10;
    const hudW = 168;
    const hudCX = hudX + hudW / 2;
    const p2X = hudX + hudW + 10;

    const p1EndLines = versus.winner === null
      ? null
      : versus.winner === 0
        ? [{ text: 'VICTORY', color: '#ffe066' }, { text: '1UP WINS', color: '#a8ff78' }]
        : [{ text: 'GAME OVER', color: '#ff5c6c' }, { text: '1UP LOSE', color: '#ffffff' }];
    const p2EndLines = versus.winner === null
      ? null
      : versus.winner === 1
        ? [{ text: 'VICTORY', color: '#ffe066' }, { text: '2UP WINS', color: '#a8ff78' }]
        : [{ text: 'GAME OVER', color: '#ff5c6c' }, { text: '2UP LOSE', color: '#ffffff' }];

    // 1UP & 2UP playfields
    this._drawPlayfield(boards[0], p1X, 10, meta.paused, p1EndLines);
    this._drawPlayfield(boards[1], p2X, 10, meta.paused, p2EndLines);

    // Top title header bar above both upcoming queues (y=8..25, flush with playfield top border)
    this._drawPanel(hudX, 8, hudW, 18);
    drawText(ctx, 'TEXTRIX', hudX + 6, 13, '#5ce1f6', 'left', '#000000');
    drawText(ctx, LANGUAGES[meta.lang].name, hudX + hudW - 6, 13, '#ffe066', 'right', '#000000');

    // Both upcoming queues share one tray: each next piece sits at the outer edge,
    // beside its player's playfield, and the two hatches face each other across a
    // hazard panel in the middle.
    const trayY = 29;
    this._drawPanel(hudX, trayY, hudW, TILE * 2 + 8, '#32416b', '#080c17');
    // Same spacing as the 1P tray: pieces 6px apart, ~4px of air around each hatch
    const q = { panel: false, sidePanel: false, margin: 4, gap: 6, hatchShift: 2 };
    const nextL = hudX + q.margin;
    const nextR = hudX + hudW - q.margin - TILE;
    this._drawUpcomingStrip(boards[0], hudX, trayY, hudW, null, 'left', { ...q, nextX: nextL });
    this._drawUpcomingStrip(boards[1], hudX, trayY, hudW, null, 'right', { ...q, nextX: nextR });
    // Hatch opening starts at slot NEXT_QUEUE_SIZE - 1 + shift; its frame adds 3px a side
    const span = NEXT_QUEUE_SIZE * (TILE + q.gap) - 1 + q.hatchShift;
    const gapL = nextL + span + TILE + 2 + 3 + 4;
    const gapR = nextR - span - 2 - 3 - 4;
    const anyOpen = (boards[0].queueSlide || 0) > 0 || (boards[1].queueSlide || 0) > 0;
    this._drawHazardPanel(gapL, trayY + 3, gapR - gapL, TILE * 2 + 2, 1, anyOpen);

    // Center HUD starts below the 30px upcoming tray (y=62..231, flush with playfield bottom border)
    const hy = -33; // everything in the top half moved up by the freed queue row
    this._drawPanel(hudX, 95 + hy, hudW, 137 - hy);

    // Wins tally
    this._drawPanel(hudX + 12, 100 + hy, hudW - 24, 15, '#2d3d68', '#0e1528');
    drawText(ctx, `1UP ${versus.wins[0]} - ${versus.wins[1]} 2UP`, hudCX, 104 + hy, '#ffffff', 'center', '#000000');

    // 1UP vs 2UP Levels, Scores & Words count
    const p1WordsLabel = `${boards[0].wordsCount} ${boards[0].wordsCount === 1 ? 'WORD' : 'WORDS'}`;
    const p2WordsLabel = `${boards[1].wordsCount} ${boards[1].wordsCount === 1 ? 'WORD' : 'WORDS'}`;

    drawText(ctx, '1UP', hudX + 6, 119 + hy, '#5ce1f6');
    drawText(ctx, `LV ${boards[0].level}`, hudX + 38, 119 + hy, '#ffe066', 'left', '#000000');
    drawText(ctx, String(boards[0].score), hudX + 6, 129 + hy, '#ffffff', 'left', '#000000');
    drawText(ctx, p1WordsLabel, hudX + 6, 139 + hy, '#96a8cf');

    drawText(ctx, '2UP', hudX + hudW - 6, 119 + hy, '#a8ff78', 'right');
    drawText(ctx, `LV ${boards[1].level}`, hudX + hudW - 38, 119 + hy, '#ffe066', 'right', '#000000');
    drawText(ctx, String(boards[1].score), hudX + hudW - 6, 129 + hy, '#ffffff', 'right', '#000000');
    drawText(ctx, p2WordsLabel, hudX + hudW - 6, 139 + hy, '#96a8cf', 'right');

    ctx.fillStyle = '#253154';
    ctx.fillRect(hudX + 5, 149 + hy, hudW - 10, 1);

    // Recent words side-by-side
    drawText(ctx, '1UP WORDS', hudX + 6, 153 + hy, '#5ce1f6');
    drawText(ctx, '2UP WORDS', hudX + hudW - 6, 153 + hy, '#a8ff78', 'right');
    for (let i = 0; i < 6; i++) {
      const y = 163 + hy + i * 10;
      if (boards[0].recentWords[i]) {
        drawText(ctx, boards[0].recentWords[i].word.slice(0, 9), hudX + 6, y, i === 0 ? '#ffe066' : '#d2dcf5');
      }
      if (boards[1].recentWords[i]) {
        drawText(ctx, boards[1].recentWords[i].word.slice(0, 9), hudX + hudW - 6, y, i === 0 ? '#ffe066' : '#d2dcf5', 'right');
      }
    }

    // Controls legend footer (swaps to rematch/menu prompts when round ends)
    ctx.fillStyle = '#253154';
    ctx.fillRect(hudX + 5, 194, hudW - 10, 1);
    if (this.touch) {
      this._drawGameButtons(versus.winner !== null, meta, [[hudX + 5, 199], [hudX + hudW / 2 + 2, 199]], hudW / 2 - 7, 28);
    } else if (versus.winner !== null) {
      drawText(ctx, 'ENTER: REMATCH', hudCX, 200, '#a8ff78', 'center');
      drawText(ctx, 'ESC: MAIN MENU', hudCX, 214, '#5ce1f6', 'center');
    } else {
      drawText(ctx, '1UP: WASD', hudX + 6, 200, '#5ce1f6', 'left');
      drawText(ctx, '2UP: ←↑↓→', hudX + hudW - 6, 200, '#a8ff78', 'right');
      drawText(ctx, 'P:PAUSE  M:MUSIC', hudCX, 214, '#6f87c7', 'center');
    }

    // Floating popups drawn last so nothing ever occludes them
    if (!meta.paused) {
      this._drawPopups(boards[0], p1X, 10);
      this._drawPopups(boards[1], p2X, 10);
    }

    this._drawPauseOverlay(CANVAS_2P_W, CANVAS_2P_H, meta);
  }

  _drawPauseOverlay(w, h, meta) {
    if (!meta.confirmQuit && !meta.paused) return;
    this.hitAreas = []; // nothing under the overlay reacts
    const title = meta.confirmQuit ? 'QUIT GAME?' : 'PAUSED';
    if (this.touch) {
      this._drawOverlay(w, h, title, '', null, true);
    } else if (meta.confirmQuit) {
      this._drawOverlay(w, h, title, w < 200 ? 'ENTER: QUIT' : 'PRESS ENTER TO QUIT', null);
    } else {
      this._drawOverlay(w, h, title, 'P/SPACE: RESUME', null);
    }
  }

  _drawOverlay(w, h, title, line1, line2, buttons = false) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(5, 8, 15, 0.72)';
    ctx.fillRect(0, 0, w, h);

    const maxChars = Math.max(title.length, line1.length, line2 ? line2.length : 0);
    const bw = Math.min(w - 16, Math.max(192, maxChars * 8 + 20));
    const bh = buttons ? 74 : (line2 ? 68 : 52);
    const bx = Math.floor((w - bw) / 2);
    const by = Math.floor((h - bh) / 2);

    this._drawPanel(bx, by, bw, bh, '#5ce1f6', '#0c1222');
    drawText(ctx, title, w / 2, by + 12, '#ffe066', 'center', '#000000');
    if (buttons) {
      const btnW = Math.floor((bw - 24) / 2);
      this._drawButton('resume', 'RESUME', bx + 8, by + 30, btnW, 34, '#a8ff78');
      this._drawButton('quit', 'QUIT', bx + bw - 8 - btnW, by + 30, btnW, 34, '#ff5c6c');
      return;
    }
    drawText(ctx, line1, w / 2, by + 30, '#ffffff', 'center', '#000000');
    if (line2) {
      drawText(ctx, line2, w / 2, by + 46, '#a8ff78', 'center', '#000000');
    }
  }
}
