import {
  CANVAS_2P_W,
  CANVAS_2P_H,
  MIN_2P_SCALE,
  DAS_DELAY,
  ARR_INTERVAL,
  STORAGE_KEY,
  TUTORIAL_KEY,
} from './config.js';
import { LANGUAGES, ENABLED_LANGUAGES } from './data/languages.js';
import { TUTORIAL } from './data/lessons.js';
import { loadDictionary } from './engine/dictionary.js';
import { Board } from './engine/board.js';
import { TutorialBoard } from './engine/tutorial.js';
import { VersusManager } from './engine/versus.js';
import { Renderer } from './render/renderer.js';
import { RetroAudio } from './audio/synth.js';
import { Display } from './render/display.js';
import { TouchControls } from './input/touch.js';
// #if DEBUG
import { DebugPanel } from './debug/panel.js';
// #endif

function loadHighScore(lang) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return Number(data[lang] || 0);
  } catch {
    return 0;
  }
}

function saveHighScore(lang, score) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    if (score > (data[lang] || 0)) {
      data[lang] = score;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // Ignore storage errors in private browsing
  }
}

let tutorialOffered = false; // for browsers that don't let the game store anything

// The tutorial is offered once, to players who haven't got a score yet
function shouldOfferTutorial() {
  if (tutorialOffered) return false;
  try {
    return !localStorage.getItem(TUTORIAL_KEY) && !localStorage.getItem(STORAGE_KEY);
  } catch {
    return true;
  }
}

function rememberTutorialOffered() {
  tutorialOffered = true;
  try {
    localStorage.setItem(TUTORIAL_KEY, '1');
  } catch {
    // Ignore storage errors in private browsing
  }
}

/**
 * Per-player DAS/ARR horizontal input tracker.
 */
class PlayerInputState {
  constructor() {
    this.leftHeld = false;
    this.rightHeld = false;
    this.downHeld = false;
    this.dir = 0; // -1, 0, +1
    this.dasTimer = 0;
    this.arrTimer = 0;
  }

  reset() {
    this.leftHeld = false;
    this.rightHeld = false;
    this.downHeld = false;
    this.dir = 0;
    this.dasTimer = 0;
    this.arrTimer = 0;
  }

  pressDir(d, board) {
    if (d === -1) this.leftHeld = true;
    if (d === 1) this.rightHeld = true;
    this.dir = d;
    this.dasTimer = 0;
    this.arrTimer = 0;
    board.moveHorizontal(d);
  }

  releaseDir(d) {
    if (d === -1) this.leftHeld = false;
    if (d === 1) this.rightHeld = false;
    if (this.leftHeld && !this.rightHeld) {
      this.dir = -1;
      this.dasTimer = 0;
      this.arrTimer = 0;
    } else if (this.rightHeld && !this.leftHeld) {
      this.dir = 1;
      this.dasTimer = 0;
      this.arrTimer = 0;
    } else {
      this.dir = 0;
    }
  }

  update(dt, board) {
    board.setSoftDrop(this.downHeld);
    if (this.dir === 0) return;
    this.dasTimer += dt;
    if (this.dasTimer >= DAS_DELAY) {
      this.arrTimer += dt;
      while (this.arrTimer >= ARR_INTERVAL) {
        this.arrTimer -= ARR_INTERVAL;
        board.moveHorizontal(this.dir);
      }
    }
  }
}

class TextrixApp {
  constructor() {
    this.stage = document.getElementById('game-stage');
    this.canvas = document.getElementById('game-canvas');
    this.liveRegion = document.getElementById('game-status');

    // The renderer draws into a small offscreen frame; Display scales it onto the page canvas
    this.frame = document.createElement('canvas');
    this.renderer = new Renderer(this.frame);
    this.display = new Display(this.canvas, this.frame);
    this.audio = new RetroAudio();
    this.versus = new VersusManager();
// #if DEBUG
    this.debugPanel = new DebugPanel();
// #endif

    this.screen = 'menu'; // 'menu' | 'playing'
    this.paused = false;
    this.autoPaused = false;
    this.musicInterruptedByBlur = false;
    this.confirmQuit = false;
    this.gameOverTimer = 0;
    this.renderSkipped = false;

    this.menuState = {
      cursor: 0, // 0=mode, 1=lang, 2=music, 3=tutorial
      ask: null, // "New here?" is open: 'tutorial' or 'play', whichever is selected
      mode: 1,   // 1 or 2
      lang: 'en',
      music: true,
      offer2P: true, // false where two boards would be too small (upright phones)
      loading: false,
      highScore: loadHighScore('en'),
    };

    this.boards = [];
    this.tutorial = null; // the TutorialBoard while it's being played, also in boards[0]
    this.afterTutorial = null; // { mode, play }: the menu's players, and whether skipping it starts a game
    this.inputs = [new PlayerInputState(), new PlayerInputState()];
    this.prevPadButtons = [[], []];

    this.lastTimestamp = 0;
    this.rafId = null;

    this._bindEvents();
    this.touch = new TouchControls(this.canvas, this);
    // First guess: is the main pointer a finger? The first touch or key press corrects it
    this.setTouchMode(window.matchMedia('(pointer: coarse)').matches);
    this._resizeCanvas();

    // Warm up default English dictionary quietly in background
    loadDictionary('en').catch(() => {});

    this._startLoop();
  }

  _announce(msg) {
    if (this.liveRegion) {
      this.liveRegion.textContent = msg;
    }
  }

  _resizeCanvas() {
// #if DEBUG
    this.display.reserveSides = this.debugPanel ? this.debugPanel.getReservedWidth() : 0;
// #endif
    this.display.resize();

    // The renderer picks the upright or wide layout from the shape of this area
    const { w, h } = this.display.area();
    this.renderer.viewport = { w, h };
    const m = this.menuState;
    m.offer2P = !this.renderer.isPortrait() || Math.min(w / CANVAS_2P_W, h / CANVAS_2P_H) >= MIN_2P_SCALE;
    if (!m.offer2P) {
      if (m.cursor === 0) m.cursor = 1;
      if (this.screen === 'menu' && !m.loading) m.mode = 1;
    }
  }

  // Touch or keyboard: decides the on-screen prompts and buttons. Both always work.
  setTouchMode(on) {
    if (this.renderer.touch !== on) this._setHover(null);
    this.renderer.touch = on;
  }

  // A tap or click on something the renderer drew (Renderer.hitAreas)
  activateArea(area) {
    if (area.id === 'option' && area.row === 3) {
      this._startTutorial(false);
    } else if (area.id === 'option') {
      this._ensureMenuMusic();
      this.menuState.cursor = area.row;
      this._selectMenuValue(area.row, area.value);
    } else if (area.id === 'url') {
      window.open(area.url, '_blank', 'noopener,noreferrer');
    } else if (area.id === 'ask-tutorial' || area.id === 'ask-play') {
      this._answerTutorialQuestion(area.id === 'ask-tutorial');
    } else if (area.id === 'skip') {
      this._leaveTutorial(false);
    } else if (area.id === 'pause') {
      this._togglePause();
    } else if (area.id === 'resume') {
      this._resume();
    } else if (area.id === 'music') {
      this._toggleMusic();
    } else if (area.id === 'quit' || area.id === 'menu') {
      this.audio.playSfx('menuSelect');
      this._returnToMenu();
    }
  }

  _ensureMenuMusic() {
    if (this.menuState.music && this.audio.musicEnabled && !this.audio.musicPlaying) {
      this.audio.playMenuMusic();
    }
  }

  startFromMenu() {
    if (this.menuState.loading) return;
    this.audio.playSfx('menuSelect');
    if (shouldOfferTutorial()) {
      this.menuState.ask = 'tutorial';
      const { ask, askTutorial, askPlay } = TUTORIAL;
      this._announce(`${ask} ${askTutorial} / ${askPlay}`);
      return;
    }
    this._startGame(true);
  }

  _answerTutorialQuestion(yes) {
    this.menuState.ask = null;
    rememberTutorialOffered();
    if (yes) {
      this._startTutorial(true);
    } else {
      this.audio.playSfx('menuSelect');
      this._startGame(true);
    }
  }

  // playAfter: skipping the tutorial starts the game the player was about to play
  async _startTutorial(playAfter) {
    const m = this.menuState;
    if (m.loading) return;
    this.audio.unlock();
    this.audio.playSfx('menuSelect');
    m.loading = true;
    try {
      const langPack = LANGUAGES[TUTORIAL.lang];
      const dictEntry = await loadDictionary(TUTORIAL.lang);
      rememberTutorialOffered();
      this.afterTutorial = { mode: m.mode, play: playAfter };
      m.mode = 1;
      m.cursor = m.offer2P ? 0 : 1; // so that Enter starts a game when back in the menu
      this.tutorial = new TutorialBoard(langPack, dictEntry.words, {
        onSfx: (name, extra) => this.audio.playSfx(name, extra),
        onPhase: (board) => {
          // Keys still held from the last piece must not throw the next one down
          this.inputs[0].reset();
          this._announce(board.message(this.renderer.touch).lines.map((l) => l.text).join(' '));
        },
      });
      this.boards = [this.tutorial];
      this._enterPlaying();
    } catch (err) {
      m.loading = false;
      console.error('Failed to start the tutorial:', err);
      this._announce('Failed to load dictionary.');
    }
  }

  // Enter, a tap or the turn button: true if the tutorial took it, false if it's a normal move
  continueTutorial() {
    if (!this.tutorial) return false;
    const result = this.tutorial.advance();
    if (result === 'finished') this._leaveTutorial(true);
    return Boolean(result);
  }

  _leaveTutorial(finished) {
    const play = finished || this.afterTutorial.play;
    if (!play) this.audio.playSfx('menuSelect');
    this._returnToMenu(!play);
    if (play) {
      this.audio.playSfx('menuSelect');
      this._startGame(true);
    }
  }

  playAgain() {
    this.audio.playSfx('menuSelect');
    this._startGame(false);
  }

  // Taps right after a round ends are leftovers from playing, so they are ignored for a moment
  canLeaveRound() {
    return this.screen === 'playing' && this._isRoundEnded() && this.gameOverTimer >= 1;
  }

  async _startGame(resetSeries = false) {
    if (this.menuState.loading) return;
    this.audio.unlock();
    this.menuState.loading = true;
    this._announce('Loading dictionary...');

    try {
      const langCode = this.menuState.lang;
      const dictEntry = await loadDictionary(langCode);
      const langPack = LANGUAGES[langCode];

      if (resetSeries) this.versus.resetSeries();
      else this.versus.resetMatch();

      const count = this.menuState.mode;
      this.boards = [];
      for (let i = 0; i < count; i++) {
        const is2P = count === 2;
        const board = new Board(i, langPack, dictEntry.words, {
          onSfx: (name, extra) => this.audio.playSfx(name, extra),
          onMatch: (idx, summary) => {
            if (summary.words.length > 0) {
              const names = summary.words.map((w) => w.word).join(', ');
              this._announce(`Player ${idx + 1} matched ${names}`);
            }
            if (this.menuState.mode === 2) {
              this.versus.handleMatch(idx, this.boards, summary);
            } else {
              saveHighScore(langCode, this.boards[0].score);
              this.menuState.highScore = loadHighScore(langCode);
            }
          },
          onGameOver: (loserIdx) => {
            if (this.menuState.mode === 2) {
              this.versus.handleGameOver(loserIdx);
              const winnerIdx = this.versus.winner;
              if (winnerIdx !== null && this.boards[winnerIdx]) {
                this.boards[winnerIdx].endRoundWipe();
              }
              this._announce(`Player ${this.versus.winner + 1} wins!`);
            } else {
              saveHighScore(langCode, this.boards[0].score);
              this.menuState.highScore = loadHighScore(langCode);
              this._announce(`Game over. Final score ${this.boards[0].score}.`);
            }
          },
        });
        this.boards.push(board);
      }

      this._enterPlaying();
      this._announce(`Started ${count === 1 ? '1 Player' : '2 Player Versus'} game in ${langPack.name}.`);
    } catch (err) {
      this.menuState.loading = false;
      console.error('Failed to start Textrix:', err);
      this._announce('Failed to load dictionary.');
    }
  }

  // Shows this.boards and lets them run
  _enterPlaying() {
    this.screen = 'playing';
    this._setHover(null);
    this.inputs[0].reset();
    this.inputs[1].reset();
    this.paused = false;
    this.autoPaused = false;
    this.musicInterruptedByBlur = false;
    this.confirmQuit = false;
    this.gameOverTimer = 0;
    this.menuState.loading = false;
    this.audio.setTempo(132);
    this._resizeCanvas();

    if (this.menuState.music && this.audio.musicEnabled) {
      this.audio.playGameMusic();
    } else {
      this.audio.stopMusic();
    }
  }

  _returnToMenu(playMusic = true) {
    this.screen = 'menu';
    if (this.tutorial) {
      this.tutorial = null;
      this.menuState.mode = this.menuState.offer2P ? this.afterTutorial.mode : 1;
    }
    this.paused = false;
    this.autoPaused = false;
    this.musicInterruptedByBlur = false;
    this.confirmQuit = false;
    this.gameOverTimer = 0;
    if (!playMusic) {
      // a game starts right away, with its own music
    } else if (this.menuState.music && this.audio.musicEnabled) {
      this.audio.playMenuMusic({ pickRandom: true });
    } else {
      this.audio.stopMusic();
    }
    this.inputs[0].reset();
    this.inputs[1].reset();
    this.menuState.highScore = loadHighScore(this.menuState.lang);
    this._resizeCanvas();
    this._announce('Returned to main menu.');
  }

  _togglePause() {
    if (this.screen !== 'playing') return;
    if (this._isRoundEnded()) return;
    this.autoPaused = false;
    this.confirmQuit = false;
    this.paused = !this.paused;
    if (this.paused) {
      this.audio.stopMusic();
      this.inputs[0].reset();
      this.inputs[1].reset();
      this.audio.playSfx('pause');
    } else {
      this.audio.playSfx('unpause');
      if (this.menuState.music && this.audio.musicEnabled) {
        this.audio.startMusic();
      } else {
        this.audio.stopMusic();
      }
    }
  }

  _resume() {
    this.confirmQuit = false;
    this.paused = false;
    this.autoPaused = false;
    this.lastTimestamp = performance.now();
    if (this.menuState.music && this.audio.musicEnabled) {
      this.audio.startMusic();
    } else {
      this.audio.stopMusic();
    }
    this.audio.playSfx('unpause');
  }

  _setAutoPaused(shouldPause) {
    if (shouldPause) {
      if (this.screen === 'menu' || this._isRoundEnded()) {
        if (this.audio.musicPlaying) {
          this.musicInterruptedByBlur = true;
        }
        this.audio.stopMusic();
        return;
      }
      if (this.screen !== 'playing' || this.paused || this.autoPaused) return;
      this.autoPaused = true;
      this.audio.stopMusic();
      this.inputs[0].reset();
      this.inputs[1].reset();
      this._render(0);
    } else {
      if (this.screen === 'menu' || this._isRoundEnded()) {
        if (this.musicInterruptedByBlur) {
          this.musicInterruptedByBlur = false;
          if (this.menuState.music && this.audio.musicEnabled) {
            this.audio.startMusic();
          }
        }
        return;
      }
      if (!this.autoPaused) return;
      this.autoPaused = false;
      this.lastTimestamp = performance.now();
      if (this.screen === 'playing' && !this.paused && this.menuState.music && this.audio.musicEnabled) {
        this.audio.startMusic();
      } else {
        this.audio.stopMusic();
      }
    }
  }

  _toggleMusic() {
    this.audio.unlock();
    this.musicInterruptedByBlur = false;
    const next = !this.audio.musicEnabled;
    this.audio.setMusicEnabled(next);
    this.menuState.music = next;
    if (next) {
      if (this.screen === 'menu') {
        this.audio.playMenuMusic();
      } else if (this.screen === 'playing' && !this.paused && !this.autoPaused) {
        this.audio.startMusic();
      }
    }
  }

  _toggleSfx() {
    this.audio.unlock();
    this.audio.setSfxEnabled(!this.audio.sfxEnabled);
  }

  _isRoundEnded() {
    if (this.menuState.mode === 1) {
      return this.boards[0] && this.boards[0].state === 'gameover';
    }
    return this.versus.winner !== null;
  }

  _selectMenuValue(index, value) {
    const m = this.menuState;
    if (index === 0) {
      if (m.mode !== value) {
        m.mode = value;
        this.audio.playSfx('menuMove');
      }
    } else if (index === 1) {
      if (m.lang !== value) {
        m.lang = value;
        m.highScore = loadHighScore(m.lang);
        loadDictionary(m.lang).catch(() => {});
        this.audio.playSfx('menuMove');
      }
    } else if (index === 2) {
      if (m.music !== value) {
        this._toggleMusic();
        this.audio.playSfx('menuMove');
      }
    }
  }

  _adjustMenuOption(index, dir = 1, wrap = false) {
    const m = this.menuState;
    if (index === 0) {
      const values = [1, 2];
      const cur = values.indexOf(m.mode);
      const next = wrap ? (cur + dir + values.length) % values.length : Math.max(0, Math.min(values.length - 1, cur + dir));
      this._selectMenuValue(0, values[next]);
    } else if (index === 1) {
      const langs = ENABLED_LANGUAGES;
      const cur = Math.max(0, langs.indexOf(m.lang));
      const next = wrap
        ? (cur + dir + langs.length) % langs.length
        : Math.max(0, Math.min(langs.length - 1, cur + dir));
      this._selectMenuValue(1, langs[next]);
    } else if (index === 2) {
      const values = [true, false];
      const cur = values.indexOf(m.music);
      const next = wrap ? (cur + dir + values.length) % values.length : Math.max(0, Math.min(values.length - 1, cur + dir));
      this._selectMenuValue(2, values[next]);
    }
  }

  _handleKeyDown(e) {
    this.setTouchMode(false);
    if (e.repeat) {
      // Prevent browser OS key-repeat from fighting our DAS/ARR
      if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        e.preventDefault();
      }
      return;
    }

    const code = e.code;

    // Prevent page scrolling with game keys
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (code === 'KeyM') {
      this._toggleMusic();
      return;
    }

    if (this.screen === 'menu') {
      this._ensureMenuMusic();
      if (this.menuState.ask) {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) {
          this.menuState.ask = this.menuState.ask === 'tutorial' ? 'play' : 'tutorial';
          this.audio.playSfx('menuMove');
        } else if (code === 'Enter') {
          this._answerTutorialQuestion(this.menuState.ask === 'tutorial');
        } else if (code === 'Escape') {
          this.menuState.ask = null;
          this.audio.playSfx('menuMove');
        }
        return;
      }
      const rows = this.menuState.offer2P ? [0, 1, 2, 3] : [1, 2, 3];
      const row = Math.max(0, rows.indexOf(this.menuState.cursor));
      if (code === 'ArrowUp') {
        this.menuState.cursor = rows[(row + rows.length - 1) % rows.length];
        this.audio.playSfx('menuMove');
      } else if (code === 'ArrowDown') {
        this.menuState.cursor = rows[(row + 1) % rows.length];
        this.audio.playSfx('menuMove');
      } else if (code === 'ArrowLeft') {
        this._adjustMenuOption(this.menuState.cursor, -1, false);
      } else if (code === 'ArrowRight') {
        this._adjustMenuOption(this.menuState.cursor, 1, false);
      } else if (code === 'Enter') {
        if (this.menuState.cursor === 3) this._startTutorial(false);
        else this.startFromMenu();
      }
      return;
    }

    // Quit confirmation dialog active (triggered by Esc-Esc or P-Esc)
    if (this.confirmQuit) {
      if (code === 'Enter') {
        this.audio.playSfx('menuSelect');
        this._returnToMenu();
      } else if (code === 'Escape' || code === 'Backspace') {
        e.preventDefault();
        this._resume();
      }
      return;
    }

    // Playing screen global keys
    if (code === 'KeyP' || (code === 'Space' && !this._isRoundEnded())) {
      this._togglePause();
      return;
    }
    if (code === 'Escape') {
      if (this.tutorial) {
        this._leaveTutorial(false);
      } else if (this._isRoundEnded()) {
        this._returnToMenu();
      } else {
        if (!this.paused) {
          this.paused = true;
          this.autoPaused = false;
          this.audio.stopMusic();
          this.inputs[0].reset();
          this.inputs[1].reset();
          this.audio.playSfx('pause');
        } else {
          this.audio.playSfx('menuMove');
        }
        this.confirmQuit = true;
      }
      return;
    }

    if (this._isRoundEnded()) {
      if (code === 'Enter') this.playAgain();
      return;
    }

    if (this.paused || this.autoPaused) return;
    if (code === 'Enter' && this.continueTutorial()) return;

    if (this.menuState.mode === 1) {
      const b = this.boards[0];
      const inp = this.inputs[0];
      if (code === 'ArrowLeft') inp.pressDir(-1, b);
      else if (code === 'ArrowRight') inp.pressDir(1, b);
      else if (code === 'ArrowDown') inp.downHeld = true;
      else if (code === 'ArrowUp') b.flipActivePiece();
    } else {
      // 2P simultaneous controls
      const b1 = this.boards[0];
      const b2 = this.boards[1];
      const i1 = this.inputs[0];
      const i2 = this.inputs[1];

      // Player 1: A/D move, S soft drop, W flip 2-block piece
      if (code === 'KeyA') i1.pressDir(-1, b1);
      else if (code === 'KeyD') i1.pressDir(1, b1);
      else if (code === 'KeyS') i1.downHeld = true;
      else if (code === 'KeyW') b1.flipActivePiece();

      // Player 2: Arrow keys (Up = flip 2-block piece)
      if (code === 'ArrowLeft') i2.pressDir(-1, b2);
      else if (code === 'ArrowRight') i2.pressDir(1, b2);
      else if (code === 'ArrowDown') i2.downHeld = true;
      else if (code === 'ArrowUp') b2.flipActivePiece();
    }
  }

  _handleKeyUp(e) {
    if (this.screen !== 'playing') return;
    const code = e.code;
    if (this.menuState.mode === 1) {
      const inp = this.inputs[0];
      if (code === 'ArrowLeft') inp.releaseDir(-1);
      else if (code === 'ArrowRight') inp.releaseDir(1);
      else if (code === 'ArrowDown') inp.downHeld = false;
    } else {
      const i1 = this.inputs[0];
      const i2 = this.inputs[1];
      if (code === 'KeyA') i1.releaseDir(-1);
      else if (code === 'KeyD') i1.releaseDir(1);
      else if (code === 'KeyS') i1.downHeld = false;

      if (code === 'ArrowLeft') i2.releaseDir(-1);
      else if (code === 'ArrowRight') i2.releaseDir(1);
      else if (code === 'ArrowDown') i2.downHeld = false;
    }
  }

  _pollGamepads() {
    if (this.screen !== 'playing' || this.paused || this.autoPaused || this._isRoundEnded()) return;
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    for (let p = 0; p < this.boards.length; p++) {
      const pad = pads[p];
      if (!pad) continue;
      const b = this.boards[p];
      const inp = this.inputs[p];
      const prev = this.prevPadButtons[p];

      const left = pad.buttons[14]?.pressed || (pad.axes[0] || 0) < -0.5;
      const right = pad.buttons[15]?.pressed || (pad.axes[0] || 0) > 0.5;
      const down = pad.buttons[13]?.pressed || (pad.axes[1] || 0) > 0.5;
      const flipBtn = pad.buttons[0]?.pressed || pad.buttons[12]?.pressed;

      if (left && !prev[0]) inp.pressDir(-1, b);
      else if (!left && prev[0]) inp.releaseDir(-1);

      if (right && !prev[1]) inp.pressDir(1, b);
      else if (!right && prev[1]) inp.releaseDir(1);

      inp.downHeld = Boolean(down);

      if (flipBtn && !prev[2] && !this.continueTutorial()) b.flipActivePiece();

      this.prevPadButtons[p] = [left, right, flipBtn];
    }
  }

  _areaUnderMouse(e) {
    const { x, y } = this.display.toFrame(e.clientX, e.clientY);
    const area = this.renderer.hitAt(x, y);
    // With keyboard prompts on screen the mouse only opens the link
    if (!this.renderer.touch) return area?.id === 'url' ? area : null;
    return area && area.id !== 'box' ? area : null;
  }

  _setHover(area) {
    this.renderer.menuUrlHover = area?.id === 'url';
    this.canvas.style.cursor = area ? 'pointer' : '';
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => this._handleKeyDown(e));
    window.addEventListener('keyup', (e) => this._handleKeyUp(e));
    window.addEventListener('resize', () => this._resizeCanvas());
    this.canvas.addEventListener('mousemove', (e) => this._setHover(this._areaUnderMouse(e)));
    this.canvas.addEventListener('mouseleave', () => this._setHover(null));
    this.canvas.addEventListener('click', (e) => {
      const area = this._areaUnderMouse(e);
      if (!area) return;
      this.activateArea(area);
      this._setHover(null);
    });

    // Silently pause when tab/window loses focus and immediately resume when focus returns
    document.addEventListener('visibilitychange', () => {
      this._setAutoPaused(document.hidden);
    });
    window.addEventListener('blur', () => {
      this._setAutoPaused(true);
    });
    window.addEventListener('focus', () => {
      if (!document.hidden) this._setAutoPaused(false);
    });

    // Modern Web Guidance: pause rendering loop when stage is skipped via content-visibility: auto
    if (this.stage) {
      this.stage.addEventListener('contentvisibilityautostatechange', (event) => {
        this.renderSkipped = Boolean(event.skipped);
        if (this.renderSkipped) {
          this._stopLoop();
        } else {
          this._startLoop();
        }
      });
    }
  }

  _startLoop() {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;
      this._update(dt);
      this._render(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _update(dt) {
    this.touch.update();
    if (this.screen !== 'playing' || this.paused || this.autoPaused) return;
    if (this._isRoundEnded()) {
      this.gameOverTimer += dt;
      if (this.gameOverTimer >= 20) {
        this._returnToMenu();
        return;
      }
    } else {
      this.gameOverTimer = 0;
    }
    this._pollGamepads();

    if (this.menuState.mode === 2) {
      this.versus.update(dt);
      if (this.versus.winner !== null) {
        for (let i = 0; i < this.boards.length; i++) {
          if (this.boards[i].state === 'gameover') {
            this.boards[i].update(dt);
          }
        }
        return;
      }
    }

    let maxSpeed = 15;
    for (let i = 0; i < this.boards.length; i++) {
      this.inputs[i].update(dt, this.boards[i]);
      this.boards[i].update(dt);
      maxSpeed = Math.max(maxSpeed, this.boards[i].getGravitySpeed());
    }
    this.audio.setTempo(132 + Math.round((maxSpeed - 15) * 0.3));

    if (this.menuState.mode === 1 && this.boards[0] && !this.tutorial) {
      if (this.boards[0].score > this.menuState.highScore) {
        this.menuState.highScore = this.boards[0].score;
      }
    }
  }

  _render(dt) {
    const meta = {
      lang: this.tutorial ? TUTORIAL.lang : this.menuState.lang,
      highScore: this.menuState.highScore,
      paused: this.paused || this.autoPaused,
      confirmQuit: this.confirmQuit,
      musicOn: this.audio.musicEnabled,
      tutorial: Boolean(this.tutorial),
    };

    if (this.screen === 'menu') {
      this.renderer.renderMenu(dt, this.menuState);
    } else if (this.menuState.mode === 1) {
      this.renderer.render1P(dt, this.boards[0], meta);
    } else {
      this.renderer.render2P(dt, this.boards, this.versus, meta);
    }
    this.display.present();
// #if DEBUG
    if (this.debugPanel) {
      this.debugPanel.update(this);
    }
// #endif
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__textrix = new TextrixApp();
});
