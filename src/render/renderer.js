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
} from '../config.js';
import { PIECE_TYPES } from '../data/tetrominos.js';
import { LANGUAGES, LANGUAGE_ORDER } from '../data/languages.js';
import { SpriteBank, DANGER_BAR, drawGlyph7x7, drawText, drawMicroText, drawLanguageFlag } from './sprites.js';
import { VERSION } from '../version.js';

const LOGO_WORD = 'TEXTRIX';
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
    this.menuUrlRect = { x: 70, y: 215, w: 180, h: 13, url: 'https://drean64.itch.io' };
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
    const frameHighlight = board.slowTimeTimer > 0
      ? '#5ce1f6'
      : board.incomingCurseNotice > 0
        ? '#ff55a3'
        : '#536aa6';
    ctx.fillStyle = frameHighlight;
    ctx.fillRect(ox - 2, oy - 2, BOARD_W + 4, 1);
    ctx.fillRect(ox - 2, oy - 2, 1, BOARD_H + 4);
    ctx.fillStyle = board.slowTimeTimer > 0 || board.incomingCurseNotice > 0 ? frameHighlight : '#32416b';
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

    const isGameOverFlash = board.state === 'gameover' && !board.gameOverCleared && board.gameOverClearSet;
    const flashPhase = (board.state === 'clearing' || isGameOverFlash) && Math.floor(this.time * 18) % 2 === 0;
    const clearSet = isGameOverFlash
      ? board.gameOverClearSet
      : (board.pendingClear ? board.pendingClear.clearSet : null);
    const blastSet = isGameOverFlash ? null : (board.pendingClear ? board.pendingClear.blastSet : null);

    // 1. Placed grid blocks (strict 11x11 grid, plus brief damped rattle if just locked on impact)
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board.grid[r][c];
        if (!cell) continue;
        const key = `${r},${c}`;
        let colorId = cell.colorId;
        if (clearSet && clearSet.has(key) && flashPhase) {
          colorId = blastSet && blastSet.has(key) ? 'L' : 'FLASH';
        }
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
        drawText(ctx, endLines[0].text, cx, oy + 100, endLines[0].color, 'center', '#000000');
        drawText(ctx, endLines[1].text, cx, oy + 112, endLines[1].color, 'center', '#000000');
      } else {
        drawText(ctx, 'GAME OVER', cx, oy + 78, '#ff5c6c', 'center', '#000000');
        drawText(ctx, 'ENTER', cx, oy + 102, '#a8ff78', 'center', '#000000');
        drawText(ctx, 'TO RETRY', cx, oy + 112, '#ffffff', 'center', '#000000');
        drawText(ctx, 'ESC', cx, oy + 130, '#5ce1f6', 'center', '#000000');
        drawText(ctx, 'FOR MENU', cx, oy + 140, '#ffffff', 'center', '#000000');
      }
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

    const drawMorphGlow = (cell, dx, dy, size) => {
      if (!cell.wildcard || !p.wildcardMorph || p.wildcardMorph <= 0) return;
      const m = p.wildcardMorph;
      // Bright white-gold transformation flash fading out cleanly
      ctx.fillStyle = `rgba(255, 248, 190, ${(m * 0.65).toFixed(2)})`;
      ctx.fillRect(dx, dy, size, size);
      // Expanding golden prize rim around the transformed * cell
      ctx.strokeStyle = `rgba(255, 224, 64, ${m.toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(dx - 0.5, dy - 0.5, size + 1, size + 1);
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
        drawMorphGlow(cell, dx, dy, TILE);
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
      drawMorphGlow(cell, dx, dy, TILE);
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

  _drawUpcomingStrip(board, x, y, w, label = null, align = 'left') {
    const ctx = this.ctx;
    const queue = board.nextQueue || [];
    const count = queue.length;
    const accent = label === '2UP' ? '#a8ff78' : '#5ce1f6';
    const pieceH = TILE * 2;
    const stripH = pieceH + 8; // 30px tall to fit 2-block vertical pieces cleanly

    // Draw tray frame
    this._drawPanel(x, y, w, stripH, '#32416b', '#080c17');

    // Place label on the far side so the next piece sits directly beside the player's playfield
    if (label) {
      if (align === 'left') {
        drawText(ctx, label, x + w - 5, y + Math.floor((stripH - 8) / 2), accent, 'right', '#000000');
      } else {
        drawText(ctx, label, x + 5, y + Math.floor((stripH - 8) / 2), accent, 'left', '#000000');
      }
    }

    const tileY = y + 4;
    const gap = 5;
    const margin = 7;
    const nextX = align === 'left' ? x + margin : x + w - margin - TILE;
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

    for (let i = 0; i < count; i++) {
      const piece = queue[i];
      const fromX = slotX(i + 1);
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
    const maxStartX = Math.max(14, CANVAS_1P_W - totalApproxW - 14);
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
    this.setLogicalSize(CANVAS_1P_W, CANVAS_1P_H);
    const ctx = this.ctx;
    this._drawTiledBackground(CANVAS_1P_W, CANVAS_1P_H);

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
      if (f.y > CANVAS_1P_H + 4) {
        let newX = 8 + Math.floor(Math.random() * (CANVAS_1P_W - TILE - 16));
        const newY = -TILE - 2;
        for (let attempt = 0; attempt < 20; attempt++) {
          const candX = 8 + Math.floor(Math.random() * (CANVAS_1P_W - TILE - 16));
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
      if (eb.y > CANVAS_1P_H + 4) {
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
    const logoStartX = Math.floor((CANVAS_1P_W - logoTotalW) / 2);
    const strip = this.sprites.titleStrip;
    const stripReady = strip && strip.complete && strip.naturalWidth > 0;
    for (let i = 0; i < tileCount; i++) {
      const bob = Math.round(Math.sin(this.time * 6.2 - i * 0.75) * 3);
      const lx = logoStartX + i * tileStep;
      const ly = 15 + bob;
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

    // Menu box: 3 option lines + centered TUTORIAL button (x=36..284, y=56..161)
    this._drawPanel(36, 56, 248, 105, '#3b4e82', 'rgba(10, 14, 26, 0.92)');

    const optionRows = [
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
        options: LANGUAGE_ORDER.map((code) => ({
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
    ];

    const optAreaX = 56;
    const optAreaW = 212;
    const optGap = 12;

    for (let r = 0; r < optionRows.length; r++) {
      const row = optionRows[r];
      const py = 64 + r * 24;
      const ph = 17;
      const focused = menuState.cursor === r;

      if (focused) {
        ctx.fillStyle = 'rgba(30, 44, 82, 0.65)';
        ctx.fillRect(40, py - 2, 240, ph + 4);
        drawText(ctx, '→', 43, py + 5, '#5ce1f6', 'left', '#000000');
      }

      const count = row.options.length;
      const rowGap = count > 2 ? 4 : optGap;
      const pillW = Math.floor((optAreaW - rowGap * (count - 1)) / count);

      for (let oi = 0; oi < count; oi++) {
        const opt = row.options[oi];
        const px = optAreaX + oi * (pillW + rowGap);
        const isSelected = row.current === opt.value;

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

        if (opt.flag) {
          const flagAlpha = isSelected ? 1 : (focused ? 0.85 : 0.62);
          drawLanguageFlag(ctx, opt.flag, px + 7, py + 5, flagAlpha);
          drawText(
            ctx,
            opt.label,
            px + 21,
            py + 5,
            textCol,
            'left',
            isSelected ? '#000000' : null
          );
        } else {
          drawText(
            ctx,
            opt.label,
            px + Math.floor(pillW / 2),
            py + 5,
            textCol,
            'center',
            isSelected ? '#000000' : null
          );
        }
      }
    }

    // Row 4 inside the same frame: centered TUTORIAL button (focusable via cursor === 3)
    const tutFocused = menuState.cursor === 3;
    const tutY = 64 + 3 * 24; // 136
    const tutH = 17;
    const tutW = 112;
    const tutX = Math.floor((CANVAS_1P_W - tutW) / 2);
    if (tutFocused) {
      ctx.fillStyle = 'rgba(30, 44, 82, 0.65)';
      ctx.fillRect(40, tutY - 2, 240, tutH + 4);
      drawText(ctx, '→', 43, tutY + 5, '#5ce1f6', 'left', '#000000');
    }
    ctx.fillStyle = tutFocused ? '#24528a' : '#1b355c';
    ctx.fillRect(tutX, tutY, tutW, tutH);
    ctx.fillStyle = tutFocused ? '#5ce1f6' : '#4a70a8';
    ctx.fillRect(tutX, tutY, tutW, 1);
    ctx.fillRect(tutX, tutY + tutH - 1, tutW, 1);
    ctx.fillRect(tutX, tutY, 1, tutH);
    ctx.fillRect(tutX + tutW - 1, tutY, 1, tutH);
    drawText(
      ctx,
      'TUTORIAL',
      CANVAS_1P_W / 2,
      tutY + 5,
      tutFocused ? '#ffe066' : '#ffffff',
      'center',
      '#000000'
    );

    // Subtle start prompt below the menu frame
    const blink = Math.floor(this.time * 2.4) % 2 === 0;
    const startLabel = menuState.loading ? 'LOADING DICT...' : 'PRESS ENTER TO START';
    drawText(
      ctx,
      startLabel,
      CANVAS_1P_W / 2,
      178,
      menuState.loading ? '#ffe066' : (blink ? '#a8ff78' : '#5f9c60'),
      'center',
      '#000000'
    );

    // Bottom centered footer lines
    drawText(ctx, '© 2026 DREAN64', CANVAS_1P_W / 2, 206, '#6f87c7', 'center', '#000000');
    const urlCol = this.menuUrlHover ? '#5ce1f6' : '#6f87c7';
    drawText(ctx, 'HTTP://DREAN64.ITCH.IO', CANVAS_1P_W / 2, 218, urlCol, 'center', '#000000');
    if (this.menuUrlHover) {
      ctx.fillStyle = '#5ce1f6';
      ctx.fillRect(72, 226, 176, 1);
    }
    this._drawVersionStamp(CANVAS_1P_W, CANVAS_1P_H);
  }

  _drawVersionStamp(w, h) {
    drawMicroText(this.ctx, VERSION, w - 3, h - 7, '#5c70a3', 'right', '#000000');
  }

  render1P(dt, board, meta) {
    this.time += dt;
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

    // 5-piece Bonus Quest card (y: 91..139)
    this._drawQuestCard1P(board.activeQuest, lx + 3, 91, 82, 48);

    // Slow-time bar when active
    if (board.slowTimeTimer > 0) {
      drawText(ctx, 'SLOW', lx + 6, 145, '#5ce1f6');
      const ratio = Math.min(1, board.slowTimeTimer / 6.0);
      ctx.fillStyle = '#192642';
      ctx.fillRect(lx + 40, 147, 42, 4);
      ctx.fillStyle = '#5ce1f6';
      ctx.fillRect(lx + 40, 147, Math.round(42 * ratio), 4);
    }

    // Compact controls reminder
    ctx.fillStyle = '#253154';
    ctx.fillRect(lx + 5, 159, 78, 1);
    drawText(ctx, 'MOVE:←↑↓→', lx + 6, 171, '#96a8cf');
    drawText(ctx, 'PAUSE: P', lx + 6, 189, '#6f87c7');
    drawText(ctx, meta.musicOn ? 'MUSIC: M' : 'MUTED: M', lx + 6, 205, meta.musicOn ? '#6f87c7' : '#4a5575');

    if (!meta.paused && this.pauseDecoys.size > 0) {
      this.pauseDecoys.clear();
    }

    // Center 8x20 playfield (88x220 at x=116, y=10)
    this._drawPlayfield(board, boardX, 10, meta.paused);

    // Upcoming 2-block vertical pieces strip above the right HUD frame (y: 8..38, flush with playfield top border)
    this._drawUpcomingStrip(board, rx, 8, 88);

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

    if (meta.confirmQuit) {
      this._drawOverlay(CANVAS_1P_W, CANVAS_1P_H, 'QUIT GAME?', 'PRESS ENTER TO QUIT', null);
    } else if (meta.paused) {
      this._drawOverlay(CANVAS_1P_W, CANVAS_1P_H, 'PAUSED', 'P/SPACE: RESUME', null);
    }
  }

  render2P(dt, boards, versus, meta) {
    this.time += dt;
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

    // Upcoming 2-block vertical piece strips below the title bar
    this._drawUpcomingStrip(boards[0], hudX, 29, hudW, '1UP', 'left');
    this._drawUpcomingStrip(boards[1], hudX, 62, hudW, '2UP', 'right');

    // Center HUD starts below the two 30px upcoming strips (y=95..231, flush with playfield bottom border)
    this._drawPanel(hudX, 95, hudW, 137);

    // Wins tally
    this._drawPanel(hudX + 12, 100, hudW - 24, 15, '#2d3d68', '#0e1528');
    drawText(ctx, `1UP ${versus.wins[0]} - ${versus.wins[1]} 2UP`, hudCX, 104, '#ffffff', 'center', '#000000');

    // 1UP vs 2UP Levels, Scores & Words count
    const p1WordsLabel = `${boards[0].wordsCount} ${boards[0].wordsCount === 1 ? 'WORD' : 'WORDS'}`;
    const p2WordsLabel = `${boards[1].wordsCount} ${boards[1].wordsCount === 1 ? 'WORD' : 'WORDS'}`;

    drawText(ctx, '1UP', hudX + 6, 119, '#5ce1f6');
    drawText(ctx, `LV ${boards[0].level}`, hudX + 38, 119, '#ffe066', 'left', '#000000');
    drawText(ctx, String(boards[0].score), hudX + 6, 129, '#ffffff', 'left', '#000000');
    drawText(ctx, p1WordsLabel, hudX + 6, 139, '#96a8cf');

    drawText(ctx, '2UP', hudX + hudW - 6, 119, '#a8ff78', 'right');
    drawText(ctx, `LV ${boards[1].level}`, hudX + hudW - 38, 119, '#ffe066', 'right', '#000000');
    drawText(ctx, String(boards[1].score), hudX + hudW - 6, 129, '#ffffff', 'right', '#000000');
    drawText(ctx, p2WordsLabel, hudX + hudW - 6, 139, '#96a8cf', 'right');

    ctx.fillStyle = '#253154';
    ctx.fillRect(hudX + 5, 149, hudW - 10, 1);

    // Shared 2P Race Quest banner when active, above recent words
    if (versus.sharedQuest) {
      this._drawQuestStrip2P(versus.sharedQuest, hudX + 4, 152, hudW - 8, 15);
      drawText(ctx, '1UP WORDS', hudX + 6, 170, '#5ce1f6');
      drawText(ctx, '2UP WORDS', hudX + hudW - 6, 170, '#a8ff78', 'right');
      for (let i = 0; i < 2; i++) {
        const y = 179 + i * 7;
        if (boards[0].recentWords[i]) {
          drawText(ctx, boards[0].recentWords[i].word.slice(0, 9), hudX + 6, y, i === 0 ? '#ffe066' : '#d2dcf5');
        }
        if (boards[1].recentWords[i]) {
          drawText(ctx, boards[1].recentWords[i].word.slice(0, 9), hudX + hudW - 6, y, i === 0 ? '#ffe066' : '#d2dcf5', 'right');
        }
      }
    } else {
      // Recent words side-by-side
      drawText(ctx, '1UP WORDS', hudX + 6, 153, '#5ce1f6');
      drawText(ctx, '2UP WORDS', hudX + hudW - 6, 153, '#a8ff78', 'right');
      for (let i = 0; i < 3; i++) {
        const y = 163 + i * 10;
        if (boards[0].recentWords[i]) {
          drawText(ctx, boards[0].recentWords[i].word.slice(0, 9), hudX + 6, y, i === 0 ? '#ffe066' : '#d2dcf5');
        }
        if (boards[1].recentWords[i]) {
          drawText(ctx, boards[1].recentWords[i].word.slice(0, 9), hudX + hudW - 6, y, i === 0 ? '#ffe066' : '#d2dcf5', 'right');
        }
      }
    }

    // Controls legend footer (swaps to rematch/menu prompts when round ends)
    ctx.fillStyle = '#253154';
    ctx.fillRect(hudX + 5, 194, hudW - 10, 1);
    if (versus.winner !== null) {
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

    if (meta.confirmQuit) {
      this._drawOverlay(CANVAS_2P_W, CANVAS_2P_H, 'QUIT GAME?', 'PRESS ENTER TO QUIT', null);
    } else if (meta.paused) {
      this._drawOverlay(CANVAS_2P_W, CANVAS_2P_H, 'PAUSED', 'P/SPACE: RESUME', null);
    }
  }

  _drawQuestCard1P(quest, x, y, w, h) {
    const ctx = this.ctx;
    if (!quest) {
      ctx.fillStyle = '#0d1324';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#1f2b4a';
      ctx.fillRect(x, y, w, 1);
      ctx.fillRect(x, y + h - 1, w, 1);
      ctx.fillRect(x, y, 1, h);
      ctx.fillRect(x + w - 1, y, 1, h);
      drawText(ctx, 'QUEST', x + Math.floor(w / 2), y + 13, '#3b4d78', 'center');
      drawText(ctx, '---', x + Math.floor(w / 2), y + 27, '#2a3759', 'center');
      return;
    }

    const introFlash = quest.age < 0.45 && Math.floor(quest.age * 16) % 2 === 0;
    const urgent = quest.piecesLeft <= 1;
    const pulse = Math.floor(this.time * 4) % 2 === 0;
    const borderCol = introFlash
      ? '#ffffff'
      : urgent
        ? (pulse ? '#ff5c6c' : '#a82638')
        : (pulse ? '#ffe066' : '#b8942e');

    ctx.fillStyle = introFlash ? '#273866' : '#111b36';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = borderCol;
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);

    const cx = x + Math.floor(w / 2);
    drawText(ctx, `QUEST x${quest.bonusMult}`, cx, y + 6, '#ffe066', 'center', '#000000');
    drawText(ctx, quest.label, cx, y + 19, '#5ce1f6', 'center', '#000000');

    // 5-piece countdown pips
    const total = quest.totalPieces || 5;
    const pipW = 10;
    const pipH = 6;
    const pipGap = 3;
    const rowW = total * pipW + (total - 1) * pipGap;
    const px0 = x + Math.floor((w - rowW) / 2);
    const py = y + 34;
    for (let i = 0; i < total; i++) {
      const filled = i < quest.piecesLeft;
      const px = px0 + i * (pipW + pipGap);
      ctx.fillStyle = filled ? (urgent ? '#ff5c6c' : '#ffd000') : '#1c2642';
      ctx.fillRect(px, py, pipW, pipH);
      if (filled) {
        ctx.fillStyle = urgent ? '#ff9aa4' : '#fff2a6';
        ctx.fillRect(px, py, pipW - 1, 1);
        ctx.fillRect(px, py, 1, pipH - 1);
      }
    }
  }

  _drawQuestStrip2P(quest, x, y, w, h) {
    const ctx = this.ctx;
    const introFlash = quest.age < 0.45 && Math.floor(quest.age * 16) % 2 === 0;
    const urgent = quest.piecesLeft <= 1;
    const pulse = Math.floor(this.time * 4) % 2 === 0;
    const borderCol = introFlash
      ? '#ffffff'
      : urgent
        ? (pulse ? '#ff5c6c' : '#a82638')
        : (pulse ? '#ffe066' : '#b8942e');

    ctx.fillStyle = introFlash ? '#273866' : '#111b36';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = borderCol;
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);

    drawText(ctx, `${quest.label} x${quest.bonusMult}`, x + 4, y + 4, '#ffe066', 'left', '#000000');

    // 5 compact pips on right side
    const total = quest.totalPieces || 5;
    const pipW = 5;
    const pipH = 5;
    const pipGap = 2;
    const rowW = total * pipW + (total - 1) * pipGap;
    const px0 = x + w - 4 - rowW;
    const py = y + 5;
    for (let i = 0; i < total; i++) {
      const filled = i < quest.piecesLeft;
      const px = px0 + i * (pipW + pipGap);
      ctx.fillStyle = filled ? (urgent ? '#ff5c6c' : '#ffd000') : '#1c2642';
      ctx.fillRect(px, py, pipW, pipH);
    }
  }

  _drawOverlay(w, h, title, line1, line2) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(5, 8, 15, 0.72)';
    ctx.fillRect(0, 0, w, h);

    const maxChars = Math.max(title.length, line1.length, line2 ? line2.length : 0);
    const bw = Math.min(w - 16, Math.max(192, maxChars * 8 + 20));
    const bh = line2 ? 68 : 52;
    const bx = Math.floor((w - bw) / 2);
    const by = Math.floor((h - bh) / 2);

    this._drawPanel(bx, by, bw, bh, '#5ce1f6', '#0c1222');
    drawText(ctx, title, w / 2, by + 12, '#ffe066', 'center', '#000000');
    drawText(ctx, line1, w / 2, by + 30, '#ffffff', 'center', '#000000');
    if (line2) {
      drawText(ctx, line2, w / 2, by + 46, '#a8ff78', 'center', '#000000');
    }
  }

  /**
   * Renders the 11-step spotlight tutorial: live staged 1P screen, dimmed backdrop
   * with bright spotlight cutouts, and a retro comic speech balloon with directional pointer.
   */
  renderTutorial(dt, tutorial, meta) {
    this.render1P(dt, tutorial.board, meta);
    const ctx = this.ctx;
    const step = tutorial.currentStep;

    // 1. Dim everything outside the spotlight rect(s) using even-odd fill
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CANVAS_1P_W, CANVAS_1P_H);
    for (const sp of step.spotlights) {
      ctx.rect(sp.x, sp.y, sp.w, sp.h);
    }
    ctx.fillStyle = 'rgba(4, 7, 15, 0.78)';
    ctx.fill('evenodd');
    ctx.restore();

    // 2. Crisp pulsing arcade highlight border around each spotlight area
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.2);
    const rimColor = pulse > 0.5 ? '#ffe066' : '#5ce1f6';
    for (const sp of step.spotlights) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1;
      ctx.strokeRect(sp.x - 1.5, sp.y - 1.5, sp.w + 3, sp.h + 3);
      ctx.strokeStyle = rimColor;
      ctx.strokeRect(sp.x - 0.5, sp.y - 0.5, sp.w + 1, sp.h + 1);
    }

    // 3. Comic speech balloon with directional pointer tail
    this._drawComicBalloon(step, tutorial.stepIndex, tutorial.totalSteps);
  }

  _drawComicBalloon(step, stepIndex, totalSteps) {
    const ctx = this.ctx;
    const b = step.balloon;
    const bx = b.x;
    const by = b.y;
    const bw = b.w;
    const bodyH = step.lines.length * 10;
    const bh = 7 + 10 + 6 + bodyH + 10 + 8 + 6; // header + divider + body + divider + footer

    // Compute comic pointer triangle vertices anchored to the balloon's inner edge
    // plus an inward join collar so the white areas merge with zero seam line.
    const tailHalf = 6;
    let p1x;
    let p1y;
    let p2x;
    let p2y;
    let j1x;
    let j1y;
    let j2x;
    let j2y;
    let tipX = b.tx;
    let tipY = b.ty;

    if (b.dir === 'up') {
      const baseCx = Math.max(bx + 14, Math.min(bx + bw - 14, tipX));
      p1x = baseCx - tailHalf;
      p1y = by + 2;
      p2x = baseCx + tailHalf;
      p2y = by + 2;
      j1x = p1x;
      j1y = by + 4;
      j2x = p2x;
      j2y = by + 4;
      tipY = Math.min(by - 8, tipY + 2);
    } else if (b.dir === 'down') {
      const baseCx = Math.max(bx + 14, Math.min(bx + bw - 14, tipX));
      p1x = baseCx - tailHalf;
      p1y = by + bh - 2;
      p2x = baseCx + tailHalf;
      p2y = by + bh - 2;
      j1x = p1x;
      j1y = by + bh - 4;
      j2x = p2x;
      j2y = by + bh - 4;
      tipY = Math.max(by + bh + 8, tipY - 2);
    } else if (b.dir === 'right') {
      const baseCy = Math.max(by + 14, Math.min(by + bh - 14, tipY));
      p1x = bx + bw - 2;
      p1y = baseCy - tailHalf;
      p2x = bx + bw - 2;
      p2y = baseCy + tailHalf;
      j1x = bx + bw - 4;
      j1y = p1y;
      j2x = bx + bw - 4;
      j2y = p2y;
      tipX = Math.max(bx + bw + 8, tipX - 2);
    } else {
      const baseCy = Math.max(by + 14, Math.min(by + bh - 14, tipY));
      p1x = bx + 2;
      p1y = baseCy - tailHalf;
      p2x = bx + 2;
      p2y = baseCy + tailHalf;
      j1x = bx + 4;
      j1y = p1y;
      j2x = bx + 4;
      j2y = p2y;
      tipX = Math.min(bx - 8, tipX + 2);
    }

    // Soft pixel drop shadow behind balloon & tail
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.fillRect(bx + 3, by + 5, bw, bh - 4);
    ctx.fillRect(bx + 5, by + 3, bw - 4, bh);
    ctx.beginPath();
    ctx.moveTo(p1x + 3, p1y + 3);
    ctx.lineTo(tipX + 3, tipY + 3);
    ctx.lineTo(p2x + 3, p2y + 3);
    ctx.closePath();
    ctx.fill();

    // Outer 2px comic ink silhouette (stepped pixel-rounded corners)
    ctx.fillStyle = '#0b1020';
    ctx.fillRect(bx + 2, by, bw - 4, bh);
    ctx.fillRect(bx, by + 2, bw, bh - 4);
    ctx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);

    // Tail outer ink outline (open V-shape only — never stroke across the base!)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(p2x, p2y);
    ctx.lineWidth = 4;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = '#0b1020';
    ctx.stroke();
    ctx.restore();

    // Inner bright comic fill (#f6f8ff) with subtle blue-grey bottom shade
    ctx.fillStyle = '#f6f8ff';
    ctx.fillRect(bx + 3, by + 2, bw - 6, bh - 4);
    ctx.fillRect(bx + 2, by + 3, bw - 4, bh - 6);
    ctx.fillStyle = '#dce4f5';
    ctx.fillRect(bx + 3, by + bh - 4, bw - 6, 2);

    // Fill tail seamlessly into the balloon's white interior (no dividing line)
    ctx.fillStyle = '#f6f8ff';
    ctx.beginPath();
    ctx.moveTo(j1x, j1y);
    ctx.lineTo(p1x, p1y);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(p2x, p2y);
    ctx.lineTo(j2x, j2y);
    ctx.closePath();
    ctx.fill();

    // Header: step title (left) + step counter (right)
    const counter = `${stepIndex + 1}/${totalSteps}`;
    drawText(ctx, step.title, bx + 8, by + 7, '#1a3c9e', 'left');
    drawText(ctx, counter, bx + bw - 8, by + 7, '#c82848', 'right');

    // Top divider
    ctx.fillStyle = '#bcc8e4';
    ctx.fillRect(bx + 7, by + 18, bw - 14, 1);

    // Body lines in crisp dark comic ink
    for (let i = 0; i < step.lines.length; i++) {
      drawText(ctx, step.lines[i], bx + 8, by + 23 + i * 10, '#10182b', 'left');
    }

    // Bottom divider & navigation controls footer
    const footDivY = by + 23 + bodyH + 4;
    ctx.fillStyle = '#bcc8e4';
    ctx.fillRect(bx + 7, footDivY, bw - 14, 1);

    const isFirst = stepIndex === 0;
    const isLast = stepIndex === totalSteps - 1;
    const navText = isFirst
      ? '→:NEXT      ESC:MENU'
      : isLast
        ? '←:PREV  →:DONE  ESC'
        : '←:PREV  →:NEXT  ESC';
    drawText(ctx, navText, bx + Math.floor(bw / 2), footDivY + 5, '#42527a', 'center');
  }
}
