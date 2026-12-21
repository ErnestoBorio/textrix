import {
  COLS,
  ROWS,
  MIN_WORD_LEN,
  MAX_WORD_LEN,
  WORD_LENGTH_MULT,
  MULT_CROSSWORD,
  MULT_SAME_COLOR,
  WILDCARD_MIN_WORD_LEN,
  BONUS_WORD_MIN_LEN,
} from '../config.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function cellKey(r, c) {
  return `${r},${c}`;
}

function isSameColor(slice) {
  const first = slice[0].cell.colorId;
  if (!first || first === 'CURSED') return false;
  return slice.every((item) => item.cell.colorId === first);
}

/**
 * Checks if a contiguous slice of cells forms a valid dictionary word,
 * supporting '*' wildcard blocks by testing A–Z substitutions and returning
 * the highest-scoring valid resolution.
 */
function resolveWord(sliceCells, dictSet, langPack) {
  const wildcardIndices = [];
  let pattern = '';
  for (let i = 0; i < sliceCells.length; i++) {
    const ch = sliceCells[i].cell.letter;
    if (ch === '*') wildcardIndices.push(i);
    pattern += ch;
  }

  if (wildcardIndices.length === 0) {
    return dictSet.has(pattern) ? pattern : null;
  }

  // Try every letter in every * and keep the highest-scoring dictionary word.
  const alphabet = langPack.alphabet || ALPHABET;
  const chars = pattern.split('');
  let bestWord = null;
  let bestPts = -1;
  function search(k, pts) {
    if (k === wildcardIndices.length) {
      const w = chars.join('');
      if (pts > bestPts && dictSet.has(w)) {
        bestPts = pts;
        bestWord = w;
      }
      return;
    }
    for (const ch of alphabet) {
      chars[wildcardIndices[k]] = ch;
      search(k + 1, pts + (langPack.letterPoints[ch] || 1));
    }
  }
  search(0, 0);
  return bestWord;
}

/**
 * Computes the intrinsic score of a word candidate so equal-length overlapping
 * words can be tie-broken by highest score.
 */
function scoreCandidate(word, langPack) {
  let letterSum = 0;
  for (let i = 0; i < word.length; i++) {
    letterSum += langPack.letterPoints[word[i]] || 1;
  }
  const lenFactor = WORD_LENGTH_MULT[word.length] || word.length * 14;
  const baseScore = Math.round(letterSum * lenFactor);
  return { letterSum, lenFactor, baseScore };
}

/**
 * Given a contiguous run of letter cells along a single axis (H or V),
 * read in either direction, selects the optimal
 * non-overlapping subset of valid maximal words covering activeCells:
 *   1. Maximizes total matched letter count
 *   2. Prefers the longest single word
 *   3. Breaks ties by highest score + multipliers
 */
function solveRun(run, activeCells, dictSet, langPack, orientation) {
  const n = run.length;
  if (n < MIN_WORD_LEN) return [];

  const byEnd = Array.from({ length: n + 1 }, () => []);

  for (let s = 0; s <= n - MIN_WORD_LEN; s++) {
    const maxLen = Math.min(MAX_WORD_LEN, n - s);
    let touchesActive = false;
    for (let len = 1; len <= maxLen; len++) {
      const idx = s + len - 1;
      if (activeCells.has(cellKey(run[idx].r, run[idx].c))) {
        touchesActive = true;
      }
      if (len < MIN_WORD_LEN || !touchesActive) continue;

      const slice = run.slice(s, s + len);
      // Wildcards (*) only count in 4+ letter words, so they aren't wasted on short ones
      if (len < WILDCARD_MIN_WORD_LEN && slice.some((item) => item.cell.letter === '*')) continue;

      // Read the slice both ways (L->R / R->L, T->B / B->T) and keep the better word
      const revSlice = slice.slice().reverse();
      const fwdWord = resolveWord(slice, dictSet, langPack);
      const revWord = resolveWord(revSlice, dictSet, langPack);
      if (!fwdWord && !revWord) continue;

      let chosenWord = fwdWord;
      let chosenSlice = slice;
      let chosenInfo = fwdWord ? scoreCandidate(fwdWord, langPack) : null;
      let isBackward = false;
      if (revWord && revWord !== fwdWord) {
        const revInfo = scoreCandidate(revWord, langPack);
        if (!chosenInfo || revInfo.baseScore > chosenInfo.baseScore) {
          chosenWord = revWord;
          chosenSlice = revSlice;
          chosenInfo = revInfo;
          isBackward = true;
        }
      }

      byEnd[s + len].push({
        start: s,
        end: s + len,
        length: len,
        word: chosenWord,
        orientation,
        isBackward,
        usedWildcard: chosenSlice.some((item) => item.cell.letter === '*'),
        sameColor: isSameColor(chosenSlice),
        cells: chosenSlice.map((item) => ({ r: item.r, c: item.c })),
        ...chosenInfo,
      });
    }
  }

  const dp = Array.from({ length: n + 1 }, () => ({
    letters: 0,
    maxLen: 0,
    score: 0,
    picks: [],
  }));

  function isBetter(a, b) {
    if (a.letters !== b.letters) return a.letters > b.letters;
    if (a.maxLen !== b.maxLen) return a.maxLen > b.maxLen;
    return a.score > b.score;
  }

  for (let i = 1; i <= n; i++) {
    let best = dp[i - 1];
    for (const cand of byEnd[i]) {
      const prev = dp[cand.start];
      const combined = {
        letters: prev.letters + cand.length,
        maxLen: Math.max(prev.maxLen, cand.length),
        score: prev.score + cand.baseScore,
        picks: [...prev.picks, cand],
      };
      if (isBetter(combined, best)) {
        best = combined;
      }
    }
    dp[i] = best;
  }

  return dp[n].picks;
}

/**
 * Detects maximal words along rows and columns, read either way,
 * intersecting `activeCells`, computes stacked
 * Scrabble multipliers, and identifies 4+ letter blast tiles.
 */
// `level` is kept in the signature for callers; it no longer multiplies scores.
export function evaluateBoard(grid, activeCells, dictSet, langPack, level, cascadeChain) {
  const activeRows = new Set();
  const activeCols = new Set();

  for (const key of activeCells) {
    const [rStr, cStr] = key.split(',');
    const r = Number(rStr);
    const c = Number(cStr);
    activeRows.add(r);
    activeCols.add(c);
  }

  const matchedWords = [];

  function scanLine(startR, startC, dr, dc, orientation) {
    let run = [];
    let r = startR;
    let c = startC;
    while (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
      const cell = grid[r][c];
      if (cell && cell.type !== 'garbage') {
        run.push({ r, c, cell });
      } else {
        if (run.length >= MIN_WORD_LEN) {
          matchedWords.push(...solveRun(run, activeCells, dictSet, langPack, orientation));
        }
        run = [];
      }
      r += dr;
      c += dc;
    }
    if (run.length >= MIN_WORD_LEN) {
      matchedWords.push(...solveRun(run, activeCells, dictSet, langPack, orientation));
    }
  }

  // 1. Horizontal (L->R)
  for (const r of activeRows) {
    scanLine(r, 0, 0, 1, 'H');
  }

  // 2. Vertical (T->B)
  for (const c of activeCols) {
    scanLine(0, c, 1, 0, 'V');
  }

  const hasCrossword = matchedWords.length >= 2;
  const chainMult = Math.max(1, cascadeChain);

  let totalWordScore = 0;
  const clearSet = new Set();
  const wordCellSet = new Set();
  const blastSet = new Set();
  const brokenRockSet = new Set();
  let earnedWildcard = false;

  for (const m of matchedWords) {
    for (const pos of m.cells) {
      const k = cellKey(pos.r, pos.c);
      clearSet.add(k);
      wordCellSet.add(k);
    }
  }

  for (const m of matchedWords) {
    const badges = [];
    // Short (3-letter) words score their letter points only: no multipliers at all
    const bonusEligible = m.length >= BONUS_WORD_MIN_LEN;
    const combo = bonusEligible && hasCrossword;
    const color = bonusEligible && m.sameColor;
    const chain = bonusEligible ? chainMult : 1;

    if (combo) badges.push(`COMBO x${MULT_CROSSWORD}`);
    if (color) badges.push(`COLOR x${MULT_SAME_COLOR}`);
    if (chain > 1) badges.push(`CHAIN x${chain}`);

    const totalMult = (combo ? MULT_CROSSWORD : 1) * (color ? MULT_SAME_COLOR : 1) * chain;
    const finalScore = Math.round(m.baseScore * totalMult);
    m.finalScore = finalScore;
    m.totalMult = totalMult;
    m.badges = badges;
    totalWordScore += finalScore;

    // Any match (including 3-letter) breaks orthogonally adjacent rock (garbage) blocks
    const orthoDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const pos of m.cells) {
      for (const [dr, dc] of orthoDirs) {
        const nr = pos.r + dr;
        const nc = pos.c + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
          const neighbor = grid[nr][nc];
          if (neighbor && neighbor.type === 'garbage') {
            const nk = cellKey(nr, nc);
            brokenRockSet.add(nk);
            clearSet.add(nk);
          }
        }
      }
    }

    // 4+ letter perk: blast all 8 neighbors (orthogonal + diagonal)
    if (m.length >= 4) {
      badges.push('BLAST!');
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (const pos of m.cells) {
        for (const [dr, dc] of dirs) {
          const nr = pos.r + dr;
          const nc = pos.c + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && grid[nr][nc]) {
            const nk = cellKey(nr, nc);
            if (!wordCellSet.has(nk)) {
              blastSet.add(nk);
              clearSet.add(nk);
            }
          }
        }
      }
    }

    // 4+ letter perk: Wildcard (*) earned on direct non-wildcard matches only (no wildcard chains or cascades)
    const canEarnWildcard = m.length >= 4 && !m.usedWildcard && chainMult === 1;
    if (canEarnWildcard) {
      earnedWildcard = true;
      badges.push('WILD!');
    }
  }

  return {
    matchedWords,
    totalWordScore,
    clearSet,
    blastSet,
    brokenRockSet,
    hasCrossword,
    earnedWildcard,
  };
}
