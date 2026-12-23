import { TILE } from '../config.js';
import {
  FONT_CELL_SIZE,
  FONT_TILE_GLYPH_SIZE,
  FONT_GRID_COLS,
  FONT_GRID_ROWS,
  FONT_BITMAP_B64,
} from '../data/font8x8.js';
import { PIECE_PALETTES } from '../data/palettes.js';
import { SPRITE_MASKS } from '../data/generated-sprites.js';
import { TITLE_TILE_SIZE, TITLE_TILE_COUNT, TITLE_STRIP_PNG_B64 } from '../data/generated-title.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

let decodedFontBytes = null;
function getFontBytes() {
  if (!decodedFontBytes) {
    const bin = atob(FONT_BITMAP_B64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    decodedFontBytes = bytes;
  }
  return decodedFontBytes;
}

/**
 * Maps a JS character to its cell index in assets/fantasy.png:
 * - Standard printable ASCII (32..126) maps directly to its ASCII code
 * - '©' -> 127, 'Ñ' -> 128, 'ñ' -> 129, '←' -> 130, '↓' -> 131, '→' -> 132, '↑' -> 133
 * - '\uE001' -> 134 (thick chevron > for DANGER >>> bar), 'Ç'/'ç' -> 135
 */
export const DANGER_BAR = '\uE001';
export const DANGER_CHEVRON = '\uE001';

function charToFontCode(ch) {
  if (!ch) return 32;
  const code = ch.charCodeAt(0);
  if (code >= 32 && code <= 126) return code;
  if (ch === '©') return 127;
  if (ch === 'Ñ') return 128;
  if (ch === 'ñ') return 129;
  if (ch === '←') return 130;
  if (ch === '↓') return 131;
  if (ch === '→') return 132;
  if (ch === '↑') return 133;
  if (ch === '\uE001') return 134;
  if (ch === 'Ç' || ch === 'ç') return 135;
  return 32;
}

// Per-color cached 128x128 font atlases baked directly from assets/fantasy.png
const coloredFontSheets = new Map();

function getFontSheet(color) {
  let sheet = coloredFontSheets.get(color);
  if (sheet) return sheet;

  const w = FONT_GRID_COLS * FONT_CELL_SIZE;
  const h = FONT_GRID_ROWS * FONT_CELL_SIZE;
  sheet = makeCanvas(w, h);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = color;

  const bytes = getFontBytes();
  for (let code = 0; code < 256; code++) {
    const gx = (code % FONT_GRID_COLS) * FONT_CELL_SIZE;
    const gy = Math.floor(code / FONT_GRID_COLS) * FONT_CELL_SIZE;
    const base = code * 8;
    for (let row = 0; row < 8; row++) {
      const bits = bytes[base + row];
      if (bits === 0) continue;
      for (let col = 0; col < 8; col++) {
        if (bits & (1 << (7 - col))) {
          ctx.fillRect(gx + col, gy + row, 1, 1);
        }
      }
    }
  }

  coloredFontSheets.set(color, sheet);
  return sheet;
}

/**
 * Draws a single glyph slice from an 8x8 fantasy.png cell at (x, y).
 * Defaults to 7x7 (omitting the 1px right/bottom spacing border) for letters inside 11x11 blocks;
 * pass w=8 for seamlessly tiling 8px-wide pattern glyphs such as DANGER_BAR (cell 134).
 */
export function drawGlyph7x7(ctx, ch, x, y, color, w = FONT_TILE_GLYPH_SIZE, h = FONT_TILE_GLYPH_SIZE) {
  const code = charToFontCode(ch);
  const sheet = getFontSheet(color);
  const sx = (code % FONT_GRID_COLS) * FONT_CELL_SIZE;
  const sy = Math.floor(code / FONT_GRID_COLS) * FONT_CELL_SIZE;
  ctx.drawImage(
    sheet,
    sx,
    sy,
    w,
    h,
    Math.round(x),
    Math.round(y),
    w,
    h
  );
}

/**
 * Draws crisp 8x8 text using assets/fantasy.png.
 * The empty right & bottom borders built into each 8x8 cell naturally space characters.
 */
export function drawText(ctx, text, x, y, color = '#ffffff', align = 'left', shadowColor = null) {
  const str = String(text);
  if (str.length === 0) return;

  // Visual width of `str` (last character's trailing 1px empty border excluded)
  const width = str.length * FONT_CELL_SIZE - 1;
  let ox = Math.round(x);
  const oy = Math.round(y);
  if (align === 'center') ox = Math.round(x - width / 2);
  else if (align === 'right') ox = Math.round(x - width);

  const mainSheet = getFontSheet(color);
  const shadowSheet = shadowColor ? getFontSheet(shadowColor) : null;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === ' ') continue;
    const code = charToFontCode(ch);
    const sx = (code % FONT_GRID_COLS) * FONT_CELL_SIZE;
    const sy = Math.floor(code / FONT_GRID_COLS) * FONT_CELL_SIZE;
    const dx = ox + i * FONT_CELL_SIZE;

    if (shadowSheet) {
      ctx.drawImage(shadowSheet, sx, sy, FONT_CELL_SIZE, FONT_CELL_SIZE, dx + 1, oy + 1, FONT_CELL_SIZE, FONT_CELL_SIZE);
    }
    ctx.drawImage(mainSheet, sx, sy, FONT_CELL_SIZE, FONT_CELL_SIZE, dx, oy, FONT_CELL_SIZE, FONT_CELL_SIZE);
  }
}

// Minimal 3x5 micro pixel font for subtle version stamps (e.g. "v1.1")
const MICRO_FONT_3X5 = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '011', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '001', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  'v': ['000', '101', '101', '101', '010'],
  'V': ['101', '101', '101', '101', '010'],
  'a': ['000', '011', '101', '111', '101'],
  'b': ['100', '110', '101', '101', '110'],
  'r': ['000', '110', '100', '100', '100'],
  'c': ['000', '011', '100', '100', '011'],
  '.': ['0', '0', '0', '0', '1'],
  '-': ['000', '000', '111', '000', '000'],
  ' ': ['00', '00', '00', '00', '00'],
};

/**
 * Draws crisp minimal 3x5 pixel text (1px spacing between glyphs).
 */
export function drawMicroText(ctx, text, x, y, color = '#6f87c7', align = 'left', shadowColor = null) {
  const str = String(text);
  if (str.length === 0) return;

  const glyphs = [];
  let totalW = 0;
  for (let i = 0; i < str.length; i++) {
    const g = MICRO_FONT_3X5[str[i]] || MICRO_FONT_3X5[str[i].toLowerCase()] || MICRO_FONT_3X5[' '];
    glyphs.push(g);
    totalW += g[0].length + (i > 0 ? 1 : 0);
  }

  let ox = Math.round(x);
  const oy = Math.round(y);
  if (align === 'right') ox = Math.round(x - totalW);
  else if (align === 'center') ox = Math.round(x - totalW / 2);

  const paint = (fill, dx, dy) => {
    ctx.fillStyle = fill;
    let cx = ox + dx;
    for (let gi = 0; gi < glyphs.length; gi++) {
      const g = glyphs[gi];
      const gw = g[0].length;
      for (let r = 0; r < g.length; r++) {
        for (let c = 0; c < gw; c++) {
          if (g[r][c] === '1') {
            ctx.fillRect(cx + c, oy + dy + r, 1, 1);
          }
        }
      }
      cx += gw + 1;
    }
  };

  if (shadowColor) paint(shadowColor, 1, 1);
  paint(color, 0, 0);
}

// 4 hand-crafted 11x11 cracked granite textures in shades of grey with a 2px chiseled stone bevel:
// H = highlight (quartz fleck / sunlit crack rim), L = light grain / inner top-left bevel,
// B = mid granite body, D = dark mica / inner bottom-right bevel, S = deep crack / outer dark seam
const GRANITE_PATTERNS = [
  [
    'HHLHSLHLHLD',
    'LLLLSLLHLDS',
    'HLBBSHBHBDS',
    'HLBSLLBBDDS',
    'HLBSSLBHBDS',
    'LLSBHSSHBDS',
    'HSBLBHBSLDS',
    'LLBHBBBSHDS',
    'HLBLDBBHSSS',
    'LLDDDBDDDDS',
    'DSSSSSSSSSS',
  ],
  [
    'HLHHLHLHSLD',
    'LLLLLHLLSDS',
    'HLDBLHBSBDS',
    'HLLBDBSLLDS',
    'LLHDBSHBBDS',
    'HLBSSBSLBDS',
    'LLSDBBSLBDS',
    'HSLLBBLSHDS',
    'SLBHBLDBBDS',
    'LLDDDDDBDDS',
    'DSSSSSSSSSS',
  ],
  [
    'HHLHHLHLLHD',
    'LLHLLLLLHDS',
    'HLBHBLDHBDS',
    'LLBBHLSBHDS',
    'SSDBLSLLBDS',
    'HLSSSLBHBDS',
    'LLBLHSBBLDS',
    'HLDBBBSLHDS',
    'HLLDBBDSLDS',
    'LLDDDDDDSDS',
    'DSSSSSSSSSS',
  ],
  [
    'HLHHSLHHLHD',
    'LLLLSLLLHDS',
    'HLHBSLLBBDS',
    'LLBBBSDBHDS',
    'HLBDBHSBLDS',
    'LLHDBLLBSSS',
    'HLBLBBSSLDS',
    'LLDBBSHBBDS',
    'HLBLBSLLBDS',
    'LLDDSDDDDDS',
    'DSSSSSSSSSS',
  ],
];

/**
 * Pre-baked sprite cache for 11x11 beveled letter blocks (2px bevel + 7x7 glyph
 * sliced from assets/fantasy.png) and reusable 8x8 background tile pattern.
 */
export class SpriteBank {
  constructor() {
    this.blockBases = new Map();
    this.stoneVariants = [];
    this.letterBlocks = new Map();
    this.tintedSprites = new Map();
    this.titleTileSize = TITLE_TILE_SIZE;
    this.titleTileCount = TITLE_TILE_COUNT;
    this.titleStrip = null;
    if (typeof Image !== 'undefined' && TITLE_STRIP_PNG_B64) {
      const img = new Image();
      img.src = `data:image/png;base64,${TITLE_STRIP_PNG_B64}`;
      this.titleStrip = img;
    }
    this.bgPatternTile = this._bakeBgTile();
    this._bakeAllBases();
  }

  /**
   * Returns a cached tinted offscreen canvas for any named mask in SPRITE_MASKS
   * (e.g. 'star' from assets/star.png).
   */
  getTintedSprite(name, color) {
    const def = SPRITE_MASKS[name];
    if (!def) return null;
    const key = `${name}:${color}`;
    let sprite = this.tintedSprites.get(key);
    if (!sprite) {
      sprite = makeCanvas(def.w, def.h);
      const ctx = sprite.getContext('2d');
      ctx.fillStyle = color;
      for (let y = 0; y < def.h; y++) {
        const rowBits = def.rows[y];
        for (let x = 0; x < def.w; x++) {
          if (rowBits & (1 << (def.w - 1 - x))) {
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
      this.tintedSprites.set(key, sprite);
    }
    return sprite;
  }

  /**
   * Draws a reusable named sprite centered at (cx, cy) or top-left at (x, y).
   */
  drawSprite(ctx, name, x, y, color, { centered = false, shadowColor = null } = {}) {
    const sprite = this.getTintedSprite(name, color);
    if (!sprite) return;
    const dx = Math.round(centered ? x - sprite.width / 2 : x);
    const dy = Math.round(centered ? y - sprite.height / 2 : y);
    if (shadowColor) {
      const shadow = this.getTintedSprite(name, shadowColor);
      ctx.drawImage(shadow, dx + 1, dy + 1);
    }
    ctx.drawImage(sprite, dx, dy);
  }

  _bakeBgTile() {
    const c = makeCanvas(8, 8);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0d111d';
    ctx.fillRect(0, 0, 8, 8);
    ctx.fillStyle = '#13192b';
    ctx.fillRect(0, 0, 7, 3);
    ctx.fillRect(4, 4, 4, 3);
    ctx.fillRect(0, 4, 3, 3);
    ctx.fillStyle = '#182036';
    ctx.fillRect(0, 0, 7, 1);
    ctx.fillRect(4, 4, 4, 1);
    ctx.fillRect(0, 4, 3, 1);
    return c;
  }

  _bakeBaseBlock(palette) {
    // Exact 11x11 block: 2px bevel on all four sides + 7x7 inner square (2..8, 2..8)
    const c = makeCanvas(TILE, TILE);
    const ctx = c.getContext('2d');

    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, TILE, TILE);

    // Outer 1px bevel
    ctx.fillStyle = palette.highlight;
    ctx.fillRect(0, 0, TILE - 1, 1);
    ctx.fillRect(0, 0, 1, TILE - 1);

    ctx.fillStyle = palette.shadow;
    ctx.fillRect(1, TILE - 1, TILE - 1, 1);
    ctx.fillRect(TILE - 1, 1, 1, TILE - 1);

    // Inner 1px bevel
    ctx.fillStyle = palette.light;
    ctx.fillRect(1, 1, TILE - 3, 1);
    ctx.fillRect(1, 1, 1, TILE - 3);

    ctx.fillStyle = palette.dark;
    ctx.fillRect(2, TILE - 2, TILE - 3, 1);
    ctx.fillRect(TILE - 2, 2, 1, TILE - 3);

    return c;
  }

  /**
   * Metal wearing out, stage 1..3: cracks run in from the edges and corners chip
   * away. Cracks stay on the bevel, and are lighter next to the letter, so the
   * letter is always readable.
   */
  _bakeWornMetalBlock(palette, stage) {
    const c = this._bakeMetalBlock(palette);
    const ctx = c.getContext('2d');
    const crack = (pixels) => {
      for (const [x, y] of pixels) {
        const onRim = x === 0 || y === 0 || x === TILE - 1 || y === TILE - 1;
        ctx.fillStyle = onRim ? palette.shadow : palette.dark;
        ctx.fillRect(x, y, 1, 1);
      }
    };
    const chip = (pixels) => {
      for (const [x, y] of pixels) ctx.clearRect(x, y, 1, 1);
    };
    crack([[7, 0], [7, 1], [8, 1], [9, 2], [0, 7], [1, 7], [1, 8]]);
    if (stage >= 2) {
      crack([[3, 10], [3, 9], [2, 9], [10, 6], [9, 6], [9, 7], [2, 0], [2, 1], [1, 2]]);
      chip([[10, 0], [9, 0], [10, 1], [0, 10], [0, 9], [1, 10]]);
    }
    if (stage >= 3) {
      crack([[5, 0], [5, 1], [0, 4], [1, 4], [6, 10], [6, 9], [9, 4], [8, 9]]);
      chip([[0, 0], [1, 0], [0, 1], [10, 10], [9, 10], [10, 9], [8, 0], [0, 8], [10, 5]]);
    }
    return c;
  }

  // Base block plus a diagonal glint across the face, so metal reads as steel
  _bakeMetalBlock(palette) {
    const c = this._bakeBaseBlock(palette);
    const ctx = c.getContext('2d');
    ctx.fillStyle = palette.light;
    for (let i = 0; i < 5; i++) ctx.fillRect(2 + i, 6 - i, 1, 1);
    ctx.fillStyle = palette.highlight;
    for (let i = 0; i < 3; i++) ctx.fillRect(3 + i, 7 - i, 1, 1);
    ctx.fillRect(2, 2, 1, 1);
    return c;
  }

  _bakeGraniteBlock(palette, pattern) {
    const c = makeCanvas(TILE, TILE);
    const ctx = c.getContext('2d');
    const colorMap = {
      H: palette.highlight,
      L: palette.light,
      B: palette.base,
      D: palette.dark,
      S: palette.shadow,
    };

    for (let y = 0; y < TILE; y++) {
      const row = pattern[y];
      for (let x = 0; x < TILE; x++) {
        ctx.fillStyle = colorMap[row[x]] || palette.base;
        ctx.fillRect(x, y, 1, 1);
      }
    }

    return c;
  }

  _bakeAllBases() {
    for (const [id, pal] of Object.entries(PIECE_PALETTES)) {
      if (id === 'GARBAGE') {
        this.stoneVariants = GRANITE_PATTERNS.map((pat) => this._bakeGraniteBlock(pal, pat));
        this.blockBases.set(id, this.stoneVariants[0]);
      } else if (id === 'METAL') {
        this.blockBases.set(id, this._bakeMetalBlock(pal));
        for (let stage = 1; stage <= 3; stage++) {
          this.blockBases.set(`METAL${stage}`, this._bakeWornMetalBlock(pal, stage));
        }
      } else {
        this.blockBases.set(id, this._bakeBaseBlock(pal));
      }
    }
  }

  /** `variant` picks the granite pattern for GARBAGE and the wear stage (0..3) for METAL. */
  getBlockSprite(colorId, letter, variant = 0) {
    const pal = PIECE_PALETTES[colorId] || PIECE_PALETTES.I;
    if (colorId === 'GARBAGE') {
      return this.stoneVariants[(variant >>> 0) % this.stoneVariants.length];
    }
    if (!letter || letter === '#') {
      return this.blockBases.get(pal.id);
    }

    const baseId = colorId === 'METAL' && variant > 0 ? `METAL${variant}` : pal.id;
    const key = `${baseId}:${letter}`;
    let sprite = this.letterBlocks.get(key);
    if (!sprite) {
      sprite = makeCanvas(TILE, TILE);
      const ctx = sprite.getContext('2d');
      ctx.drawImage(this.blockBases.get(baseId), 0, 0);
      // Center the fantasy.png glyph inside the 11x11 tile (2..8, 2..8);
      // Ç uses row 7 for its cedilla tail, so preserve all 8 vertical rows for it.
      const glyphH = letter === 'Ç' ? FONT_CELL_SIZE : FONT_TILE_GLYPH_SIZE;
      drawGlyph7x7(ctx, letter, 2, 2, pal.text, FONT_TILE_GLYPH_SIZE, glyphH);
      this.letterBlocks.set(key, sprite);
    }
    return sprite;
  }
}

// Crisp 11x7 pixel-art flags for the 4 language buttons (British, Spain, Brazil, France)
const FLAG_PIXEL_ART = {
  en: {
    palette: { B: '#012169', W: '#ffffff', R: '#c8102e' },
    rows: [
      'RWBBWRWBBWR',
      'BRWBWRWBWRB',
      'WWWWWRWWWWW',
      'RRRRRRRRRRR',
      'WWWWWRWWWWW',
      'BRWBWRWBWRB',
      'RWBBWRWBBWR',
    ],
  },
  es: {
    palette: { R: '#c60b1e', Y: '#ffc400', C: '#a31b20', G: '#d89b1c' },
    rows: [
      'RRRRRRRRRRR',
      'RRRRRRRRRRR',
      'YYYCYYYYYYY',
      'YYCGCYYYYYY',
      'YYYCYYYYYYY',
      'RRRRRRRRRRR',
      'RRRRRRRRRRR',
    ],
  },
  pt: {
    palette: { G: '#009c3b', Y: '#ffdf00', B: '#002776' },
    rows: [
      'GGGGGYGGGGG',
      'GGGGYYYGGGG',
      'GGGYYBYYGGG',
      'GGYYBBBYYGG',
      'GGGYYBYYGGG',
      'GGGGYYYGGGG',
      'GGGGGYGGGGG',
    ],
  },
  fr: {
    palette: { B: '#0055a4', W: '#ffffff', R: '#ef4135' },
    rows: [
      'BBBBWWWRRRR',
      'BBBBWWWRRRR',
      'BBBBWWWRRRR',
      'BBBBWWWRRRR',
      'BBBBWWWRRRR',
      'BBBBWWWRRRR',
      'BBBBWWWRRRR',
    ],
  },
};

const cachedFlags = new Map();

/**
 * Draws a crisp 11x7 pixel flag with a 1px dark frame (13x9 total, centered on x,y = top-left of 11x7 art).
 */
export function drawLanguageFlag(ctx, code, x, y, alpha = 1) {
  const def = FLAG_PIXEL_ART[code];
  if (!def) return;
  let canvas = cachedFlags.get(code);
  if (!canvas) {
    const h = def.rows.length;
    const w = def.rows[0].length;
    canvas = makeCanvas(w, h);
    const fctx = canvas.getContext('2d');
    for (let r = 0; r < h; r++) {
      const row = def.rows[r];
      for (let c = 0; c < w; c++) {
        fctx.fillStyle = def.palette[row[c]] || '#000000';
        fctx.fillRect(c, r, 1, 1);
      }
    }
    cachedFlags.set(code, canvas);
  }
  const dx = Math.round(x);
  const dy = Math.round(y);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#060913';
  ctx.fillRect(dx - 1, dy - 1, canvas.width + 2, canvas.height + 2);
  ctx.drawImage(canvas, dx, dy);
  ctx.restore();
}
