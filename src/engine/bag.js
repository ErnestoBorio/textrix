import { PIECE_TYPES } from '../data/tetrominos.js';

const FINISHER_BIAS_CHANCE = 0.28; // ~28% chance to deal a 2-letter piece that can finish a 4-letter word on the board
const BIGRAM_PAIR_CHANCE = 0.38;   // ~38% of remaining pieces use productive 2-letter syllables from the language's 4-letter words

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
  cached = { prefixToSuffixes, suffixToPrefixes, commonBigrams };
  dictIndexCache.set(dictionarySet, cached);
  return cached;
}

function isRealLetterCell(cell) {
  return Boolean(cell && cell.type !== 'garbage' && cell.letter && cell.letter !== '*');
}

function isColumnClearAbove(grid, row, col) {
  for (let r = 0; r <= row; r++) {
    if (grid[r][col] !== null) return false;
  }
  return true;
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
   * Scans the exposed surface of `grid` for open 2-letter stems (vertical or horizontal)
   * and returns a 2-letter pair that completes a real 4-letter word in one drop, or null.
   */
  _pickBoardFinisherPair(grid) {
    const idx = this.fourLetterIndex;
    if (!idx || !grid || grid.length === 0) return null;
    const rows = grid.length;
    const cols = grid[0].length;
    const candidates = [];

    // 1. Vertical column-top stems: dropping a 2-letter vertical piece on top completes 4 letters
    for (let c = 0; c < cols; c++) {
      let topR = -1;
      for (let r = 0; r < rows; r++) {
        if (grid[r][c] !== null) {
          topR = r;
          break;
        }
      }
      if (topR >= 2 && topR <= rows - 2) {
        const a = grid[topR][c];
        const b = grid[topR + 1][c];
        if (isRealLetterCell(a) && isRealLetterCell(b)) {
          const downStem = a.letter + b.letter;
          const upStem = b.letter + a.letter;
          const pres = idx.suffixToPrefixes.get(downStem);
          if (pres) {
            for (let k = 0; k < Math.min(4, pres.length); k++) {
              candidates.push(pres[Math.floor(Math.random() * pres.length)]);
            }
          }
          const sufs = idx.prefixToSuffixes.get(upStem);
          if (sufs) {
            for (let k = 0; k < Math.min(4, sufs.length); k++) {
              candidates.push(sufs[Math.floor(Math.random() * sufs.length)]);
            }
          }
        }
      }
    }

    // 2. Horizontal exposed stems: 2 adjacent letters with 2 reachable open slots on left or right
    for (let r = 2; r < rows; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        if (!isRealLetterCell(a) || !isRealLetterCell(b)) continue;

        const stem = a.letter + b.letter;
        const revStem = b.letter + a.letter;

        // Open right side (c+2, c+3) reachable from above
        if (c + 3 < cols && isColumnClearAbove(grid, r, c + 2) && isColumnClearAbove(grid, r, c + 3)) {
          const sufs = idx.prefixToSuffixes.get(stem);
          if (sufs) {
            for (let k = 0; k < Math.min(4, sufs.length); k++) {
              candidates.push(sufs[Math.floor(Math.random() * sufs.length)]);
            }
          }
          const revPres = idx.suffixToPrefixes.get(revStem);
          if (revPres) {
            for (let k = 0; k < Math.min(3, revPres.length); k++) {
              candidates.push(revPres[Math.floor(Math.random() * revPres.length)]);
            }
          }
        }

        // Open left side (c-2, c-1) reachable from above
        if (c - 2 >= 0 && isColumnClearAbove(grid, r, c - 2) && isColumnClearAbove(grid, r, c - 1)) {
          const pres = idx.suffixToPrefixes.get(stem);
          if (pres) {
            for (let k = 0; k < Math.min(4, pres.length); k++) {
              candidates.push(pres[Math.floor(Math.random() * pres.length)]);
            }
          }
          const revSufs = idx.prefixToSuffixes.get(revStem);
          if (revSufs) {
            for (let k = 0; k < Math.min(3, revSufs.length); k++) {
              candidates.push(revSufs[Math.floor(Math.random() * revSufs.length)]);
            }
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    const filtered = candidates.filter((p) => p !== this.lastAssistedPair);
    const pool = filtered.length > 0 ? filtered : candidates;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.lastAssistedPair = pick;
    return Math.random() < 0.5 ? [pick[0], pick[1]] : [pick[1], pick[0]];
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

  /**
   * Subtle quest-aware assist when a 5-piece quest is active so the player gets
   * natural opportunities in the queue without scripting the board.
   */
  _pickQuestAssistPair(activeQuest) {
    if (!activeQuest) return null;
    if (activeQuest.id === 'use_letter' && activeQuest.targetLetter && Math.random() < 0.38) {
      const other = this._drawBalancedLetter();
      return Math.random() < 0.5
        ? [activeQuest.targetLetter, other]
        : [other, activeQuest.targetLetter];
    }
    if (activeQuest.kind === 'theme' && activeQuest.themeShortWords && activeQuest.themeShortWords.length > 0 && Math.random() < 0.36) {
      const word = activeQuest.themeShortWords[Math.floor(Math.random() * activeQuest.themeShortWords.length)];
      const start = word.length <= 3
        ? (Math.random() < 0.5 ? 0 : 1)
        : (Math.random() < 0.5 ? 0 : 2);
      const a = word[start];
      const b = word[start + 1];
      if (a && b) {
        return Math.random() < 0.5 ? [a, b] : [b, a];
      }
    }
    return null;
  }

  nextPiece(grid = null, activeQuest = null) {
    const topColor = this._drawColor();
    const bottomColor = activeQuest && activeQuest.id === 'same_color' && Math.random() < 0.38
      ? topColor
      : this._drawColor();
    const isCursed = this.pendingCursePieces > 0;

    let topLetter;
    let bottomLetter;
    if (isCursed) {
      this.pendingCursePieces--;
      topLetter = this.drawRareLetter();
      bottomLetter = this.drawRareLetter();
    } else {
      let pair = this._pickQuestAssistPair(activeQuest);
      if (!pair && grid && Math.random() < FINISHER_BIAS_CHANCE) {
        pair = this._pickBoardFinisherPair(grid);
      }
      if (!pair && Math.random() < BIGRAM_PAIR_CHANCE) {
        pair = this._pickBigramPair();
      }
      if (pair) {
        [topLetter, bottomLetter] = pair;
        this._recordLetterStreak(topLetter);
        this._recordLetterStreak(bottomLetter);
      } else {
        topLetter = this._drawBalancedLetter();
        bottomLetter = this._drawBalancedLetter();
      }
    }

    // Wildcards (*) are never previewed in the upcoming queue; Board morphs a cell on spawn.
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
