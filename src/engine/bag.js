import { PIECE_TYPES } from '../data/tetrominos.js';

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

    this._refillLetterBags();
    this._refillColorBag();
  }

  setLanguage(langPack, dictionarySet) {
    this.langPack = langPack;
    this.dictionarySet = dictionarySet;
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

  _drawBalancedLetter() {
    const vowels = this.langPack.vowels;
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

    if (vowels.has(ch)) {
      this.vowelStreak++;
      this.consonantStreak = 0;
    } else {
      this.consonantStreak++;
      this.vowelStreak = 0;
    }
    return ch;
  }

  nextPiece() {
    const colorType = this._drawColor();
    const isWildcard = this.pendingWildcards > 0;
    const isCursed = !isWildcard && this.pendingCursePieces > 0;

    let letter;
    if (isWildcard) {
      this.pendingWildcards--;
      letter = '*';
    } else if (isCursed) {
      this.pendingCursePieces--;
      letter = this.drawRareLetter();
    } else {
      letter = this._drawBalancedLetter();
    }

    return {
      type: colorType,
      size: 1,
      rotation: 0,
      isCursed,
      cells: [
        {
          dx: 0,
          dy: 0,
          letter,
          wildcard: isWildcard,
          cursed: isCursed,
        },
      ],
    };
  }
}
