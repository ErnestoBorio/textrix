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
  MAX_SWAPS,
} from '../config.js';
import { PIECE_TYPES } from '../data/tetrominos.js';
import { LANGUAGES, LANGUAGE_ORDER } from '../data/languages.js';
import { SpriteBank, DANGER_BAR, drawGlyph7x7, drawText } from './sprites.js';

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

    // Interactive menu hitboxes (logical canvas pixels) for click/tap support
    this.menuHitboxes = [];

    // Cached random full-board decoy letters shown while paused (prevents peeking/studying)
    this.pauseDecoys = new Map();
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

  _drawPlayfield(board, bx, by, paused = false) {
    const ctx = this.ctx;
    const shakeX = !paused && board.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    const shakeY = !paused && board.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    const ox = bx + shakeX;
    const oy = by + shakeY;

    // Outer frame around the 110x220 well
    ctx.fillStyle = '#253154';
    ctx.fillRect(ox - 2, oy - 2, BOARD_W + 4, BOARD_H + 4);
    ctx.fillStyle = board.slowTimeTimer > 0 ? '#5ce1f6' : board.incomingCurseNotice > 0 ? '#ff55a3' : '#536aa6';
    ctx.fillRect(ox - 2, oy - 2, BOARD_W + 4, 1);
    ctx.fillRect(ox - 2, oy - 2, 1, BOARD_H + 4);
    ctx.fillStyle = '#151c33';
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

    // 0. Middle 1-block-tall DANGER >>> caution line (dimmed when safe, scrolling + yellow<->white boomerang on alert)
    this._drawDangerLine(board, ox, oy);

    const flashPhase = board.state === 'clearing' && Math.floor(this.time * 18) % 2 === 0;
    const clearSet = board.pendingClear ? board.pendingClear.clearSet : null;
    const blastSet = board.pendingClear ? board.pendingClear.blastSet : null;

    // 1. Placed grid blocks (strict 11x11 grid)
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board.grid[r][c];
        if (!cell) continue;
        const key = `${r},${c}`;
        let colorId = cell.colorId;
        if (clearSet && clearSet.has(key) && flashPhase) {
          colorId = blastSet && blastSet.has(key) ? 'L' : 'FLASH';
        }
        const sprite = this.sprites.getBlockSprite(colorId, cell.letter, cell.stoneVariant ?? (r * 7 + c * 3));
        ctx.drawImage(sprite, ox + c * TILE, oy + r * TILE);
      }
    }

    // 2. Cascading falling blocks (smooth vertical drop)
    if (board.state === 'cascading') {
      for (const fb of board.fallingBlocks) {
        const sprite = this.sprites.getBlockSprite(fb.cell.colorId, fb.cell.letter, fb.cell.stoneVariant ?? fb.col);
        ctx.drawImage(sprite, ox + fb.col * TILE, oy + Math.round(fb.y));
      }
    }

    // 2.5. Vertical top-2 swap brackets in the active piece's column (hidden when swaps === 0)
    if (board.state === 'playing' && board.activePiece && board.swaps > 0) {
      const col = board.activePiece.x;
      const canSwapHere = board.canSwapColumn(col);
      const isInvalidFlash = board.invalidSwapTimer > 0 && board.invalidSwapCol === col;

      let topR = ROWS;
      for (let r = 0; r < ROWS; r++) {
        if (board.grid[r][col] !== null) {
          topR = r;
          break;
        }
      }
      // Height >= 2: top 2 tiles; height 1: 1 in air + 1 on tile; height 0: both at bottom (ROWS-2, ROWS-1)
      const bracketTopR = Math.min(ROWS - 2, topR);

      const bx = ox + col * TILE;
      const by = oy + bracketTopR * TILE;
      const bw = TILE;
      const bh = TILE * 2;
      // Smooth continuous grayscale bounce between medium grey (#7c7c7c) and white (#ffffff)
      const wave = 0.5 + 0.5 * Math.sin(this.time * 4.2);
      const shade = Math.round(124 + wave * (255 - 124));
      const validColor = `rgb(${shade}, ${shade}, ${shade})`;
      const colColor = !canSwapHere
        ? (isInvalidFlash ? '#ff8a96' : '#e03e52')
        : validColor;

      // Symmetrical 3x3 corner brackets + sideways T shapes (each of the 3 legs is 2px from center)
      ctx.fillStyle = colColor;
      // Top-left corner (2px legs)
      ctx.fillRect(bx, by, 3, 1);
      ctx.fillRect(bx, by, 1, 3);
      // Top-right corner (2px legs)
      ctx.fillRect(bx + bw - 3, by, 3, 1);
      ctx.fillRect(bx + bw - 1, by, 1, 3);
      // Bottom-left corner (2px legs)
      ctx.fillRect(bx, by + bh - 1, 3, 1);
      ctx.fillRect(bx, by + bh - 3, 1, 3);
      // Bottom-right corner (2px legs)
      ctx.fillRect(bx + bw - 3, by + bh - 1, 3, 1);
      ctx.fillRect(bx + bw - 1, by + bh - 3, 1, 3);
      // Middle-left sideways T (5px tall x 3px wide -> all 3 legs 2px long)
      ctx.fillRect(bx, by + TILE - 3, 1, 5);
      ctx.fillRect(bx, by + TILE - 1, 3, 1);
      // Middle-right sideways T (5px tall x 3px wide -> all 3 legs 2px long)
      ctx.fillRect(bx + bw - 1, by + TILE - 3, 1, 5);
      ctx.fillRect(bx + bw - 3, by + TILE - 1, 3, 1);
    }

    // 3. Active falling letter block (smooth vertical movement)
    if (board.activePiece) {
      const p = board.activePiece;
      const py = Math.round(p.y);
      for (const cell of p.cells) {
        const colorId = cell.wildcard ? 'WILDCARD' : cell.cursed ? 'CURSED' : p.type;
        const sprite = this.sprites.getBlockSprite(colorId, cell.letter);
        ctx.drawImage(sprite, ox + (p.x + cell.dx) * TILE, oy + py + cell.dy * TILE);
      }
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

    // 5. Dim board on game over
    if (board.state === 'gameover') {
      ctx.fillStyle = 'rgba(6, 8, 16, 0.62)';
      ctx.fillRect(ox, oy, BOARD_W, BOARD_H);
      drawText(ctx, 'GAME', ox + BOARD_W / 2, oy + 88, '#ff5c6c', 'center', '#000000');
      drawText(ctx, 'OVER', ox + BOARD_W / 2, oy + 98, '#ff5c6c', 'center', '#000000');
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

      const mainW = pop.text.length * 8 + 4;
      const subW = pop.subtext ? pop.subtext.length * 8 + 4 : 0;
      const boxW = Math.max(mainW, subW);
      const boxH = pop.subtext ? 19 : 11;

      const rawPx = Math.round(ox + pop.x);
      const px = Math.max(Math.ceil(boxW / 2) + 2, Math.min(this.canvas.width - Math.ceil(boxW / 2) - 2, rawPx));
      const py = Math.max(4, Math.round(oy + pop.y));

      ctx.fillStyle = 'rgba(7, 10, 18, 0.86)';
      ctx.fillRect(Math.round(px - boxW / 2), py - 2, boxW, boxH);

      drawText(ctx, pop.text, px, py, pop.color, 'center', '#000000');
      if (pop.subtext) {
        drawText(ctx, pop.subtext, px, py + 9, '#ffe066', 'center', '#000000');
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
    const accent = label === 'P2' ? '#a8ff78' : '#5ce1f6';

    // Draw tray frame
    this._drawPanel(x, y, w, 19, '#32416b', '#080c17');

    // Place label on the far side so the next tile sits directly beside the player's playfield
    if (label) {
      if (align === 'left') {
        drawText(ctx, label, x + w - 5, y + 6, accent, 'right', '#000000');
      } else {
        drawText(ctx, label, x + 5, y + 6, accent, 'left', '#000000');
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

    // Draw fixed highlight launch-bay frame around slot 0 (next letter to fall)
    ctx.fillStyle = accent;
    ctx.fillRect(nextX - 2, tileY - 2, TILE + 4, TILE + 4);
    ctx.fillStyle = '#080c17';
    ctx.fillRect(nextX - 1, tileY - 1, TILE + 2, TILE + 2);

    // Clip sliding tiles inside the tray's tile track so newly entering tiles glide cleanly from the edge
    const clipLeft = label && align === 'right' ? x + 24 : x + 2;
    const clipRight = label && align === 'left' ? x + w - 24 : x + w - 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipLeft, y + 1, clipRight - clipLeft, 17);
    ctx.clip();

    for (let i = 0; i < count; i++) {
      const piece = queue[i];
      const cell = piece.cells[0];
      const colorId = cell.wildcard ? 'WILDCARD' : cell.cursed ? 'CURSED' : piece.type;
      const sprite = this.sprites.getBlockSprite(colorId, cell.letter);

      // Interpolate smoothly pixel-by-pixel from previous slot (i + 1) to target slot (i)
      const fromX = slotX(i + 1);
      const toX = slotX(i);
      const tx = Math.round(toX + (fromX - toX) * slide);

      ctx.drawImage(sprite, tx, tileY);
    }

    ctx.restore();
  }

  _drawFlyingSwapStars(board, boardOx, boardOy, getPipCenter, accentColor) {
    if (!board.swapStars || board.swapStars.length === 0) return;
    const ctx = this.ctx;

    for (const st of board.swapStars) {
      if (st.delay > 0) continue;
      const t = Math.min(1, st.age / st.duration);
      // Smooth ease-in-out curve
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      const sx = boardOx + st.startX;
      const sy = boardOy + st.startY;
      const target = getPipCenter(st.targetPip);
      const tx = target.x;
      const ty = target.y;

      // Quadratic Bezier control point arced nicely above the midpoint
      const ctrlX = (sx + tx) / 2;
      const ctrlY = Math.min(sy, ty) - st.arcLift;

      const evalPos = (u) => {
        const inv = 1 - u;
        return {
          x: inv * inv * sx + 2 * inv * u * ctrlX + u * u * tx,
          y: inv * inv * sy + 2 * inv * u * ctrlY + u * u * ty,
        };
      };

      // Subtle trailing sparkle dots behind the flying star
      for (let k = 2; k >= 1; k--) {
        const tu = Math.max(0, ease - k * 0.075);
        const tp = evalPos(tu);
        ctx.fillStyle = k === 1 ? '#ffe066' : accentColor;
        ctx.fillRect(Math.round(tp.x), Math.round(tp.y), k === 1 ? 2 : 1, k === 1 ? 2 : 1);
      }

      const pos = evalPos(ease);
      const shimmer = Math.floor(this.time * 16 + st.starIndex) % 2 === 0;
      this.sprites.drawSprite(ctx, 'star', pos.x, pos.y, shimmer ? '#ffd000' : accentColor, {
        centered: true,
        shadowColor: '#000000',
      });
    }
  }

  _drawGarbageMeter(board, x, y, h) {
    const ctx = this.ctx;
    // Subtle 1px dark-grey bounding rectangle around the 2px-wide inner track
    ctx.fillStyle = '#2d3548';
    ctx.fillRect(x, y, 4, h);
    ctx.fillStyle = '#090d18';
    ctx.fillRect(x + 1, y + 1, 2, h - 2);
    const pips = Math.min(20, board.pendingGarbage);
    for (let i = 0; i < pips; i++) {
      ctx.fillStyle = i >= 8 ? '#ff3855' : '#ff8c42';
      ctx.fillRect(x + 1, y + h - (i + 1) * 11 + 1, 2, 9);
    }
    if (board.bag.pendingCursePieces > 0) {
      const pulse = Math.floor(this.time * 8) % 2 === 0;
      ctx.fillStyle = pulse ? '#ff4da6' : '#8f1f58';
      ctx.fillRect(x + 1, y + 1, 2, 7);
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

    // Big beveled 11x11 block logo: T E X T R I X
    const logoTotalW = LOGO_WORD.length * 14 - 3;
    const logoStartX = Math.floor((CANVAS_1P_W - logoTotalW) / 2);
    for (let i = 0; i < LOGO_WORD.length; i++) {
      const bob = Math.round(Math.sin(this.time * 6.2 - i * 0.75) * 3);
      const sprite = this.sprites.getBlockSprite(PIECE_TYPES[i % PIECE_TYPES.length], LOGO_WORD[i]);
      const lx = logoStartX + i * 14;
      const ly = 44 + bob;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(lx + 2, ly + 2, TILE, TILE);
      ctx.drawImage(sprite, lx, ly);
    }

    // Menu box: 3 side-by-side option lines (x=36..284, y=78..162)
    this._drawPanel(36, 78, 248, 84, '#3b4e82', 'rgba(10, 14, 26, 0.92)');

    const optionRows = [
      {
        index: 0,
        id: 'mode',
        current: menuState.mode,
        options: [
          { label: '1PLAYER', value: 1 },
          { label: '2PLAYER VS', value: 2 },
        ],
      },
      {
        index: 1,
        id: 'lang',
        current: menuState.lang,
        options: LANGUAGE_ORDER.map((code) => ({ label: LANGUAGES[code].name, value: code })),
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

    this.menuHitboxes = [];
    const optAreaX = 56;
    const optAreaW = 212;
    const optGap = 12;

    for (let r = 0; r < optionRows.length; r++) {
      const row = optionRows[r];
      const py = 86 + r * 24;
      const ph = 17;
      const focused = menuState.cursor === r;

      if (focused) {
        ctx.fillStyle = 'rgba(30, 44, 82, 0.65)';
        ctx.fillRect(40, py - 2, 240, ph + 4);
        drawText(ctx, '→', 43, py + 5, '#5ce1f6', 'left', '#000000');
      }

      const count = row.options.length;
      const pillW = Math.floor((optAreaW - optGap * (count - 1)) / count);

      for (let oi = 0; oi < count; oi++) {
        const opt = row.options[oi];
        const px = optAreaX + oi * (pillW + optGap);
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

        drawText(
          ctx,
          opt.label,
          px + Math.floor(pillW / 2),
          py + 5,
          textCol,
          'center',
          isSelected ? '#000000' : null
        );

        this.menuHitboxes.push({
          id: row.id,
          index: r,
          value: opt.value,
          x: px,
          y: py,
          w: pillW,
          h: ph,
        });
      }
    }

    // Subtle start prompt (Enter starts from any line; also clickable)
    const blink = Math.floor(this.time * 2.4) % 2 === 0;
    const startLabel = menuState.loading ? 'LOADING DICT...' : 'PRESS ENTER TO START';
    drawText(
      ctx,
      startLabel,
      CANVAS_1P_W / 2,
      184,
      menuState.loading ? '#ffe066' : (blink ? '#a8ff78' : '#5f9c60'),
      'center',
      '#000000'
    );

    this.menuHitboxes.push({
      id: 'start',
      index: -1,
      value: 'start',
      x: 72,
      y: 178,
      w: 176,
      h: 20,
    });

    // Bottom centered footer lines
    drawText(ctx, '© 2026 DREAN64', CANVAS_1P_W / 2, 212, '#6f87c7', 'center', '#000000');
    drawText(ctx, 'HTTP://DREAN64.ITCH.IO', CANVAS_1P_W / 2, 224, '#6f87c7', 'center', '#000000');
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

    // Left HUD panel (x: 14..102, w: 88 -> 10 chars inner)
    this._drawPanel(lx, 10, 88, 220);
    drawText(ctx, 'TEXTRIX', lx + 44, 17, '#5ce1f6', 'center', '#000000');
    drawText(ctx, LANGUAGES[meta.lang].name, lx + 44, 29, '#ffe066', 'center', '#000000');

    drawText(ctx, 'LEVEL', lx + 6, 46, '#8fa6db');
    drawText(ctx, String(board.level), lx + 82, 56, '#ffffff', 'right', '#000000');

    drawText(ctx, 'WORDS', lx + 6, 72, '#8fa6db');
    drawText(ctx, String(board.wordsCount), lx + 82, 82, '#a8ff78', 'right', '#000000');

    drawText(ctx, 'CHAIN', lx + 6, 96, '#8fa6db');
    drawText(ctx, `x${Math.max(1, board.maxChain)}`, lx + 82, 105, '#ffe066', 'right', '#000000');

    // Swap charges gauge (pips light up with a flash as each flying star lands)
    const pendingStars1P = board.swapStars ? board.swapStars.length : 0;
    const displayedSwaps1P = Math.max(0, board.swaps - pendingStars1P);
    drawText(ctx, 'SWAPS', lx + 6, 120, '#5ce1f6');
    drawText(ctx, String(displayedSwaps1P), lx + 82, 120, displayedSwaps1P > 0 ? '#ffffff' : '#5f7199', 'right', '#000000');
    for (let s = 0; s < MAX_SWAPS; s++) {
      const px = lx + 6 + s * 15;
      const flashing = board.swapPipFlashes && board.swapPipFlashes[s] > 0;
      const filled = s < displayedSwaps1P;
      ctx.fillStyle = flashing ? '#ffffff' : (filled ? '#5ce1f6' : '#1b2642');
      ctx.fillRect(px, 131, 12, 5);
      if (filled && !flashing) {
        ctx.fillStyle = '#b5f6ff';
        ctx.fillRect(px, 131, 12, 1);
      }
    }

    // Slow-time bar when active
    if (board.slowTimeTimer > 0) {
      drawText(ctx, 'SLOW', lx + 6, 141, '#5ce1f6');
      const ratio = Math.min(1, board.slowTimeTimer / 6.0);
      ctx.fillStyle = '#192642';
      ctx.fillRect(lx + 40, 143, 42, 4);
      ctx.fillStyle = '#5ce1f6';
      ctx.fillRect(lx + 40, 143, Math.round(42 * ratio), 4);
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

    // Upcoming letters strip above the right HUD frame (right -> left, leftmost = next to fall)
    this._drawUpcomingStrip(board, rx, 10, 88);

    // Right HUD panel starts below the upcoming strip (x: 218..306, y: 34..230, h: 196)
    this._drawPanel(rx, 34, 88, 196);
    drawText(ctx, 'SCORE', rx + 6, 40, '#8fa6db');
    drawText(ctx, String(board.score), rx + 82, 50, '#ffe066', 'right', '#000000');

    drawText(ctx, 'BEST', rx + 6, 63, '#8fa6db');
    drawText(ctx, String(Math.max(meta.highScore, board.score)), rx + 82, 73, '#d2dcf5', 'right', '#000000');

    ctx.fillStyle = '#253154';
    ctx.fillRect(rx + 5, 85, 78, 1);

    drawText(ctx, 'WORDS LOG', rx + 44, 91, '#5ce1f6', 'center');
    const maxLog = Math.min(4, board.recentWords.length);
    for (let i = 0; i < maxLog; i++) {
      const rw = board.recentWords[i];
      const ry = 104 + i * 21;
      drawText(ctx, rw.word.slice(0, 9), rx + 6, ry, i === 0 ? '#a8ff78' : '#d2dcf5');
      drawText(ctx, `+${rw.score}`, rx + 82, ry + 9, '#ffe066', 'right');
    }

    ctx.fillStyle = '#253154';
    ctx.fillRect(rx + 5, 192, 78, 1);
    drawText(ctx, 'LONGEST', rx + 44, 199, '#8fa6db', 'center');
    drawText(ctx, (board.longestWord || '-').slice(0, 9), rx + 44, 212, '#ffd000', 'center');

    // Flying swap stars and floating popups drawn last so nothing ever occludes them
    if (!meta.paused) {
      this._drawFlyingSwapStars(
        board,
        boardX,
        10,
        (pip) => ({ x: lx + 6 + pip * 15 + 6, y: 133 }),
        '#5ce1f6'
      );
      this._drawPopups(board, boardX, 10);
    }

    if (meta.confirmQuit) {
      this._drawOverlay(CANVAS_1P_W, CANVAS_1P_H, 'QUIT GAME?', 'PRESS ENTER TO QUIT', null);
    } else if (meta.paused) {
      this._drawOverlay(CANVAS_1P_W, CANVAS_1P_H, 'PAUSED', 'P: RESUME', null);
    } else if (board.state === 'gameover') {
      this._drawOverlay(
        CANVAS_1P_W,
        CANVAS_1P_H,
        'GAME OVER',
        `SCORE ${board.score}  WORDS ${board.wordsCount}`,
        'ENTER:RETRY  ESC:MENU'
      );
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

    // Symmetric 2P layout (388px = 10 + 88 + 4 + 4 + 4 + 168 + 4 + 4 + 4 + 88 + 10)
    const p1X = 10;
    const p1MeterX = p1X + BOARD_W + 4;
    const hudX = p1MeterX + 8;
    const hudW = 168;
    const hudCX = hudX + hudW / 2;
    const p2MeterX = hudX + hudW + 4;
    const p2X = p2MeterX + 8;

    // P1 playfield + garbage gauge
    this._drawPlayfield(boards[0], p1X, 10, meta.paused);
    this._drawGarbageMeter(boards[0], p1MeterX, 10, BOARD_H);

    // P2 playfield + garbage gauge
    this._drawPlayfield(boards[1], p2X, 10, meta.paused);
    this._drawGarbageMeter(boards[1], p2MeterX, 10, BOARD_H);

    // Upcoming letters strips above the middle HUD frame, each aligned toward its player's playfield
    this._drawUpcomingStrip(boards[0], hudX, 10, hudW, 'P1', 'left');
    this._drawUpcomingStrip(boards[1], hudX, 31, hudW, 'P2', 'right');

    // Center HUD starts below the upcoming strips (y=54..230, h=176)
    this._drawPanel(hudX, 54, hudW, 176);
    drawText(ctx, 'TEXTRIX', hudX + 6, 60, '#5ce1f6', 'left', '#000000');
    drawText(ctx, LANGUAGES[meta.lang].name, hudX + hudW - 6, 60, '#ffe066', 'right', '#000000');

    // Wins tally
    this._drawPanel(hudX + 12, 71, hudW - 24, 16, '#2d3d68', '#0e1528');
    drawText(ctx, `P1 ${versus.wins[0]} - ${versus.wins[1]} P2`, hudCX, 75, '#ffffff', 'center', '#000000');

    // P1 vs P2 Scores & Words count
    const p1WordsLabel = `${boards[0].wordsCount} ${boards[0].wordsCount === 1 ? 'WORD' : 'WORDS'}`;
    const p2WordsLabel = `${boards[1].wordsCount} ${boards[1].wordsCount === 1 ? 'WORD' : 'WORDS'}`;

    drawText(ctx, 'P1', hudX + 6, 92, '#5ce1f6');
    drawText(ctx, String(boards[0].score), hudX + 6, 102, '#ffffff', 'left', '#000000');
    drawText(ctx, p1WordsLabel, hudX + 6, 112, '#96a8cf');

    drawText(ctx, 'P2', hudX + hudW - 6, 92, '#a8ff78', 'right');
    drawText(ctx, String(boards[1].score), hudX + hudW - 6, 102, '#ffffff', 'right', '#000000');
    drawText(ctx, p2WordsLabel, hudX + hudW - 6, 112, '#96a8cf', 'right');

    // Swaps meters for each player (P1 left cyan, P2 right green)
    ctx.fillStyle = '#253154';
    ctx.fillRect(hudX + 5, 122, hudW - 10, 1);

    const p1DisplayedSwaps = Math.max(0, boards[0].swaps - (boards[0].swapStars ? boards[0].swapStars.length : 0));
    const p2DisplayedSwaps = Math.max(0, boards[1].swaps - (boards[1].swapStars ? boards[1].swapStars.length : 0));

    drawText(ctx, 'SWAPS', hudCX, 127, '#8fa6db', 'center', '#000000');
    for (let s = 0; s < MAX_SWAPS; s++) {
      // P1 meter (left -> right)
      const p1PipX = hudX + 6 + s * 11;
      const p1Flash = boards[0].swapPipFlashes && boards[0].swapPipFlashes[s] > 0;
      const p1Filled = s < p1DisplayedSwaps;
      ctx.fillStyle = p1Flash ? '#ffffff' : (p1Filled ? '#5ce1f6' : '#1b2642');
      ctx.fillRect(p1PipX, 128, 9, 5);
      if (p1Filled && !p1Flash) {
        ctx.fillStyle = '#b5f6ff';
        ctx.fillRect(p1PipX, 128, 9, 1);
      }

      // P2 meter (right -> left, mirrored toward P2's board)
      const p2PipX = hudX + hudW - 6 - 9 - s * 11;
      const p2Flash = boards[1].swapPipFlashes && boards[1].swapPipFlashes[s] > 0;
      const p2Filled = s < p2DisplayedSwaps;
      ctx.fillStyle = p2Flash ? '#ffffff' : (p2Filled ? '#a8ff78' : '#1b2642');
      ctx.fillRect(p2PipX, 128, 9, 5);
      if (p2Filled && !p2Flash) {
        ctx.fillStyle = '#dcffc4';
        ctx.fillRect(p2PipX, 128, 9, 1);
      }
    }

    ctx.fillStyle = '#253154';
    ctx.fillRect(hudX + 5, 137, hudW - 10, 1);

    // Recent words side-by-side
    drawText(ctx, 'P1 WORDS', hudX + 6, 141, '#5ce1f6');
    drawText(ctx, 'P2 WORDS', hudX + hudW - 6, 141, '#a8ff78', 'right');
    for (let i = 0; i < 3; i++) {
      const y = 152 + i * 11;
      if (boards[0].recentWords[i]) {
        drawText(ctx, boards[0].recentWords[i].word.slice(0, 9), hudX + 6, y, i === 0 ? '#ffe066' : '#d2dcf5');
      }
      if (boards[1].recentWords[i]) {
        drawText(ctx, boards[1].recentWords[i].word.slice(0, 9), hudX + hudW - 6, y, i === 0 ? '#ffe066' : '#d2dcf5', 'right');
      }
    }

    // Controls legend footer (each player's controls aligned toward their playfield)
    ctx.fillStyle = '#253154';
    ctx.fillRect(hudX + 5, 192, hudW - 10, 1);
    drawText(ctx, 'P1: WASD', hudX + 6, 199, '#5ce1f6', 'left');
    drawText(ctx, 'P2: ←↑↓→', hudX + hudW - 6, 199, '#a8ff78', 'right');
    drawText(ctx, 'P:PAUSE  M:MUSIC', hudCX, 214, '#6f87c7', 'center');

    // Flying swap stars and floating popups drawn last so nothing ever occludes them
    if (!meta.paused) {
      this._drawFlyingSwapStars(
        boards[0],
        p1X,
        10,
        (pip) => ({ x: hudX + 6 + pip * 11 + 4, y: 130 }),
        '#5ce1f6'
      );
      this._drawFlyingSwapStars(
        boards[1],
        p2X,
        10,
        (pip) => ({ x: hudX + hudW - 6 - 9 - pip * 11 + 4, y: 130 }),
        '#a8ff78'
      );
      this._drawPopups(boards[0], p1X, 10);
      this._drawPopups(boards[1], p2X, 10);
    }

    if (meta.confirmQuit) {
      this._drawOverlay(CANVAS_2P_W, CANVAS_2P_H, 'QUIT GAME?', 'PRESS ENTER TO QUIT', null);
    } else if (meta.paused) {
      this._drawOverlay(CANVAS_2P_W, CANVAS_2P_H, 'PAUSED', 'P: RESUME', null);
    } else if (versus.winner !== null) {
      const title = versus.winner === 0 ? 'PLAYER 1 WINS!' : 'PLAYER 2 WINS!';
      this._drawOverlay(
        CANVAS_2P_W,
        CANVAS_2P_H,
        title,
        `P1 ${boards[0].score} VS P2 ${boards[1].score}`,
        'ENTER:REMATCH ESC:MENU'
      );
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
}
