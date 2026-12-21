#!/usr/bin/env node
/**
 * Bot playtester: plays many 1P games on the real engine (Board, bag, word
 * matcher) with simulated time and reports how the games went.
 *
 *   node scripts/playtest.mjs [--games 40] [--lang en] [--bots random,novice,casual,greedy,expert] [--max-min 20] [--json out.json]
 *
 * Bots press the same inputs a player has (rotate, move, soft drop) and the
 * --no-finisher turns off the bag's word-finisher helper.
 * Board runs at 60 fps, so pieces keep falling while a bot "thinks".
 *   random  - random column and rotation, no thinking
 *   weak    - knows few words, very slow, never soft-drops, misplays a lot
 *   novice  - sees only part of the 3-4 letter vocabulary, slow, often misplays
 *   casual  - knows most short words, some long ones, human speed, misplays sometimes
 *   greedy  - knows every word, takes the best immediate score, else keeps the stack low
 *   expert  - greedy plus a look at the next piece (2-ply), fast hands
 */
import { COLS, ROWS, TILE, MIN_WORD_LEN } from '../src/config.js';
import { LANGUAGES } from '../src/data/languages.js';
import { loadDictionary } from '../src/engine/dictionary.js';
import { evaluateBoard } from '../src/engine/wordMatcher.js';
import { Board } from '../src/engine/board.js';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROT = [
  [{ dx: 0, dy: 0 }, { dx: 0, dy: 1 }],
  [{ dx: 1, dy: 1 }, { dx: 0, dy: 1 }],
  [{ dx: 0, dy: 1 }, { dx: 0, dy: 0 }],
  [{ dx: 0, dy: 1 }, { dx: 1, dy: 1 }],
];

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
  }, [])
);
const GAMES = Number(args.games || 40);
const LANG = args.lang || 'en';
const BOTS = (args.bots || 'random,weak,novice,casual,greedy,expert').split(',');
const MAX_SEC = Number(args['max-min'] || 20) * 60;
const DT = 1 / 60;

// ---------- deterministic-ish helpers ----------
const rand = Math.random;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

// ---------- vocabulary models ----------
function subsetDict(full, keepByLen) {
  const s = new Set();
  for (const w of full) {
    const p = keepByLen(w.length);
    if (rand() < p) s.add(w);
  }
  return s;
}

const PROFILES = {
  weak: { kind: 'greedy', vocab: (n) => (n === 3 ? 0.2 : n === 4 ? 0.05 : 0), think: 2.0, inputGap: 0.2, softDrop: 0, blunder: 0.4, lookahead: false },
  random: { kind: 'random', think: 0, inputGap: 0.05, softDrop: 0.5 },
  novice: { kind: 'greedy', vocab: (n) => (n === 3 ? 0.35 : n === 4 ? 0.2 : n === 5 ? 0.05 : 0), think: 1.4, inputGap: 0.16, softDrop: 0.3, blunder: 0.25, lookahead: false },
  casual: { kind: 'greedy', vocab: (n) => (n === 3 ? 0.75 : n === 4 ? 0.6 : n === 5 ? 0.35 : n === 6 ? 0.15 : 0.05), think: 0.9, inputGap: 0.11, softDrop: 0.7, blunder: 0.1, lookahead: false },
  greedy: { kind: 'greedy', vocab: null, think: 0.3, inputGap: 0.06, softDrop: 1, blunder: 0, lookahead: false },
  expert: { kind: 'greedy', vocab: null, think: 0.3, inputGap: 0.05, softDrop: 1, blunder: 0, lookahead: true },
};

// ---------- offline placement simulation ----------
function cloneGrid(g) {
  return g.map((row) => row.map((c) => (c ? { ...c } : null)));
}

function landingRow(grid, x, cells) {
  // returns the anchor row where the piece rests if dropped straight down, or null if it can't fit
  const fits = (row) =>
    cells.every(({ dx, dy }) => {
      const c = x + dx;
      const r = row + dy;
      if (c < 0 || c >= COLS || r >= ROWS) return false;
      return r < 0 || grid[r][c] === null;
    });
  if (!fits(0)) return null;
  let r = 0;
  while (fits(r + 1)) r++;
  return r;
}

/** Drops the piece and resolves all clears and cascades. */
function resolvePlacement(grid, x, rot, letters, dict, lang, level) {
  const cells = ROT[rot];
  const row = landingRow(grid, x, cells);
  if (row === null) return null;
  const g = cloneGrid(grid);
  const active = new Set();
  let toppedOut = false;
  cells.forEach(({ dx, dy }, i) => {
    const r = row + dy;
    if (r < 0) {
      toppedOut = true;
      return;
    }
    g[r][x + dx] = { ...letters[i] };
    active.add(`${r},${x + dx}`);
  });
  let chain = 1;
  let score = 0;
  let words = [];
  let blasts = 0;
  let scan = active;
  for (let guard = 0; guard < 30; guard++) {
    const res = evaluateBoard(g, scan, dict, lang, level, chain);
    if (res.matchedWords.length === 0) break;
    score += res.totalWordScore;
    words.push(...res.matchedWords.map((m) => m.word));
    blasts += res.blastSet.size;
    for (const k of res.metalSet || []) {
      const [r, c] = k.split(',').map(Number);
      g[r][c] = { ...g[r][c], metal: true, colorId: 'METAL' };
    }
    for (const k of res.clearSet) {
      const [r, c] = k.split(',').map(Number);
      g[r][c] = null;
    }
    const moved = new Set();
    for (let c = 0; c < COLS; c++) {
      let w = ROWS - 1;
      for (let r = ROWS - 1; r >= 0; r--) {
        if (g[r][c]) {
          if (r !== w) {
            g[w][c] = g[r][c];
            g[r][c] = null;
            moved.add(`${w},${c}`);
          }
          w--;
        }
      }
    }
    if (moved.size === 0) break;
    scan = moved;
    chain++;
  }
  return { grid: g, score, words, blasts, chain, toppedOut };
}

function boardShape(grid, dangerRow) {
  const heights = [];
  let holes = 0;
  for (let c = 0; c < COLS; c++) {
    let top = ROWS;
    for (let r = 0; r < ROWS; r++) if (grid[r][c]) { top = r; break; }
    heights.push(ROWS - top);
    for (let r = top; r < ROWS; r++) if (!grid[r][c]) holes++;
  }
  const maxH = Math.max(...heights);
  let bump = 0;
  for (let c = 1; c < COLS; c++) bump += Math.abs(heights[c] - heights[c - 1]);
  const room = ROWS - dangerRow - maxH; // rows left below the danger line
  return { maxH, sumH: heights.reduce((a, b) => a + b, 0), bump, holes, room };
}

function shapeCost(shape) {
  let cost = shape.sumH * 1.0 + shape.bump * 1.5 + shape.maxH * 2;
  if (shape.room < 4) cost += (4 - shape.room) * 60;
  if (shape.room < 1) cost += 1000;
  return cost;
}

function enumeratePlacements(grid) {
  const out = [];
  for (let rot = 0; rot < 4; rot++) {
    const span = rot === 1 || rot === 3 ? COLS - 1 : COLS;
    for (let x = 0; x < span; x++) out.push({ x, rot });
  }
  return out;
}

function lettersOf(pieceCells) {
  // pieceCells are the queue piece's cells in spawn orientation (A, B)
  return pieceCells.map((c) => ({
    letter: c.letter,
    colorId: c.cursed ? 'CURSED' : c.colorId,
    type: c.wildcard ? 'wildcard' : 'normal',
    cursed: c.cursed,
  }));
}

function choosePlacement(board, profile, planDict) {
  const p = board.activePiece;
  const letters = lettersOf(p.cells);
  const lang = board.langPack;
  const options = [];
  let anyWordAvailable = false;
  for (const { x, rot } of enumeratePlacements(board.grid)) {
    const res = resolvePlacement(board.grid, x, rot, letters, planDict, lang, board.level);
    if (!res) continue;
    if (res.score > 0) anyWordAvailable = true;
    let value = res.score - shapeCost(boardShape(res.grid, board.dangerRow)) * 3;
    if (res.toppedOut) value -= 1e6;
    if (profile.lookahead && board.nextQueue[0]) {
      const nl = lettersOf(board.nextQueue[0].cells);
      let best2 = -Infinity;
      for (const o2 of enumeratePlacements(res.grid)) {
        const r2 = resolvePlacement(res.grid, o2.x, o2.rot, nl, planDict, lang, board.level);
        if (!r2) continue;
        const v2 = r2.score - shapeCost(boardShape(r2.grid, board.dangerRow)) * 3;
        if (v2 > best2) best2 = v2;
      }
      value = res.score + 0.6 * (best2 === -Infinity ? -1e5 : best2);
    }
    options.push({ x, rot, value, res });
  }
  options.sort((a, b) => b.value - a.value);
  if (options.length === 0) return { x: p.x, rot: 0, anyWordAvailable };
  let choice = options[0];
  if (profile.blunder && rand() < profile.blunder) choice = pick(options.slice(0, Math.min(6, options.length)));
  return { ...choice, anyWordAvailable };
}

// ---------- one game ----------
function playGame(dictWords, langPack, botName) {
  const profile = PROFILES[botName];
  const planDict = profile.vocab ? subsetDict(dictWords, profile.vocab) : dictWords;

  const stats = {
    words: [],
    chains: 0,
    maxChain: 0,
    blastWords: 0,
    pieces: 0,
    piecesWithWordAvailable: 0, // per full dictionary
    dangerTime: 0,
    longestDrought: 0, // pieces in a row without a word
    wildcardsSeen: 0,
    levelTimes: {},
  };
  let drought = 0;
  let wordsAtSpawn = 0;

  const board = new Board(0, langPack, dictWords, {
    onMatch: (_i, summary) => {
      for (const w of summary.words) {
        stats.words.push(w.word);
        if (w.length >= 4) stats.blastWords++;
      }
      if (summary.cascadeChain > 1) stats.chains++;
      stats.maxChain = Math.max(stats.maxChain, summary.cascadeChain);
    },
  });

  if (args['no-finisher']) board.bag._pickBoardFinisherPair = () => null;
  let plan = null; // { x, rot, t, inputs: [...], nextInputAt }
  let lastPiece = null;
  let t = 0;
  while (board.state !== 'gameover' && t < MAX_SEC) {
    if (board.state === 'playing' && board.activePiece && board.activePiece !== lastPiece) {
      // new piece spawned
      lastPiece = board.activePiece;
      stats.pieces++;
      if (lastPiece.cells.some((c) => c.wildcard)) stats.wildcardsSeen++;
      if (board.wordsCount > wordsAtSpawn) drought = 0;
      else drought++;
      stats.longestDrought = Math.max(stats.longestDrought, drought);
      wordsAtSpawn = board.wordsCount;

      let target;
      if (profile.kind === 'random') {
        target = { x: Math.floor(rand() * COLS), rot: Math.floor(rand() * 4) };
      } else {
        target = choosePlacement(board, profile, planDict);
      }
      // Is a word available at all (with the full dictionary)?
      if (profile.kind !== 'random' && profile.vocab === null) {
        if (target.anyWordAvailable) stats.piecesWithWordAvailable++;
      } else {
        const full = choosePlacement(board, { kind: 'greedy' }, dictWords);
        if (full.anyWordAvailable) stats.piecesWithWordAvailable++;
      }
      const inputs = [];
      for (let i = 0; i < target.rot; i++) inputs.push('rot');
      plan = { target, inputs, nextInputAt: t + profile.think * (0.6 + rand() * 0.8), soft: rand() < profile.softDrop, done: false };
    }

    if (plan && board.state === 'playing' && board.activePiece === lastPiece && !plan.done && t >= plan.nextInputAt) {
      const p = board.activePiece;
      if (plan.inputs.length) {
        plan.inputs.shift();
        board.rotateActivePiece();
      } else if (p.x !== plan.target.x) {
        // target x was computed for an anchor at the rotation's dx origin; board.x is the same anchor
        const ok = board.moveHorizontal(Math.sign(plan.target.x - p.x));
        if (!ok) plan.done = true; // blocked: give up and drop here
      } else {
        plan.done = true;
      }
      plan.nextInputAt = t + profile.inputGap;
    }
    board.setSoftDrop(Boolean(plan && plan.done && plan.soft));

    board.update(DT);
    t += DT;
    if (board.isDangerAlert()) stats.dangerTime += DT;
    stats.levelTimes[board.level] ??= +t.toFixed(1);
  }

  return {
    bot: botName,
    timedOut: board.state !== 'gameover',
    seconds: +board.playTime.toFixed(1),
    score: board.score,
    level: board.level,
    words: stats.words.length,
    wordList: stats.words,
    pieces: stats.pieces,
    maxChain: stats.maxChain,
    chainEvents: stats.chains,
    blastWords: stats.blastWords,
    longestWord: board.longestWord,
    longestDrought: stats.longestDrought,
    wordAvailableRate: stats.pieces ? stats.piecesWithWordAvailable / stats.pieces : 0,
    dangerShare: board.playTime ? stats.dangerTime / board.playTime : 0,
    wildcards: stats.wildcardsSeen,
    finalDangerRow: board.dangerRow,
    levelTimes: stats.levelTimes,
  };
}

// ---------- report ----------
const q = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const fmt = (n, d = 1) => (Number.isInteger(n) && d === 0 ? String(n) : n.toFixed(d));

async function main() {
  const entry = await loadDictionary(LANG);
  const langPack = LANGUAGES[LANG];
  const all = [];
  for (const bot of BOTS) {
    const t0 = Date.now();
    const games = [];
    for (let i = 0; i < GAMES; i++) games.push(playGame(entry.words, langPack, bot));
    all.push(...games);
    const secs = games.map((g) => g.seconds);
    const lens = games.flatMap((g) => g.wordList.map((w) => w.length));
    const lenHist = {};
    for (const l of lens) lenHist[l] = (lenHist[l] || 0) + 1;
    const freq = {};
    for (const w of games.flatMap((g) => g.wordList)) freq[w] = (freq[w] || 0) + 1;
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w, n]) => `${w}:${n}`).join(' ');
    console.log(`\n=== ${bot} (${GAMES} games, ${LANG}, ${((Date.now() - t0) / 1000).toFixed(0)}s wall) ===`);
    console.log(`survival s   median ${fmt(q(secs, 0.5))}  p10 ${fmt(q(secs, 0.1))}  p90 ${fmt(q(secs, 0.9))}  timed out ${games.filter((g) => g.timedOut).length}`);
    console.log(`score        median ${q(games.map((g) => g.score), 0.5)}  p90 ${q(games.map((g) => g.score), 0.9)}  max ${Math.max(...games.map((g) => g.score))}`);
    console.log(`level        median ${q(games.map((g) => g.level), 0.5)}  max ${Math.max(...games.map((g) => g.level))}`);
    console.log(`words/game   median ${q(games.map((g) => g.words), 0.5)}  words/min ${fmt(mean(games.map((g) => (g.words / Math.max(1, g.seconds)) * 60)))}`);
    console.log(`pieces/game  median ${q(games.map((g) => g.pieces), 0.5)}  pieces per word ${fmt(mean(games.filter((g) => g.words).map((g) => g.pieces / g.words)))}`);
    console.log(`word avail   ${fmt(100 * mean(games.map((g) => g.wordAvailableRate)))}% of pieces had a word-making placement`);
    console.log(`drought      median longest ${q(games.map((g) => g.longestDrought), 0.5)} pieces without a word`);
    console.log(`danger       ${fmt(100 * mean(games.map((g) => g.dangerShare)))}% of time in the danger alert`);
    console.log(`chains       ${fmt(mean(games.map((g) => g.chainEvents)))} cascade events/game, max chain ${Math.max(...games.map((g) => g.maxChain))}`);
    console.log(`blast words  ${fmt(mean(games.map((g) => g.blastWords)))} /game   wildcards ${fmt(mean(games.map((g) => g.wildcards)))} /game`);
    console.log(`length hist  ${Object.entries(lenHist).map(([k, v]) => `${k}:${fmt((100 * v) / Math.max(1, lens.length), 0)}%`).join(' ')}`);
    console.log(`longest      ${games.map((g) => g.longestWord).sort((a, b) => b.length - a.length).slice(0, 5).join(' ')}`);
    console.log(`top words    ${top}`);
    console.log(`danger row at end: median ${q(games.map((g) => g.finalDangerRow), 0.5)}`);
  }
  if (args.json) writeFileSync(args.json, JSON.stringify(all.map(({ wordList, ...g }) => ({ ...g, wordList })), null, 1));
}

export { PROFILES, choosePlacement, subsetDict };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
