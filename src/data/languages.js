import { GENERATED_DICTS } from './generated-dicts.js';

/**
 * Self-contained language packs.
 * To add another language (e.g. German), add its dictionary rule to scripts/build-dicts.mjs
 * and register a pack entry here with weights, points, vowels, rare letters, and seed words.
 */
export const LANGUAGES = {
  en: {
    code: 'en',
    name: 'ENGLISH',
    shortName: 'EN',
    dict: GENERATED_DICTS.en,
    vowels: new Set(['A', 'E', 'I', 'O', 'U']),
    maxVowelStreak: 2,
    maxConsonantStreak: 4,
    rareLetters: ['Q', 'X', 'Z', 'J', 'K', 'W', 'V'],
    // English word-building distribution (~35-36% effective vowels; less vowel-heavy than Scrabble)
    letterWeights: {
      A: 7, B: 2, C: 3, D: 4, E: 9, F: 2, G: 3, H: 3, I: 6,
      J: 1, K: 1, L: 4, M: 3, N: 6, O: 6, P: 3, Q: 1, R: 6,
      S: 5, T: 6, U: 3, V: 2, W: 2, X: 1, Y: 2, Z: 1,
    },
    // Classic Scrabble English point values
    letterPoints: {
      A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1,
      J: 8, K: 5, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1,
      S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
    },
    // Fun common 3- and 4-letter words that may occasionally appear pre-formed inside a piece
    seedWords3: [
      'CAT', 'DOG', 'SUN', 'SKY', 'RED', 'BOX', 'ART', 'CAR', 'RUN', 'FUN',
      'ICE', 'AIR', 'SEA', 'MAP', 'KEY', 'GEM', 'TOP', 'WIN', 'HOT', 'DAY',
      'BIG', 'FLY', 'OAK', 'ZEN', 'OWL', 'FOX', 'JAM', 'CUP', 'PEN', 'HAT',
    ],
    seedWords4: [
      'STAR', 'FIRE', 'WIND', 'GOLD', 'PLAY', 'WORD', 'TIME', 'GAME', 'BLUE', 'MOON',
      'WAVE', 'TREE', 'RAIN', 'SNOW', 'ROCK', 'SAND', 'SHIP', 'BIRD', 'FISH', 'BOOK',
      'HERO', 'JUMP', 'FAST', 'GLOW', 'MINT', 'NOVA', 'CUBE', 'DROP', 'LINE', 'RING',
    ],
  },

  es: {
    code: 'es',
    name: 'ESPAÑOL',
    shortName: 'ES',
    dict: GENERATED_DICTS.es,
    vowels: new Set(['A', 'E', 'I', 'O', 'U']),
    maxVowelStreak: 2,
    maxConsonantStreak: 3,
    rareLetters: ['X', 'K', 'Z', 'J', 'Q', 'Y'],
    // Spanish Scrabble-inspired distribution (no Ñ or W, accents folded to base vowels)
    letterWeights: {
      A: 12, B: 2, C: 4, D: 5, E: 12, F: 1, G: 2, H: 2, I: 6,
      J: 1, K: 1, L: 5, M: 2, N: 6, O: 9, P: 2, Q: 1, R: 6,
      S: 6, T: 4, U: 5, V: 1, X: 1, Y: 1, Z: 1,
    },
    // Spanish Scrabble point values
    letterPoints: {
      A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1,
      J: 8, K: 8, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 5, R: 1,
      S: 1, T: 1, U: 1, V: 4, W: 8, X: 8, Y: 4, Z: 10,
    },
    seedWords3: [
      'SOL', 'MAR', 'LUZ', 'PAN', 'SAL', 'PAZ', 'VOZ', 'REY', 'LEY', 'RIO',
      'DIA', 'OJO', 'PIE', 'MES', 'GAS', 'SUR', 'FIN', 'ORO', 'OSO', 'AVE',
      'GOL', 'RED', 'DOS', 'UNO', 'SER', 'VER', 'DAR', 'MAS', 'MIL', 'TIO',
    ],
    seedWords4: [
      'CASA', 'GATO', 'AGUA', 'LUNA', 'VIDA', 'AMOR', 'MESA', 'FLOR', 'ROJO', 'AZUL',
      'CAFE', 'TREN', 'NAVE', 'ALTO', 'RUTA', 'LAGO', 'LOBO', 'PATO', 'MANO', 'PELO',
      'DADO', 'RAYO', 'NUBE', 'ARTE', 'CINE', 'LADO', 'PASO', 'TORO', 'BOCA', 'ROCA',
    ],
  },
};

export const LANGUAGE_ORDER = Object.keys(LANGUAGES);
