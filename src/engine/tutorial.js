import { TILE, UI_TILE, COLS, ROWS } from '../config.js';
import { Board } from './board.js';

const BOARD_X = 116;
const BOARD_Y = 10;

function cell(letter, colorId, extra = {}) {
  return {
    letter,
    colorId,
    type: 'normal',
    cursed: false,
    age: 0,
    rotten: false,
    ...extra,
  };
}

function emptyGrid() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function makeQueuePiece(topL, topC, botL, botC) {
  return {
    type: topC,
    size: 2,
    rotation: 0,
    isCursed: false,
    cells: [
      { dx: 0, dy: 0, letter: topL, colorId: topC, wildcard: false, cursed: false },
      { dx: 0, dy: 1, letter: botL, colorId: botC, wildcard: false, cursed: false },
    ],
  };
}

function populateBaseRows(grid, rowsSpec) {
  for (let i = 0; i < rowsSpec.length; i++) {
    const r = ROWS - 1 - i;
    const spec = rowsSpec[i];
    for (let c = 0; c < spec.length && c < COLS; c++) {
      const item = spec[c];
      if (!item) continue;
      grid[r][c] = cell(item[0], item[1], item[2] || {});
    }
  }
}

function cellRect(r, c, hCells = 1, wCells = 1, pad = 2) {
  return {
    x: BOARD_X + c * TILE - pad,
    y: BOARD_Y + r * TILE - pad,
    w: wCells * TILE + pad * 2,
    h: hCells * TILE + pad * 2,
  };
}

/**
 * 11-step spotlight tutorial controller.
 * Stages a deterministic 1P Board snapshot for each lesson with live animations
 * (3D Z-flip, flashing matches, blast halo, wildcard morph sparks, danger scroll).
 */
export class TutorialController {
  constructor(langPack, dictSet) {
    this.langPack = langPack;
    this.dictSet = dictSet;
    this.stepIndex = 0;
    this.stepTime = 0;
    this.animCycleTimer = 0;
    this.board = new Board(0, langPack, dictSet, { questsEnabled: false });
    this.steps = this._buildSteps();
    this._applyStep(0);
  }

  get totalSteps() {
    return this.steps.length;
  }

  get currentStep() {
    return this.steps[this.stepIndex];
  }

  prev() {
    if (this.stepIndex > 0) {
      this._applyStep(this.stepIndex - 1);
      return true;
    }
    return false;
  }

  next() {
    if (this.stepIndex < this.steps.length - 1) {
      this._applyStep(this.stepIndex + 1);
      return true;
    }
    return false; // signals tutorial complete
  }

  _resetStagedBoard() {
    const b = this.board;
    b.grid = emptyGrid();
    b.state = 'playing';
    b.score = 0;
    b.level = 1;
    b.wordsCount = 0;
    b.lettersFallen = 0;
    b.maxChain = 1;
    b.longestWord = '';
    b.bestWordScore = 0;
    b.recentWords = [];
    b.activePiece = null;
    b.queueSlide = 0;
    b.softDropping = false;
    b.slowTimeTimer = 0;
    b.cascadeChain = 0;
    b.clearTimer = 0;
    b.pendingClear = null;
    b.fallingBlocks = [];
    b.pendingGarbage = 0;
    b.incomingCurseNotice = 0;
    b.popups = [];
    b.activeQuest = null;
    b.particles = [];
    b.shakeTimer = 0;
    b.dangerRow = 1;
    b.dangerVisualY = 1 * TILE;
    b.dangerScroll = 0;
    b.dangerCycle = 0;
    b.dangerActive = false;
    b.gameOverClearSet = null;
    b.gameOverCleared = false;
    b.nextQueue = [
      makeQueuePiece('R', 'I', 'E', 'O'),
      makeQueuePiece('S', 'T', 'A', 'S'),
      makeQueuePiece('T', 'Z', 'O', 'J'),
      makeQueuePiece('N', 'L', 'I', 'I'),
      makeQueuePiece('D', 'S', 'U', 'T'),
    ];
    return b;
  }

  _applyStep(index) {
    this.stepIndex = index;
    this.stepTime = 0;
    this.animCycleTimer = 0;
    const b = this._resetStagedBoard();
    const step = this.steps[index];
    step.setup(b);
  }

  update(dt) {
    this.stepTime += dt;
    this.animCycleTimer += dt;
    const b = this.board;
    b.boardTime += dt;

    if (b.activePiece && b.activePiece.rotAnim > 0) {
      b.activePiece.rotAnim = Math.max(0, b.activePiece.rotAnim - dt / 0.11);
    }
    if (b.activePiece && b.activePiece.wildcardMorph > 0) {
      b.activePiece.wildcardMorph = Math.max(0, b.activePiece.wildcardMorph - dt / 0.42);
    }

    // Update particles smoothly for sparkle effects
    for (let i = b.particles.length - 1; i >= 0; i--) {
      const pt = b.particles[i];
      pt.age += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 120 * dt;
      if (pt.age >= pt.maxAge) b.particles.splice(i, 1);
    }

    // Step-specific live showcase animations
    const step = this.currentStep;
    if (step.animate) {
      step.animate(b, dt, this);
    }
  }

  _buildSteps() {
    return [
      // 1. Welcome & Playfield
      {
        title: 'WELCOME TO TEXTRIX',
        lines: [
          'DROP LETTERS INTO THE',
          'WELL TO SPELL 3+ LETTER',
          'WORDS AND KEEP YOUR',
          'STACK LOW.',
        ],
        spotlights: [{ x: BOARD_X - 2, y: BOARD_Y + 14 * TILE, w: COLS * TILE + 4, h: 6 * TILE + 2 }],
        balloon: { x: 46, y: 26, w: 228, dir: 'down', tx: BOARD_X + 44, ty: BOARD_Y + 14 * TILE },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [['M', 'J'], ['O', 'I'], ['R', 'L'], ['T', 'S'], ['A', 'O'], ['L', 'Z'], ['P', 'T'], ['N', 'I']],
            [null, ['C', 'Z'], ['A', 'T'], null, ['S', 'I'], ['E', 'S'], null, ['R', 'O']],
          ]);
          b.activePiece = {
            type: 'I', size: 2, rotation: 0, x: 3, y: 15 * TILE,
            cells: makeQueuePiece('B', 'T', 'E', 'O').cells,
            isCursed: false, flipAnim: 0, wildcardMorph: 0,
          };
        },
      },

      // 2. The 2-Letter Piece & Moving
      {
        title: 'MOVING PIECES',
        lines: [
          'EACH PIECE HAS TWO',
          'STACKED LETTERS.',
          'USE ← → TO MOVE AND',
          'HOLD ↓ TO DROP FASTER.',
        ],
        spotlights: [cellRect(3, 4, 2, 1, 4)],
        balloon: { x: 46, y: 94, w: 228, dir: 'up', tx: BOARD_X + 4.5 * TILE, ty: BOARD_Y + 5 * TILE + 4 },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [['S', 'I'], ['A', 'O'], ['R', 'T'], ['N', 'S'], ['D', 'Z'], ['L', 'J'], ['P', 'L'], ['M', 'I']],
            [['T', 'S'], null, ['E', 'I'], ['O', 'L'], null, ['A', 'T'], ['R', 'O'], null],
          ]);
          b.activePiece = {
            type: 'I', size: 2, rotation: 0, x: 4, y: 3 * TILE,
            cells: makeQueuePiece('C', 'I', 'A', 'Z').cells,
            isCursed: false, flipAnim: 0, wildcardMorph: 0,
          };
        },
      },

      // 3. Rotating Piece (Up)
      {
        title: 'ROTATE PIECE (↑)',
        lines: [
          'PRESS ↑ TO ROTATE THE',
          'PIECE.',
          'DROP IT VERTICALLY OR',
          'HORIZONTALLY!',
        ],
        spotlights: [cellRect(3, 3, 2, 2, 5)],
        balloon: { x: 46, y: 96, w: 228, dir: 'up', tx: BOARD_X + 4 * TILE, ty: BOARD_Y + 5 * TILE + 5 },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [['S', 'I'], ['A', 'O'], ['R', 'T'], ['N', 'S'], ['D', 'Z'], ['L', 'J'], ['P', 'L'], ['M', 'I']],
            [['T', 'S'], null, ['E', 'I'], ['O', 'L'], null, ['A', 'T'], ['R', 'O'], null],
          ]);
          b.activePiece = {
            type: 'Z', size: 2, rotation: 0, x: 3, y: 3 * TILE,
            cells: makeQueuePiece('T', 'Z', 'C', 'I').cells,
            isCursed: false, rotAnim: 0, rotFromOffsets: null, wildcardMorph: 0,
          };
        },
        animate: (b, _dt, ctrl) => {
          if (ctrl.animCycleTimer >= 0.9 && b.activePiece) {
            ctrl.animCycleTimer = 0;
            b.rotateActivePiece();
          }
        },
      },

      // 4. The Upcoming Queue
      {
        title: 'NEXT QUEUE',
        lines: [
          'PREVIEWS THE NEXT FIVE',
          'PIECES TO DROP.',
          'THE HIGHLIGHTED LEFT',
          'SLOT DROPS NEXT.',
        ],
        spotlights: [{ x: 216, y: 8, w: 92, h: 34 }],
        balloon: { x: 24, y: 58, w: 220, dir: 'up', tx: 230, ty: 42 },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [['M', 'J'], ['A', 'I'], ['R', 'L'], ['T', 'S'], ['E', 'O'], ['L', 'Z'], ['P', 'T'], ['N', 'I']],
          ]);
        },
      },

      // 5. Forming Words & Cascades
      {
        title: 'WORDS & CHAINS',
        lines: [
          'SPELL 3-9 LETTER WORDS',
          'IN ALL 8 DIRECTIONS:',
          'ACROSS, DOWN, DIAGONAL',
          'OR BACKWARDS!',
        ],
        spotlights: [cellRect(17, 1, 3, 4, 3)],
        balloon: { x: 44, y: 34, w: 232, dir: 'down', tx: BOARD_X + 2.5 * TILE, ty: BOARD_Y + 17 * TILE - 3 },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [['M', 'J'], ['C', 'I'], ['A', 'O'], ['T', 'S'], ['R', 'L'], ['P', 'T'], ['N', 'Z'], ['B', 'J']],
            [null, ['D', 'Z'], ['O', 'T'], ['G', 'L'], null, ['E', 'I'], null, null],
            [null, null, ['S', 'S'], null, null, null, null, null],
          ]);
          b.state = 'clearing';
          b.pendingClear = {
            clearSet: new Set(['19,1', '19,2', '19,3']),
            blastSet: new Set(),
          };
          b.popups = [{
            text: 'CAT +50',
            subtext: '',
            x: 2.5 * TILE,
            y: 16 * TILE,
            h: 11,
            vy: 0,
            age: 0.2,
            maxAge: 99,
            color: '#a8ff78',
          }];
        },
      },

      // 6. Bonuses & Multipliers
      {
        title: 'BONUSES & COMBOS',
        lines: [
          'SAME COLOR: x3 SCORE!',
          'DIAGONAL / BACKWARD: x2',
          '2+ WORDS AT ONCE: x2',
          'RARE LETTERS PAY MORE!',
        ],
        spotlights: [cellRect(16, 2, 4, 4, 3)],
        balloon: { x: 42, y: 24, w: 236, dir: 'down', tx: BOARD_X + 3.5 * TILE, ty: BOARD_Y + 16 * TILE - 3 },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [['R', 'L'], ['P', 'T'], ['S', 'I'], ['M', 'Z'], ['E', 'O'], ['N', 'S'], ['D', 'J'], ['B', 'L']],
            [['L', 'O'], ['B', 'S'], ['R', 'J'], ['U', 'I'], ['P', 'Z'], ['T', 'O'], null, null],
            [null, null, ['O', 'L'], ['A', 'T'], ['N', 'I'], null, null, null],
          ]);
          b.state = 'clearing';
          b.pendingClear = {
            clearSet: new Set(['19,2', '18,3', '17,4']),
            blastSet: new Set(),
          };
          b.popups = [{
            text: 'SUN +180',
            subtext: 'DIAG x2 COLOR x3',
            x: 4 * TILE,
            y: 14 * TILE,
            h: 19,
            vy: 0,
            age: 0.2,
            maxAge: 99,
            color: '#5ce1f6',
          }];
        },
      },

      // 7. Long Words & Blasts (4+ / 5+)
      {
        title: 'LONG WORDS & BLAST',
        lines: [
          '4 LETTERS: 4-WAY BLAST',
          '5+ LETTERS: 8-WAY BLAST',
          '4+ LETTERS ALSO EARN A',
          'SURPRISE WILDCARD (*)!',
        ],
        spotlights: [cellRect(18, 0, 2, 7, 2)],
        balloon: { x: 42, y: 36, w: 236, dir: 'down', tx: BOARD_X + 3 * TILE, ty: BOARD_Y + 18 * TILE - 2 },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [['P', 'J'], ['W', 'I'], ['A', 'I'], ['T', 'I'], ['E', 'I'], ['R', 'I'], ['N', 'J'], ['B', 'S']],
            [['M', 'J'], ['Q', 'J'], ['X', 'J'], ['K', 'J'], ['V', 'J'], ['Z', 'J'], ['G', 'J'], null],
          ]);
          b.popups = [{
            text: 'WATER +240',
            subtext: 'BLAST+! WILD!',
            x: 3.5 * TILE,
            y: 15.5 * TILE,
            h: 19,
            vy: 0,
            age: 0.2,
            maxAge: 99,
            color: '#a8ff78',
          }];
        },
        animate: (b, dt, ctrl) => {
          const blastCoords = [
            [19, 0], [19, 6],
            [18, 0], [18, 1], [18, 2], [18, 3], [18, 4], [18, 5], [18, 6],
          ];
          const phase = Math.floor(ctrl.stepTime / 0.45) % 2;
          const prevPhase = Math.floor(Math.max(0, ctrl.stepTime - dt) / 0.45) % 2;
          const blastColor = phase === 0 ? 'L' : 'J';
          for (const [r, c] of blastCoords) {
            if (b.grid[r][c]) b.grid[r][c].colorId = blastColor;
          }
          if (phase === 0 && prevPhase !== 0) {
            for (const [r, c] of blastCoords) {
              b.particles.push({
                x: (c + 0.5) * TILE,
                y: (r + 0.5) * TILE,
                vx: (c - 3) * 10 + (Math.random() - 0.5) * 14,
                vy: -28 - Math.random() * 20,
                age: 0,
                maxAge: 0.38,
                color: Math.random() < 0.5 ? '#ffaa33' : '#ffe066',
              });
            }
          }
        },
      },

      // 8. Surprise Wildcard (*)
      {
        title: 'WILDCARD (*)',
        lines: [
          'RARE PRIZE! HIDDEN IN',
          'QUEUE UNTIL IT SPAWNS.',
          'MATCHES ANY LETTER AND',
          'USES ITS BLOCK COLOR.',
        ],
        spotlights: [cellRect(1, 4, 2, 1, 5)],
        balloon: { x: 42, y: 74, w: 236, dir: 'up', tx: BOARD_X + 4.5 * TILE, ty: BOARD_Y + 3 * TILE + 5 },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [['M', 'J'], ['C', 'I'], ['O', 'L'], ['T', 'I'], ['R', 'S'], ['P', 'T'], ['N', 'Z'], ['B', 'O']],
            [['S', 'O'], null, ['A', 'Z'], null, ['E', 'T'], null, ['D', 'J'], null],
          ]);
          b.activePiece = {
            type: 'I', size: 2, rotation: 0, x: 4, y: 1 * TILE,
            cells: [
              { dx: 0, dy: 0, letter: 'E', colorId: 'O', wildcard: false, cursed: false },
              { dx: 0, dy: 1, letter: '*', colorId: 'I', wildcard: true, cursed: false },
            ],
            isCursed: false, flipAnim: 0, wildcardMorph: 1.0,
          };
          b._spawnSparks(4.5 * TILE, 2.5 * TILE, '#ffd000', 8);
          b._spawnSparks(4.5 * TILE, 2.5 * TILE, '#ffffff', 5);
        },
        animate: (b, _dt, ctrl) => {
          if (ctrl.animCycleTimer >= 1.5 && b.activePiece) {
            ctrl.animCycleTimer = 0;
            b.activePiece.wildcardMorph = 1.0;
            b._spawnSparks(4.5 * TILE, 2.5 * TILE, '#ffd000', 8);
            b._spawnSparks(4.5 * TILE, 2.5 * TILE, '#ffffff', 4);
          }
        },
      },

      // 9. Aging & Granite Stones
      {
        title: 'AGING & STONES',
        lines: [
          'OLD BLOCKS SLOWLY',
          'PETRIFY (NO COLOR BONUS)',
          'INTO STONE. MATCH NEXT',
          'TO STONES TO SHATTER!',
        ],
        spotlights: [cellRect(18, 1, 2, 5, 3)],
        balloon: { x: 40, y: 36, w: 240, dir: 'down', tx: BOARD_X + 3.5 * TILE, ty: BOARD_Y + 18 * TILE - 3 },
        setup: (b) => {
          populateBaseRows(b.grid, [
            [
              ['M', 'J'],
              ['R', 'ROTTEN', { age: 42, rotten: true }],
              ['#', 'GARBAGE', { type: 'garbage', stoneVariant: 1 }],
              ['C', 'I'],
              ['A', 'O'],
              ['T', 'S'],
              ['P', 'T'],
              ['N', 'Z'],
            ],
            [null, null, ['#', 'GARBAGE', { type: 'garbage', stoneVariant: 2 }], ['E', 'L'], null, null, null, null],
          ]);
          b.state = 'clearing';
          b.pendingClear = {
            clearSet: new Set(['19,2', '19,3', '19,4', '19,5']),
            blastSet: new Set(),
          };
        },
      },

      // 10. The Danger Line
      {
        title: 'THE DANGER LINE',
        lines: [
          'DROPS EVERY 50 LETTERS',
          'AND ALARMS WHEN CLOSE.',
          'CROSS THIS LINE AND',
          "IT'S GAME OVER!",
        ],
        spotlights: [{ x: BOARD_X - 2, y: BOARD_Y + 6 * TILE - 2, w: COLS * TILE + 4, h: TILE + 4 }],
        balloon: { x: 42, y: 112, w: 236, dir: 'up', tx: BOARD_X + 44, ty: BOARD_Y + 7 * TILE + 2 },
        setup: (b) => {
          b.dangerRow = 6;
          b.dangerVisualY = 6 * TILE;
          b.dangerActive = true;
          for (let r = 8; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              if ((r + c) % 3 === 0 && r < 12) continue;
              const letters = 'RSTLNMAEBCDGOP';
              const colors = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
              b.grid[r][c] = cell(letters[(r * 3 + c) % letters.length], colors[(r + c * 2) % colors.length]);
            }
          }
        },
        animate: (b, dt) => {
          const dangerPeriod = 9 * UI_TILE;
          b.dangerScroll = (b.dangerScroll + 32 * dt) % dangerPeriod;
          b.dangerCycle += dt;
        },
      },

      // 11. Score, Level, Words Log & 2P Tip
      {
        title: 'HUD & 2P VS',
        lines: [
          '10 WORDS = LEVEL UP',
          '(FASTER + HIGHER PTS)',
          'IN 2P VS, 4+ WORDS',
          'SEND CURSES & LINES',
          'TO THE OTHER PLAYER!',
        ],
        spotlights: [
          { x: 12, y: 44, w: 92, h: 90 },
          { x: 216, y: 43, w: 92, h: 189 },
        ],
        balloon: { x: 10, y: 138, w: 198, dir: 'right', tx: 216, ty: 184 },
        setup: (b) => {
          b.level = 3;
          b.wordsCount = 24;
          b.maxChain = 3;
          b.score = 4820;
          b.longestWord = 'WATER';
          b.recentWords = [
            { word: 'WATER', score: 720, mult: 2 },
            { word: 'STAR', score: 360, mult: 3 },
            { word: 'SUN', score: 180, mult: 2 },
            { word: 'CAT', score: 90, mult: 1 },
          ];
          populateBaseRows(b.grid, [
            [['M', 'J'], ['A', 'I'], ['R', 'L'], ['T', 'S'], ['E', 'O'], ['L', 'Z'], ['P', 'T'], ['N', 'I']],
            [['S', 'O'], ['C', 'Z'], null, ['D', 'J'], ['O', 'T'], null, ['G', 'S'], null],
          ]);
        },
      },
    ];
  }
}
