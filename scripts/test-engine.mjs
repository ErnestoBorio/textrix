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
  SOFT_DROP_MAX_SPEED,
  MULT_SAME_COLOR,
  WORD_LENGTH_MULT,
  NEXT_QUEUE_SIZE,
} from '../src/config.js';
import { LANGUAGES } from '../src/data/languages.js';
import { loadDictionary } from '../src/engine/dictionary.js';
import { evaluateBoard } from '../src/engine/wordMatcher.js';
import { Board } from '../src/engine/board.js';
import { VersusManager } from '../src/engine/versus.js';
import { TutorialBoard } from '../src/engine/tutorial.js';
import { TUTORIAL } from '../src/data/lessons.js';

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
  const pt = await loadDictionary('pt');
  const fr = await loadDictionary('fr');
  assert.ok(en.words.size > 18000 && en.words.size < 24000, 'EN dict loaded (frequency-filtered)');
  assert.ok(es.words.size > 17000 && es.words.size < 23000, 'ES dict loaded (frequency-filtered)');
  assert.equal(en.words.has('TAU'), false, 'Rare 3-letter word excluded (EN)');
  assert.equal(en.words.has('KECK'), false, 'Rare word excluded (EN)');
  assert.equal(en.words.has('CAT'), true);
  for (const w of ['LIT', 'AID', 'NET', 'BEE', 'ZOO', 'JAR']) assert.equal(en.words.has(w), true, `Common 3-letter word ${w} included`);
  assert.equal(en.words.has('SPICS'), false, 'Slurs excluded (EN)');
  assert.ok(pt.words.size > 20000, 'PT dict loaded');
  assert.ok(fr.words.size > 20000, 'FR dict loaded');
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

  // Portuguese rules (accents/tildes folded, Ç preserved, no K/W/Y)
  assert.equal(pt.words.has('CORAÇAO'), true, 'Portuguese preserves Ç and folds tilde');
  assert.equal(pt.words.has('FORÇA'), true, 'Portuguese Ç word included');
  assert.equal(pt.words.has('AÇO'), true, 'Portuguese 3-letter Ç word included');
  assert.equal(pt.words.has('NAO'), true, 'Portuguese tilde folded to base vowel');
  assert.equal(pt.words.has('AGUA'), true, 'Portuguese accent folded to base vowel');
  assert.equal(LANGUAGES.pt.letterWeights['Ç'] > 0, true, 'Ç included in Portuguese letter bag');
  assert.equal(LANGUAGES.pt.letterWeights.K, undefined, 'K excluded from Portuguese letter bag');
  assert.equal(LANGUAGES.pt.letterWeights.W, undefined, 'W excluded from Portuguese letter bag');
  assert.equal(LANGUAGES.pt.letterWeights.Y, undefined, 'Y excluded from Portuguese letter bag');

  // French rules (accents/circumflexes/diaereses folded, œ->oe, Ç preserved)
  assert.equal(fr.words.has('FRANÇAIS'), true, 'French preserves Ç');
  assert.equal(fr.words.has('GARÇON'), true, 'French GARÇON included');
  assert.equal(fr.words.has('FAÇON'), true, 'French FAÇON included');
  assert.equal(fr.words.has('LEÇON'), true, 'French LEÇON included');
  assert.equal(fr.words.has('REÇU'), true, 'French REÇU included');
  assert.equal(fr.words.has('COEUR'), true, 'French ligature œ folded to OE');
  assert.equal(fr.words.has('ETE'), true, 'French accents folded to plain vowel');
  assert.equal(LANGUAGES.fr.letterWeights['Ç'] > 0, true, 'Ç included in French letter bag');

  // Verify wildcard (*) resolves to Ç in Portuguese & French
  {
    const gPt = emptyGrid();
    gPt[19][0] = makeCell('D', 'I');
    gPt[19][1] = makeCell('A', 'O');
    gPt[19][2] = makeCell('N', 'T');
    gPt[19][3] = makeCell('*', 'S');
    gPt[19][4] = makeCell('A', 'Z');
    const ptWild = evaluateBoard(gPt, new Set(['19,3']), pt.words, LANGUAGES.pt, 1, 1);
    assert.equal(ptWild.matchedWords[0]?.word, 'DANÇA', 'Wildcard resolves to Ç in Portuguese');

    const gFr = emptyGrid();
    gFr[19][0] = makeCell('L', 'I');
    gFr[19][1] = makeCell('E', 'O');
    gFr[19][2] = makeCell('*', 'T');
    gFr[19][3] = makeCell('O', 'S');
    gFr[19][4] = makeCell('N', 'Z');
    const frWild = evaluateBoard(gFr, new Set(['19,2']), fr.words, LANGUAGES.fr, 1, 1);
    assert.equal(frWild.matchedWords[0]?.word, 'LEÇON', 'Wildcard resolves to Ç in French');
  }

  // Verify every seed word across all 4 languages exists in its dictionary
  for (const [code, dict] of [['en', en], ['es', es], ['pt', pt], ['fr', fr]]) {
    for (const w of [...LANGUAGES[code].seedWords3, ...LANGUAGES[code].seedWords4]) {
      assert.equal(dict.words.has(w), true, `Seed word ${w} must exist in ${code} dictionary`);
    }
  }
  console.log('PASS: Dictionary decompression & EN/ES/PT/FR rules (incl. Ç & wildcards)');

  // 2. Vertical 2-block falling pieces, upcoming queue & starting rows up to 2 lines tall
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    assert.equal(board.activePiece.cells.length, 2, 'Falling piece is 2 vertical blocks');
    assert.equal(board.activePiece.cells[0].dy, 0, 'Top block at dy=0');
    assert.equal(board.activePiece.cells[1].dy, 1, 'Bottom block at dy=1');
    assert.equal(board.nextQueue.length, 3, 'Upcoming queue holds 3 pieces');
    const expectedTop = board.nextQueue[0].cells[0].letter;
    const expectedBottom = board.nextQueue[0].cells[1].letter;
    board._spawnPiece();
    assert.equal(board.activePiece.cells[0].letter, expectedTop, 'Queued top letter spawns next');
    assert.equal(board.activePiece.cells[1].letter, expectedBottom, 'Queued bottom letter spawns next');
    assert.equal(board.nextQueue.length, 3, 'Queue stays refilled after spawn');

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
    assert.ok(moved > 0 && moved < TILE, `2-block piece moves smoothly (${moved.toFixed(2)}px < ${TILE}px)`);
  }
  console.log('PASS: Vertical 2-block falling pieces & starting 2-row board population');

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

  // 4. Maximal word matching & blast (3: none, 4+: 8-way)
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

    // 4-letter word: 8-way blast (orthogonal AND diagonal corners)
    g = emptyGrid();
    'FIST'.split('').forEach((ch, i) => { g[19][1 + i] = makeCell(ch, 'I'); });
    g[18][2] = makeCell('Q', 'J'); // orthogonal neighbor
    g[18][0] = makeCell('X', 'J'); // diagonal corner neighbor
    res = evaluateBoard(g, new Set(['19,4']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords[0].word, 'FIST');
    assert.ok(res.matchedWords[0].badges.includes('BLAST!'), '4-letter word blasts');
    assert.equal(res.blastSet.has('18,2'), true, '4-letter word blasts orthogonal neighbor');
    assert.equal(res.blastSet.has('18,0'), true, '4-letter word blasts diagonal corner');
    assert.equal(res.wordCellSet.size, 4, 'Only the word letters are marked to flash');
    assert.equal([...res.blastSet].some((k) => res.wordCellSet.has(k)), false, 'Blasted neighbors do not flash');
  }
  console.log('PASS: Maximal word matching & 4+ letter blast');

  // 4a. Wildcards (*) withstand a blast, and fall if nothing is left underneath
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    board.grid = emptyGrid();
    board.activePiece = null;
    'FIST'.split('').forEach((ch, i) => { board.grid[19][1 + i] = makeCell(ch, 'I'); });
    board.grid[18][2] = makeCell('Q', 'J'); // blasted, so the * above it loses its support
    board.grid[17][2] = makeCell('*', 'S', 'wildcard');
    board.grid[18][4] = makeCell('*', 'O', 'wildcard'); // right on top of the word
    board.grid[19][0] = makeCell('*', 'Z', 'wildcard'); // beside the word, on the floor
    board.grid[19][5] = makeCell('X', 'J'); // blasted
    board.cascadeChain = 1;
    board._evaluateAfterChange(new Set(['19,4']));
    assert.equal(board.recentWords[0].word, 'FIST');
    assert.deepEqual([...board.pendingClear.blastSet].sort(), ['18,2', '19,5'], 'Only the normal neighbors are blasted');
    for (let t = 0; t < 40 && board.state !== 'playing'; t++) board.update(0.05);
    const left = [];
    board.grid.forEach((row, r) => row.forEach((cell, c) => { if (cell) left.push(`${cell.letter}${cell.colorId}@${r},${c}`); }));
    assert.deepEqual(left, ['*Z@19,0', '*S@19,2', '*O@19,4'], 'Every * survives and lands on the floor');

    // One that still has a block underneath stays where it is
    const g = emptyGrid();
    'FIST'.split('').forEach((ch, i) => { g[17][1 + i] = makeCell(ch, 'I'); });
    g[19][0] = makeCell('Q', 'J');
    g[18][0] = makeCell('*', 'S', 'wildcard');
    for (let c = 1; c <= 4; c++) for (const r of [18, 19]) g[r][c] = makeCell('Q', 'J');
    board.grid = g;
    board.activePiece = null;
    board.cascadeChain = 1;
    board._evaluateAfterChange(new Set(['17,4']));
    for (let t = 0; t < 40 && board.state !== 'playing'; t++) board.update(0.05);
    assert.equal(board.grid[18][0]?.letter, '*', 'A supported * does not move');

    // A * that is a letter of the word is still used up
    const used = emptyGrid();
    ['F', '*', 'S', 'T'].forEach((ch, i) => { used[19][1 + i] = makeCell(ch, 'I', ch === '*' ? 'wildcard' : 'normal'); });
    const res = evaluateBoard(used, new Set(['19,4']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.clearSet.has('19,2'), true, 'A * spent in the word clears with it');
  }
  console.log('PASS: Wildcards (*) withstand blasts and fall when unsupported');

  // 4b. Same-color word bonus (4+ letters only) and flat 3-letter scoring
  {
    let g = emptyGrid();
    'CATS'.split('').forEach((ch, i) => { g[19][1 + i] = makeCell(ch, 'T'); });
    let res = evaluateBoard(g, new Set(['19,4']), en.words, LANGUAGES.en, 7, 1);
    const mono = res.matchedWords[0];
    assert.equal(mono.word, 'CATS');
    assert.equal(mono.sameColor, true);
    assert.ok(mono.badges.includes(`COLOR x${MULT_SAME_COLOR}`));
    assert.equal(mono.baseScore, (3 + 1 + 1 + 1) * WORD_LENGTH_MULT[4]);
    assert.equal(mono.finalScore, mono.baseScore * MULT_SAME_COLOR, 'Level does not multiply score');

    g = emptyGrid();
    g[19][1] = makeCell('C', 'T');
    g[19][2] = makeCell('A', 'S');
    g[19][3] = makeCell('T', 'T');
    g[19][4] = makeCell('S', 'T');
    res = evaluateBoard(g, new Set(['19,4']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords[0].sameColor, false);
    assert.equal(res.matchedWords[0].finalScore, res.matchedWords[0].baseScore);

    // 3-letter word: letter points only, no color / chain / level multipliers
    g = emptyGrid();
    'CAT'.split('').forEach((ch, i) => { g[19][1 + i] = makeCell(ch, 'T'); });
    res = evaluateBoard(g, new Set(['19,3']), en.words, LANGUAGES.en, 9, 3);
    const short = res.matchedWords[0];
    assert.equal(short.word, 'CAT');
    assert.equal(short.finalScore, 3 + 1 + 1, '3-letter word scores letter points only');
    assert.equal(short.totalMult, 1);
    assert.deepEqual(short.badges, []);
  }
  console.log('PASS: Same-color word bonus');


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
    g[19][0] = makeCell('B', 'O');
    g[19][1] = makeCell('A', 'O');
    g[19][2] = makeCell('T', 'O');
    g[16][0] = makeCell('C', 'O');
    g[17][0] = makeCell('L', 'O');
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
    assert.equal(cursedPiece.cells.length, 2, 'Cursed piece is also 2 vertical blocks');
    assert.equal(cursedPiece.isCursed, true);
  }
  console.log('PASS: 2P Versus cursed letter rows, rare-letter curse & counter-cancel');

  // 8. Forward-only reading: L->R and T->B match; backwards and diagonals do not. Palindromes count once.
  {
    // Forward horizontal C A T -> CAT
    let g = emptyGrid();
    g[19][0] = makeCell('C', 'I');
    g[19][1] = makeCell('A', 'O');
    g[19][2] = makeCell('T', 'S');
    let res = evaluateBoard(g, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 1);
    assert.equal(res.matchedWords[0].word, 'CAT', 'Matches left-to-right horizontal word');

    // Right-to-left T A C must NOT match
    g = emptyGrid();
    g[19][0] = makeCell('T', 'I');
    g[19][1] = makeCell('A', 'O');
    g[19][2] = makeCell('C', 'S');
    res = evaluateBoard(g, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 0, 'Right-to-left words do not match');

    // Top-to-bottom C(17,0), A(18,0), T(19,0) -> CAT
    g = emptyGrid();
    g[17][0] = makeCell('C', 'I');
    g[18][0] = makeCell('A', 'O');
    g[19][0] = makeCell('T', 'S');
    res = evaluateBoard(g, new Set(['17,0']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 1);
    assert.equal(res.matchedWords[0].word, 'CAT', 'Matches top-to-bottom vertical word');

    // Bottom-to-top T(17,0), A(18,0), C(19,0) must NOT match
    g = emptyGrid();
    g[17][0] = makeCell('T', 'I');
    g[18][0] = makeCell('A', 'O');
    g[19][0] = makeCell('C', 'S');
    res = evaluateBoard(g, new Set(['17,0']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 0, 'Bottom-to-top words do not match');

    // Diagonals (either direction) must NOT match
    g = emptyGrid();
    g[16][1] = makeCell('F', 'I');
    g[17][2] = makeCell('I', 'O');
    g[18][3] = makeCell('S', 'S');
    g[19][4] = makeCell('T', 'Z');
    res = evaluateBoard(g, new Set(['16,1']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 0, 'TL->BR diagonal words do not match');

    g = emptyGrid();
    g[19][2] = makeCell('C', 'I');
    g[18][3] = makeCell('A', 'O');
    g[17][4] = makeCell('T', 'S');
    res = evaluateBoard(g, new Set(['17,4']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res.matchedWords.length, 0, 'BL->TR diagonal words do not match');

    // Palindrome OSO (ES) should match ONCE, not twice!
    g = emptyGrid();
    g[19][0] = makeCell('O', 'I');
    g[19][1] = makeCell('S', 'O');
    g[19][2] = makeCell('O', 'S');
    res = evaluateBoard(g, new Set(['19,2']), es.words, LANGUAGES.es, 1, 1);
    assert.equal(res.matchedWords.length, 1, 'Palindrome OSO counted once, not duplicated');
    assert.equal(res.matchedWords[0].word, 'OSO');
  }
  console.log('PASS: Forward-only reading (L->R, T->B; no backwards or diagonals) + palindromes');

  // 9. 4-way 90-degree rotation, right-wall kick & uneven-terrain split gravity
  {
    const sfxLog = [];
    const board = new Board(0, LANGUAGES.en, en.words, { onSfx: (name) => sfxLog.push(name) });
    board.grid = emptyGrid();
    assert.equal(board.swaps, undefined, 'Column swap charges removed');

    board.activePiece.x = 3;
    board.activePiece.y = 4 * TILE;
    board.activePiece.rotation = 0;
    board.activePiece.cells = [
      { dx: 0, dy: 0, letter: 'A', colorId: 'I', wildcard: false, cursed: false },
      { dx: 0, dy: 1, letter: 'B', colorId: 'Z', wildcard: false, cursed: false },
    ];

    // 1st press (rot 1): horizontal B | A
    assert.equal(board.rotateActivePiece(), true);
    assert.equal(board.activePiece.rotation, 1);
    assert.deepEqual(board.activePiece.cells.map((c) => [c.letter, c.dx, c.dy]), [['A', 1, 1], ['B', 0, 1]]);
    assert.equal(board.activePiece.rotAnim, 1.0);
    assert.equal(sfxLog[sfxLog.length - 1], 'rotate');

    board.update(0.05);
    assert.ok(board.activePiece.rotAnim > 0 && board.activePiece.rotAnim < 1, 'Rotation animation progresses smoothly');
    board.update(0.1);
    assert.equal(board.activePiece.rotAnim, 0, 'Rotation animation finishes cleanly');

    // 2nd press (rot 2): vertical B over A
    assert.equal(board.rotateActivePiece(), true);
    assert.equal(board.activePiece.rotation, 2);
    assert.deepEqual(board.activePiece.cells.map((c) => [c.letter, c.dx, c.dy]), [['A', 0, 1], ['B', 0, 0]]);

    // 3rd press (rot 3): horizontal A | B
    assert.equal(board.rotateActivePiece(), true);
    assert.equal(board.activePiece.rotation, 3);
    assert.deepEqual(board.activePiece.cells.map((c) => [c.letter, c.dx, c.dy]), [['A', 0, 1], ['B', 1, 1]]);

    // 4th press (rot 0): back to vertical A over B
    assert.equal(board.rotateActivePiece(), true);
    assert.equal(board.activePiece.rotation, 0);
    assert.deepEqual(board.activePiece.cells.map((c) => [c.letter, c.dx, c.dy]), [['A', 0, 0], ['B', 0, 1]]);

    // Right-wall kick: rotating vertical at rightmost col (COLS - 1) kicks left by 1
    board.activePiece.x = COLS - 1;
    assert.equal(board.rotateActivePiece(), true, 'Wall kick allows horizontal rotation against right wall');
    assert.equal(board.activePiece.x, COLS - 2);
    assert.equal(sfxLog[sfxLog.length - 1], 'kick');

    // Uneven terrain overhang: horizontal [X, T] stays perched where it landed (Tetris-style bridge, defying gravity)
    board.grid = emptyGrid();
    board.grid[17][0] = makeCell('X', 'O');
    board.grid[18][0] = makeCell('Z', 'O');
    board.grid[19][0] = makeCell('Q', 'O');
    board.activePiece = {
      type: 'I', size: 2, rotation: 3, x: 0, y: 15 * TILE,
      cells: [
        { dx: 0, dy: 1, letter: 'X', colorId: 'O', wildcard: false, cursed: false },
        { dx: 1, dy: 1, letter: 'T', colorId: 'I', wildcard: false, cursed: false },
      ],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0, softDropHoldTime: 0, rotAnim: 0,
    };
    board._lockActivePiece();
    assert.equal(board.state, 'playing', 'No split-drop cascade on lock');
    assert.equal(board.grid[16][0]?.letter, 'X', 'Supported half stays at (16, 0)');
    assert.equal(board.grid[16][1]?.letter, 'T', 'Unsupported half stays perched at (16, 1) defying gravity');
    assert.equal(board.grid[19][1], null, 'Space underneath overhang remains empty');
  }
  console.log('PASS: 4-way 90-degree piece rotation, wall kicks & Tetris-style overhangs');

  // 10. Touchdown metallic sound & strict <= 0.5s lock wiggle cap (no infinite sliding)
  {
    const sfxLog = [];
    const board = new Board(0, LANGUAGES.en, en.words, { onSfx: (name) => sfxLog.push(name) });
    board.grid = emptyGrid();
    board.activePiece.x = 4;
    board.activePiece.y = (ROWS - 2) * TILE - 1;
    const origPiece = board.activePiece;

    // Low-speed normal gravity touchdown: no heavy thud or shake
    board.update(0.1);
    assert.equal(sfxLog.includes('land'), false, 'No heavy land thud at low falling speed');
    assert.equal(origPiece.landShake, 0, 'No piece shake at low falling speed');
    assert.equal(board.activePiece, origPiece, 'Still has brief wiggle space right after touchdown');

    // Wiggle left & right repeatedly over 0.4s -> MUST lock within 0.5s total!
    for (let i = 0; i < 4; i++) {
      board.moveHorizontal(i % 2 === 0 ? -1 : 1);
      board.update(0.1);
    }
    assert.notEqual(board.activePiece, origPiece, 'Piece locked firmly within <= 0.5s despite horizontal wiggles');

    // High-speed soft-drop touchdown: fires heavy land thud & triggers shake, locks at 0.15s
    board.grid = emptyGrid();
    board.activePiece.x = 4;
    board.activePiece.y = (ROWS - 2) * TILE - 20;
    const fastPiece = board.activePiece;
    board.setSoftDrop(true);
    board.update(0.2); // accelerate past LAND_IMPACT_MIN_SPEED and hit floor
    assert.equal(sfxLog.includes('land'), true, 'Fires heavy land thud on high-speed impact');
    assert.ok(fastPiece.landShake > 0, 'Triggers impact shake on high-speed impact');

    board.grid = emptyGrid();
    board.activePiece.x = 4;
    board.activePiece.y = (ROWS - 2) * TILE - 1;
    const lockPiece = board.activePiece;
    board.update(0.1);
    assert.equal(board.activePiece, lockPiece, 'Not locked yet at 0.10s while holding Down');
    board.update(0.06);
    assert.notEqual(board.activePiece, lockPiece, 'Locks at 0.15s while holding Down');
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

  // 13. Full row stays neutral (no stone / no clear), no block aging & adjacent rock breaking
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    board.grid = emptyGrid();

    // Fill 7 of 8 columns of row 19 with non-word letters
    const seven = ['Q', 'X', 'Z', 'Q', 'X', 'Z', 'Q'];
    seven.forEach((ch, c) => {
      board.grid[19][c] = { letter: ch, colorId: 'I', type: 'normal', cursed: false };
    });

    // Lock 8th block into (19, 7) without forming a word -> neutral (no clear, no petrification)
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

    // Blocks never age: after many locks, an old letter stays a normal letter
    board.grid = emptyGrid();
    board.grid[19][0] = makeCell('C', 'I');
    for (let i = 0; i < 60; i++) {
      board.grid[19][COLS - 1] = null;
      board.activePiece = {
        type: 'O', size: 1, rotation: 0, x: COLS - 1, y: 19 * TILE,
        cells: [{ dx: 0, dy: 0, letter: 'Q', wildcard: false, cursed: false }],
        isCursed: false, grounded: true, lockTimer: 0, lockResets: 0,
      };
      board._lockActivePiece();
      board._applyEndOfTurnPenalties();
    }
    assert.equal(board.grid[19][0].type, 'normal', 'Old letters never turn to stone');
    assert.equal(board.grid[19][0].colorId, 'I', 'Old letters keep their color');

    // Any match (even 3-letter) breaks orthogonally adjacent rocks without blasting normal letters or diagonal rocks
    const rg = emptyGrid();
    rg[19][2] = makeCell('C', 'I');
    rg[19][3] = makeCell('A', 'O');
    rg[19][4] = makeCell('T', 'S');
    rg[19][1] = { letter: '#', colorId: 'GARBAGE', type: 'garbage', cursed: false }; // ortho left rock
    rg[18][3] = { letter: '#', colorId: 'GARBAGE', type: 'garbage', cursed: false }; // ortho top rock
    rg[18][1] = { letter: '#', colorId: 'GARBAGE', type: 'garbage', cursed: false }; // diagonal rock
    rg[18][2] = makeCell('Q', 'J'); // ortho normal letter
    const rockRes = evaluateBoard(rg, new Set(['19,4']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(rockRes.matchedWords[0].word, 'CAT');
    assert.equal(rockRes.clearSet.has('19,1'), true, '3-letter match breaks orthogonally adjacent left rock');
    assert.equal(rockRes.clearSet.has('18,3'), true, '3-letter match breaks orthogonally adjacent top rock');
    assert.equal(rockRes.brokenRockSet.size, 2, 'Exactly 2 adjacent rocks broken');
    assert.equal(rockRes.clearSet.has('18,1'), false, '3-letter match does not break diagonal rock');
    assert.equal(rockRes.clearSet.has('18,2'), false, '3-letter match does not blast normal adjacent letter');
  }
  console.log('PASS: Neutral full rows, no block aging & adjacent rock breaking');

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

    // Verify capped terminal velocity (SOFT_DROP_MAX_SPEED) without snapping
    board.activePiece.y = 0;
    board.activePiece.softDropHoldTime = 1.0;
    board.update(0.05);
    assert.equal(board.grid[18][3], null, 'Does NOT snap-teleport while still in mid-air');
    const expectedStep = SOFT_DROP_MAX_SPEED * 0.05;
    assert.ok(
      Math.abs(board.activePiece.y - expectedStep) < 0.02,
      `Cruises steadily at capped terminal velocity (${board.activePiece.y.toFixed(2)} ≈ ${expectedStep.toFixed(2)})`
    );

    // Keep holding Down until it naturally lands and locks on row 18
    for (let i = 0; i < 40 && board.grid[18][3] === null; i++) {
      board.update(0.05);
    }
    assert.equal(board.grid[18][3]?.letter, 'X', 'Smoothly reaches and locks onto highest letter in column');
    assert.equal(board.score, 0, 'Holding Down awards no points');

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

  // 15. Descending danger bar: starts at row 1, lowers progressively, alert/siren at 3 rows below, Game Over above
  {
    const dangerSfx = [];
    const board = new Board(0, LANGUAGES.en, en.words, { onSfx: (name) => dangerSfx.push(name) });
    assert.equal(board.dangerRow, DANGER_START_ROW, 'Danger bar starts on row 1');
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

    // Landing a block ON dangerRow=1 in spawn column 4 does NOT cause false spawn-collision Game Over
    const b1 = new Board(0, LANGUAGES.en, en.words);
    b1.grid = emptyGrid();
    for (let r = 2; r < ROWS; r++) b1.grid[r][4] = makeCell('Q', 'I');
    b1.activePiece = {
      type: 'I', size: 2, rotation: 3, x: 3, y: 0,
      cells: [
        { dx: 0, dy: 1, letter: 'X', colorId: 'O', wildcard: false, cursed: false },
        { dx: 1, dy: 1, letter: 'Z', colorId: 'O', wildcard: false, cursed: false },
      ],
      isCursed: false, grounded: true, lockTimer: 0, lockResets: 0, softDropHoldTime: 0, rotAnim: 0,
    };
    b1._lockActivePiece();
    assert.equal(b1.state, 'playing', 'Landing ON dangerRow=1 in col 4 must NOT trigger premature Game Over');
    assert.equal(b1.activePiece.y, -TILE, 'Next piece enters from buffer row -1 when row 1 col 4 is occupied');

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
    assert.equal(board.gameOverCleared, false, 'Game Over initially flashes all remaining blocks before destroying them');
    assert.ok(board.gameOverClearSet && board.gameOverClearSet.size > 0, 'All remaining blocks queued for destruction');
    for (let t = 0; t < 15; t++) board.update(0.05);
    assert.equal(board.gameOverCleared, true, 'All remaining blocks destroyed after flash duration');
    let remaining = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board.grid[r][c] !== null) remaining++;
      }
    }
    assert.equal(remaining, 0, 'Playfield is completely cleared of dropped letters on Game Over');
  }
  console.log('PASS: Descending danger bar (row 3 -> 11), alert/siren & post-cascade Game Over');

  // 16. Wildcards (*) show up in the queue as soon as they're dealt, and match any letter
  {
    const sfxLog = [];
    const board = new Board(0, LANGUAGES.en, en.words, { onSfx: (name) => sfxLog.push(name) });
    // An earned wildcard goes on the next piece that enters the queue
    board.bag.queueWildcard(1);
    board._spawnPiece();
    const newest = board.nextQueue[board.nextQueue.length - 1];
    const wildCells = newest.cells.filter((c) => c.letter === '*');
    assert.equal(wildCells.length, 1, 'Exactly one cell of the newly queued piece is *');
    assert.equal(wildCells[0].wildcard, true);
    assert.notEqual(wildCells[0].colorId, 'WILDCARD', 'Wildcard * keeps its block color');
    assert.ok(sfxLog.includes('wildcard'), 'Wildcard SFX plays when it enters the queue');
    // It reaches play unchanged
    for (let i = 0; i < NEXT_QUEUE_SIZE; i++) board._spawnPiece();
    assert.ok(board.activePiece.cells.some((c) => c.letter === '*'), 'The * piece is played as previewed');

    // 4-letter and 5-letter direct matches earn a wildcard (*)
    const g4 = emptyGrid();
    'STAR'.split('').forEach((ch, idx) => { g4[19][idx] = makeCell(ch, 'I'); });
    const res4 = evaluateBoard(g4, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res4.earnedWildcard, true, '4-letter direct match earns a wildcard (*)');

    const g5 = emptyGrid();
    'WATER'.split('').forEach((ch, idx) => { g5[19][idx] = makeCell(ch, 'I'); });
    const res5 = evaluateBoard(g5, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(res5.earnedWildcard, true, '5-letter direct match earns a wildcard (*)');

    // Matches using a '*' wildcard do NOT earn another '*'
    const gWild5 = emptyGrid();
    ['W', 'A', '*', 'E', 'R'].forEach((ch, idx) => {
      gWild5[19][idx] = makeCell(ch, 'I', ch === '*' ? 'wildcard' : 'normal');
    });
    const resWild5 = evaluateBoard(gWild5, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resWild5.matchedWords[0].usedWildcard, true, 'Flags match that used a * wildcard');
    assert.equal(resWild5.earnedWildcard, false, 'Word matched using * does NOT award another *');

    // A wildcard never completes a 3-letter word
    const gWild3 = emptyGrid();
    ['C', '*', 'T'].forEach((ch, idx) => { gWild3[19][idx] = makeCell(ch, 'I', ch === '*' ? 'wildcard' : 'normal'); });
    const resWild3 = evaluateBoard(gWild3, new Set(['19,1']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resWild3.matchedWords.length, 0, '* is not spent on a 3-letter word');

    // Cascading matches (cascadeChain > 1) do NOT earn a '*'
    const resCascade5 = evaluateBoard(g5, new Set(['19,2']), en.words, LANGUAGES.en, 1, 2);
    assert.equal(resCascade5.earnedWildcard, false, 'Cascading match does NOT award a *');

    // Over many spawns, random wildcards appear occasionally, and the queue shows them first
    let wildSpawns = 0;
    for (let i = 0; i < 400; i++) {
      const previewedWild = board.nextQueue[0].cells.some((c) => c.letter === '*');
      board._spawnPiece();
      const spawnedWild = board.activePiece.cells.some((c) => c.letter === '*');
      assert.equal(spawnedWild, previewedWild, 'A piece spawns exactly as previewed');
      if (spawnedWild) wildSpawns++;
    }
    assert.ok(wildSpawns >= 2 && wildSpawns <= 35, `Expected rare wildcards (got ${wildSpawns}/400 spawns)`);
  }
  console.log('PASS: Wildcards (*) previewed in the queue & match any letter');

  // 19. Productive 2-letter bigrams & board-aware 4-letter finisher dealing across all 4 languages
  {
    const { PieceBag } = await import('../src/engine/bag.js');
    for (const [code, dict] of [['en', en], ['es', es], ['pt', pt], ['fr', fr]]) {
      const bag = new PieceBag(LANGUAGES[code], dict.words);
      assert.ok(bag.fourLetterIndex && bag.fourLetterIndex.commonBigrams.length >= 40, `${code} builds productive 2-letter bigram pool`);
      const validLetters = new Set(LANGUAGES[code].alphabet.split(''));
      for (const pair of bag.fourLetterIndex.commonBigrams) {
        assert.equal(pair.length, 2);
        assert.ok(validLetters.has(pair[0]) && validLetters.has(pair[1]), `${code} bigram "${pair}" uses only valid alphabet letters`);
      }
    }

    // Board-aware finisher: every dealt pair must spell a word somewhere it can be dropped
    const bagEn = new PieceBag(LANGUAGES.en, en.words);
    const tops = (g, c) => { for (let r = 0; r < ROWS; r++) if (g[r][c]) return r; return ROWS; };
    function canSpell(g, pair) {
      const spots = [];
      for (let c = 0; c < COLS; c++) { const t = tops(g, c); if (t >= 2) spots.push([[t - 2, c], [t - 1, c]]); }
      for (let c = 0; c < COLS - 1; c++) { const l = Math.min(tops(g, c), tops(g, c + 1)) - 1; if (l >= 0) spots.push([[l, c], [l, c + 1]]); }
      return spots.some((spot) => {
        const t = g.map((row) => row.slice());
        spot.forEach(([r, c], i) => { t[r][c] = makeCell(pair[i], 'I'); });
        const res = evaluateBoard(t, new Set(spot.map(([r, c]) => `${r},${c}`)), en.words, LANGUAGES.en, 1, 1);
        return res.matchedWords.length > 0;
      });
    }
    const boards = [];
    let gb = emptyGrid(); gb[19][0] = makeCell('S', 'I'); gb[19][1] = makeCell('T', 'O'); boards.push(gb);
    gb = emptyGrid(); gb[18][4] = makeCell('A', 'I'); gb[19][4] = makeCell('R', 'O'); boards.push(gb);
    gb = emptyGrid(); gb[19][2] = makeCell('C', 'I'); gb[19][3] = makeCell('A', 'O'); boards.push(gb);
    for (const g of boards) {
      for (let i = 0; i < 25; i++) {
        const pair = bagEn._pickBoardFinisherPair(g);
        assert.ok(pair && pair.length === 2, 'Finisher finds a pair');
        assert.ok(canSpell(g, pair), `Finisher pair "${pair.join('')}" spells a word on the board`);
      }
    }
  }
  console.log('PASS: Bigram syllable pieces & board-aware 3-5 letter finishers (EN/ES/PT/FR)');

  // 19b. A random Q always arrives as a QU piece
  {
    const { PieceBag } = await import('../src/engine/bag.js');
    const bag = new PieceBag(LANGUAGES.en, en.words);
    let qPieces = 0;
    for (let i = 0; i < 3000; i++) {
      const p = bag.nextPiece();
      const letters = p.cells.map((c) => c.letter);
      if (letters.includes('Q')) {
        qPieces++;
        assert.deepEqual(letters, ['Q', 'U'], 'Q comes with U below it');
      }
    }
    assert.ok(qPieces > 0, 'Q still shows up');
  }
  console.log('PASS: Q pieces come as QU');

  // 20. Word hint: only 4+ letter words, after a while without one; prefers everyday words, and never lies
  {
    const { HINT_AFTER_PIECES, HINT_MIN_WORD_LEN, TILE: T, ROWS: R } = await import('../src/config.js');
    const { findWordHint } = await import('../src/engine/hint.js');
    const { commonWordsOf } = await import('../src/engine/dictionary.js');
    assert.ok(commonWordsOf(en.words).has('CAT') && commonWordsOf(es.words).has('CASA'), 'Everyday words loaded');
    for (const lang of [en, es, pt, fr]) {
      for (const w of lang.common) assert.ok(lang.words.has(w), `Everyday word ${w} is in the dictionary`);
    }

    const cell = (letter) => ({ letter, colorId: 'I' });
    const g = emptyGrid();
    g[19][2] = makeCell('C', 'I');
    g[19][3] = makeCell('A', 'O');
    assert.equal(findWordHint(g, [cell('T'), cell('X')], en.words, LANGUAGES.en, 1, 1), null, 'CAT is too short to hint');
    g[19][4] = makeCell('K', 'T');
    const hint = findWordHint(g, [cell('E'), cell('X')], en.words, LANGUAGES.en, 1, 1);
    assert.equal(hint.word, 'CAKE');
    assert.deepEqual(hint.cells.map((c) => c.empty), [false, false, false, true], 'Only the E is missing');
    assert.equal(findWordHint(g, [cell('E'), cell('X')], en.words, LANGUAGES.en, 1, R), null, 'Nothing above the danger line');

    // Play real games: whenever the hint needs both blocks, put them there and the word must match
    const ROTS = [[[0, 0], [0, 1]], [[1, 1], [0, 1]], [[0, 1], [0, 0]], [[0, 1], [1, 1]]];
    let followed = 0;
    for (let game = 0; game < 30; game++) {
      const lang = game % 2 ? 'en' : 'es';
      const dict = game % 2 ? en.words : es.words;
      let matched = [];
      const b = new Board(0, LANGUAGES[lang], dict, { onMatch: (_i, m) => matched.push(...m.words.map((w) => w.word)) });
      for (let n = 0; n < 150 && b.state === 'playing'; n++) {
        if (b.piecesWithoutLongWord < HINT_AFTER_PIECES) assert.equal(b.hint, null, 'No hint soon after a long word');
        if (b.hint) assert.ok(b.hint.word.length >= HINT_MIN_WORD_LEN, 'Short words are never hinted');
        const before = b.piecesWithoutLongWord;
        const p = b.activePiece;
        const target = b.hint ? b.hint.cells.filter((c) => c.empty) : [];
        const word = b.hint && b.hint.word;
        const letterAt = (c) => word[b.hint.cells.indexOf(c)];
        let rot = Math.floor(Math.random() * 4);
        let x = Math.floor(Math.random() * 7);
        const follow = target.length === 2 && !p.cells.some((c) => c.wildcard);
        if (follow) {
          const straight = p.cells[0].letter === letterAt(target[0]);
          const horizontal = target[0].r === target[1].r;
          rot = horizontal ? (straight ? 3 : 1) : (straight ? 0 : 2);
          x = target[0].c;
        }
        p.x = x;
        p.y = 0;
        p.cells = p.cells.map((c, i) => ({ ...c, dx: ROTS[rot][i][0], dy: ROTS[rot][i][1] }));
        if (b._collidesAtPixel(p.x, p.y, p.cells)) break;
        p.y = b._findFloorPixelY(p.x, p.y, p.cells);
        matched = [];
        b._lockActivePiece();
        for (let k = 0; k < 3000 && b.state !== 'playing' && b.state !== 'gameover'; k++) b.update(1 / 30);
        const long = matched.some((w) => w.length >= HINT_MIN_WORD_LEN);
        assert.equal(b.piecesWithoutLongWord, long ? 0 : before + 1, 'Only long words reset the hint countdown');
        if (follow) {
          followed++;
          assert.ok(matched.includes(word), `Hinted ${word} matched (got ${matched.join(' ') || 'nothing'})`);
        }
      }
    }
    assert.ok(followed > 20, `Followed enough hints (${followed})`);
  }
  console.log('PASS: Word hint (4+ letters, after 5 pieces without one, everyday words first, always a real match)');

  // Tutorial: every lesson can be done as shown, and only as shown
  {
    const DT = 1 / 60;
    const { lang } = TUTORIAL;
    const dict = en.words;
    const events = [];
    const b = new TutorialBoard(LANGUAGES[lang], dict, { onMatch: (_i, m) => events.push(...m.words) });
    const run = (until) => {
      for (let i = 0; i < 3000 && !until(); i++) b.update(DT);
      assert.ok(until(), `${lang} lesson ${b.lessonIndex + 1} moves on from ${b.phase}`);
    };
    for (let n = 0; n < b.lessonCount; n++) {
      assert.equal(b.lessonIndex, n);
      assert.equal(b.isDangerAlert(), n === b.lessonCount - 1, 'The danger line flashes in the last lesson only');
      const { lesson } = b;
      for (const touch of [false, true]) {
        for (const l of b.message(touch).lines) assert.ok(l.text.length <= 11, `"${l.text}" fits the playfield`);
      }
      if (!lesson.piece) break;
      for (const line of lesson.done) assert.ok(line.length <= 11, `"${line}" fits the playfield`);

      const all = new Set();
      b.grid.forEach((row, r) => row.forEach((cell, c) => cell && all.add(`${r},${c}`)));
      assert.equal(evaluateBoard(b.grid, all, dict, LANGUAGES[lang], 1, 1).matchedWords.length, 0, 'No word is there from the start');

      // Left alone, the piece lands in the wrong place and the lesson starts over
      run(() => b.phase === 'retry');
      assert.equal(b.advance(), true, 'Waits a moment before taking input');
      run(() => b.phase === 'try');
      assert.equal(b.lessonIndex, n);
      assert.equal(b.advance(), false, 'Keys move the piece while it falls');

      // Put it on the outline
      const target = b.hint.cells;
      if (target[0].r === target[1].r) b.rotateActivePiece();
      const left = () => b.activePiece.x + Math.min(...b.activePiece.cells.map((c) => c.dx));
      while (left() !== target[0].c) assert.ok(b.moveHorizontal(Math.sign(target[0].c - left())));
      const p = b.activePiece;
      const floor = b._findFloorPixelY(p.x, p.y, p.cells) / TILE;
      for (const t of target) {
        assert.ok(p.cells.some((c) => c.letter === t.letter && p.x + c.dx === t.c && floor + c.dy === t.r), `${lang} ${lesson.goal}: ${t.letter} lands on its outline`);
      }
      events.length = 0;
      b.setSoftDrop(true);
      run(() => b.phase === 'done');
      b.setSoftDrop(false);
      assert.equal(events.at(-1).word, lesson.goal);
      if (n === 2) assert.ok(events.at(-1).badges.includes('BLAST!') && events.at(-1).badges.includes('WILD!'));
      if (n === 4) assert.ok(events.length === 2 && events[1].badges.includes('CHAIN x2'));
      assert.equal(b.score, 0, 'Practice scores nothing');
      run(() => b.phase !== 'done');
    }
    assert.equal(b.phase, 'watch');

    // Wherever the piece lands: if it makes any word at all, that completes the lesson
    const spots = [[[0, 0], [0, 1]], [[1, 1], [0, 1]], [[0, 1], [0, 0]], [[0, 1], [1, 1]]];
    for (let n = 0; n < b.lessonCount - 1; n++) {
      for (const spot of spots) {
        for (let x = 0; x < COLS; x++) {
          b.startLesson(n);
          const p = b.activePiece;
          p.x = x;
          p.cells = p.cells.map((c, i) => ({ ...c, dx: spot[i][0], dy: spot[i][1] }));
          if (b._collidesAtPixel(p.x, p.y, p.cells)) continue;
          p.y = b._findFloorPixelY(p.x, p.y, p.cells);
          b._lockActivePiece();
          for (let i = 0; i < 3000 && b.phase === 'try'; i++) b.update(DT);
          assert.equal(b.phase, b.wordsMade.length ? 'done' : 'retry', `${lang} lesson ${n + 1}: ${b.wordsMade} is a word but not the goal`);
        }
      }
    }
    b.startLesson(b.lessonCount - 1);
    run(() => b.phase === 'ready');
    for (const touch of [false, true]) {
      for (const l of b.message(touch).lines) assert.ok(l.text.length <= 11, `"${l.text}" fits the playfield`);
    }
    assert.ok(b.dangerRow > DANGER_START_ROW && b.getHighestOccupiedRow() > b.dangerRow, 'The line came down, but not to the blocks');
    run(() => b.phaseTime > 1);
    assert.equal(b.advance(), 'finished');
    assert.ok(TUTORIAL.skip.length <= 5, 'The skip label fits its button');
    assert.ok(TUTORIAL.retry.length <= 11, 'The retry text fits the playfield');
  }
  console.log('PASS: Tutorial (every lesson works as shown, wrong spots start it over)');

  console.log('\nALL ENGINE TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
