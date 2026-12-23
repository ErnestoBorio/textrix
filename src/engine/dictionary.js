import { LANGUAGES } from '../data/languages.js';

const dictCache = new Map();
const commonByDict = new WeakMap(); // dictionary Set -> Set of its everyday words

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
 * Returns { code, words: Set<string>, common: Set<string>, count: number }.
 */
export async function loadDictionary(langCode) {
  if (dictCache.has(langCode)) {
    return dictCache.get(langCode);
  }
  const pack = LANGUAGES[langCode];
  if (!pack) {
    throw new Error(`Unknown language pack: ${langCode}`);
  }
  const unpack = async (base64) => frontDecodeToSet(await inflateRawBytes(base64ToUint8Array(base64)));
  const words = await unpack(pack.dict.data);
  const common = await unpack(pack.dict.common);
  commonByDict.set(words, common);
  const entry = { code: langCode, words, common, count: words.size };
  dictCache.set(langCode, entry);
  return entry;
}

/** The everyday words of a loaded dictionary Set (the whole set if it has no such list). */
export function commonWordsOf(dictSet) {
  return commonByDict.get(dictSet) || dictSet;
}

export function getCachedDictionary(langCode) {
  return dictCache.get(langCode) || null;
}
