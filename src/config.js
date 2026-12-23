// Core constants and balance tuning for Textrix.

export const TILE = 11;        // 11x11 px playfield blocks (2px bevel + 7x7 letter)
export const UI_TILE = 8;      // 8x8 px grid for HUD, menus, and decorative chrome
export const COLS = 8;         // Playfield width (88 px)
export const ROWS = 20;        // Playfield height (220 px)
export const BOARD_W = COLS * TILE; // 88 px
export const BOARD_H = ROWS * TILE; // 220 px

export const MIN_WORD_LEN = 3;
export const MAX_WORD_LEN = 9;
export const START_MAX_HEIGHT = 2;          // Pre-populate bottom of board up to 2 rows tall
export const DANGER_START_ROW = 1;          // Danger bar starts on row 1 (extra room for 2-block vertical pieces)
export const DANGER_MAX_ROW = 11;           // Lowest row the danger bar can descend to (leaves 9 playable rows)
export const DANGER_DROP_EVERY_LETTERS = 50; // Descends by 1 row every 50 fallen letters
export const DANGER_ALERT_ROWS = 4;         // Alert activates when 3 empty rows remain below the danger bar
export const NEXT_QUEUE_SIZE = 3;           // Upcoming letters previewed right-to-left (leftmost = next)

// Logical canvas dimensions (scaled up by integer multiples to fit viewport)
export const CANVAS_1P_W = 320;
export const CANVAS_1P_H = 240;
export const CANVAS_2P_W = 388;
export const CANVAS_2P_H = 240;

// Physics & input timing (seconds / logical pixels per second)
export const BASE_FALL_SPEED = 15;          // Level 1 steady fall speed (px/s)
export const FALL_SPEED_PER_LEVEL = 2.0;    // Brisker step per level (every 10 words)
export const FALL_SPEED_PER_SEC = 0.025;    // Steady time ramp (+1.5 px/s per minute)
export const FALL_SPEED_PER_WORD = 0;       // Level-ups handle match progression cleanly
export const MAX_FALL_SPEED = 80;           // Speed keeps rising with level until ~level 33 (~7 cells/s)
export const SOFT_DROP_START_SPEED = 55;    // Immediate responsive starting speed when holding Down (px/s)
export const SOFT_DROP_QUAD_ACCEL = 1600;   // Quadratic velocity ramp while holding Down (v = v0 + k*t^2, px/s^3)
export const SOFT_DROP_MAX_SPEED = 1250;    // Terminal velocity cap while holding Down (px/s)
export const LAND_IMPACT_MIN_SPEED = 85;    // Minimum fall speed (px/s) required for floor-impact shake & thud
export const LOCK_DELAY = 0.45;             // Time grounded before locking (normal landing)
export const SOFT_DROP_LOCK_DELAY = 0.15;   // Time grounded before locking while holding Down
export const MAX_LOCK_RESETS = 12;          // Max move resets while grounded
export const DAS_DELAY = 0.15;              // Delayed Auto Shift (horizontal hold start)
export const ARR_INTERVAL = 0.048;          // Auto Repeat Rate (horizontal hold repeat)

// State animation durations
export const CLEAR_FLASH_DURATION = 0.48;   // Highlight matched words
export const CASCADE_FALL_SPEED = 240;      // Column gravity drop speed (px/s)
export const ROT_ANIM_DURATION = 0.11;      // Smooth 90-deg CW rotation animation when pressing Up (s)
export const POPUP_DURATION = 2.35;         // Floating word/score popup lifetime

// Rare surprise wildcard (*) prize tuning (never shown in queue; morphs on spawn)
export const WILDCARD_PRIZE_CHANCE = 0.04;     // 4% chance per eligible piece after cooldown (~1 every ~35 pieces)
export const WILDCARD_MIN_PIECES = 6;          // Earliest piece count eligible for a random prize wildcard
export const WILDCARD_COOLDOWN_PIECES = 12;    // Minimum pieces between random prize wildcards

// Scoring constants
// Word score = sum of letter points x this factor. 3-letter words score their
// letter points only and take no multipliers (color, combo, chain); longer words
// grow steeply so going for them is worth the risk. Level does not multiply score.
export const WORD_LENGTH_MULT = {
  3: 1,
  4: 10,
  5: 25,
  6: 50,
  7: 90,
  8: 150,
  9: 240,
};
export const BONUS_WORD_MIN_LEN = 4;         // Shorter words get no multipliers
// From this level on (1 = from the start), 3-letter words don't clear: their blocks turn to metal.
// Metal blocks still take part in words; a 3-letter word through them stays
// metal, and a 4+ letter word that uses any of them clears them and scores
// x MULT_METAL. Blasts clear metal like any block. Metal that nobody uses
// crumbles by itself after METAL_LASTS_PIECES more pieces, so every word clears.
export const METAL_FROM_LEVEL = 1;
export const MULT_METAL = 2;
export const METAL_LASTS_PIECES = 8;
export const CRUMBLE_FLASH_DURATION = 0.24;  // Shorter than a word's flash: nothing to read, keep the game moving

// Letter helper: chance a new piece is dealt to finish an everyday 3-5 letter word on the board,
// and chance one of the remaining pieces is a common 2-letter syllable.
export const FINISHER_BIAS_CHANCE = 0.45;
export const BIGRAM_PAIR_CHANCE = 0.38;
// Word hint: after this many pieces in a row without a word, outline a spot where the
// current piece makes one (HINT_DELAY seconds after it appears). Infinity turns hints off.
export const HINT_AFTER_PIECES = 2;
export const HINT_DELAY = 1.2;
export const WILDCARD_MIN_WORD_LEN = 4;      // Wildcards (*) only match in words this long or longer
export const MULT_SAME_COLOR = 2;           // Every letter of the word is the same block color
export const MULT_CROSSWORD = 2;            // Two or more simultaneous words in one step (COMBO)
export const WORDS_PER_LEVEL = 10;          // Words matched per level-up


export const STORAGE_KEY = 'textrix_highscores_v1';
