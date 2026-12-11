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
      topLetter = this._drawBalancedLetter();
      bottomLetter = this._drawBalancedLetter();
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
