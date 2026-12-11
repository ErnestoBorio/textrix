import { LANGUAGES } from '../data/languages.js';

const dictCache = new Map();

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function inflateRawBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support DecompressionStream.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const response = new Response(ds.readable);
  return response.text();
}

function frontDecodeToSet(encoded) {
  const words = new Set();
  let prev = '';
  let i = 0;
  const len = encoded.length;
  while (i < len) {
    const shared = encoded.charCodeAt(i) - 48;
    i++;
    const start = i;
    while (i < len && encoded.charCodeAt(i) >= 65) i++;
    const word = prev.slice(0, shared) + encoded.slice(start, i);
    words.add(word);
    prev = word;
  }
  return words;
}

/**
 * Loads (and caches) a language's decompressed word Set.
 * Returns { code, words: Set<string>, count: number }.
 */
export async function loadDictionary(langCode) {
  if (dictCache.has(langCode)) {
    return dictCache.get(langCode);
  }
  const pack = LANGUAGES[langCode];
  if (!pack) {
    throw new Error(`Unknown language pack: ${langCode}`);
  }
  const compressed = base64ToUint8Array(pack.dict.data);
  const encoded = await inflateRawBytes(compressed);
  const words = frontDecodeToSet(encoded);
  const entry = { code: langCode, words, count: words.size };
  dictCache.set(langCode, entry);
  return entry;
}

export function getCachedDictionary(langCode) {
  return dictCache.get(langCode) || null;
}
