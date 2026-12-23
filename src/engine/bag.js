import { PIECE_TYPES } from '../data/palettes.js';

import { FINISHER_BIAS_CHANCE, BIGRAM_PAIR_CHANCE } from '../config.js';
import { commonWordsOf } from './dictionary.js';

// How much more often the helper picks a finish of each length (3-letter words only turn to metal)
const FINISHER_LEN_WEIGHT = { 3: 2, 4: 4, 5: 4 };

const FINISHER_MAX_LEN = 5; // longest word the helper tries to complete

// Cached per dictionary Set so 2P VS and rematches share the index at zero extra cost
const dictIndexCache = new WeakMap();

function getFourLetterIndex(dictionarySet) {
  if (!dictionarySet || dictionarySet.size === 0) return null;
  let cached = dictIndexCache.get(dictionarySet);
  if (cached) return cached;

  const prefixToSuffixes = new Map();
  const suffixToPrefixes = new Map();
  const bigramCounts = new Map();

  for (const w of dictionarySet) {
    if (w.length !== 4) continue;
    const pre = w.slice(0, 2);
    const suf = w.slice(2, 4);

    let sufs = prefixToSuffixes.get(pre);
    if (!sufs) {
      sufs = [];
      prefixToSuffixes.set(pre, sufs);
    }
    sufs.push(suf);

    let pres = suffixToPrefixes.get(suf);
    if (!pres) {
      pres = [];
      suffixToPrefixes.set(suf, pres);
    }
    pres.push(pre);

    bigramCounts.set(pre, (bigramCounts.get(pre) || 0) + 1);
    bigramCounts.set(suf, (bigramCounts.get(suf) || 0) + 1);
  }

  // Keep the most productive 2-letter syllables (weighted by 4-letter word frequency)
  const ranked = [...bigramCounts.entries()]
    .filter(([, count]) => count >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 120);

  const commonBigrams = ranked.map(([pair]) => pair);

  // Everyday short words by length (a finish the player doesn't know is no help), for matching board patterns like "CA_" or "_?TS"
  const wordsByLength = new Map();
  for (const w of commonWordsOf(dictionarySet)) {
    if (w.length < 3 || w.length > FINISHER_MAX_LEN) continue;
    if (!wordsByLength.has(w.length)) wordsByLength.set(w.length, []);
    wordsByLength.get(w.length).push(w);
  }

  cached = { prefixToSuffixes, suffixToPrefixes, commonBigrams, wordsByLength };
  dictIndexCache.set(dictionarySet, cached);
  return cached;
}

function isRealLetterCell(cell) {
  return Boolean(cell && cell.type !== 'garbage' && cell.letter && cell.letter !== '*');
}

function columnTop(grid, col) {
  for (let r = 0; r < grid.length; r++) {
    if (grid[r][col] !== null) return r;
  }
  return grid.length;
}

/**
 * Every spot a 2-block piece can be hard-dropped to: vertical in each column,
 * horizontal across each pair of columns. Returns the two target cells.
 */
export function dropPlacements(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  const tops = [];
  for (let c = 0; c < cols; c++) tops.push(columnTop(grid, c));
  const out = [];
  for (let c = 0; c < cols; c++) {
    const t = tops[c];
    if (t >= 2) out.push([[t - 2, c], [t - 1, c]]);
  }
  for (let c = 0; c < cols - 1; c++) {
    const land = Math.min(tops[c], tops[c + 1]) - 1;
    if (land >= 0 && land < rows) out.push([[land, c], [land, c + 1]]);
  }
  return out;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates single-letter falling blocks using a Scrabble-weighted letter bag
 * with vowel/consonant streak protection, a 7-bag color cycle, plus hooks for
 * 2P rare-letter curses and 6+ letter wildcard (*) rewards.
 */
export class PieceBag {
  constructor(langPack, dictionarySet = null) {
    this.langPack = langPack;
    this.dictionarySet = dictionarySet;
    this.colorBag = [];
    this.letterBag = [];
    this.vowelBag = [];
    this.consonantBag = [];
    this.consonantStreak = 0;
    this.vowelStreak = 0;
    this.pendingCursePieces = 0;
    this.pendingWildcards = 0;
    this.lastAssistedPair = '';
    this.fourLetterIndex = getFourLetterIndex(dictionarySet);

    this._refillLetterBags();
    this._refillColorBag();
  }

  setLanguage(langPack, dictionarySet) {
    this.langPack = langPack;
    this.dictionarySet = dictionarySet;
    this.fourLetterIndex = getFourLetterIndex(dictionarySet);
    this.lastAssistedPair = '';
    this.letterBag = [];
    this.vowelBag = [];
    this.consonantBag = [];
    this._refillLetterBags();
  }

  queueRareCurse(count = 1) {
    this.pendingCursePieces += count;
  }

  queueWildcard(count = 1) {
    this.pendingWildcards += count;
  }

  consumePendingWildcard() {
    if (this.pendingWildcards > 0) {
      this.pendingWildcards--;
      return true;
    }
    return false;
  }

  _refillColorBag() {
    this.colorBag = shuffle([...PIECE_TYPES]);
  }

  _drawColor() {
    if (this.colorBag.length === 0) this._refillColorBag();
    return this.colorBag.pop();
  }

  _refillLetterBags() {
    const weights = this.langPack.letterWeights;
    const vowels = this.langPack.vowels;
    const all = [];
    const vList = [];
    const cList = [];

    for (const [ch, count] of Object.entries(weights)) {
      for (let i = 0; i < count; i++) {
        all.push(ch);
        if (vowels.has(ch)) vList.push(ch);
        else cList.push(ch);
      }
    }
    this.letterBag = shuffle(all);
    if (this.vowelBag.length === 0) this.vowelBag = shuffle(vList);
    if (this.consonantBag.length === 0) this.consonantBag = shuffle(cList);
  }

  drawWeightedLetter() {
    if (this.letterBag.length === 0) this._refillLetterBags();
    return this.letterBag.pop();
  }

  drawColor() {
    return this._drawColor();
  }

  drawRareLetter() {
    const rare = this.langPack.rareLetters;
    return rare[Math.floor(Math.random() * rare.length)];
  }

  _drawVowel() {
    if (this.vowelBag.length === 0) {
      const weights = this.langPack.letterWeights;
      const vList = [];
      for (const ch of this.langPack.vowels) {
        const w = weights[ch] || 1;
        for (let i = 0; i < w; i++) vList.push(ch);
      }
      this.vowelBag = shuffle(vList);
    }
    return this.vowelBag.pop();
  }

  _drawConsonant() {
    if (this.consonantBag.length === 0) {
      const weights = this.langPack.letterWeights;
      const cList = [];
      for (const [ch, w] of Object.entries(weights)) {
        if (!this.langPack.vowels.has(ch)) {
          for (let i = 0; i < w; i++) cList.push(ch);
        }
      }
      this.consonantBag = shuffle(cList);
    }
    return this.consonantBag.pop();
  }

  _recordLetterStreak(ch) {
    if (this.langPack.vowels.has(ch)) {
      this.vowelStreak++;
      this.consonantStreak = 0;
    } else {
      this.consonantStreak++;
      this.vowelStreak = 0;
    }
  }

  _drawBalancedLetter() {
    const maxV = this.langPack.maxVowelStreak ?? 2;
    const maxC = this.langPack.maxConsonantStreak ?? 3;
    let ch;
    if (this.consonantStreak >= maxC) {
      ch = this._drawVowel();
    } else if (this.vowelStreak >= maxV) {
      ch = this._drawConsonant();
    } else {
      ch = this.drawWeightedLetter();
    }
    this._recordLetterStreak(ch);
    return ch;
  }

  /**
   * Tries every drop spot on `grid` and returns a 2-letter pair (top/left first)
   * whose letters would complete an everyday 3..5-letter word there, or null.
   * Longer finishes are favored (FINISHER_LEN_WEIGHT).
   * When only one of the two blocks is needed, the other gets a normal letter.
   */
  _pickBoardFinisherPair(grid) {
    const idx = this.fourLetterIndex;
    if (!idx || !grid || grid.length === 0) return null;
    const rows = grid.length;
    const cols = grid[0].length;
    const candidates = [];

    for (const placement of dropPlacements(grid)) {
      const placed = new Map(placement.map(([r, c], i) => [`${r},${c}`, i]));
      // Lines through the placed cells: their row and their column(s)
      const lines = new Set();
      for (const [r, c] of placement) {
        lines.add(`H${r}`);
        lines.add(`V${c}`);
      }
      for (const line of lines) {
        const isH = line[0] === 'H';
        const fixed = Number(line.slice(1));
        const len = isH ? cols : rows;
        // Pattern along the line: letter, '#' (blocked / empty), or slot index 0/1
        const cells = [];
        for (let i = 0; i < len; i++) {
          const r = isH ? fixed : i;
          const c = isH ? i : fixed;
          const slot = placed.get(`${r},${c}`);
          if (slot !== undefined) cells.push(slot);
          else if (isRealLetterCell(grid[r][c])) cells.push(grid[r][c].letter);
          else cells.push('#');
        }
        // Windows of 3..FINISHER_MAX_LEN that cover a placed cell and no gaps
        for (let start = 0; start < len; start++) {
          for (let wl = 3; wl <= FINISHER_MAX_LEN && start + wl <= len; wl++) {
            const win = cells.slice(start, start + wl);
            if (win.includes('#')) break;
            if (!win.some((x) => x === 0 || x === 1)) continue;
            const words = idx.wordsByLength.get(wl);
            if (!words) continue;
            for (const w of words) {
              const pair = [null, null];
              let ok = true;
              for (let k = 0; k < wl && ok; k++) {
                const x = win[k];
                if (x === 0 || x === 1) {
                  if (pair[x] && pair[x] !== w[k]) ok = false;
                  else pair[x] = w[k];
                } else if (x !== w[k]) ok = false;
              }
              if (ok) {
                pair.len = wl;
                candidates.push(pair);
              }
            }
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    const key = (p) => `${p[0] || '_'}${p[1] || '_'}`;
    const filtered = candidates.filter((p) => key(p) !== this.lastAssistedPair);
    const pool = filtered.length > 0 ? filtered : candidates;
    // Weighted pick: longer finishes are much more likely
    let total = 0;
    for (const p of pool) total += FINISHER_LEN_WEIGHT[p.len] || 1;
    let roll = Math.random() * total;
    let pick = pool[pool.length - 1];
    for (const p of pool) {
      roll -= FINISHER_LEN_WEIGHT[p.len] || 1;
      if (roll <= 0) {
        pick = p;
        break;
      }
    }
    this.lastAssistedPair = key(pick);
    const out = [];
    for (const ch of pick) {
      if (ch) {
        this._recordLetterStreak(ch);
        out.push(ch);
      } else {
        out.push(this._drawBalancedLetter());
      }
    }
    return out;
  }

  /**
   * Draws a high-synergy 2-letter syllable from the language's 4-letter vocabulary,
   * nudging toward vowels or consonants when a streak builds up.
   */
  _pickBigramPair() {
    const idx = this.fourLetterIndex;
    if (!idx || idx.commonBigrams.length === 0) return null;

    const vowels = this.langPack.vowels;
    const maxV = this.langPack.maxVowelStreak ?? 2;
    const maxC = this.langPack.maxConsonantStreak ?? 3;
    const needVowel = this.consonantStreak >= maxC;
    const needConsonant = this.vowelStreak >= maxV;

    for (let attempt = 0; attempt < 10; attempt++) {
      const pair = idx.commonBigrams[Math.floor(Math.random() * idx.commonBigrams.length)];
      if (pair === this.lastAssistedPair) continue;
      const v0 = vowels.has(pair[0]);
      const v1 = vowels.has(pair[1]);
      if (needVowel && !v0 && !v1) continue;
      if (needConsonant && v0 && v1) continue;
      this.lastAssistedPair = pair;
      return Math.random() < 0.5 ? [pair[0], pair[1]] : [pair[1], pair[0]];
    }
    const fallback = idx.commonBigrams[Math.floor(Math.random() * idx.commonBigrams.length)];
    return [fallback[0], fallback[1]];
  }

  nextPiece(grid = null) {
    const topColor = this._drawColor();
    const bottomColor = this._drawColor();
    const isCursed = this.pendingCursePieces > 0;

    let topLetter;
    let bottomLetter;
    if (isCursed) {
      this.pendingCursePieces--;
      topLetter = this.drawRareLetter();
      bottomLetter = this.drawRareLetter();
    } else {
      let pair = null;
      if (grid && Math.random() < FINISHER_BIAS_CHANCE) {
        pair = this._pickBoardFinisherPair(grid); // records its own letter streaks
      }
      if (!pair && Math.random() < BIGRAM_PAIR_CHANCE) {
        pair = this._pickBigramPair();
        if (pair) {
          this._recordLetterStreak(pair[0]);
          this._recordLetterStreak(pair[1]);
        }
      }
      if (pair) {
        [topLetter, bottomLetter] = pair;
      } else {
        topLetter = this._drawBalancedLetter();
        bottomLetter = this._drawBalancedLetter();
        // A random Q always comes as a QU piece, since nearly every Q word needs the U
        if (topLetter === 'Q' || bottomLetter === 'Q') {
          topLetter = 'Q';
          bottomLetter = 'U';
        }
      }
    }

    // Board turns a cell into a wildcard (*) as the piece enters the queue.
    return {
      type: topColor,
      size: 2,
      rotation: 0,
      isCursed,
      cells: [
        {
          dx: 0,
          dy: 0,
          letter: topLetter,
          colorId: isCursed ? 'CURSED' : topColor,
          wildcard: false,
          cursed: isCursed,
        },
        {
          dx: 0,
          dy: 1,
          letter: bottomLetter,
          colorId: isCursed ? 'CURSED' : bottomColor,
          wildcard: false,
          cursed: isCursed,
        },
      ],
    };
  }
}
