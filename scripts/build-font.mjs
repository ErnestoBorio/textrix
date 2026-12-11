#!/usr/bin/env node
/**
 * Decodes assets/fantasy.png (128x128 monochrome 16x16 grid of 8x8 glyphs)
 * into src/data/font8x8.js so the single-file bundle uses fantasy.png directly
 * for all screen text (8x8 cells) and block letters (7x7 slice inside 11x11 tiles).
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FONT_PNG = path.join(ROOT, 'assets', 'fantasy.png');
const OUT_FILE = path.join(ROOT, 'src', 'data', 'font8x8.js');

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function decodePngRgba(buffer) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) {
    if (buffer[i] !== sig[i]) throw new Error('Invalid PNG signature');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  let palette = null;

  let pos = 8;
  while (pos < buffer.length) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.toString('ascii', pos + 4, pos + 8);
    const data = buffer.subarray(pos + 8, pos + 8 + length);
    pos += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8) {
    throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 0 ? 1 : 0;
  if (!channels) throw new Error(`Unsupported PNG color type: ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * channels;
  const recon = new Uint8Array(height * stride);

  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    const rowOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[src++];
      const a = x >= channels ? recon[rowOff + x - channels] : 0;
      const b = y > 0 ? recon[rowOff - stride + x] : 0;
      const c = x >= channels && y > 0 ? recon[rowOff - stride + x - channels] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 0xff;
      else if (filter === 2) out = (val + b) & 0xff;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (val + paeth(a, b, c)) & 0xff;
      recon[rowOff + x] = out;
    }
  }

  // Convert to flat boolean mask (lit pixel = non-black and alpha > 0)
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 255;
      if (colorType === 6) {
        r = recon[idx]; g = recon[idx + 1]; b = recon[idx + 2]; a = recon[idx + 3];
      } else if (colorType === 2) {
        r = recon[idx]; g = recon[idx + 1]; b = recon[idx + 2];
      } else if (colorType === 3 && palette) {
        const pi = recon[idx] * 3;
        r = palette[pi]; g = palette[pi + 1]; b = palette[pi + 2];
      } else {
        r = g = b = recon[idx];
      }
      mask[y * width + x] = (a > 0 && (r > 16 || g > 16 || b > 16)) ? 1 : 0;
    }
  }

  return { width, height, mask };
}

export function buildFont() {
  const pngBuf = fs.readFileSync(FONT_PNG);
  const { width, height, mask } = decodePngRgba(pngBuf);
  if (width !== 128 || height !== 128) {
    throw new Error(`Expected 128x128 font sheet in assets/fantasy.png, got ${width}x${height}`);
  }

  // Pack all 256 8x8 cells (16x16 grid): 8 bytes per cell (bit 7 = col 0 .. bit 0 = col 7)
  const cellBytes = new Uint8Array(256 * 8);
  let nonEmptyGlyphs = 0;

  for (let code = 0; code < 256; code++) {
    const gx = (code % 16) * 8;
    const gy = Math.floor(code / 16) * 8;
    let anyLit = false;
    for (let row = 0; row < 8; row++) {
      let byte = 0;
      for (let col = 0; col < 8; col++) {
        if (mask[(gy + row) * width + (gx + col)]) {
          byte |= 1 << (7 - col);
          anyLit = true;
        }
      }
      cellBytes[code * 8 + row] = byte;
    }
    if (anyLit) nonEmptyGlyphs++;
  }

  const b64 = Buffer.from(cellBytes).toString('base64');

  const out = [
    '// Auto-generated from assets/fantasy.png by scripts/build-font.mjs — do not edit manually.',
    'export const FONT_CELL_SIZE = 8;',
    'export const FONT_TILE_GLYPH_SIZE = 7;',
    'export const FONT_GRID_COLS = 16;',
    'export const FONT_GRID_ROWS = 16;',
    `export const FONT_BITMAP_B64 = "${b64}";`,
    '',
  ].join('\n');

  const existing = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : null;
  if (existing !== out) {
    fs.writeFileSync(OUT_FILE, out, 'utf8');
  }
  console.log(`Built ${path.relative(ROOT, OUT_FILE)} from assets/fantasy.png (${nonEmptyGlyphs} glyphs, ${b64.length} B base64)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildFont();
}
