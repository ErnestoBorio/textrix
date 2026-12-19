import {
  COLS,
  ROWS,
  MIN_WORD_LEN,
  MAX_WORD_LEN,
  WORD_LENGTH_MULT,
  TRIPLE_MATCH_FACTOR,
  MULT_COLOR_MATCH,
  MULT_CROSSWORD,
} from '../config.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function cellKey(r, c) {
  return `${r},${c}`;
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

  const alphabet = langPack.alphabet || ALPHABET;

  if (wildcardIndices.length === 1) {
    const wi = wildcardIndices[0];
    const prefix = pattern.slice(0, wi);
    const suffix = pattern.slice(wi + 1);
    let bestWord = null;
    let bestPts = -1;
    for (let a = 0; a < alphabet.length; a++) {
      const ch = alphabet[a];
      const candidate = prefix + ch + suffix;
      if (dictSet.has(candidate)) {
        const pts = langPack.letterPoints[ch] || 1;
        if (pts > bestPts) {
          bestPts = pts;
          bestWord = candidate;
        }
      }
    }
    return bestWord;
  }

  if (wildcardIndices.length === 2) {
    const [w1, w2] = wildcardIndices;
    const p1 = pattern.slice(0, w1);
    const p2 = pattern.slice(w1 + 1, w2);
    const p3 = pattern.slice(w2 + 1);
    let bestWord = null;
    let bestPts = -1;
    for (let a = 0; a < alphabet.length; a++) {
      const c1 = alphabet[a];
      const pt1 = langPack.letterPoints[c1] || 1;
      for (let b = 0; b < alphabet.length; b++) {
        const c2 = alphabet[b];
        const candidate = p1 + c1 + p2 + c2 + p3;
        if (dictSet.has(candidate)) {
          const pts = pt1 + (langPack.letterPoints[c2] || 1);
          if (pts > bestPts) {
            bestPts = pts;
            bestWord = candidate;
          }
        }
      }
    }
    return bestWord;
  }

  const chars = pattern.split('');
  const common = 'EAROTLISNCDUMP';
  let found = null;
  function dfs(idx) {
    if (found) return;
    if (idx === wildcardIndices.length) {
      const w = chars.join('');
      if (dictSet.has(w)) found = w;
      return;
    }
    const pos = wildcardIndices[idx];
    for (let k = 0; k < common.length; k++) {
      chars[pos] = common[k];
      dfs(idx + 1);
      if (found) return;
    }
  }
  dfs(0);
  return found;
}

/**
 * Checks if a slice of 3+ cells consists of identical real letters (wildcards '*' do not count).
 */
function resolveSameLetterRun(sliceCells) {
  if (sliceCells.length < MIN_WORD_LEN) return null;
  const first = sliceCells[0].cell.letter;
  if (first === '*') return null;
  for (let i = 1; i < sliceCells.length; i++) {
    if (sliceCells[i].cell.letter !== first) return null;
  }
  return first.repeat(sliceCells.length);
}

/**
 * Computes the intrinsic score of a word candidate so equal-length overlapping
 * words can be tie-broken by highest score & color multiplier.
 */
function scoreCandidate(word, sliceCells, langPack, isTriple = false) {
  let letterSum = 0;
  let firstColor = null;
  let sameColor = true;

  for (let i = 0; i < sliceCells.length; i++) {
    const cell = sliceCells[i].cell;
    letterSum += langPack.letterPoints[word[i]] || 1;
    if (firstColor === null) {
      firstColor = cell.colorId;
    } else if (cell.colorId !== firstColor) {
      sameColor = false;
    }
  }

  const colorMatch = sameColor && firstColor !== null;
  const wordFactor = WORD_LENGTH_MULT[word.length] || word.length * 14;
  const lenFactor = isTriple
    ? (word.length === 3 ? TRIPLE_MATCH_FACTOR : Math.round(wordFactor * 0.6))
    : wordFactor;
  const colorMult = colorMatch ? MULT_COLOR_MATCH : 1;
  const baseScore = Math.round(letterSum * lenFactor * colorMult);

  return {
    letterSum,
    lenFactor,
    colorMatch,
    colorMult,
    baseScore,
  };
}

/**
 * Given a contiguous run of letter cells along a single axis (H or V),
 * reading forward only (left-to-right or top-to-bottom), selects the optimal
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

      const word = resolveWord(slice, dictSet, langPack);
      const tripleWord = word ? null : resolveSameLetterRun(slice);

      if (!word && !tripleWord) continue;

      const chosenWord = word || tripleWord;
      const isTriple = !word;
      const chosenSlice = slice;
      const chosenInfo = scoreCandidate(chosenWord, slice, langPack, isTriple);

      byEnd[s + len].push({
        start: s,
        end: s + len,
        length: len,
        word: chosenWord,
        orientation,
        isTriple,
        usedWildcard: chosenSlice.some((item) => item.cell.letter === '*'),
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
 * Detects maximal words reading left-to-right (horizontal) or top-to-bottom
 * (vertical) intersecting `activeCells`, computes stacked
 * Scrabble multipliers, and identifies 5+ letter blast tiles and 6+ letter perks.
 */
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
  let earnedSlowTime = false;

  for (const m of matchedWords) {
    for (const pos of m.cells) {
      const k = cellKey(pos.r, pos.c);
      clearSet.add(k);
      wordCellSet.add(k);
    }
  }

  for (const m of matchedWords) {
    const badges = [];
    let extraMult = level * chainMult;

    if (m.isTriple) {
      badges.push(m.length === 3 ? 'TRIPLE' : m.length === 4 ? 'QUAD' : `${m.length}x MATCH`);
    }
    if (m.colorMatch) badges.push(`COLOR x${MULT_COLOR_MATCH}`);
    if (hasCrossword) {
      extraMult *= MULT_CROSSWORD;
      badges.push(`COMBO x${MULT_CROSSWORD}`);
    }
    if (chainMult > 1) {
      badges.push(`CHAIN x${chainMult}`);
    }

    const totalMult = +(
      m.colorMult *
      (hasCrossword ? MULT_CROSSWORD : 1) *
      chainMult
    ).toFixed(2);
    const finalScore = Math.round(m.baseScore * extraMult);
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

    // 4-letter perk: 4-way orthogonal blast; 5+ letter perk: 8-way (orthogonal + diagonal) blast
    if (m.length >= 4) {
      const isEightWay = m.length >= 5;
      badges.push(isEightWay ? 'BLAST+!' : 'BLAST!');
      const dirs = isEightWay
        ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
        : orthoDirs;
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

    // 4+ letter perk: Wildcard (*) earned on direct non-wildcard matches only (no wildcard chains or cascades);
    // 6+ letter words still grant brief slow-time
    const canEarnWildcard = m.length >= 4 && !m.usedWildcard && chainMult === 1;
    if (canEarnWildcard) {
      earnedWildcard = true;
    }
    if (m.length >= 6) {
      earnedSlowTime = true;
      badges.push(canEarnWildcard ? 'WILD+SLOW!' : 'SLOW!');
    } else if (canEarnWildcard) {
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
    earnedSlowTime,
  };
}
