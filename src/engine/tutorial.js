import { ROWS, COLS, TILE, DANGER_START_ROW, HINT_DELAY } from '../config.js';
import { PIECE_TYPES } from '../data/palettes.js';
import { tutorialFor } from '../data/lessons.js';
import { Board } from './board.js';

const DONE_TIME = 3.6;        // seconds the "what you just learned" text stays before the next lesson
const RETRY_TIME = 1.3;
const MIN_READ_TIME = 0.5;    // a key or tap can't skip a text sooner than this
const LINE_STEP_TIME = 0.9;   // last lesson: the danger line moves down one row this often...
const LINE_LAST_ROW = 4;      // ...until this row

/**
 * A 1P board that plays fixed lessons (data/lessons.js) instead of a game: each one sets up
 * a few blocks and a single piece. Falling, matching, blasts and chains are the real ones.
 *
 * phase: 'try'   the piece is falling, or what it caused is still going on
 *        'done'  goal word made, showing what it teaches
 *        'retry' landed somewhere else, the lesson starts over
 *        'watch' last lesson: the danger line comes down, nothing to do
 *        'ready' all lessons over, waiting for the player
 */
export class TutorialBoard extends Board {
  constructor(langPack, dictSet, callbacks = {}) {
    super(0, langPack, dictSet, callbacks);
    this.content = tutorialFor(langPack.code);
    this.callbacks = {
      ...callbacks,
      onMatch: (index, summary) => {
        this.wordsMade.push(...summary.words.map((w) => w.word));
        this.score = 0; // practice: the popups show the points, but nothing adds up
        if (callbacks.onMatch) callbacks.onMatch(index, summary);
      },
    };
    this.startLesson(0);
  }

  get lessonCount() {
    return this.content.lessons.length;
  }

  startLesson(index) {
    this.lesson = null; // reset() fills the board through the overrides below
    this.reset();
    this.lessonIndex = index;
    this.lesson = this.content.lessons[index];
    this.wordsMade = [];

    // Neighbors never share a color, so no lesson gets a color bonus it doesn't explain
    let blocks = 0;
    const nextColor = () => PIECE_TYPES[blocks++ % PIECE_TYPES.length];
    const target = [];
    this.lesson.rows.forEach((row, i) => {
      const r = ROWS - this.lesson.rows.length + i;
      [...row].forEach((ch, c) => {
        if (ch === '.') return;
        if (ch === '*' || ch !== ch.toUpperCase()) {
          target.push({ r, c, empty: true, letter: ch.toUpperCase() });
        } else {
          this.grid[r][c] = { letter: ch, colorId: nextColor(), type: 'normal', cursed: false };
        }
      });
    });

    if (!this.lesson.piece) {
      this._setPhase('watch');
      return;
    }
    const cells = [...this.lesson.piece].map((letter, i) => ({
      dx: 0,
      dy: i,
      letter,
      colorId: nextColor(),
      wildcard: letter === '*',
      cursed: false,
    }));
    this.activePiece = this._makeActivePiece({ type: cells[0].colorId, size: 2, isCursed: false, cells }, COLS / 2, 0);
    this.hint = { word: this.lesson.goal, cells: target, age: HINT_DELAY };
    this._setPhase('try');
  }

  _setPhase(phase) {
    this.phase = phase;
    this.phaseTime = 0;
    if (this.callbacks.onPhase) this.callbacks.onPhase(this);
  }

  // The last lesson is about the line, so it flashes as if the blocks were about to reach it
  isDangerAlert() {
    return this.phase === 'watch' || this.phase === 'ready' || super.isDangerAlert();
  }

  // Lessons bring their own blocks and pieces
  _populateStartingRows() {}
  _fillNextQueue() {}

  // The board asks for a new piece once the last one and everything it set off have settled
  _spawnPiece() {
    if (!this.lesson) return;
    const made = this.wordsMade.includes(this.lesson.goal);
    if (!made) this._emitSfx('invalid');
    this._setPhase(made ? 'done' : 'retry');
  }

  update(dt) {
    super.update(dt);
    this.phaseTime += dt;
    if (this.phase === 'done' && this.phaseTime >= DONE_TIME) {
      this.startLesson(this.lessonIndex + 1);
    } else if (this.phase === 'retry' && this.phaseTime >= RETRY_TIME) {
      this.startLesson(this.lessonIndex);
    } else if (this.phase === 'watch') {
      const row = Math.min(LINE_LAST_ROW, DANGER_START_ROW + Math.floor(this.phaseTime / LINE_STEP_TIME));
      if (row > this.dangerRow) {
        this.dangerRow = row;
        this.shakeTimer = 0.16;
        this._emitSfx('garbage');
      }
      if (this.phaseTime >= (LINE_LAST_ROW - DANGER_START_ROW + 1.5) * LINE_STEP_TIME) this._setPhase('ready');
    }
  }

  /**
   * The player pressed a key or tapped to go on. Returns 'finished' at the very end,
   * true if that was taken, false if it means something else right now (like a turn).
   */
  advance() {
    if (this.phase === 'try') return false;
    if (this.phaseTime < MIN_READ_TIME) return true;
    if (this.phase === 'ready') return 'finished';
    if (this.phase === 'done') this.startLesson(this.lessonIndex + 1);
    return true;
  }

  /** Text to show in the playfield: { y, lines: [{ text, color }] }. */
  message(touch) {
    const { content, lesson, phase } = this;
    const lines = [{ text: `${content.step} ${this.lessonIndex + 1}/${this.lessonCount}`, color: '#6f87c7' }, { text: '' }];
    const add = (texts, color) => texts.forEach((text) => lines.push({ text, color }));

    if (phase === 'retry') {
      add([content.retry], '#ff8c5c');
    } else if (phase === 'done') {
      add(lesson.done, '#a8ff78');
    } else if (phase === 'ready') {
      add(lesson.text.slice(0, 2), '#ffe066');
      add([''], '');
      add([content.ready, touch ? content.readyTouch : content.readyKeys], '#a8ff78');
    } else {
      add(lesson.text, '#ffe066');
      const controls = touch ? lesson.touch : lesson.keys;
      if (controls) {
        add([''], '');
        add(controls, '#d2dcf5');
      }
    }
    // The last lesson's text stays clear of the line coming down
    return { y: phase === 'watch' || phase === 'ready' ? (LINE_LAST_ROW + 2) * TILE : 28, lines };
  }
}
