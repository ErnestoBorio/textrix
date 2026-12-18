#!/usr/bin/env node
/**
 * Extracts the 7 colorful beveled letter blocks (T-E-X-T-R-I-X) from itch/header.png,
 * downsamples each cleanly to a crisp 28x28 RGBA tile with transparent rounded corners,
 * and packs them into a single 196x28 PNG strip in src/data/generated-title.js.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HEADER_PNG = path.join(ROOT, 'itch', 'header.png');
const OUT_FILE = path.join(ROOT, 'src', 'data', 'generated-title.js');
const TILE_SIZE = 28;

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function decodePngRgb(buffer) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) {
    if (buffer[i] !== sig[i]) throw new Error('Invalid PNG signature');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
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
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported header PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }
  const channels = colorType === 6 ? 4 : 3;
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

  return { width, height, channels, recon };
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePngRgba(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowOff = y * (1 + width * 4);
    raw[rowOff] = 0;
    const srcOff = y * width * 4;
    for (let x = 0; x < width * 4; x++) {
      raw[rowOff + 1 + x] = rgba[srcOff + x];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function buildTitle() {
  const srcPath = fs.existsSync(path.join(ROOT, 'assets', 'title-header.png'))
    ? path.join(ROOT, 'assets', 'title-header.png')
    : HEADER_PNG;
  if (!fs.existsSync(srcPath)) {
    if (fs.existsSync(OUT_FILE)) {
      console.log(`Using existing ${path.relative(ROOT, OUT_FILE)} (source header image not present)`);
      return;
    }
    throw new Error(`Missing header image: ${srcPath}`);
  }
  const { width, height, channels, recon } = decodePngRgb(fs.readFileSync(srcPath));

  // Locate each of the 7 bright letter tiles horizontally & vertically
  const colBright = new Uint32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;
      if (Math.max(recon[i], recon[i + 1], recon[i + 2]) > 75) colBright[x]++;
    }
  }

  const boxes = [];
  let inSpan = false;
  let x0 = 0;
  for (let x = 0; x < width; x++) {
    const on = colBright[x] > 20;
    if (on && !inSpan) {
      inSpan = true;
      x0 = x;
    } else if (!on && inSpan) {
      inSpan = false;
      if (x - x0 > 40) {
        const x1 = x - 1;
        let y0 = height;
        let y1 = 0;
        for (let y = 0; y < height; y++) {
          let cnt = 0;
          for (let xx = x0; xx <= x1; xx++) {
            const i = (y * width + xx) * channels;
            if (Math.max(recon[i], recon[i + 1], recon[i + 2]) > 75) cnt++;
          }
          if (cnt > 20) {
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
        boxes.push({ x0, y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1 });
      }
    }
  }

  if (boxes.length !== 7) {
    throw new Error(`Expected 7 letter blocks in itch/header.png, found ${boxes.length}`);
  }

  const stripW = TILE_SIZE * boxes.length;
  const stripH = TILE_SIZE;
  const rgba = new Uint8Array(stripW * stripH * 4);

  for (let t = 0; t < boxes.length; t++) {
    const { x0: bx, y0: by, bw, bh } = boxes[t];
    for (let dy = 0; dy < TILE_SIZE; dy++) {
      for (let dx = 0; dx < TILE_SIZE; dx++) {
        // Sample inner 60% of each source cell to preserve crisp pixel-art bevels
        const sx0 = bx + ((dx + 0.2) / TILE_SIZE) * bw;
        const sx1 = bx + ((dx + 0.8) / TILE_SIZE) * bw;
        const sy0 = by + ((dy + 0.2) / TILE_SIZE) * bh;
        const sy1 = by + ((dy + 0.8) / TILE_SIZE) * bh;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let sy = Math.floor(sy0); sy <= Math.floor(sy1); sy++) {
          for (let sx = Math.floor(sx0); sx <= Math.floor(sx1); sx++) {
            const i = (sy * width + sx) * channels;
            r += recon[i];
            g += recon[i + 1];
            b += recon[i + 2];
            n++;
          }
        }
        r = Math.round(r / n);
        g = Math.round(g / n);
        b = Math.round(b / n);

        // Crisp 2px pixel-rounded transparent corners so tiles float cleanly over any background
        const cx = Math.min(dx, TILE_SIZE - 1 - dx);
        const cy = Math.min(dy, TILE_SIZE - 1 - dy);
        const isCornerCut = cx + cy <= 1 || (cx + cy === 2 && Math.max(r, g, b) < 110);
        const dIdx = (dy * stripW + t * TILE_SIZE + dx) * 4;
        if (isCornerCut) {
          rgba[dIdx] = 0;
          rgba[dIdx + 1] = 0;
          rgba[dIdx + 2] = 0;
          rgba[dIdx + 3] = 0;
        } else {
          rgba[dIdx] = r;
          rgba[dIdx + 1] = g;
          rgba[dIdx + 2] = b;
          rgba[dIdx + 3] = 255;
        }
      }
    }
  }

  const pngBuf = encodePngRgba(stripW, stripH, rgba);
  const b64 = pngBuf.toString('base64');

  const out = [
    '// Auto-generated from itch/header.png by scripts/build-title.mjs — do not edit manually.',
    `export const TITLE_TILE_SIZE = ${TILE_SIZE};`,
    `export const TITLE_TILE_COUNT = ${boxes.length};`,
    `export const TITLE_STRIP_PNG_B64 = "${b64}";`,
    '',
  ].join('\n');

  const existing = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : null;
  if (existing !== out) {
    fs.writeFileSync(OUT_FILE, out, 'utf8');
  }
  console.log(
    `Built ${path.relative(ROOT, OUT_FILE)} from itch/header.png (${boxes.length}x ${TILE_SIZE}x${TILE_SIZE} tiles, ${pngBuf.length} B PNG)`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildTitle();
}
