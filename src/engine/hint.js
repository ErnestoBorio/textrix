import { dropPlacements } from './bag.js';
import { commonWordsOf } from './dictionary.js';
import { evaluateBoard } from './wordMatcher.js';
import { HINT_MIN_WORD_LEN } from '../config.js';

/**
 * Finds a word of HINT_MIN_WORD_LEN+ letters the falling piece can make by being
 * dropped somewhere on `grid`.
 * Everyday words win over odd ones, then longer words, then higher scores.
 * Spots above `dangerRow` are skipped, since landing there can end the game.
 * Returns { word, cells: [{ r, c, empty }] } or null; `empty` cells are the
 * ones the piece has to fill.
 */
export function findWordHint(grid, pieceCells, dictSet, langPack, level, dangerRow) {
  const common = commonWordsOf(dictSet);
  const tiles = pieceCells.map((cell) => ({
    letter: cell.letter,
    colorId: cell.cursed ? 'CURSED' : cell.colorId,
    type: cell.wildcard ? 'wildcard' : 'normal',
  }));
  const rank = (m) => (common.has(m.word) ? 1e9 : 0) + m.length * 1e6 + m.finalScore;

  let best = null;
  let bestRank = -1;
  for (const spots of dropPlacements(grid)) {
    if (spots.some(([r]) => r < dangerRow)) continue;
    const filled = new Set(spots.map(([r, c]) => `${r},${c}`));
    for (const order of [tiles, [tiles[1], tiles[0]]]) {
      const g = grid.map((row) => row.slice());
      spots.forEach(([r, c], i) => {
        g[r][c] = order[i];
      });
      for (const m of evaluateBoard(g, filled, dictSet, langPack, level, 1).matchedWords) {
        if (m.length < HINT_MIN_WORD_LEN) continue;
        const value = rank(m);
        if (value <= bestRank) continue;
        bestRank = value;
        best = {
          word: m.word,
          cells: m.cells.map(({ r, c }) => ({ r, c, empty: filled.has(`${r},${c}`) })),
        };
      }
    }
  }
  return best;
}
