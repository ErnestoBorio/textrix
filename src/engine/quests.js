import { QUEST_DURATION_PIECES } from '../config.js';
import { QUEST_THEMES } from '../data/quest-themes.js';

// Cache filtered per-language theme word sets against each loaded dictionary Set
const filteredThemeCache = new WeakMap();

export function getFilteredThemes(langCode, dictSet) {
  if (!dictSet) return {};
  let byLang = filteredThemeCache.get(dictSet);
  if (byLang && byLang[langCode]) return byLang[langCode];
  if (!byLang) {
    byLang = {};
    filteredThemeCache.set(dictSet, byLang);
  }
  const rawThemes = QUEST_THEMES[langCode] || QUEST_THEMES.en;
  const out = {};
  for (const [themeId, rawSet] of Object.entries(rawThemes)) {
    const valid = new Set();
    const shortList = [];
    for (const w of rawSet) {
      if (dictSet.has(w)) {
        valid.add(w);
        if (w.length <= 4) shortList.push(w);
      }
    }
    out[themeId] = { words: valid, shortWords: shortList };
  }
  byLang[langCode] = out;
  return out;
}

function hasStoneOnGrid(grid) {
  if (!grid) return false;
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] && grid[r][c].type === 'garbage') return true;
    }
  }
  return false;
}

function pickTargetLetter(langPack, grid) {
  const pts = langPack.letterPoints || {};
  const weights = langPack.letterWeights || {};
  // Prefer an interesting mid-value letter (2..5 pts) already present on the board so it's immediately playable
  const onBoard = [];
  if (grid) {
    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < grid[r].length; c++) {
        const cell = grid[r][c];
        if (!cell || cell.type === 'garbage' || cell.letter === '*') continue;
        const p = pts[cell.letter] || 1;
        if (p >= 2 && p <= 6 && weights[cell.letter] > 0) {
          onBoard.push(cell.letter);
        }
      }
    }
  }
  if (onBoard.length > 0 && Math.random() < 0.7) {
    return onBoard[Math.floor(Math.random() * onBoard.length)];
  }
  const pool = Object.keys(weights).filter((ch) => (pts[ch] || 1) >= 2 && (pts[ch] || 1) <= 6);
  if (pool.length > 0) {
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return 'S';
}

const THEME_META = {
  animal: { label: 'ANIMAL', bonusMult: 4 },
  food:   { label: 'FOOD',   bonusMult: 4 },
  nature: { label: 'NATURE', bonusMult: 4 },
  color:  { label: 'COLOR',  bonusMult: 4 },
};

const STRUCTURAL_POOL = [
  { id: 'diagonal',   label: 'DIAGONAL',   bonusMult: 3 },
  { id: 'backward',   label: 'BACKWARD',   bonusMult: 3 },
  { id: 'same_color', label: '1 COLOR',    bonusMult: 4 },
  { id: 'len4',       label: '4+ WORD',    bonusMult: 3 },
  { id: 'palindrome', label: 'PALINDROME', bonusMult: 4 },
  { id: 'combo',      label: '2+ COMBO',   bonusMult: 4 },
  { id: 'use_letter', label: 'USE LETTER', bonusMult: 3 },
];

/**
 * Picks a new 5-piece bonus quest, balancing concrete themes (ANIMAL/FOOD/NATURE/COLOR)
 * and structural arcade challenges while avoiding back-to-back repeats.
 */
export function createRandomQuest(langPack, dictSet, grid = null, lastQuestId = null) {
  const themes = getFilteredThemes(langPack.code, dictSet);
  const themeIds = Object.keys(THEME_META).filter(
    (id) => themes[id] && themes[id].shortWords.length >= 6
  );

  const structural = [...STRUCTURAL_POOL];
  if (hasStoneOnGrid(grid)) {
    structural.push({ id: 'break_rock', label: 'BREAK ROCK', bonusMult: 4 });
  }

  // ~50% semantic theme quest, ~50% structural arcade quest
  const pickTheme = themeIds.length > 0 && Math.random() < 0.52;
  let chosen = null;

  if (pickTheme) {
    const pool = themeIds.filter((id) => id !== lastQuestId);
    const id = (pool.length > 0 ? pool : themeIds)[Math.floor(Math.random() * (pool.length > 0 ? pool.length : themeIds.length))];
    const meta = THEME_META[id];
    chosen = {
      id,
      kind: 'theme',
      label: meta.label,
      bonusMult: meta.bonusMult,
      piecesLeft: QUEST_DURATION_PIECES,
      totalPieces: QUEST_DURATION_PIECES,
      targetLetter: null,
      themeWords: themes[id].words,
      themeShortWords: themes[id].shortWords,
      age: 0,
    };
  } else {
    const pool = structural.filter((q) => q.id !== lastQuestId);
    const base = (pool.length > 0 ? pool : structural)[Math.floor(Math.random() * (pool.length > 0 ? pool.length : structural.length))];
    const targetLetter = base.id === 'use_letter' ? pickTargetLetter(langPack, grid) : null;
    chosen = {
      id: base.id,
      kind: 'structural',
      label: targetLetter ? `USE "${targetLetter}"` : base.label,
      bonusMult: base.bonusMult,
      piecesLeft: QUEST_DURATION_PIECES,
      totalPieces: QUEST_DURATION_PIECES,
      targetLetter,
      themeWords: null,
      themeShortWords: null,
      age: 0,
    };
  }

  return chosen;
}

export function isPalindromeWord(word) {
  if (!word || word.length < 3) return false;
  for (let i = 0, j = word.length - 1; i < j; i++, j--) {
    if (word[i] !== word[j]) return false;
  }
  return true;
}

/**
 * Checks whether an evaluateBoard() result satisfies `quest`.
 * Returns the highest-scoring qualifying word object (or null if not satisfied).
 */
export function checkQuestMatch(quest, evalResult, cascadeChain = 1) {
  if (!quest || !evalResult || !evalResult.matchedWords || evalResult.matchedWords.length === 0) {
    return null;
  }

  const words = evalResult.matchedWords;

  if (quest.id === 'break_rock') {
    if (evalResult.brokenRockSet && evalResult.brokenRockSet.size > 0) {
      return words.reduce((best, w) => (w.finalScore > best.finalScore ? w : best), words[0]);
    }
    return null;
  }

  if (quest.id === 'combo') {
    if (evalResult.hasCrossword || words.length >= 2 || cascadeChain >= 2) {
      return words.reduce((best, w) => (w.finalScore > best.finalScore ? w : best), words[0]);
    }
    return null;
  }

  let bestMatch = null;
  for (const m of words) {
    let ok = false;
    if (quest.kind === 'theme' && quest.themeWords) {
      ok = !m.isTriple && quest.themeWords.has(m.word);
    } else if (quest.id === 'diagonal') {
      ok = Boolean(m.isDiagonal);
    } else if (quest.id === 'backward') {
      ok = Boolean(m.isBackward);
    } else if (quest.id === 'same_color') {
      ok = Boolean(m.colorMatch);
    } else if (quest.id === 'len4') {
      ok = !m.isTriple && m.length >= 4;
    } else if (quest.id === 'palindrome') {
      ok = !m.isTriple && isPalindromeWord(m.word);
    } else if (quest.id === 'use_letter' && quest.targetLetter) {
      ok = !m.isTriple && m.word.includes(quest.targetLetter);
    }

    if (ok && (!bestMatch || m.finalScore > bestMatch.finalScore)) {
      bestMatch = m;
    }
  }

  return bestMatch;
}
