/**
 * Exact 7 Tetris tetromino definitions, retro bevel color palettes,
 * SRS rotation transforms, and SRS wall kick tables.
 *
 * Each piece defines its spawn cells in an N x N bounding box (N=4 for I, N=2 for O, N=3 for J/L/S/T/Z).
 * Rotating 90 deg CW maps (dx, dy) -> (N - 1 - dy, dx).
 * Rotating 90 deg CCW maps (dx, dy) -> (dy, N - 1 - dx).
 * Letters travel with their physical cells while always rendering right-side up!
 */

export const PIECE_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export const PIECE_PALETTES = {
  I: {
    id: 'I',
    base: '#1ebbd7',
    light: '#5ce1f6',
    highlight: '#b5f6ff',
    dark: '#0e7e98',
    shadow: '#084c5e',
    text: '#041c24',
    textShadow: '#8ff0ff',
  },
  O: {
    id: 'O',
    base: '#e5b822',
    light: '#f8db5c',
    highlight: '#fff3a8',
    dark: '#a87d0d',
    shadow: '#694b05',
    text: '#241700',
    textShadow: '#fff099',
  },
  T: {
    id: 'T',
    base: '#a349d6',
    light: '#cb7ef5',
    highlight: '#ecc4ff',
    dark: '#6c2499',
    shadow: '#3f115c',
    text: '#ffffff',
    textShadow: '#320b4a',
  },
  S: {
    id: 'S',
    base: '#33b84c',
    light: '#6ce07f',
    highlight: '#bbf7c5',
    dark: '#1c7c2f',
    shadow: '#0d4a19',
    text: '#041f09',
    textShadow: '#9ff2ac',
  },
  Z: {
    id: 'Z',
    base: '#df3b47',
    light: '#f7747e',
    highlight: '#ffc2c7',
    dark: '#9b1c26',
    shadow: '#5e0c13',
    text: '#ffffff',
    textShadow: '#4a060b',
  },
  J: {
    id: 'J',
    base: '#3768e0',
    light: '#6d99ff',
    highlight: '#bfd4ff',
    dark: '#1e3fa1',
    shadow: '#0f2261',
    text: '#ffffff',
    textShadow: '#0a1642',
  },
  L: {
    id: 'L',
    base: '#e87a24',
    light: '#ffab5e',
    highlight: '#ffd8b0',
    dark: '#a64d0b',
    shadow: '#662b04',
    text: '#240e00',
    textShadow: '#ffcb96',
  },
  // Special block styles (petrified cracked granite in neutral shades of grey)
  GARBAGE: {
    id: 'GARBAGE',
    base: '#6e6f6d',
    light: '#929290',
    highlight: '#c2c2be',
    dark: '#4b4c4b',
    shadow: '#222324',
    text: '#222324',
    textShadow: '#929290',
  },
  ROTTEN: {
    id: 'ROTTEN',
    base: '#686244',
    light: '#87805c',
    highlight: '#a69e74',
    dark: '#47422d',
    shadow: '#2b281a',
    text: '#f2ecc4',
    textShadow: '#2b281a',
  },
  WILDCARD: {
    id: 'WILDCARD',
    base: '#ffd000',
    light: '#fff078',
    highlight: '#ffffff',
    dark: '#d67e00',
    shadow: '#8c3b00',
    text: '#2b0900',
    textShadow: '#ffffff',
  },
  CURSED: {
    id: 'CURSED',
    base: '#7a2048',
    light: '#c94b82',
    highlight: '#ff9cc6',
    dark: '#4a0d29',
    shadow: '#2b0416',
    text: '#ffe6f0',
    textShadow: '#2b0416',
  },
  FLASH: {
    id: 'FLASH',
    base: '#ffffff',
    light: '#ffffff',
    highlight: '#ffffff',
    dark: '#d8e4ff',
    shadow: '#a8c0ff',
    text: '#111626',
    textShadow: '#ffffff',
  },
};

/**
 * Spawn definitions:
 * - size: bounding box dimension N for SRS rotation
 * - cells: initial relative coords in left-to-right / spine-first order
 * - wordSlots: indices into `cells` that form a readable 3- or 4-cell horizontal line at spawn
 *   (used when optionally seeding a 3- or 4-letter word directly into a piece!)
 */
export const TETROMINOS = {
  I: {
    size: 4,
    cells: [
      { dx: 0, dy: 1 },
      { dx: 1, dy: 1 },
      { dx: 2, dy: 1 },
      { dx: 3, dy: 1 },
    ],
    wordSlots: [0, 1, 2, 3], // 4-letter horizontal run
  },
  O: {
    size: 2,
    cells: [
      { dx: 0, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 1, dy: 1 },
    ],
    wordSlots: null, // Only 2 wide
  },
  T: {
    size: 3,
    cells: [
      { dx: 0, dy: 1 },
      { dx: 1, dy: 1 },
      { dx: 2, dy: 1 },
      { dx: 1, dy: 0 },
    ],
    wordSlots: [0, 1, 2], // 3-letter horizontal bar
  },
  S: {
    size: 3,
    cells: [
      { dx: 1, dy: 0 },
      { dx: 2, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 1, dy: 1 },
    ],
    wordSlots: null,
  },
  Z: {
    size: 3,
    cells: [
      { dx: 0, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 1, dy: 1 },
      { dx: 2, dy: 1 },
    ],
    wordSlots: null,
  },
  J: {
    size: 3,
    cells: [
      { dx: 0, dy: 1 },
      { dx: 1, dy: 1 },
      { dx: 2, dy: 1 },
      { dx: 0, dy: 0 },
    ],
    wordSlots: [0, 1, 2], // 3-letter horizontal spine
  },
  L: {
    size: 3,
    cells: [
      { dx: 0, dy: 1 },
      { dx: 1, dy: 1 },
      { dx: 2, dy: 1 },
      { dx: 2, dy: 0 },
    ],
    wordSlots: [0, 1, 2], // 3-letter horizontal spine
  },
};

/**
 * Standard SRS wall-kick offset tests.
 * Offsets are [colDelta, rowDelta] where +rowDelta is DOWN (screen coordinates).
 */
export const KICKS_JLSTZ = {
  '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

export const KICKS_I = {
  '0>1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '1>0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  '2>1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '3>2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

export function getWallKicks(type, fromRot, toRot) {
  if (type === 'O') return [[0, 0]];
  const key = `${fromRot}>${toRot}`;
  return (type === 'I' ? KICKS_I[key] : KICKS_JLSTZ[key]) || [[0, 0]];
}

export function rotateCells(cells, size, dir) {
  // dir = 1 for CW, -1 for CCW
  return cells.map((cell) => ({
    ...cell,
    dx: dir === 1 ? size - 1 - cell.dy : cell.dy,
    dy: dir === 1 ? cell.dx : size - 1 - cell.dx,
  }));
}
