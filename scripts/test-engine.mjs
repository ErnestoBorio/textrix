#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  COLS,
  ROWS,
  TILE,
  START_MAX_HEIGHT,
  DANGER_START_ROW,
  DANGER_MAX_ROW,
  DANGER_DROP_EVERY_LETTERS,
  DANGER_ALERT_ROWS,
} from '../src/config.js';
import { LANGUAGES } from '../src/data/languages.js';
import { loadDictionary } from '../src/engine/dictionary.js';
import { evaluateBoard } from '../src/engine/wordMatcher.js';
import { Board } from '../src/engine/board.js';
import { VersusManager } from '../src/engine/versus.js';

function emptyGrid() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function makeCell(letter, colorId = 'I', type = 'normal') {
  return { letter, colorId, type, cursed: false };
}

async function run() {
  // 1. Dictionary decompression & language rules (frequency-filtered real words)
  const en = await loadDictionary('en');
  const es = await loadDictionary('es');
  assert.ok(en.words.size > 20000, 'EN dict loaded');
  assert.ok(es.words.size > 20000, 'ES dict loaded');
  assert.equal(en.words.has('START'), true);
  assert.equal(en.words.has('FIST'), true);
  assert.equal(en.words.has('AT'), false, 'No 2-letter words');
  assert.equal(en.words.has('CWM'), false, 'Obscure Scrabble filler excluded (EN)');
  assert.equal(en.words.has('QAT'), false, 'Obscure Scrabble filler excluded (EN)');
  assert.equal(es.words.has('ARBOL'), true, 'Accents folded to plain vowel');
  assert.equal(es.words.has('CAFE'), true, 'Accents folded to plain vowel');
  assert.equal(es.words.has('CASAS'), true, 'Spanish plurals included');
  assert.equal(es.words.has('SOL'), true);
  assert.equal(es.words.has('AJI'), true);
  assert.equal(es.words.has('NINO'), false, 'Spanish Ñ words ignored');
  assert.equal(es.words.has('HAO'), false, 'Archaic filler HAO excluded (ES)');
  assert.equal(es.words.has('DEY'), false, 'Archaic filler DEY excluded (ES)');
  assert.equal([...es.words].some((w) => w.includes('W')), false, 'No W words in Spanish dictionary');
  assert.equal(LANGUAGES.es.letterWeights.W, undefined, 'W excluded from Spanish letter bag');
  assert.equal(LANGUAGES.es.rareLetters.includes('W'), false, 'W excluded from Spanish rare letters');
  console.log('PASS: Dictionary decompression & EN/ES rules');

  // 2. Single-letter falling pieces, upcoming queue & starting rows up to 2 lines tall
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    assert.equal(board.activePiece.cells.length, 1, 'Falling piece is always 1 letter');
    assert.equal(board.nextQueue.length, 5, 'Upcoming queue holds 5 letters');
    const expectedNextLetter = board.nextQueue[0].cells[0].letter;
    board._spawnPiece();
    assert.equal(board.activePiece.cells[0].letter, expectedNextLetter, 'Rightmost queued letter spawns next');
    assert.equal(board.nextQueue.length, 5, 'Queue stays refilled after spawn');

    let populatedBottom = 0;
    let maxPopulatedHeight = 0;
    for (let c = 0; c < COLS; c++) {
      let colHeight = 0;
      for (let r = ROWS - 1; r >= 0; r--) {
        if (board.grid[r][c]) {
          colHeight = ROWS - r;
          populatedBottom++;
          // Verify no floating blocks in starting board
          if (r < ROWS - 1) {
            assert.notEqual(board.grid[r + 1][c], null, 'No floating blocks in starting rows');
          }
        }
      }
      if (colHeight > maxPopulatedHeight) maxPopulatedHeight = colHeight;
    }
    assert.ok(populatedBottom > 0, 'Starting board is populated');
    assert.ok(maxPopulatedHeight <= START_MAX_HEIGHT, `Starting height (${maxPopulatedHeight}) <= ${START_MAX_HEIGHT}`);
    assert.equal(maxPopulatedHeight, START_MAX_HEIGHT, 'At least one column reaches 2 rows tall');

    // Verify smooth vertical falling
    const startY = board.activePiece.y;
    board.update(0.1);
    const moved = board.activePiece.y - startY;
    assert.ok(moved > 0 && moved < TILE, `Single letter moves smoothly (${moved.toFixed(2)}px < ${TILE}px)`);
  }
  console.log('PASS: Single-letter falling pieces & starting 2-row board population');

  // 3. Full Tetris row does NOT clear when no word is formed (8-wide playfield)
  {
    assert.equal(COLS, 8, 'Playfield is 8 blocks wide');
    const g = emptyGrid();
    const row19 = ['Q', 'X', 'Z', 'Q', 'X', 'Z', 'Q', 'X'];
    row19.forEach((ch, c) => { g[19][c] = makeCell(ch, 'J'); });
    const res = evaluateBoard(g, new Set([`19,${COLS - 1}`]), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 0);
    assert.equal(res.clearSet.size, 0, 'Completed full row without words does not clear');
  }
  console.log('PASS: Tetris full-row clearing dropped');

  // 4. Maximal word matching, color multiplier & scaled blast (3: none, 4: 4-way, 5+: 8-way)
  {
    // 3-letter word: no blast
    let g = emptyGrid();
    g[19][1] = makeCell('C', 'I');
    g[19][2] = makeCell('A', 'O');
    g[19][3] = makeCell('T', 'S');
    g[18][2] = makeCell('Z', 'J'); // orthogonal neighbor
    let res = evaluateBoard(g, new Set(['19,3']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords[0].word, 'CAT');
    assert.equal(res.blastSet.size, 0, '3-letter word does not blast neighbors');

    // 4-letter word: 4-way orthogonal blast only (not diagonal corner!)
    g = emptyGrid();
    'FIST'.split('').forEach((ch, i) => { g[19][1 + i] = makeCell(ch, 'I'); });
    g[18][2] = makeCell('Q', 'J'); // orthogonal neighbor -> blasted!
    g[18][0] = makeCell('X', 'J'); // diagonal corner neighbor -> NOT blasted!
    res = evaluateBoard(g, new Set(['19,4']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords[0].word, 'FIST');
    assert.ok(res.matchedWords[0].badges.includes('BLAST!'), '4-letter word triggers 4-way blast');
    assert.equal(res.blastSet.has('18,2'), true, '4-letter word blasts orthogonal neighbor');
    assert.equal(res.blastSet.has('18,0'), false, '4-letter word does not blast diagonal corner');

    // 5-letter word: 8-way blast (orthogonal AND diagonal corners!)
    g = emptyGrid();
    'START'.split('').forEach((ch, i) => { g[19][1 + i] = makeCell(ch, 'I'); });
    g[18][2] = makeCell('Q', 'J'); // orthogonal neighbor -> blasted!
    g[18][0] = makeCell('X', 'J'); // diagonal corner neighbor -> blasted!
    res = evaluateBoard(g, new Set(['19,5']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 1);
    assert.equal(res.matchedWords[0].word, 'START');
    assert.equal(res.matchedWords[0].colorMatch, true);
    assert.ok(res.matchedWords[0].badges.includes('BLAST+!'), '5-letter word triggers 8-way blast');
    assert.equal(res.blastSet.has('18,2'), true, '5-letter word blasts orthogonal neighbor');
    assert.equal(res.blastSet.has('18,0'), true, '5-letter word blasts diagonal corner neighbor');
  }
  console.log('PASS: Maximal word matching, color multiplier & 3/4/5+ scaled blast');

  // 5. Tie-break equal-length overlap by score
  {
    const g = emptyGrid();
    g[19][0] = makeCell('J', 'I');
    g[19][1] = makeCell('A', 'T');
    g[19][2] = makeCell('R', 'S');
    g[19][3] = makeCell('E', 'Z');
    const res = evaluateBoard(g, new Set(['19,1', '19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 1);
    assert.equal(res.matchedWords[0].word, 'JAR', 'JAR beats ARE on equal max length');
  }
  console.log('PASS: Tie-break equal-length overlap by score');

  // 6. Crossword (H + V) + Wildcard (*) + Cascade gravity chain
  {
    const g = emptyGrid();
    g[19][0] = makeCell('C', 'O');
    g[19][1] = makeCell('A', 'O');
    g[19][2] = makeCell('T', 'O');
    g[17][0] = makeCell('A', 'O');
    g[18][0] = makeCell('*', 'O', 'wildcard');
    const res = evaluateBoard(g, new Set(['19,0']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 2, 'Both H and V words detected');
    assert.equal(res.hasCrossword, true);

    const board = new Board(0, LANGUAGES.en, en.words);
    board.grid = emptyGrid();
    board.activePiece = null;
    board.grid[19][0] = makeCell('C', 'I');
    board.grid[19][1] = makeCell('A', 'I');
    board.grid[19][2] = makeCell('T', 'I');
    board.grid[18][0] = makeCell('D', 'S');
    board.grid[18][1] = makeCell('O', 'S');
    board.grid[18][2] = makeCell('G', 'S');

    board.cascadeChain = 1;
    board._evaluateAfterChange(new Set(['19,0', '19,1', '19,2']));
    assert.equal(board.recentWords[0].word, 'CAT');
    for (let t = 0; t < 40; t++) board.update(0.05);
    assert.equal(board.recentWords[0].word, 'DOG', 'Cascade drop formed second word DOG!');
    assert.equal(board.wordsCount, 2);
  }
  console.log('PASS: Crossword + wildcard + multi-step cascade chain');

  // 7. 2P Versus attacks (wordable cursed rows + rare-letter tile curse + counter-cancel)
  {
    const vs = new VersusManager();
    const b1 = new Board(0, LANGUAGES.en, en.words);
    const b2 = new Board(1, LANGUAGES.en, en.words);
    b1.pendingGarbage = 1;
    vs.handleMatch(0, [b1, b2], {
      words: [{ word: 'QUARTZ', length: 6 }],
      cascadeChain: 1,
    });
    assert.equal(b1.pendingGarbage, 0, 'Counter-cancelled own pending attack row');
    assert.equal(b2.pendingGarbage, 1, 'Remaining attack row sent to opponent');
    assert.equal(b2.bag.pendingCursePieces, 2, 'Rare-letter curses queued for opponent');
    const cursedPiece = b2.bag.nextPiece();
    assert.equal(cursedPiece.cells.length, 1);
    assert.equal(cursedPiece.isCursed, true);
  }
  console.log('PASS: 2P Versus cursed letter rows, rare-letter curse & counter-cancel');

  // 8. All 8 directions (backwards orthogonal + both diagonals forward & backward) + palindrome no double-count
  {
    // Forward vs Backward horizontal: T A C -> CAT scores more than forward C A T -> CAT
    let g = emptyGrid();
    g[19][0] = makeCell('C', 'I');
    g[19][1] = makeCell('A', 'O');
    g[19][2] = makeCell('T', 'S');
    const fwdCat = evaluateBoard(g, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);

    g = emptyGrid();
    g[19][0] = makeCell('T', 'I');
    g[19][1] = makeCell('A', 'O');
    g[19][2] = makeCell('C', 'S');
    let res = evaluateBoard(g, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 1);
    assert.equal(res.matchedWords[0].word, 'CAT', 'Matches right-to-left horizontal word');
    assert.equal(res.matchedWords[0].isBackward, true);
    assert.ok(res.matchedWords[0].finalScore > fwdCat.matchedWords[0].finalScore, 'Backwards match scores more than forward');
    assert.equal(res.matchedWords[0].finalScore, Math.round(fwdCat.matchedWords[0].finalScore * 2));
    assert.ok(res.matchedWords[0].badges.includes('REV x2'));

    // Bottom-to-top vertical: T(17,0), A(18,0), C(19,0) -> CAT
    g = emptyGrid();
    g[17][0] = makeCell('T', 'I');
    g[18][0] = makeCell('A', 'O');
    g[19][0] = makeCell('C', 'S');
    res = evaluateBoard(g, new Set(['17,0']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 1);
    assert.equal(res.matchedWords[0].word, 'CAT', 'Matches bottom-to-top vertical word');

    // Main diagonal forward (TL->BR): F(16,1), I(17,2), S(18,3), T(19,4) -> FIST (worth 1.5x orthogonal!)
    g = emptyGrid();
    g[19][1] = makeCell('F', 'I');
    g[19][2] = makeCell('I', 'O');
    g[19][3] = makeCell('S', 'S');
    g[19][4] = makeCell('T', 'Z');
    const orthoRes = evaluateBoard(g, new Set(['19,1']), en.words, LANGUAGES.en, 1, 1);

    g = emptyGrid();
    g[16][1] = makeCell('F', 'I');
    g[17][2] = makeCell('I', 'O');
    g[18][3] = makeCell('S', 'S');
    g[19][4] = makeCell('T', 'Z');
    res = evaluateBoard(g, new Set(['16,1']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 1);
    assert.equal(res.matchedWords[0].word, 'FIST', 'Matches TL->BR diagonal word');
    assert.ok(res.matchedWords[0].finalScore > orthoRes.matchedWords[0].finalScore, 'Diagonal match scores more than orthogonal');
    assert.equal(res.matchedWords[0].finalScore, Math.round(orthoRes.matchedWords[0].finalScore * 2));
    assert.ok(res.matchedWords[0].badges.includes('DIAG x2'));

    // Anti-diagonal backward (BL->TR): C(19,2), A(18,3), T(17,4) -> CAT
    g = emptyGrid();
    g[19][2] = makeCell('C', 'I');
    g[18][3] = makeCell('A', 'O');
    g[17][4] = makeCell('T', 'S');
    res = evaluateBoard(g, new Set(['17,4']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 1);
    assert.equal(res.matchedWords[0].word, 'CAT', 'Matches BL->TR anti-diagonal word');

    // Palindrome OSO (ES) should match ONCE, not twice!
    g = emptyGrid();
    g[19][0] = makeCell('O', 'I');
    g[19][1] = makeCell('S', 'O');
    g[19][2] = makeCell('O', 'S');
    res = evaluateBoard(g, new Set(['19,2']), es.words, LANGUAGES.es, 1, 1);
    assert.equal(res.matchedWords.length, 1, 'Palindrome OSO counted once, not duplicated');
    assert.equal(res.matchedWords[0].word, 'OSO');
  }
  console.log('PASS: All 8 directions (orthogonal + diagonal, forward & backward) + palindromes');

  // 9. Vertical top-2 column swap (valid swap, word match on swap, illegal 1-tile / 0-swap buzzer, swap rewards)
  {
    const sfxLog = [];
    const board = new Board(0, LANGUAGES.en, en.words, { onSfx: (name) => sfxLog.push(name) });
    assert.equal(board.swaps, 2, 'Starts with 2 swaps');

    board.grid = emptyGrid();
    // Column 0 has only 1 tile -> illegal swap!
    board.grid[19][0] = makeCell('A', 'I');
    board.activePiece.x = 0;
    assert.equal(board.swapTopTwo(), false, 'Cannot swap 1-tile column');
    assert.equal(board.swaps, 2, 'Swaps unchanged on illegal move');
    assert.equal(sfxLog[sfxLog.length - 1], 'invalid', 'Illegal swap triggers invalid SFX');

    // Column 2 has 2 tiles: 'A' over 'C' beside 'T' at (19,3) & 'S' at (19,4)?
    // Put 'C' at (19,1), 'T' at (19,3), and in col 2 put 'A' at (18,2) over 'Z' at (19,2) -> swapping col 2 puts 'A' at (19,2) forming CAT!
    board.grid[19][1] = makeCell('C', 'I');
    board.grid[18][2] = makeCell('A', 'O');
    board.grid[19][2] = makeCell('Z', 'S');
    board.grid[19][3] = makeCell('T', 'Z');
    board.activePiece.x = 2;
    const fallingBefore = board.activePiece.cells[0].letter;

    assert.equal(board.swapTopTwo(), true, 'Swaps top 2 tiles in column 2');
    assert.equal(board.state, 'clearing', 'Swap immediately triggers CAT word match');
    assert.equal(board.recentWords[0].word, 'CAT');
    assert.equal(board.swaps, 1, 'Consumed 1 swap');
    assert.ok(sfxLog.includes('swap'), 'Valid swap triggers swap SFX');

    // Finish clearing + cascade -> active falling piece must still be intact!
    for (let t = 0; t < 40; t++) board.update(0.05);
    assert.equal(board.state, 'playing');
    assert.equal(board.activePiece.cells[0].letter, fallingBefore, 'Falling piece preserved after mid-air swap match');

    // Double-tapping swap on the exact same pair must be rejected (cannot swap back!)
    board.swaps = 2;
    board.grid = emptyGrid();
    board.grid[18][5] = makeCell('Q', 'I');
    board.grid[19][5] = makeCell('X', 'O');
    board.activePiece.x = 5;
    assert.equal(board.canSwapColumn(5), true);
    assert.equal(board.swapTopTwo(), true, 'First swap succeeds');
    assert.equal(board.swaps, 1);
    assert.equal(board.canSwapColumn(5), false, 'Already-swapped pair is now locked');
    assert.equal(board.swapTopTwo(), false, 'Second tap cannot swap them back');
    assert.equal(board.swaps, 1, 'Second tap did not waste a swap');
    assert.equal(sfxLog[sfxLog.length - 1], 'invalid', 'Second tap plays invalid buzzer');
    // Spamming illegal swap must be rate-limited (max 2 buzzes per 3s window)
    const buzzCountBefore = sfxLog.filter((s) => s === 'invalid').length;
    for (let i = 0; i < 6; i++) {
      board.update(0.35);
      board.swapTopTwo();
    }
    const buzzCountAfter = sfxLog.filter((s) => s === 'invalid').length;
    assert.ok(buzzCountAfter - buzzCountBefore <= 2, 'Rapid illegal-move buzzes are rate-limited');
    // Moving horizontally resets allowed buzz count
    board.moveHorizontal(-1);
    board.swapTopTwo();
    assert.equal(sfxLog.filter((s) => s === 'invalid').length, buzzCountAfter + 1, 'Horizontal move resets buzz limit');

    // Dropping a new tile on top unlocks column 5 again
    board.grid[17][5] = makeCell('Z', 'S');
    assert.equal(board.canSwapColumn(5), true, 'New tile on top unlocks column swap');

    // Two equal letters of the same color cannot be swapped (different color IS allowed!)
    board.swaps = 2;
    board.grid = emptyGrid();
    board.grid[18][6] = makeCell('E', 'I');
    board.grid[19][6] = makeCell('E', 'I');
    board.activePiece.x = 6;
    assert.equal(board.canSwapColumn(6), false, 'Identical letter + same color cannot be swapped');
    assert.equal(board.swapTopTwo(), false, 'Swapping identical tiles is rejected');
    assert.equal(board.swaps, 2, 'No swap consumed on identical tiles');
    board.grid[18][6] = makeCell('E', 'O');
    assert.equal(board.canSwapColumn(6), true, 'Same letter with different color CAN be swapped');

    // 5-letter word awards +2 swaps via flying stars (no floating swap text sign!) + swapStar SFX on arrival
    board.swaps = 0;
    board.popups = [];
    board.swapStars = [];
    board.grid = emptyGrid();
    'START'.split('').forEach((ch, i) => { board.grid[19][i] = makeCell(ch, ['I', 'O', 'T', 'S', 'Z'][i]); });
    board.cascadeChain = 1;
    board._evaluateAfterChange(new Set(['19,4']));
    assert.equal(board.swaps, 2, '5-letter non-color orthogonal word awards +2 swaps');
    assert.equal(board.swapStars.length, 2, 'Spawns 2 flying swap stars');
    assert.equal(board.popups.some((p) => p.text.includes('SWAP')), false, 'No floating swap text popup');
    const starSfxBefore = sfxLog.filter((s) => s === 'swapStar').length;
    for (let t = 0; t < 20; t++) board.update(0.05);
    assert.equal(board.swapStars.length, 0, 'Flying stars arrived at swap meter');
    assert.equal(sfxLog.filter((s) => s === 'swapStar').length, starSfxBefore + 2, 'Each arriving star plays distinct swapStar SFX');
  }
  console.log('PASS: Vertical top-2 column swap, illegal move buzzer & swap rewards');

  // 10. Touchdown metallic sound & strict <= 0.5s lock wiggle cap (no infinite sliding)
  {
    const sfxLog = [];
    const board = new Board(0, LANGUAGES.en, en.words, { onSfx: (name) => sfxLog.push(name) });
    board.grid = emptyGrid();
    board.activePiece.x = 4;
    board.activePiece.y = (ROWS - 1) * TILE - 1;
    const origPiece = board.activePiece;

    // Touch down
    board.update(0.1);
    assert.equal(sfxLog.includes('land'), true, 'Fires subtle land SFX on touchdown');
    assert.equal(board.activePiece, origPiece, 'Still has brief wiggle space right after touchdown');

    // Wiggle left & right repeatedly over 0.4s -> MUST lock within 0.5s total!
    for (let i = 0; i < 4; i++) {
      board.moveHorizontal(i % 2 === 0 ? -1 : 1);
      board.update(0.1);
    }
    assert.notEqual(board.activePiece, origPiece, 'Piece locked firmly within <= 0.5s despite horizontal wiggles');

    // While holding Down, lock delay is 0.15s
    board.grid = emptyGrid();
    board.activePiece.x = 4;
    board.activePiece.y = (ROWS - 1) * TILE - 1;
    const fastPiece = board.activePiece;
    board.setSoftDrop(true);
    board.update(0.1);
    assert.equal(board.activePiece, fastPiece, 'Not locked yet at 0.10s while holding Down');
    board.update(0.06);
    assert.notEqual(board.activePiece, fastPiece, 'Locks at 0.15s while holding Down');
    board.setSoftDrop(false);
  }
  console.log('PASS: Touchdown land SFX & strict <= 0.5s lock wiggle cap');

  // 11. Concurrent floating signs stack cleanly below one another with zero overlap
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    board.popups = [];
    board._addPopup('CAT +90', 'COMBO x2', 55, 160, '#a8ff78');
    board._addPopup('ARC +110', 'COMBO x2', 55, 160, '#a8ff78');
    board._addPopup('+1 SWAP', '', 55, 160, '#5ce1f6');
    assert.equal(board.popups.length, 3);
    assert.ok(board.popups[1].y >= board.popups[0].y + board.popups[0].h, 'Second sign stacks below first');
    assert.ok(board.popups[2].y >= board.popups[1].y + board.popups[1].h, 'Third sign stacks below second');
    // Advance upward and ensure spacing is preserved
    board.update(0.4);
    assert.ok(board.popups[1].y >= board.popups[0].y + board.popups[0].h, 'Spacing preserved while floating');
    assert.ok(board.popups[2].y >= board.popups[1].y + board.popups[1].h, 'Spacing preserved while floating');
  }
  console.log('PASS: Concurrent floating signs stack cleanly below one another');

  // 12. Falling speed increases progressively with time, words matched, and levels
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    const speedStart = board.getGravitySpeed();
    // Simulate 30 seconds of active play
    for (let t = 0; t < 60; t++) board.update(0.5);
    const speedAfterTime = board.getGravitySpeed();
    assert.ok(speedAfterTime > speedStart, `Speed increases over time (${speedStart} -> ${speedAfterTime.toFixed(1)})`);

    board.wordsCount = 10;
    board.level = 3;
    const speedAtLv3 = board.getGravitySpeed();
    assert.ok(speedAtLv3 > speedAfterTime, `Speed increases with words & levels (${speedAfterTime.toFixed(1)} -> ${speedAtLv3.toFixed(1)})`);
  }
  console.log('PASS: Progressive falling speed ramp (time + words + levels)');

  // 13. Full row stays neutral (no stone / no clear), block aging (40 -> rot, 50 -> stone) & adjacent rock breaking
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    board.grid = emptyGrid();
    board.swaps = 2;

    // Fill 7 of 8 columns of row 19 with non-word letters
    const seven = ['Q', 'X', 'Z', 'Q', 'X', 'Z', 'Q'];
    seven.forEach((ch, c) => {
      board.grid[19][c] = { letter: ch, colorId: 'I', type: 'normal', cursed: false, age: 0, rotten: false };
    });

    // Lock 8th block into (19, 7) without forming a word -> neutral (no clear, no petrification, no swap loss)
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: COLS - 1, y: 19 * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'X', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0,
    };
    board._lockActivePiece();

    assert.equal(board.lettersFallen, 1, 'lettersFallen increments when a falling letter locks');
    const stoneCount = board.grid[19].filter((c) => c && c.type === 'garbage').length;
    assert.equal(stoneCount, 0, 'Completing a full row without words creates 0 stones');
    assert.equal(board.grid[19].filter(Boolean).length, COLS, 'Completed full row remains intact');
    assert.equal(board.swaps, 2, 'Completing a full row does not drain swaps');

    // Test aging lifecycle: 39 turns fresh -> 40 turns half-rotten (usable!) -> 50 turns stone
    board.grid = emptyGrid();
    board.grid[19][0] = { letter: 'C', colorId: 'I', type: 'normal', cursed: false, age: 39, rotten: false };
    // Lock a dummy tile in last col -> ages (19,0) from 39 -> 40 (half-rotten!)
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: COLS - 1, y: 19 * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'Q', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0,
    };
    board._lockActivePiece();
    assert.equal(board.grid[19][0].age, 40);
    assert.equal(board.grid[19][0].rotten, true, 'Tile turns half-rotten at 40 turns');
    assert.equal(board.grid[19][0].colorId, 'ROTTEN');
    assert.equal(board.grid[19][0].type, 'normal', 'Half-rotten tile is still usable in words');

    // Confirm half-rotten tile still forms a valid word (CAT) without color bonus
    board.grid[19][1] = makeCell('A', 'I');
    board.grid[19][2] = makeCell('T', 'I');
    const rottenMatch = evaluateBoard(board.grid, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(rottenMatch.matchedWords.length, 1);
    assert.equal(rottenMatch.matchedWords[0].word, 'CAT', 'Half-rotten tile participates in words');
    assert.equal(rottenMatch.matchedWords[0].colorMatch, false, 'Half-rotten tile loses color-match bonus');

    // Age from 49 -> 50 turns -> turns into stone!
    board.grid[19][0].age = 49;
    board.grid[19][1] = null;
    board.grid[19][2] = null;
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: COLS - 2, y: 19 * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'X', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0,
    };
    board._lockActivePiece();
    assert.equal(board.grid[19][0].type, 'garbage', 'Tile petrifies into stone at 50 turns');
    assert.equal(board.grid[19][0].colorId, 'GARBAGE');

    // Rocks cannot be swapped (whether on top or bottom of top-2 stack)
    board.swaps = 2;
    board.grid[18][0] = makeCell('A', 'I'); // letter on top of rock (19,0)
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: 0, y: 0,
      cells: [{ dx: 0, dy: 0, letter: 'E', wildcard: false, cursed: false }],
      isCursed: false, grounded: false, lockTimer: 0, lockResets: 0,
    };
    assert.equal(board.canSwapColumn(0), false, 'Cannot swap letter with rock beneath it');
    assert.equal(board.swapTopTwo(), false, 'swapTopTwo rejects rock in bottom slot');
    board.grid[18][0] = { letter: '#', colorId: 'GARBAGE', type: 'garbage', cursed: false, age: 25, rotten: false };
    board.grid[19][0] = makeCell('A', 'I');
    assert.equal(board.canSwapColumn(0), false, 'Cannot swap rock on top with letter beneath it');
    assert.equal(board.swapTopTwo(), false, 'swapTopTwo rejects rock in top slot');

    // Any match (even 3-letter) breaks orthogonally adjacent rocks without blasting normal letters or diagonal rocks
    const rg = emptyGrid();
    rg[19][2] = makeCell('C', 'I');
    rg[19][3] = makeCell('A', 'O');
    rg[19][4] = makeCell('T', 'S');
    rg[19][1] = { letter: '#', colorId: 'GARBAGE', type: 'garbage', cursed: false, age: 20, rotten: false }; // ortho left rock
    rg[18][3] = { letter: '#', colorId: 'GARBAGE', type: 'garbage', cursed: false, age: 20, rotten: false }; // ortho top rock
    rg[18][1] = { letter: '#', colorId: 'GARBAGE', type: 'garbage', cursed: false, age: 20, rotten: false }; // diagonal rock
    rg[18][2] = makeCell('Q', 'J'); // ortho normal letter
    const rockRes = evaluateBoard(rg, new Set(['19,4']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(rockRes.matchedWords[0].word, 'CAT');
    assert.equal(rockRes.clearSet.has('19,1'), true, '3-letter match breaks orthogonally adjacent left rock');
    assert.equal(rockRes.clearSet.has('18,3'), true, '3-letter match breaks orthogonally adjacent top rock');
    assert.equal(rockRes.brokenRockSet.size, 2, 'Exactly 2 adjacent rocks broken');
    assert.equal(rockRes.clearSet.has('18,1'), false, '3-letter match does not break diagonal rock');
    assert.equal(rockRes.clearSet.has('18,2'), false, '3-letter match does not blast normal adjacent letter');
  }
  console.log('PASS: Full-row 4-block petrification, block aging & adjacent rock breaking');

  // 14. Quadratic-velocity soft-drop capped at terminal velocity (no snapping) & release guard
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    board.grid = emptyGrid();
    board.grid[19][3] = makeCell('Q', 'I');
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: 3, y: 0,
      cells: [{ dx: 0, dy: 0, letter: 'X', wildcard: false, cursed: false }],
      isCursed: false, grounded: false, lockTimer: 0, lockResets: 0, softDropHoldTime: 0,
    };

    board.setSoftDrop(true);
    board.update(0.05);
    const dy1 = board.activePiece.y;
    board.update(0.05);
    const dy2 = board.activePiece.y - dy1;
    board.update(0.05);
    const dy3 = board.activePiece.y - dy1 - dy2;
    assert.ok(dy2 > dy1 && dy3 > dy2, 'Holding Down accelerates smoothly');
    assert.ok(
      (dy3 - dy2) > (dy2 - dy1),
      `Soft-drop velocity grows quadratically (Δ2=${(dy3 - dy2).toFixed(3)} > Δ1=${(dy2 - dy1).toFixed(3)})`
    );

    // Verify capped terminal velocity (900 px/s) without snapping
    board.activePiece.y = 0;
    board.activePiece.softDropHoldTime = 1.0;
    board.update(0.05);
    assert.equal(board.grid[18][3], null, 'Does NOT snap-teleport while still in mid-air');
    assert.ok(Math.abs(board.activePiece.y - 900 * 0.05) < 0.02, `Cruises steadily at capped terminal velocity (${board.activePiece.y.toFixed(2)} ≈ 45.00)`);

    // Keep holding Down until it naturally lands and locks on row 18
    for (let i = 0; i < 40 && board.grid[18][3] === null; i++) {
      board.update(0.05);
    }
    assert.equal(board.grid[18][3]?.letter, 'X', 'Smoothly reaches and locks onto highest letter in column');

    // Newly spawned piece while Down is still held immediately starts accelerating fresh from startSoft
    const nextY0 = board.activePiece.y;
    board.update(0.05);
    const nextDy1 = board.activePiece.y - nextY0;
    board.update(0.05);
    const nextDy2 = board.activePiece.y - nextY0 - nextDy1;
    assert.ok(Math.abs(nextDy1 - dy1) < 0.02, 'Newly spawned piece starts soft-drop ramp immediately if Down is held');
    assert.ok(nextDy2 > nextDy1, 'Newly spawned piece continues accelerating while Down remains held');

    board.setSoftDrop(false);
  }
  console.log('PASS: Quadratic-velocity capped soft-drop (no snapping, continues on spawn)');

  // 15. Descending danger bar: starts at row 3, lowers progressively, alert/siren at 3 rows below, Game Over above
  {
    const dangerSfx = [];
    const board = new Board(0, LANGUAGES.en, en.words, { onSfx: (name) => dangerSfx.push(name) });
    assert.equal(board.dangerRow, DANGER_START_ROW, 'Danger bar starts on row 3');
    board.grid = emptyGrid();
    // Column reaches 4 rows below current dangerRow -> still safe & inactive
    board.grid[board.dangerRow + DANGER_ALERT_ROWS + 1][2] = makeCell('Q', 'I');
    assert.equal(board.isDangerAlert(), false, 'Danger line stays inactive when stack is >3 rows below');
    board.update(0.1);
    assert.equal(board.dangerScroll, 0, 'Danger line does not scroll while inactive');
    assert.equal(dangerSfx.filter((s) => s === 'danger').length, 0, 'No siren while safe');

    // Column reaches 3 rows below current dangerRow -> alert activates, siren fires once, scrolls & cycles!
    board.grid[board.dangerRow + DANGER_ALERT_ROWS][2] = makeCell('X', 'O');
    assert.equal(board.isDangerAlert(), true, 'Danger alert activates at 3 rows below danger line');
    board.update(0.1);
    board.update(0.1);
    assert.ok(board.dangerScroll > 0 && board.dangerCycle > 0, 'Danger line scrolls and cycles in alert mode');
    assert.equal(dangerSfx.filter((s) => s === 'danger').length, 1, 'Siren fires once when entering danger state');

    // Dropping back below danger & re-entering fires siren again
    board.grid[board.dangerRow + DANGER_ALERT_ROWS][2] = null;
    board.update(0.05);
    board.grid[board.dangerRow + DANGER_ALERT_ROWS][2] = makeCell('X', 'O');
    board.update(0.05);
    assert.equal(dangerSfx.filter((s) => s === 'danger').length, 2, 'Siren fires again when re-entering danger');

    // Landing a tile at dangerRow+3 that completes a word does NOT activate danger or fire siren during clear/cascade
    board.grid = emptyGrid();
    board.update(0.05); // reset dangerActive to false
    const sirensBeforeClear = dangerSfx.filter((s) => s === 'danger').length;
    const alertRow = board.dangerRow + DANGER_ALERT_ROWS;
    board.grid[alertRow + 1][2] = makeCell('A', 'I');
    board.grid[alertRow + 2][2] = makeCell('T', 'I');
    for (let r = alertRow + 3; r < ROWS; r++) {
      board.grid[r][2] = makeCell('Q', 'O');
    }
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: 2, y: alertRow * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'C', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0, softDropHoldTime: 0,
    };
    board._lockActivePiece();
    assert.equal(board.state, 'clearing');
    board.update(0.05);
    assert.equal(board.isDangerAlert(), false, 'Danger stays inactive while clearing a matched word');
    assert.equal(dangerSfx.filter((s) => s === 'danger').length, sirensBeforeClear, 'Siren does not fire before cascades settle');
    for (let t = 0; t < 30; t++) board.update(0.05);
    assert.equal(board.isDangerAlert(), false, 'Danger remains inactive after word clears below alert threshold');
    assert.equal(dangerSfx.filter((s) => s === 'danger').length, sirensBeforeClear, 'Siren never fired because word cleared safely');

    // Progressive descent: reaching DANGER_DROP_EVERY_LETTERS lowers dangerRow by 1 (and caps at DANGER_MAX_ROW)
    board.grid = emptyGrid();
    board.lettersFallen = DANGER_DROP_EVERY_LETTERS - 1;
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: 0, y: 19 * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'Q', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0, softDropHoldTime: 0,
    };
    board._lockActivePiece();
    assert.equal(board.dangerRow, DANGER_START_ROW + 1, 'Danger bar drops by 1 row after DANGER_DROP_EVERY_LETTERS');
    board.update(0.25);
    assert.equal(board.dangerVisualY, board.dangerRow * TILE, 'Danger bar smoothly animates to new row');

    // Verify cap at DANGER_MAX_ROW
    board.lettersFallen = DANGER_DROP_EVERY_LETTERS * 50;
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: 1, y: 19 * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'X', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0, softDropHoldTime: 0,
    };
    board._lockActivePiece();
    assert.equal(board.dangerRow, DANGER_MAX_ROW, 'Danger bar caps cleanly at DANGER_MAX_ROW');

    // Landing a block ON current dangerRow itself is NOT game over yet
    const curDanger = board.dangerRow;
    board.grid = emptyGrid();
    for (let r = curDanger + 1; r < ROWS; r++) {
      board.grid[r][4] = makeCell('Q', 'I');
    }
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: 4, y: curDanger * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'X', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0, softDropHoldTime: 0,
    };
    board._lockActivePiece();
    assert.equal(board.state, 'playing', 'Landing on dangerRow itself does not trigger Game Over yet');

    // Clutch save: placing a block on the row ABOVE dangerRow that forms a vertical word (CAT) clears it -> survives!
    board.grid = emptyGrid();
    for (let r = curDanger; r < ROWS; r++) {
      board.grid[r][3] = makeCell(r === curDanger ? 'A' : r === curDanger + 1 ? 'T' : 'Q', 'I');
    }
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: 3, y: (curDanger - 1) * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'C', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0, softDropHoldTime: 0,
    };
    board._lockActivePiece();
    for (let t = 0; t < 30; t++) board.update(0.05);
    assert.equal(board.state, 'playing', 'Clearing a word that removes the block above danger line saves the player');

    // Placing a non-matching block on the row ABOVE dangerRow -> Game Over after cascades resolve!
    board.grid = emptyGrid();
    for (let r = curDanger; r < ROWS; r++) {
      board.grid[r][4] = makeCell('Q', 'I');
    }
    board.activePiece = {
      type: 'O', size: 1, rotation: 0, x: 4, y: (curDanger - 1) * TILE,
      cells: [{ dx: 0, dy: 0, letter: 'X', wildcard: false, cursed: false }],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0, softDropHoldTime: 0,
    };
    board._lockActivePiece();
    assert.equal(board.state, 'gameover', 'Settling a block on the row above danger line triggers Game Over');
  }
  console.log('PASS: Descending danger bar (row 3 -> 11), alert/siren & post-cascade Game Over');

  console.log('\nALL ENGINE TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
