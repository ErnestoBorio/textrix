#!/usr/bin/env node
/**
 * Dictionary preprocessor & compressor for Textrix.
 *
 * Reads raw open-source dictionaries from dicts/raw/ and intersects them with
 * real-world frequency lists (HermitDave 50k OpenSubtitles) so archaic/obscure
 * Scrabble filler (like ES "HAO"/"DEY" or EN "CWM"/"QAT"/"ZAX") is excluded
 * while keeping rich everyday vocabulary (3..9 letters, A–Z only).
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'dicts', 'raw');
const OUT_FILE = path.join(ROOT, 'src', 'data', 'generated-dicts.js');

const MIN_LEN = 3;
const MAX_LEN = 9;

const LANGUAGE_RULES = {
  en: {
    sourceFile: 'en_enable1.txt',
    freqFile: 'en_freq_50k.txt',
    format: 'lines',
    minFreq3: 900,
    minFreq4Plus: 100,
    allowlist: ['ZEN', 'OWL', 'FOX', 'GEM', 'OAK', 'INK', 'YAP', 'ZAP', 'JAW', 'WAX', 'VEX', 'HEX'],
    denylist: ['AAH', 'DAH', 'HES', 'MAG', 'SOX', 'ROM', 'TUT', 'RAH', 'BIZ', 'PIC', 'SUP', 'GEN', 'TOD'],
    transform(raw) {
      const w = raw.trim().toLowerCase();
      if (!/^[a-z]+$/.test(w)) return null;
      return w.toUpperCase();
    },
  },
  es: {
    sourceFile: 'es_words.json',
    freqFile: 'es_freq_50k.txt',
    format: 'json',
    minFreq3: 1200,
    minFreq4Plus: 100,
    // Common real Spanish 3-letter words that occur less often in European subtitles
    allowlist: ['AJI', 'TEZ', 'HOZ', 'ODA', 'OCA', 'OSA', 'PUS', 'TES', 'RES', 'VID', 'COL', 'CAL', 'UVA', 'AJO', 'ARO'],
    // English/name/onomatopoeia leaks that appear in Spanish subtitles and happen to exist in RAE
    denylist: [
      'BEN', 'MAN', 'ALI', 'ANA', 'ROB', 'JAN', 'GIL', 'VAL', 'CHA', 'DOM',
      'DEA', 'CAP', 'YES', 'SEO', 'BON', 'CHO', 'TAC', 'JAI', 'HER', 'DAD',
      'LEN', 'NON', 'RAE', 'CEO', 'CIA', 'BUM', 'PUM', 'HUM', 'FEZ', 'VIP',
      'SET', 'TOP', 'POP', 'JET', 'FAN', 'GIN', 'AJA', 'BAH', 'TIC', 'ARE',
      'POS', 'OID', 'FIO', 'UNI', 'PRO',
    ],
    transform(raw) {
      let w = raw.trim().toLowerCase();
      // Ignore Spanish words containing ñ or w
      if (w.includes('ñ') || w.includes('w')) return null;
      // Fold accented vowels / diaeresis to plain base vowels (á->a, é->e, í->i, ó->o, ú->u, ü->u)
      w = w.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (!/^[a-z]+$/.test(w)) return null;
      return w.toUpperCase();
    },
  },
};

function loadRawWords(rule) {
  const fullPath = path.join(RAW_DIR, rule.sourceFile);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing raw dictionary file: ${fullPath}`);
  }
  const text = fs.readFileSync(fullPath, 'utf8');
  if (rule.format === 'json') {
    return JSON.parse(text);
  }
  return text.split(/\r?\n/);
}

function loadFrequencyMap(rule) {
  if (!rule.freqFile) return null;
  const fullPath = path.join(RAW_DIR, rule.freqFile);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing frequency file: ${fullPath}`);
  }
  const map = new Map();
  const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    const word = rule.transform(parts[0]);
    if (!word || word.length < MIN_LEN || word.length > MAX_LEN) continue;
    const count = Number(parts[1]);
    if (!Number.isFinite(count)) continue;
    map.set(word, (map.get(word) || 0) + count);
  }
  return map;
}

function frontEncode(sortedWords) {
  const chunks = new Array(sortedWords.length);
  let prev = '';
  for (let i = 0; i < sortedWords.length; i++) {
    const w = sortedWords[i];
    let p = 0;
    const maxP = Math.min(prev.length, w.length, 9);
    while (p < maxP && prev.charCodeAt(p) === w.charCodeAt(p)) p++;
    chunks[i] = String.fromCharCode(48 + p) + w.slice(p);
    prev = w;
  }
  return chunks.join('');
}

function frontDecode(encoded) {
  const words = [];
  let prev = '';
  let i = 0;
  const len = encoded.length;
  while (i < len) {
    const p = encoded.charCodeAt(i) - 48;
    i++;
    const start = i;
    while (i < len && encoded.charCodeAt(i) >= 65) i++;
    const w = prev.slice(0, p) + encoded.slice(start, i);
    words.push(w);
    prev = w;
  }
  return words;
}

function buildLanguage(code, rule) {
  const rawList = loadRawWords(rule);
  const freqMap = loadFrequencyMap(rule);
  const allow = new Set(rule.allowlist || []);
  const deny = new Set(rule.denylist || []);
  const set = new Set();

  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const word = rule.transform(item);
    if (!word) continue;
    if (word.length < MIN_LEN || word.length > MAX_LEN) continue;
    if (deny.has(word)) continue;

    if (allow.has(word)) {
      set.add(word);
      continue;
    }

    if (freqMap) {
      const freq = freqMap.get(word) || 0;
      const threshold = word.length === 3 ? rule.minFreq3 : rule.minFreq4Plus;
      if (freq < threshold) continue;
    }

    set.add(word);
  }

  const sorted = Array.from(set).sort();
  const encoded = frontEncode(sorted);
  const deflated = zlib.deflateRawSync(Buffer.from(encoded, 'ascii'), { level: 9 });
  const base64 = deflated.toString('base64');

  // Verify lossless round-trip
  const inflated = zlib.inflateRawSync(Buffer.from(base64, 'base64')).toString('ascii');
  const decoded = frontDecode(inflated);
  if (decoded.length !== sorted.length || decoded[0] !== sorted[0] || decoded[decoded.length - 1] !== sorted[sorted.length - 1]) {
    throw new Error(`Round-trip verification failed for ${code}`);
  }

  console.log(
    `[${code}] ${sorted.length.toLocaleString()} words (${MIN_LEN}-${MAX_LEN} letters) -> ` +
    `front-coded ${(encoded.length / 1024).toFixed(1)} KB -> ` +
    `deflate-raw ${(deflated.length / 1024).toFixed(1)} KB -> ` +
    `base64 ${(base64.length / 1024).toFixed(1)} KB`
  );

  return { count: sorted.length, base64 };
}

function main() {
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const results = {};
  for (const [code, rule] of Object.entries(LANGUAGE_RULES)) {
    results[code] = buildLanguage(code, rule);
  }

  const lines = [
    '// Auto-generated by scripts/build-dicts.mjs — do not edit manually.',
    'export const GENERATED_DICTS = {',
  ];
  for (const [code, data] of Object.entries(results)) {
    lines.push(`  ${code}: {`);
    lines.push(`    count: ${data.count},`);
    lines.push(`    data: "${data.base64}",`);
    lines.push('  },');
  }
  lines.push('};', '');

  fs.writeFileSync(OUT_FILE, lines.join('\n'), 'utf8');
  console.log(`Wrote ${path.relative(ROOT, OUT_FILE)}`);
}

main();
