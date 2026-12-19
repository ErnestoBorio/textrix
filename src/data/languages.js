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
    shortName: 'ENG',
    alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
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
      'BIG', 'FLY', 'OAK', 'ZAP', 'OWL', 'FOX', 'JAM', 'CUP', 'PEN', 'HAT',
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
    shortName: 'ESP',
    alphabet: 'ABCDEFGHIJKLMNOPQRSTUVXYZ',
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

  pt: {
    code: 'pt',
    name: 'PORTUGUES',
    shortName: 'POR',
    alphabet: 'ABCDEFGHIJLMNOPQRSTUVXZÇ',
    dict: GENERATED_DICTS.pt,
    vowels: new Set(['A', 'E', 'I', 'O', 'U']),
    maxVowelStreak: 2,
    maxConsonantStreak: 3,
    rareLetters: ['X', 'Z', 'J', 'Q', 'Ç', 'H'],
    // Brazilian Portuguese distribution (no K/W/Y, accents/tildes folded to base vowels, Ç preserved)
    letterWeights: {
      A: 12, B: 2, C: 4, Ç: 2, D: 4, E: 10, F: 2, G: 2, H: 1, I: 8,
      J: 1, L: 5, M: 5, N: 4, O: 9, P: 3, Q: 1, R: 6, S: 7, T: 4,
      U: 5, V: 2, X: 1, Z: 1,
    },
    // Brazilian Portuguese Scrabble point values
    letterPoints: {
      A: 1, B: 3, C: 2, Ç: 3, D: 2, E: 1, F: 4, G: 4, H: 4, I: 1,
      J: 5, L: 2, M: 1, N: 3, O: 1, P: 2, Q: 6, R: 1, S: 1, T: 1,
      U: 1, V: 4, X: 8, Z: 8,
    },
    seedWords3: [
      'SOL', 'MAR', 'LUZ', 'PAZ', 'VOZ', 'REI', 'LEI', 'RIO', 'DIA', 'CEU',
      'COR', 'DOR', 'FIM', 'GOL', 'LAR', 'LUA', 'MEL', 'MES', 'OVO', 'PAI',
      'PAO', 'RUA', 'SAL', 'SOM', 'SUL', 'UVA', 'VEZ', 'AÇO', 'BOI', 'CHA',
    ],
    seedWords4: [
      'CASA', 'GATO', 'AGUA', 'VIDA', 'AMOR', 'MESA', 'FLOR', 'AZUL', 'CAFE', 'TREM',
      'NAVE', 'ALTO', 'LAGO', 'LOBO', 'PATO', 'BOCA', 'LADO', 'AÇAO', 'CAÇA', 'LAÇO',
      'MAÇA', 'PEÇA', 'POÇO', 'RAÇA', 'TAÇA', 'OURO', 'FOGO', 'NEVE', 'ARCO', 'CENA',
    ],
  },

  fr: {
    code: 'fr',
    name: 'FRANÇAIS',
    shortName: 'FRA',
    alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZÇ',
    dict: GENERATED_DICTS.fr,
    vowels: new Set(['A', 'E', 'I', 'O', 'U']),
    maxVowelStreak: 2,
    maxConsonantStreak: 3,
    rareLetters: ['K', 'W', 'X', 'Y', 'Z', 'J', 'Q', 'Ç'],
    // French distribution (accents/circumflexes/diaereses folded to base vowels, Ç preserved)
    letterWeights: {
      A: 8, B: 2, C: 3, Ç: 1, D: 3, E: 12, F: 2, G: 2, H: 2, I: 7,
      J: 1, K: 1, L: 5, M: 3, N: 6, O: 6, P: 2, Q: 1, R: 6, S: 6,
      T: 6, U: 5, V: 2, W: 1, X: 1, Y: 1, Z: 1,
    },
    // French Scrabble point values
    letterPoints: {
      A: 1, B: 3, C: 3, Ç: 4, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1,
      J: 8, K: 10, L: 1, M: 2, N: 1, O: 1, P: 3, Q: 8, R: 1, S: 1,
      T: 1, U: 1, V: 4, W: 10, X: 10, Y: 10, Z: 10,
    },
    seedWords3: [
      'SOL', 'MER', 'EAU', 'FEU', 'AIR', 'AMI', 'ROI', 'LOI', 'VIE', 'VIN',
      'NEZ', 'NID', 'MOT', 'LAC', 'RUE', 'SAC', 'SEL', 'SUD', 'VOL', 'ARC',
      'ART', 'BAL', 'BLE', 'BON', 'CLE', 'COQ', 'DUC', 'FER', 'FIL', 'JEU',
    ],
    seedWords4: [
      'CHAT', 'LUNE', 'VENT', 'BOIS', 'PAIN', 'ROSE', 'BLEU', 'NOIR', 'VERT', 'JOUR',
      'NUIT', 'MAIN', 'YEUX', 'MERE', 'PERE', 'FILS', 'AMIS', 'CAFE', 'ROBE', 'PORT',
      'TOUR', 'PONT', 'LOUP', 'OURS', 'LION', 'REÇU', 'DEÇU', 'OEUF', 'CAGE', 'CITE',
    ],
  },
};

export const LANGUAGE_ORDER = Object.keys(LANGUAGES);

// Languages that can be picked in the menu; the rest show greyed out.
export const ENABLED_LANGUAGES = ['en', 'es'];
