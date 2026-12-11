#!/usr/bin/env node
/**
 * Decodes reusable monochrome pixel-art PNG sprites from assets/
 * (starting with assets/star.png) into src/data/generated-sprites.js.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');
const OUT_FILE = path.join(ROOT, 'src', 'data', 'generated-sprites.js');

const SPRITE_FILES = {
  star: 'star.png',
};

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function decodePngMask(buffer) {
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

  if (bitDepth !== 8) throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);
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

  const rows = [];
  for (let y = 0; y < height; y++) {
    let bits = 0;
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
      if (a > 0 && (r > 16 || g > 16 || b > 16)) {
        bits |= 1 << (width - 1 - x);
      }
    }
    rows.push(bits);
  }

  return { w: width, h: height, rows };
}

export function buildSprites() {
  const entries = {};
  for (const [name, filename] of Object.entries(SPRITE_FILES)) {
    const filePath = path.join(ASSETS_DIR, filename);
    const buf = fs.readFileSync(filePath);
    entries[name] = decodePngMask(buf);
  }

  const lines = [
    '// Auto-generated from assets/*.png by scripts/build-sprites.mjs — do not edit manually.',
    `export const SPRITE_MASKS = ${JSON.stringify(entries, null, 2)};`,
    '',
  ];
  const out = lines.join('\n');
  const existing = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : null;
  if (existing !== out) {
    fs.writeFileSync(OUT_FILE, out, 'utf8');
  }
  console.log(`Built ${path.relative(ROOT, OUT_FILE)} (${Object.keys(entries).join(', ')})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildSprites();
}
