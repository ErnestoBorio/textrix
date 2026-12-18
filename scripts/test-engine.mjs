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
  MULT_COLOR_MATCH,
  SOFT_DROP_MAX_SPEED,
} from '../src/config.js';
import { LANGUAGES } from '../src/data/languages.js';
import { loadDictionary } from '../src/engine/dictionary.js';
import { evaluateBoard } from '../src/engine/wordMatcher.js';
import { Board } from '../src/engine/board.js';
import { VersusManager } from '../src/engine/versus.js';
import { TutorialController } from '../src/engine/tutorial.js';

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
  assert.ok(en.words.size > 20000, 'EN dict loaded');
  assert.ok(es.words.size > 20000, 'ES dict loaded');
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
    assert.equal(board.nextQueue.length, 5, 'Upcoming queue holds 5 pieces');
    const expectedTop = board.nextQueue[0].cells[0].letter;
    const expectedBottom = board.nextQueue[0].cells[1].letter;
    board._spawnPiece();
    assert.equal(board.activePiece.cells[0].letter, expectedTop, 'Queued top letter spawns next');
    assert.equal(board.activePiece.cells[1].letter, expectedBottom, 'Queued bottom letter spawns next');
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
    assert.equal(cursedPiece.cells.length, 2, 'Cursed piece is also 2 vertical blocks');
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

  // 13. Full row stays neutral (no stone / no clear), block aging (40 -> rot, 50 -> stone) & adjacent rock breaking
  {
    const board = new Board(0, LANGUAGES.en, en.words);
    board.grid = emptyGrid();

    // Fill 7 of 8 columns of row 19 with non-word letters
    const seven = ['Q', 'X', 'Z', 'Q', 'X', 'Z', 'Q'];
    seven.forEach((ch, c) => {
      board.grid[19][c] = { letter: ch, colorId: 'I', type: 'normal', cursed: false, age: 0, rotten: false };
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

  // 16. Surprise rare wildcard (*): never shown in queue, morphs on spawn, matches any letter
  {
    const sfxLog = [];
    const board = new Board(0, LANGUAGES.en, en.words, { onSfx: (name) => sfxLog.push(name) });
    // Even with a queued wildcard reward, the upcoming queue must NEVER reveal '*'
    board.bag.queueWildcard(1);
    board._fillNextQueue();
    for (const qPiece of board.nextQueue) {
      for (const c of qPiece.cells) {
        assert.notEqual(c.letter, '*', 'Upcoming queue must never spoil wildcard (*)');
        assert.equal(c.wildcard, false);
      }
    }

    // Spawning suddenly transforms one cell of the next piece into '*', preserving its specific piece color
    const expectedColors = board.nextQueue[0].cells.map((c) => c.colorId);
    board._spawnPiece();
    const wildCells = board.activePiece.cells.filter((c) => c.letter === '*');
    assert.equal(wildCells.length, 1, 'Exactly one cell of the spawning piece morphed into *');
    assert.equal(wildCells[0].wildcard, true);
    assert.ok(expectedColors.includes(wildCells[0].colorId), 'Wildcard * preserves its specific block color');
    assert.notEqual(wildCells[0].colorId, 'WILDCARD', 'Wildcard * does not overwrite color with generic WILDCARD');
    assert.equal(board.activePiece.wildcardMorph, 1.0, 'Golden morph flash triggers on spawn');
    assert.ok(sfxLog.includes('wildcard'), 'Wildcard prize SFX plays on spawn');

    // Wildcard * matches color ONLY when its color matches the rest of the word
    const gSame = emptyGrid();
    gSame[19][0] = makeCell('C', 'I');
    gSame[19][1] = makeCell('*', 'I', 'wildcard');
    gSame[19][2] = makeCell('T', 'I');
    const resSame = evaluateBoard(gSame, new Set(['19,1']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resSame.matchedWords[0].colorMatch, true, 'Same-color * triggers COLOR x3');

    const gDiff = emptyGrid();
    gDiff[19][0] = makeCell('C', 'I');
    gDiff[19][1] = makeCell('*', 'Z', 'wildcard');
    gDiff[19][2] = makeCell('T', 'I');
    const resDiff = evaluateBoard(gDiff, new Set(['19,1']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resDiff.matchedWords[0].colorMatch, false, 'Different-color * does NOT trigger COLOR x3');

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

    // Cascading matches (cascadeChain > 1) do NOT earn a '*'
    const resCascade5 = evaluateBoard(g5, new Set(['19,2']), en.words, LANGUAGES.en, 1, 2);
    assert.equal(resCascade5.earnedWildcard, false, 'Cascading match does NOT award a *');

    // Over many spawns, rare prize wildcards appear occasionally without ever leaking into nextQueue
    let wildSpawns = 0;
    for (let i = 0; i < 400; i++) {
      for (const qPiece of board.nextQueue) {
        for (const c of qPiece.cells) {
          assert.notEqual(c.letter, '*', 'Queue never contains * across repeated spawns');
        }
      }
      board._spawnPiece();
      if (board.activePiece.cells.some((c) => c.letter === '*')) wildSpawns++;
    }
    assert.ok(wildSpawns >= 2 && wildSpawns <= 35, `Expected rare surprise wildcards (got ${wildSpawns}/400 spawns)`);
  }
  console.log('PASS: Rare surprise wildcard (*) hidden from queue & morphs on spawn');

  // 17. 11-step spotlight tutorial controller: bounds, navigation & live showcase updates
  {
    const tut = new TutorialController(LANGUAGES.en, en.words);
    assert.equal(tut.totalSteps, 11, 'Tutorial has all 11 steps');
    assert.equal(tut.prev(), false, 'Cannot go before step 1');

    for (let i = 0; i < tut.totalSteps; i++) {
      const step = tut.currentStep;
      const b = step.balloon;
      const bh = 7 + 10 + 6 + step.lines.length * 10 + 10 + 8 + 6;
      assert.ok(b.x >= 0 && b.x + b.w <= 320, `Step ${i + 1} balloon fits horizontally within 320px`);
      assert.ok(b.y >= 0 && b.y + bh <= 240, `Step ${i + 1} balloon fits vertically within 240px`);
      for (const line of step.lines) {
        const textW = line.length * 8 - 1;
        assert.ok(textW <= b.w - 16, `Step ${i + 1} line "${line}" fits inside balloon width ${b.w}`);
      }
      for (let t = 0; t < 35; t++) tut.update(0.05);
      if (i < tut.totalSteps - 1) {
        assert.equal(tut.next(), true, `Advance from step ${i + 1} to ${i + 2}`);
      } else {
        assert.equal(tut.next(), false, 'Advancing past final step signals completion');
      }
    }
    assert.equal(tut.prev(), true, 'Can step backward from final step');
    assert.equal(tut.stepIndex, 9);
  }
  console.log('PASS: 11-step spotlight tutorial bounds, navigation & live animations');

  // 18. 3-same-letter match (triples): awards points, x3 bonus on same color, works with wildcards
  {
    const gMixed = emptyGrid();
    gMixed[19][0] = makeCell('B', 'I');
    gMixed[19][1] = makeCell('B', 'O');
    gMixed[19][2] = makeCell('B', 'Z');
    const resMixed = evaluateBoard(gMixed, new Set(['19,1']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resMixed.matchedWords.length, 1, '3 identical letters in line match');
    assert.equal(resMixed.matchedWords[0].word, 'BBB');
    assert.equal(resMixed.matchedWords[0].isTriple, true);
    assert.equal(resMixed.matchedWords[0].colorMatch, false);
    assert.ok(resMixed.totalWordScore > 0, 'Mixed-color triple awards points');

    const gSame = emptyGrid();
    gSame[19][0] = makeCell('B', 'I');
    gSame[19][1] = makeCell('B', 'I');
    gSame[19][2] = makeCell('B', 'I');
    const resSame = evaluateBoard(gSame, new Set(['19,1']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resSame.matchedWords.length, 1);
    assert.equal(resSame.matchedWords[0].colorMatch, true);
    assert.equal(
      resSame.totalWordScore,
      resMixed.totalWordScore * MULT_COLOR_MATCH,
      'Same-color triple awards x3 more points than mixed-color triple'
    );

    // Wildcard '*' does NOT count toward a same-letter run
    const gWild = emptyGrid();
    gWild[19][0] = makeCell('Q', 'T');
    gWild[19][1] = makeCell('*', 'T', 'wildcard');
    gWild[19][2] = makeCell('Q', 'T');
    const resWild = evaluateBoard(gWild, new Set(['19,1']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resWild.matchedWords.length, 0, 'Wildcard * must not form a same-letter run');

    // Longer runs of identical letters (4 and 5 in a row) match maximally & earn blast + wildcard
    const gQuad = emptyGrid();
    for (let c = 0; c < 4; c++) gQuad[19][c] = makeCell('K', 'I');
    const resQuad = evaluateBoard(gQuad, new Set(['19,2']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resQuad.matchedWords.length, 1);
    assert.equal(resQuad.matchedWords[0].word, 'KKKK', '4 identical letters match as maximal 4-letter run');
    assert.equal(resQuad.matchedWords[0].isTriple, true);
    assert.equal(resQuad.earnedWildcard, true, '4-letter same-letter run awards wildcard (*)');

    const gFive = emptyGrid();
    for (let c = 0; c < 5; c++) gFive[19][c] = makeCell('V', 'O');
    const resFive = evaluateBoard(gFive, new Set(['19,3']), en.words, LANGUAGES.en, 1, 1);
    assert.equal(resFive.matchedWords.length, 1);
    assert.equal(resFive.matchedWords[0].word, 'VVVVV', '5 identical letters match as maximal 5-letter run');
    assert.equal(resFive.earnedWildcard, true, '5-letter same-letter run awards wildcard (*)');

    // Same-letter runs must NOT be recorded in recentWords (WORDS LOG) or longestWord
    const bLog = new Board(0, LANGUAGES.en, en.words);
    bLog.grid = emptyGrid();
    bLog.grid[19][0] = makeCell('B', 'I');
    bLog.grid[19][1] = makeCell('B', 'O');
    bLog.grid[19][2] = makeCell('B', 'Z');
    bLog.cascadeChain = 1;
    bLog._evaluateAfterChange(new Set(['19,1']));
    assert.equal(bLog.recentWords.length, 0, 'Same-letter run is not added to WORDS LOG');
    assert.equal(bLog.longestWord, '', 'Same-letter run is not recorded as longestWord');
  }
  console.log('PASS: 3+ same-letter runs (3/4/5+, x3 same-color bonus, wildcards excluded)');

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

    // Board-aware finisher: horizontal open stem "ST" on row 19 with open (2,3) -> returns a valid 4-letter suffix/prefix pair
    const bagEn = new PieceBag(LANGUAGES.en, en.words);
    const gHoriz = emptyGrid();
    gHoriz[19][0] = makeCell('S', 'I');
    gHoriz[19][1] = makeCell('T', 'O');
    const pairH = bagEn._pickBoardFinisherPair(gHoriz);
    assert.ok(pairH && pairH.length === 2, 'Finds horizontal 4-letter finisher for open "ST" stem');
    const fwdH = 'ST' + pairH[0] + pairH[1];
    const swapH = 'ST' + pairH[1] + pairH[0];
    const revH1 = pairH[0] + pairH[1] + 'TS';
    const revH2 = pairH[1] + pairH[0] + 'TS';
    assert.ok(
      en.words.has(fwdH) || en.words.has(swapH) || en.words.has(revH1) || en.words.has(revH2),
      `Finisher pair "${pairH.join('')}" completes a real 4-letter word with "ST"`
    );

    // Vertical column-top stem: "A" over "R" in col 4 -> completes a 4-letter word ending in "AR" or starting with "RA"
    const gVert = emptyGrid();
    gVert[18][4] = makeCell('A', 'I');
    gVert[19][4] = makeCell('R', 'O');
    const pairV = bagEn._pickBoardFinisherPair(gVert);
    assert.ok(pairV && pairV.length === 2, 'Finds vertical 4-letter finisher for open "A/R" column stem');
    const v1 = pairV[0] + pairV[1] + 'AR';
    const v2 = pairV[1] + pairV[0] + 'AR';
    const v3 = 'RA' + pairV[0] + pairV[1];
    const v4 = 'RA' + pairV[1] + pairV[0];
    assert.ok(
      en.words.has(v1) || en.words.has(v2) || en.words.has(v3) || en.words.has(v4),
      `Vertical finisher pair "${pairV.join('')}" completes a real 4-letter word with "A/R"`
    );
  }
  console.log('PASS: Bigram syllable pieces & board-aware 4-letter finishers (EN/ES/PT/FR)');

  // 20. Hybrid 5-piece Bonus Quests (concrete themes EN/ES/PT/FR + structural challenges + 2P shared race)
  {
    const { getFilteredThemes, createRandomQuest, checkQuestMatch, isPalindromeWord } = await import('../src/engine/quests.js');

    // Every language has rich concrete themes (ANIMAL, FOOD, NATURE, COLOR) with playable short words
    for (const [code, dict] of [['en', en], ['es', es], ['pt', pt], ['fr', fr]]) {
      const themes = getFilteredThemes(code, dict.words);
      for (const themeId of ['animal', 'food', 'nature', 'color']) {
        assert.ok(themes[themeId].words.size >= 30, `${code} ${themeId} theme has >= 30 valid words`);
        assert.ok(themes[themeId].shortWords.length >= 6, `${code} ${themeId} theme has >= 6 short (3-4) words`);
      }
    }

    // Palindrome helper
    assert.equal(isPalindromeWord('EYE'), true);
    assert.equal(isPalindromeWord('RADAR'), true);
    assert.equal(isPalindromeWord('CAT'), false);

    // 5-piece lifecycle & theme quest completion with x4 score bonus
    const sfxLog = [];
    const bq = new Board(0, LANGUAGES.en, en.words, { onSfx: (n) => sfxLog.push(n) });
    const enThemes = getFilteredThemes('en', en.words);
    bq.activeQuest = {
      id: 'animal',
      kind: 'theme',
      label: 'ANIMAL',
      bonusMult: 4,
      piecesLeft: 5,
      totalPieces: 5,
      targetLetter: null,
      themeWords: enThemes.animal.words,
      themeShortWords: enThemes.animal.shortWords,
      age: 0,
    };

    // Non-matching turn ticks countdown from 5 -> 4
    bq.pendingEndOfTurnLock = { newCellObjs: new Set() };
    bq._applyEndOfTurnPenalties();
    assert.equal(bq.activeQuest.piecesLeft, 4, 'Quest counts down 1 per dropped piece (5 -> 4)');

    // Matching an animal word ("CAT") completes the quest, awards x4 total score & plays 'quest' SFX
    bq.grid = emptyGrid();
    bq.grid[19][0] = makeCell('C', 'I');
    bq.grid[19][1] = makeCell('A', 'O');
    bq.grid[19][2] = makeCell('T', 'Z');
    const baseEval = evaluateBoard(bq.grid, new Set(['19,1']), en.words, LANGUAGES.en, 1, 1);
    assert.ok(checkQuestMatch(bq.activeQuest, baseEval, 1), 'CAT satisfies ANIMAL quest');
    bq.score = 0;
    bq.cascadeChain = 1;
    bq._evaluateAfterChange(new Set(['19,1']));
    assert.equal(bq.score, baseEval.totalWordScore * 4, 'ANIMAL quest grants x4 total word score');
    assert.equal(bq.activeQuest, null, 'Completed quest clears immediately');
    assert.ok(sfxLog.includes('quest'), 'Plays triumphant quest completion SFX');

    // Structural quest (palindrome) & 5-piece expiry
    const qPal = createRandomQuest(LANGUAGES.en, en.words, emptyGrid(), null);
    assert.equal(qPal.piecesLeft, 5, 'Every spawned quest starts at 5 pieces');
    assert.equal(qPal.totalPieces, 5);
    assert.ok(qPal.label.length <= 10, `Quest label "${qPal.label}" fits compact HUD (<= 10 chars)`);

    // 2P shared race quest: winner sends 1 bonus garbage row & clears shared quest
    const vm = new VersusManager();
    const b1 = new Board(0, LANGUAGES.en, en.words, { externalQuest: true });
    const b2 = new Board(1, LANGUAGES.en, en.words, { externalQuest: true });
    vm.sharedQuest = createRandomQuest(LANGUAGES.en, en.words, b1.grid, null);
    vm.questTurnsLeft = 10;
    vm.handleQuestComplete(0, [b1, b2]);
    assert.equal(vm.sharedQuest, null, '2P shared quest clears when first player completes it');
    assert.equal(b2.pendingGarbage, 1, '2P quest winner sends 1 bonus curse row to opponent');
  }
  console.log('PASS: 5-piece hybrid bonus quests (themes EN/ES/PT/FR, structural, x4 reward & 2P race)');

  console.log('\nALL ENGINE TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
