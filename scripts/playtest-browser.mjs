#!/usr/bin/env node
/**
 * Plays the built game (dist/textrix.html) in headless Chrome with real key
 * presses, using the same placement planner as scripts/playtest.mjs.
 *
 *   npm run build && node scripts/playtest-browser.mjs [--bot casual] [--minutes 5] [--port 9300] [--shots dir]
 *
 * Runs in real time. Each finished game is printed as one JSON line; the run
 * ends after --minutes (a game still going is reported as unfinished).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGUAGES } from '../src/data/languages.js';
import { loadDictionary } from '../src/engine/dictionary.js';
import { PROFILES, choosePlacement, subsetDict } from './playtest.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const BOT = arg('bot', 'casual');
const MINUTES = Number(arg('minutes', 5));
const PORT = Number(arg('port', 9300));
const SHOTS = arg('shots', null);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const userDir = mkdtempSync(path.join(tmpdir(), 'textrix-chrome-'));
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${userDir}`,
  '--no-first-run',
  '--mute-audio',
  '--window-size=1280,960',
  'about:blank',
], { stdio: 'ignore' });

async function cdpConnect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('Chrome did not start');
}

const wsUrl = await cdpConnect();
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let msgId = 0;
const pending = new Map();
const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
  }
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++msgId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  return r.result?.result?.value;
};
const KEYS = {
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, KeyM: 77,
};
const key = (type, code) =>
  send('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: KEYS[code], nativeVirtualKeyCode: KEYS[code] });
const tap = async (code) => {
  await key('keyDown', code);
  await key('keyUp', code);
};

await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setFocusEmulationEnabled', { enabled: true }); // headless has no focused window; the game auto-pauses on blur
await send('Page.navigate', { url: pathToFileURL(path.join(ROOT, 'dist', 'textrix.html')).href });
await sleep(1500);

const lang = 'en';
const dict = (await loadDictionary(lang)).words;
const langPack = LANGUAGES[lang];
const profile = PROFILES[BOT];
let planDict = profile.vocab ? subsetDict(dict, profile.vocab) : dict;

const STATE_EXPR = `(() => {
  const a = window.__textrix; const b = a && a.boards[0];
  if (!a || a.screen !== 'playing' || !b) return { screen: a ? a.screen : 'none' };
  const strip = (c) => c && { letter: c.letter, colorId: c.colorId, type: c.type, cursed: c.cursed, wildcard: c.wildcard };
  return {
    screen: a.screen, state: b.state, spawned: b.piecesSpawned, score: b.score, level: b.level,
    words: b.wordsCount, playTime: b.playTime, dangerRow: b.dangerRow, longest: b.longestWord,
    grid: b.grid.map((row) => row.map(strip)),
    piece: b.activePiece && { x: b.activePiece.x, rotation: b.activePiece.rotation, cells: b.activePiece.cells.map(strip) },
    queue: b.nextQueue.map((p) => ({ cells: p.cells.map(strip) })),
  };
})()`;

const deadline = Date.now() + MINUTES * 60_000;
// Music off (M toggles it; the menu remembers the choice for every game)
if (await evaluate('window.__textrix.menuState.music')) await tap('KeyM');
await tap('Enter'); // start 1P from the menu
let lastSpawn = -1;
let plan = null;
let downHeld = false;
let games = 0;
let shot = 0;
const t0 = Date.now();
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

while (Date.now() < deadline) {
  const s = await evaluate(STATE_EXPR);
  if (!s || s.screen !== 'playing') {
    await sleep(100);
    continue;
  }
  if (s.state === 'gameover') {
    if (downHeld) { await key('keyUp', 'ArrowDown'); downHeld = false; }
    games++;
    console.log(JSON.stringify({ bot: BOT, finished: true, seconds: +s.playTime.toFixed(1), score: s.score, level: s.level, words: s.words, pieces: s.spawned, longest: s.longest, dangerRow: s.dangerRow }));
    await sleep(2500);
    await tap('Enter'); // play again
    if (profile.vocab) planDict = subsetDict(dict, profile.vocab);
    lastSpawn = -1;
    await sleep(800);
    continue;
  }
  if (s.state === 'playing' && s.piece && s.spawned !== lastSpawn) {
    lastSpawn = s.spawned;
    if (downHeld) { await key('keyUp', 'ArrowDown'); downHeld = false; }
    const board = {
      activePiece: { x: s.piece.x, cells: s.piece.cells },
      grid: s.grid,
      langPack,
      level: s.level,
      dangerRow: s.dangerRow,
      nextQueue: s.queue,
    };
    const target = profile.kind === 'random'
      ? { x: Math.floor(Math.random() * 8), rot: Math.floor(Math.random() * 4) }
      : choosePlacement(board, profile, planDict);
    plan = { x: target.x, rotLeft: target.rot, soft: Math.random() < profile.softDrop };
    await sleep(profile.think * 1000 * (0.6 + Math.random() * 0.8));
    continue;
  }
  if (plan && s.state === 'playing' && s.piece) {
    if (plan.rotLeft > 0) {
      plan.rotLeft--;
      await tap('ArrowUp');
    } else if (s.piece.x !== plan.x) {
      await tap(s.piece.x < plan.x ? 'ArrowRight' : 'ArrowLeft');
      plan.moves = (plan.moves || 0) + 1;
      if (plan.moves > 12) plan.x = s.piece.x; // blocked: drop here
    } else {
      if (plan.soft && !downHeld) { await key('keyDown', 'ArrowDown'); downHeld = true; }
      plan = null;
    }
    await sleep(profile.inputGap * 1000);
    continue;
  }
  await sleep(30);
}

const s = await evaluate(STATE_EXPR);
if (SHOTS) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(SHOTS, `${BOT}-end-${++shot}.png`), Buffer.from(r.result.data, 'base64'));
}
if (s && s.screen === 'playing') {
  console.log(JSON.stringify({ bot: BOT, finished: false, seconds: +s.playTime.toFixed(1), score: s.score, level: s.level, words: s.words, pieces: s.spawned, longest: s.longest, dangerRow: s.dangerRow }));
}
console.log(JSON.stringify({ bot: BOT, wallMinutes: +((Date.now() - t0) / 60000).toFixed(1), gamesFinished: games, consoleErrors }));
ws.close();
chrome.kill();
process.exit(0);
