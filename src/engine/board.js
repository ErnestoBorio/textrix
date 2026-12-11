import {
  TILE,
  UI_TILE,
  COLS,
  ROWS,
  START_MAX_HEIGHT,
  DANGER_START_ROW,
  DANGER_MAX_ROW,
  DANGER_DROP_EVERY_LETTERS,
  DANGER_ALERT_ROWS,
  NEXT_QUEUE_SIZE,
  BASE_FALL_SPEED,
  FALL_SPEED_PER_LEVEL,
  FALL_SPEED_PER_SEC,
  FALL_SPEED_PER_WORD,
  MAX_FALL_SPEED,
  SOFT_DROP_START_SPEED,
  SOFT_DROP_QUAD_ACCEL,
  SOFT_DROP_MAX_SPEED,
  LOCK_DELAY,
  SOFT_DROP_LOCK_DELAY,
  MAX_LOCK_RESETS,
  CLEAR_FLASH_DURATION,
  CASCADE_FALL_SPEED,
  POPUP_DURATION,
  SLOW_TIME_DURATION,
  SLOW_TIME_FACTOR,
  WORDS_PER_LEVEL,
  MIN_WORD_LEN,
  MAX_WORD_LEN,
  START_SWAPS,
  MAX_SWAPS,
  SWAP_REWARD_4,
  SWAP_REWARD_5,
  SWAP_REWARD_6_PLUS,
  INVALID_BUZZ_COOLDOWN,
  INVALID_BUZZ_WINDOW,
  INVALID_BUZZ_MAX,
  TILE_AGE_ROTTEN,
  TILE_AGE_STONE,
} from '../config.js';
import { PieceBag } from './bag.js';
import { evaluateBoard } from './wordMatcher.js';

function cellKey(r, c) {
  return `${r},${c}`;
}

/**
 * Single player falling-letter Scrabble board:
 * - Falling pieces are 1-letter 11x11 blocks with smooth vertical movement
 * - Board starts pre-populated with random letter blocks up to 2 rows tall
 * - Matching orthogonal words (3..9 letters) clears tiles & triggers cascade gravity
 * - No Tetris full-row clearing
 */
export class Board {
  constructor(playerIndex, langPack, dictSet, callbacks = {}) {
    this.playerIndex = playerIndex;
    this.langPack = langPack;
    this.dictSet = dictSet;
    this.callbacks = callbacks;

    this.bag = new PieceBag(langPack, dictSet);
    this.reset();
  }

  reset() {
    this.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    this.bag = new PieceBag(this.langPack, this.dictSet);
    this.state = 'playing'; // 'playing' | 'clearing' | 'cascading' | 'gameover'

    this.score = 0;
    this.level = 1;
    this.wordsCount = 0;
    this.lettersFallen = 0;
    this.swaps = START_SWAPS;
    this.maxChain = 0;
    this.longestWord = '';
    this.bestWordScore = 0;
    this.recentWords = []; // newest first, up to 6 items: { word, score, mult }

    this.activePiece = null;
    this.nextQueue = [];
    this.queueSlide = 0; // 1 -> 0 smooth pixel slide animation when queue advances
    this.softDropping = false;
    this.slowTimeTimer = 0;

    // Clear / cascade animation state
    this.cascadeChain = 0;
    this.clearTimer = 0;
    this.pendingClear = null;
    this.fallingBlocks = [];
    this.pendingScanAfterCascade = null;

    // 2P incoming attacks (applied safely on next piece spawn)
    this.pendingGarbage = 0;
    this.incomingCurseNotice = 0;

    // Visual effects
    this.popups = [];
    this.particles = [];
    this.swapStars = [];
    this.swapPipFlashes = Array(MAX_SWAPS).fill(0);
    this.shakeTimer = 0;
    this.invalidSwapTimer = 0;
    this.invalidSwapCol = -1;
    this.dangerRow = DANGER_START_ROW;
    this.dangerVisualY = DANGER_START_ROW * TILE;
    this.dangerScroll = 0;
    this.dangerCycle = 0;
    this.dangerActive = false;
    this.boardTime = 0;
    this.playTime = 0; // active gameplay seconds (used for progressive speed ramp)
    this.invalidBuzzTimes = []; // rolling timestamps to rate-limit illegal-move buzzer
    this.lockedSwapCols = new Map(); // col -> { topCell, bottomCell } already swapped once
    this.pendingEndOfTurnLock = null; // { lockedRows: Set<number>, newCells: Set<object> }

    this._populateStartingRows(START_MAX_HEIGHT);
    this._fillNextQueue();
    this._spawnPiece(false);
  }

  _fillNextQueue() {
    while (this.nextQueue.length < NEXT_QUEUE_SIZE) {
      this.nextQueue.push(this.bag.nextPiece());
    }
  }

  /**
   * Populates the bottom of the board with random letter tiles up to `maxHeight`
   * rows tall (0, 1, or 2 blocks per column, no floating tiles, and avoiding
   * accidental pre-formed 3+ letter words on the starting board).
   */
  _populateStartingRows(maxHeight) {
    const heights = [];
    let hasHeight2 = false;
    for (let c = 0; c < COLS; c++) {
      // Weighted: 15% height 0, 40% height 1, 45% height 2
      const roll = Math.random();
      const h = Math.min(maxHeight, roll < 0.15 ? 0 : roll < 0.55 ? 1 : 2);
      if (h === maxHeight) hasHeight2 = true;
      heights.push(h);
    }
    // Ensure at least a couple columns reach maxHeight
    if (!hasHeight2 && maxHeight >= 2) {
      heights[Math.floor(Math.random() * COLS)] = maxHeight;
    }

    for (let layer = 0; layer < maxHeight; layer++) {
      const r = ROWS - 1 - layer;
      for (let c = 0; c < COLS; c++) {
        if (heights[c] <= layer) continue;
        const letter = this._pickSafeStartLetter(r, c);
        this.grid[r][c] = {
          letter,
          colorId: this.bag.drawColor(),
          type: 'normal',
          cursed: false,
          age: 0,
          rotten: false,
        };
      }
    }
  }

  _pickSafeStartLetter(r, c) {
    // Try up to 12 weighted draws to avoid creating an immediate 3+ letter horizontal word
    let fallback = this.bag.drawWeightedLetter();
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = attempt === 0 ? fallback : this.bag.drawWeightedLetter();
      if (!this._formsHorizontalWordEndingAt(r, c, candidate)) {
        return candidate;
      }
    }
    return fallback;
  }

  _formsHorizontalWordEndingAt(r, c, ch) {
    let run = ch;
    for (let col = c - 1; col >= 0; col--) {
      const cell = this.grid[r][col];
      if (!cell) break;
      run = cell.letter + run;
    }
    if (run.length < MIN_WORD_LEN) return false;
    const maxCheck = Math.min(MAX_WORD_LEN, run.length);
    for (let len = MIN_WORD_LEN; len <= maxCheck; len++) {
      const sub = run.slice(run.length - len);
      const rev = sub.split('').reverse().join('');
      if (this.dictSet && (this.dictSet.has(sub) || this.dictSet.has(rev))) return true;
    }
    return false;
  }

  getGravitySpeed() {
    const raw = Math.min(
      MAX_FALL_SPEED,
      BASE_FALL_SPEED +
        (this.level - 1) * FALL_SPEED_PER_LEVEL +
        this.playTime * FALL_SPEED_PER_SEC +
        this.wordsCount * FALL_SPEED_PER_WORD
    );
    return this.slowTimeTimer > 0 ? raw * SLOW_TIME_FACTOR : raw;
  }

  _emitSfx(name, extra) {
    if (this.callbacks.onSfx) this.callbacks.onSfx(name, extra);
  }

  getHighestOccupiedRow() {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.grid[r][c] !== null) return r;
      }
    }
    return ROWS;
  }

  isDangerAlert() {
    if (this.state === 'clearing' || this.state === 'cascading') {
      return this.dangerActive;
    }
    return this.getHighestOccupiedRow() <= this.dangerRow + DANGER_ALERT_ROWS;
  }

  _hasBlockAboveDangerLine() {
    for (let r = 0; r < this.dangerRow; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.grid[r][c] !== null) return true;
      }
    }
    return false;
  }

  _triggerGameOver() {
    this.state = 'gameover';
    this.activePiece = null;
    this._emitSfx('gameover');
    if (this.callbacks.onGameOver) this.callbacks.onGameOver(this.playerIndex);
  }

  _spawnPiece(animateQueue = true) {
    if (this.pendingGarbage > 0) {
      const count = Math.min(this.pendingGarbage, 4);
      this.pendingGarbage -= count;
      this._pushAttackRows(count);
      if (this._hasBlockAboveDangerLine()) {
        this._triggerGameOver();
        return;
      }
    }

    this._fillNextQueue();
    const next = this.nextQueue.shift();
    this._fillNextQueue();
    if (animateQueue) {
      this.queueSlide = 1;
    }
    const spawnX = Math.floor(COLS / 2);
    const spawnY = 0;

    this.activePiece = {
      type: next.type,
      size: next.size,
      rotation: 0,
      x: spawnX,
      y: spawnY,
      cells: next.cells,
      isCursed: next.isCursed,
      grounded: false,
      lockTimer: 0,
      lockResets: 0,
      softDropHoldTime: 0,
    };

    if (next.isCursed) {
      this.incomingCurseNotice = 1.6;
      this._addPopup('CURSE!', 'RARE TILE', (spawnX + 0.5) * TILE, 18, '#ff78b8');
      this._emitSfx('curse');
    }

    if (this._collidesAtPixel(spawnX, spawnY, next.cells)) {
      this._triggerGameOver();
    }
  }

  /**
   * 2P Versus rising attack rows: filled with wordable cursed/tough letters
   * (with 1 open gap) so opponents can still clear them by forming words!
   */
  _pushAttackRows(count) {
    const holeCol = Math.floor(Math.random() * COLS);
    for (let i = 0; i < count; i++) {
      this.grid.shift();
      const row = Array(COLS).fill(null);
      for (let c = 0; c < COLS; c++) {
        if (c === holeCol) continue;
        const useRare = Math.random() < 0.35;
        row[c] = {
          letter: useRare ? this.bag.drawRareLetter() : this.bag.drawWeightedLetter(),
          colorId: 'CURSED',
          type: 'normal',
          cursed: true,
          age: 0,
          rotten: false,
        };
      }
      this.grid.push(row);
    }
    this.shakeTimer = 0.22;
    this._emitSfx('garbage');
  }

  receiveGarbage(rows) {
    this.pendingGarbage += rows;
  }

  receiveCurse(pieces) {
    this.bag.queueRareCurse(pieces);
  }

  _collidesAtPixel(col, py, cells) {
    for (let i = 0; i < cells.length; i++) {
      const c = col + cells[i].dx;
      if (c < 0 || c >= COLS) return true;

      const cellTop = py + cells[i].dy * TILE;
      const cellBottom = cellTop + TILE - 1;
      if (cellBottom >= ROWS * TILE) return true;

      const rMin = Math.floor(cellTop / TILE);
      const rMax = Math.floor(cellBottom / TILE);
      for (let r = rMin; r <= rMax; r++) {
        if (r < 0) continue;
        if (r >= ROWS) return true;
        if (this.grid[r][c] !== null) return true;
      }
    }
    return false;
  }

  _collidesAtGrid(col, row, cells) {
    return this._collidesAtPixel(col, row * TILE, cells);
  }

  _findFloorPixelY(col, currentY, cells) {
    const baseRow = Math.floor(currentY / TILE);
    let r = baseRow;
    while (!this._collidesAtGrid(col, r + 1, cells)) {
      r++;
      if (r >= ROWS) break;
    }
    return r * TILE;
  }

  moveHorizontal(dx) {
    if (this.state !== 'playing' || !this.activePiece) return false;
    const p = this.activePiece;
    const nextX = p.x + dx;
    if (!this._collidesAtPixel(nextX, p.y, p.cells)) {
      p.x = nextX;
      p.softDropHoldTime = 0;
      this.invalidBuzzTimes.length = 0;
      this._onSuccessfulAdjust();
      this._emitSfx('move');
      return true;
    }
    return false;
  }

  /**
   * Returns the top two vertically stacked row indices in column `col`
   * if the column has at least 2 tiles, or null otherwise.
   */
  getSwapTargetRows(col) {
    if (col < 0 || col >= COLS) return null;
    for (let r = 0; r < ROWS; r++) {
      if (this.grid[r][col] !== null) {
        if (r + 1 < ROWS && this.grid[r + 1][col] !== null) {
          return { topR: r, bottomR: r + 1 };
        }
        return null;
      }
    }
    return null;
  }

  /**
   * Returns true if column `col` has >= 2 tiles, neither tile is a rock (garbage),
   * those two tiles are not identical (same letter + same color), and that exact
   * pair has not already been swapped.
   */
  canSwapColumn(col) {
    const target = this.getSwapTargetRows(col);
    if (!target) return false;
    const topCell = this.grid[target.topR][col];
    const bottomCell = this.grid[target.bottomR][col];
    if (topCell.type === 'garbage' || bottomCell.type === 'garbage') {
      return false;
    }
    if (
      topCell.letter === bottomCell.letter &&
      topCell.colorId === bottomCell.colorId &&
      topCell.type === bottomCell.type
    ) {
      return false;
    }
    const locked = this.lockedSwapCols.get(col);
    if (locked && topCell === locked.topCell && bottomCell === locked.bottomCell) {
      return false;
    }
    return true;
  }

  /**
   * Swaps the top two letters in the active piece's current column (costs 1 swap).
   * Plays an illegal-move buzzer if swaps === 0, the column has fewer than 2 tiles,
   * or those exact two tiles were already swapped.
   */
  swapTopTwo() {
    if (this.state !== 'playing' || !this.activePiece) return false;
    const col = this.activePiece.x;
    const target = this.getSwapTargetRows(col);

    if (this.swaps <= 0 || !target || !this.canSwapColumn(col)) {
      this.invalidSwapTimer = 0.26;
      this.invalidSwapCol = col;
      this._emitInvalidBuzz();
      return false;
    }

    const { topR, bottomR } = target;
    const tmp = this.grid[topR][col];
    this.grid[topR][col] = this.grid[bottomR][col];
    this.grid[bottomR][col] = tmp;
    this.swaps--;

    // Lock this swapped pair so nervous double-taps cannot swap them back
    this.lockedSwapCols.set(col, {
      topCell: this.grid[topR][col],
      bottomCell: this.grid[bottomR][col],
    });

    this._emitSfx('swap');
    this._spawnSparks((col + 0.5) * TILE, bottomR * TILE, '#5ce1f6', 6);

    // Immediately evaluate word matches triggered by the two swapped tiles
    // while preserving the active falling piece if a clear/cascade runs
    this.cascadeChain = 1;
    this._evaluateAfterChange(new Set([cellKey(topR, col), cellKey(bottomR, col)]));
    return true;
  }

  _emitInvalidBuzz() {
    const now = this.boardTime;
    // Prune timestamps outside the rolling window
    while (this.invalidBuzzTimes.length > 0 && now - this.invalidBuzzTimes[0] > INVALID_BUZZ_WINDOW) {
      this.invalidBuzzTimes.shift();
    }
    const last = this.invalidBuzzTimes[this.invalidBuzzTimes.length - 1];
    if (last !== undefined && now - last < INVALID_BUZZ_COOLDOWN) {
      return;
    }
    if (this.invalidBuzzTimes.length >= INVALID_BUZZ_MAX) {
      return;
    }
    this.invalidBuzzTimes.push(now);
    this._emitSfx('invalid');
  }

  rotate() {
    // Single-letter 1x1 tiles do not rotate
    return false;
  }

  setSoftDrop(active) {
    this.softDropping = active;
    if (!active && this.activePiece) {
      this.activePiece.softDropHoldTime = 0;
    }
  }

  _onSuccessfulAdjust() {
    const p = this.activePiece;
    if (!p) return;
    const floorY = this._findFloorPixelY(p.x, p.y, p.cells);
    if (p.y < floorY) {
      p.grounded = false;
    }
    // Note: horizontal wiggles while grounded do NOT reset lockTimer (capped strictly at LOCK_DELAY <= 0.5s)
  }

  _lockActivePiece() {
    const p = this.activePiece;
    if (!p) return;

    const gridRow = Math.round(p.y / TILE);
    const lockedCells = new Set();
    const newCellObjs = new Set();
    let toppedOut = false;

    for (const cell of p.cells) {
      const r = gridRow + cell.dy;
      const c = p.x + cell.dx;
      if (r < 0) {
        toppedOut = true;
        continue;
      }
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
        const placed = {
          letter: cell.letter,
          colorId: cell.wildcard ? 'WILDCARD' : cell.cursed ? 'CURSED' : p.type,
          type: cell.wildcard ? 'wildcard' : 'normal',
          cursed: cell.cursed,
          age: 0,
          rotten: false,
        };
        this.grid[r][c] = placed;
        lockedCells.add(cellKey(r, c));
        newCellObjs.add(placed);
      }
    }

    this.lettersFallen += p.cells.length;

    this.activePiece = null;
    this.pendingEndOfTurnLock = { newCellObjs };
    this._emitSfx('lock');

    if (toppedOut) {
      this.pendingEndOfTurnLock = null;
      this.state = 'gameover';
      this._emitSfx('gameover');
      if (this.callbacks.onGameOver) this.callbacks.onGameOver(this.playerIndex);
      return;
    }

    this.cascadeChain = 1;
    this._evaluateAfterChange(lockedCells);
  }

  /**
   * Runs once after a piece lock finishes any word clears & cascades:
   * Ages all previously placed normal tiles (+1 turn: 40 -> half-rotten, 50 -> stone).
   * Completing a full row without words is completely neutral (neither clears nor petrifies).
   */
  _applyEndOfTurnPenalties() {
    const info = this.pendingEndOfTurnLock;
    if (!info) return;
    this.pendingEndOfTurnLock = null;

    let anyPetrified = false;

    // Age previously placed tiles (exempting newly landed tile & wildcards)
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = this.grid[r][c];
        if (!cell || cell.type !== 'normal' || info.newCellObjs.has(cell)) continue;
        cell.age = (cell.age || 0) + 1;

        if (cell.age >= TILE_AGE_STONE) {
          this._petrifyCell(r, c);
          anyPetrified = true;
        } else if (cell.age >= TILE_AGE_ROTTEN && !cell.rotten) {
          cell.rotten = true;
          cell.colorId = 'ROTTEN';
          this._spawnSparks((c + 0.5) * TILE, (r + 0.5) * TILE, '#a69e74', 3);
        }
      }
    }

    if (anyPetrified) {
      this._emitSfx('petrify');
    }

    // Progressively lower the danger bar by 1 row every DANGER_DROP_EVERY_LETTERS fallen pieces
    const targetDangerRow = Math.min(
      DANGER_MAX_ROW,
      DANGER_START_ROW + Math.floor(this.lettersFallen / DANGER_DROP_EVERY_LETTERS)
    );
    if (targetDangerRow > this.dangerRow) {
      this.dangerRow = targetDangerRow;
      this.shakeTimer = Math.max(this.shakeTimer, 0.16);
      this._emitSfx('garbage');
    }
  }

  _petrifyCell(r, c) {
    this.grid[r][c] = {
      letter: '#',
      colorId: 'GARBAGE',
      type: 'garbage',
      cursed: false,
      age: TILE_AGE_STONE,
      rotten: false,
      stoneVariant: Math.floor(Math.random() * 4),
    };
    this._spawnSparks((c + 0.5) * TILE, (r + 0.5) * TILE, '#929290', 4);
  }

  _evaluateAfterChange(activeCells) {
    const result = evaluateBoard(
      this.grid,
      activeCells,
      this.dictSet,
      this.langPack,
      this.level,
      this.cascadeChain
    );

    if (result.matchedWords.length === 0) {
      this.cascadeChain = 0;
      this._applyEndOfTurnPenalties();
      if (this._hasBlockAboveDangerLine()) {
        this._triggerGameOver();
        return;
      }
      this.state = 'playing';
      if (!this.activePiece) {
        this._spawnPiece();
      }
      return;
    }

    this.score += result.totalWordScore;
    this.wordsCount += result.matchedWords.length;
    if (this.cascadeChain > this.maxChain) this.maxChain = this.cascadeChain;

    let earnedSwaps = 0;
    let leveledUp = false;
    const newLevel = 1 + Math.floor(this.wordsCount / WORDS_PER_LEVEL);
    if (newLevel > this.level) {
      this.level = newLevel;
      earnedSwaps += 1;
      leveledUp = true;
      this._emitSfx('levelup');
    }

    for (const m of result.matchedWords) {
      if (m.length >= 6) earnedSwaps += SWAP_REWARD_6_PLUS;
      else if (m.length === 5) earnedSwaps += SWAP_REWARD_5;
      else if (m.length === 4) earnedSwaps += SWAP_REWARD_4;

      if (m.isDiagonal) earnedSwaps += 1;
      if (m.isBackward) earnedSwaps += 1;
      if (m.colorMatch) earnedSwaps += 1;

      const clearedCursed = m.cells.some((pos) => this.grid[pos.r][pos.c]?.cursed);
      if (clearedCursed) earnedSwaps += 1;
    }
    if (result.hasCrossword) earnedSwaps += 1;
    if (this.cascadeChain >= 2) earnedSwaps += 1;

    let swapsBefore = this.swaps;
    let swapsGained = 0;
    if (earnedSwaps > 0 && this.swaps < MAX_SWAPS) {
      swapsBefore = this.swaps;
      this.swaps = Math.min(MAX_SWAPS, this.swaps + earnedSwaps);
      swapsGained = this.swaps - swapsBefore;
    }

    if (result.earnedWildcard) {
      this.bag.queueWildcard(1);
    }
    if (result.earnedSlowTime) {
      this.slowTimeTimer = SLOW_TIME_DURATION;
    }

    let anchorX = (COLS * TILE) / 2;
    let anchorY = 48;

    for (let wi = 0; wi < result.matchedWords.length; wi++) {
      const m = result.matchedWords[wi];
      if (m.word.length > this.longestWord.length) this.longestWord = m.word;
      if (m.finalScore > this.bestWordScore) this.bestWordScore = m.finalScore;
      this.recentWords.unshift({
        word: m.word,
        score: m.finalScore,
        mult: m.totalMult,
      });
      if (this.recentWords.length > 6) this.recentWords.pop();

      const avgC = m.cells.reduce((sum, p) => sum + p.c, 0) / m.cells.length;
      const avgR = m.cells.reduce((sum, p) => sum + p.r, 0) / m.cells.length;
      const px = (avgC + 0.5) * TILE;
      const py = Math.max(20, avgR * TILE);
      if (wi === 0) {
        anchorX = px;
        anchorY = py;
      }

      const multTag = m.totalMult > 1 ? ` x${m.totalMult}` : '';
      const badgeLine = m.badges.length > 0 ? m.badges.slice(0, 2).join(' ') : `+${m.finalScore}`;
      const mainLine = `${m.word} +${m.finalScore}`;
      const subLine = m.badges.length > 0 ? badgeLine : (multTag ? multTag.trim() : '');
      const color = m.length >= 6 ? '#ffd000' : m.colorMatch ? '#5ce1f6' : '#a8ff78';
      this._addPopup(mainLine, subLine, px, py, color);
    }

    // Spawn flying star(s) from the match location to the swap meter (no floating swap text!)
    if (swapsGained > 0) {
      for (let i = 0; i < swapsGained; i++) {
        this.swapStars.push({
          startX: anchorX,
          startY: anchorY,
          targetPip: swapsBefore + i,
          starIndex: i,
          delay: i * 0.11,
          age: 0,
          duration: 0.52,
          arcLift: 26 + (i % 2) * 10,
        });
      }
    }

    if (leveledUp) {
      this._addPopup(`LEVEL ${this.level}!`, '', anchorX, anchorY, '#ffe066');
    }

    this._emitSfx('word', {
      chain: this.cascadeChain,
      maxLen: Math.max(...result.matchedWords.map((w) => w.length)),
    });
    if (result.blastSet.size > 0) {
      this._emitSfx('blast');
      this.shakeTimer = 0.24;
    } else if (result.brokenRockSet && result.brokenRockSet.size > 0) {
      this._emitSfx('petrify');
      this.shakeTimer = Math.max(this.shakeTimer, 0.14);
    }

    if (this.callbacks.onMatch) {
      this.callbacks.onMatch(this.playerIndex, {
        words: result.matchedWords,
        cascadeChain: this.cascadeChain,
      });
    }

    this.pendingClear = result;
    this.clearTimer = CLEAR_FLASH_DURATION;
    this.state = 'clearing';
  }

  _executeClearAndStartCascade() {
    const res = this.pendingClear;
    this.pendingClear = null;

    for (const key of res.clearSet) {
      const [r, c] = key.split(',').map(Number);
      const cell = this.grid[r][c];
      const isBlast = res.blastSet.has(key);
      const isRock = cell && cell.type === 'garbage';
      const sparkColor = isRock ? '#c2c2be' : (isBlast ? '#ff9933' : (cell ? '#ffffff' : '#ffe066'));
      const sparkCount = isBlast ? 7 : (isRock ? 6 : 4);
      this._spawnSparks((c + 0.5) * TILE, (r + 0.5) * TILE, sparkColor, sparkCount);
      this.grid[r][c] = null;
    }

    // Per-column cascade gravity: blocks above cleared words drop to fill gaps
    const falling = [];
    const movedTargets = new Set();

    for (let c = 0; c < COLS; c++) {
      let writeRow = ROWS - 1;
      for (let r = ROWS - 1; r >= 0; r--) {
        const cell = this.grid[r][c];
        if (cell !== null) {
          if (r !== writeRow) {
            this.grid[r][c] = null;
            falling.push({
              col: c,
              y: r * TILE,
              targetRow: writeRow,
              targetY: writeRow * TILE,
              cell,
            });
            movedTargets.add(cellKey(writeRow, c));
          }
          writeRow--;
        }
      }
    }

    if (falling.length === 0) {
      this.cascadeChain = 0;
      this._applyEndOfTurnPenalties();
      if (this._hasBlockAboveDangerLine()) {
        this._triggerGameOver();
        return;
      }
      this.state = 'playing';
      if (!this.activePiece) {
        this._spawnPiece();
      }
      return;
    }

    this.fallingBlocks = falling;
    this.pendingScanAfterCascade = movedTargets;
    this.state = 'cascading';
  }

  _addPopup(text, subtext, x, y, color = '#ffffff') {
    const clampedX = Math.max(24, Math.min(COLS * TILE - 24, x));
    const h = subtext ? 19 : 11;
    const gap = 3;
    let targetY = Math.max(8, y);

    // Stack below any concurrent active signs so no floating signs ever overlap
    if (this.popups.length > 0) {
      let lowestBottom = -Infinity;
      for (const other of this.popups) {
        const otherH = other.h || (other.subtext ? 19 : 11);
        lowestBottom = Math.max(lowestBottom, other.y + otherH);
      }
      if (targetY < lowestBottom + gap) {
        targetY = lowestBottom + gap;
      }

      // If stacking pushes past the bottom of the playfield, lift the whole stack upward together
      const maxBottom = ROWS * TILE - 4;
      if (targetY + h > maxBottom) {
        const overflow = targetY + h - maxBottom;
        for (const other of this.popups) {
          other.y = Math.max(4, other.y - overflow);
        }
        targetY = Math.max(4, targetY - overflow);
      }
    }

    this.popups.push({
      text,
      subtext,
      x: clampedX,
      y: targetY,
      h,
      vy: -13, // constant gentle upward drift so stacked signs keep their exact spacing
      age: 0,
      maxAge: POPUP_DURATION,
      color,
    });
  }

  _spawnSparks(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
      const speed = 22 + Math.random() * 44;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 14,
        age: 0,
        maxAge: 0.35 + Math.random() * 0.2,
        color,
      });
    }
  }

  update(dt) {
    this.boardTime += dt;
    if (this.slowTimeTimer > 0) {
      this.slowTimeTimer = Math.max(0, this.slowTimeTimer - dt);
    }
    if (this.incomingCurseNotice > 0) {
      this.incomingCurseNotice = Math.max(0, this.incomingCurseNotice - dt);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.invalidSwapTimer > 0) {
      this.invalidSwapTimer = Math.max(0, this.invalidSwapTimer - dt);
      if (this.invalidSwapTimer === 0) this.invalidSwapCol = -1;
    }
    if (this.queueSlide > 0) {
      this.queueSlide = Math.max(0, this.queueSlide - dt / 0.25);
    }

    const targetDangerY = this.dangerRow * TILE;
    if (this.dangerVisualY < targetDangerY) {
      this.dangerVisualY = Math.min(targetDangerY, this.dangerVisualY + 66 * dt);
    } else if (this.dangerVisualY > targetDangerY) {
      this.dangerVisualY = targetDangerY;
    }

    if (this.state !== 'gameover') {
      // Only activate/deactivate danger & fire the siren once clears & cascades have settled
      if (this.state === 'playing') {
        const inDanger = this.getHighestOccupiedRow() <= this.dangerRow + DANGER_ALERT_ROWS;
        if (inDanger && !this.dangerActive) {
          this._emitSfx('danger');
        }
        this.dangerActive = inDanger;
      }

      if (this.dangerActive) {
        const dangerPeriod = 9 * UI_TILE; // 'DANGER///' = 9 x 8px native cells (72px)
        this.dangerScroll = (this.dangerScroll + 32 * dt) % dangerPeriod;
        this.dangerCycle += dt;
      } else {
        this.dangerScroll = 0;
        this.dangerCycle = 0;
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age += dt;
      pop.y += pop.vy * dt;
      if (pop.age >= pop.maxAge) {
        this.popups.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 120 * dt;
      if (pt.age >= pt.maxAge) {
        this.particles.splice(i, 1);
      }
    }

    // Update flying swap stars & pip impact flashes
    for (let i = 0; i < this.swapPipFlashes.length; i++) {
      if (this.swapPipFlashes[i] > 0) {
        this.swapPipFlashes[i] = Math.max(0, this.swapPipFlashes[i] - dt);
      }
    }
    for (let i = this.swapStars.length - 1; i >= 0; i--) {
      const st = this.swapStars[i];
      if (st.delay > 0) {
        st.delay = Math.max(0, st.delay - dt);
        continue;
      }
      st.age += dt;
      if (st.age >= st.duration) {
        if (st.targetPip >= 0 && st.targetPip < this.swapPipFlashes.length) {
          this.swapPipFlashes[st.targetPip] = 0.28;
        }
        this._emitSfx('swapStar', { index: st.starIndex });
        this.swapStars.splice(i, 1);
      }
    }

    if (this.state === 'gameover') return;
    this.playTime += dt;

    if (this.state === 'clearing') {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        this._executeClearAndStartCascade();
      }
      return;
    }

    if (this.state === 'cascading') {
      let anyMoving = false;
      for (const fb of this.fallingBlocks) {
        if (fb.y < fb.targetY) {
          fb.y = Math.min(fb.targetY, fb.y + CASCADE_FALL_SPEED * dt);
          if (fb.y < fb.targetY) anyMoving = true;
        }
      }
      if (!anyMoving) {
        for (const fb of this.fallingBlocks) {
          this.grid[fb.targetRow][fb.col] = fb.cell;
        }
        const scanCells = this.pendingScanAfterCascade;
        this.fallingBlocks = [];
        this.pendingScanAfterCascade = null;
        this.cascadeChain++;
        this._evaluateAfterChange(scanCells);
      }
      return;
    }

    // State: 'playing' — smooth vertical descent of the 1-letter tile
    const p = this.activePiece;
    if (!p) return;

    const gravity = this.getGravitySpeed();
    const activeSoftDrop = this.softDropping;
    const prevRow = Math.floor(p.y / TILE);
    const floorY = this._findFloorPixelY(p.x, p.y, p.cells);

    if (activeSoftDrop && !p.grounded) {
      p.softDropHoldTime = (p.softDropHoldTime || 0) + dt;
    } else if (!activeSoftDrop) {
      p.softDropHoldTime = 0;
    }

    const startSoft = Math.max(gravity, SOFT_DROP_START_SPEED);
    const maxSoft = Math.max(startSoft, SOFT_DROP_MAX_SPEED);
    const hold = p.softDropHoldTime || 0;
    const speed = activeSoftDrop
      ? Math.min(maxSoft, startSoft + hold * hold * SOFT_DROP_QUAD_ACCEL)
      : gravity;
    const nextY = p.y + speed * dt;

    if (nextY >= floorY) {
      const justLanded = !p.grounded;
      p.y = floorY;
      p.grounded = true;
      if (justLanded) {
        this._emitSfx('land');
      }
      p.lockTimer += dt;
      const effectiveLockDelay = activeSoftDrop ? SOFT_DROP_LOCK_DELAY : LOCK_DELAY;
      if (p.lockTimer >= effectiveLockDelay) {
        this._lockActivePiece();
      }
    } else {
      p.y = nextY;
      p.grounded = false;
      if (activeSoftDrop) {
        const newRow = Math.floor(p.y / TILE);
        if (newRow > prevRow) {
          this.score += newRow - prevRow;
        }
      }
    }
  }
}
