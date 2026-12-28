/**
 * Tutorial content, per language.
 *
 * `rows` are the bottom rows of the board: capitals are blocks already there, lowercase
 * letters (and *) mark where the falling piece has to go, dots are empty.
 * `piece` is the falling piece, top letter first; it can only reach its place by moving
 * it, and by turning it once where the lesson is about that.
 * `goal` is the word that completes the lesson (the last one of a chain). Pick blocks that
 * allow no other word: making a real word and being told to try again is confusing
 * (the engine tests try every placement).
 * Text lines hold 11 characters at most, and the font has no accented vowels.
 */

const EN_LESSONS = [
  {
    rows: ['...f....', '...o....', '...X....'],
    piece: 'FO',
    goal: 'FOX',
    text: ['PUT "FO"', 'ON THE X'],
    keys: ['←→ MOVE', '↓ DROP'],
    touch: ['DRAG IT', 'SIDEWAYS,', 'THEN DOWN'],
    done: ['WORDS OF', '3 LETTERS', 'OR MORE', 'CLEAR'],
  },
  {
    rows: ['..Sun...'],
    piece: 'NU',
    goal: 'SUN',
    text: ['TURN IT TO', 'SPELL SUN'],
    keys: ['↑ TURN'],
    touch: ['TAP: TURN'],
    done: ['WORDS READ', 'ACROSS', 'OR DOWN'],
  },
  {
    rows: ['.HV.....', '.WOrdGD.'],
    piece: 'DR',
    goal: 'WORD',
    text: ['4 LETTERS', 'OR MORE DO', 'EXTRA.', 'SPELL WORD'],
    done: ['A BLAST!', 'THE BLOCKS', 'TOUCHING IT', 'GO TOO'],
  },
  {
    rows: ['.ST*r...'],
    piece: 'R*',
    goal: 'STAR',
    text: ['YOUR PRIZE:', '* CAN BE', 'ANY LETTER.', 'SPELL ST*R'],
    done: ['* WORKS IN', 'WORDS OF', '4 LETTERS', 'OR MORE'],
  },
  {
    rows: ['..PlA...', '..RuNY..'],
    piece: 'LU',
    goal: 'PLAY',
    text: ['SPELL RUN', 'AND WATCH', 'WHAT FALLS'],
    done: ['A CHAIN!', 'WORDS MADE', 'BY FALLING', 'SCORE MORE'],
  },
  {
    rows: ['..B.....', '..K.R...', '.NGDV...', 'TPLCMF..'],
    text: ['STAY UNDER', 'THE LINE.', 'IT COMES', 'DOWN AS', 'YOU PLAY'],
  },
];

const ES_LESSONS = [
  {
    rows: ['...l....', '...u....', '...Z....'],
    piece: 'LU',
    goal: 'LUZ',
    text: ['PON "LU"', 'SOBRE LA Z'],
    keys: ['←→ MOVER', '↓ BAJAR'],
    touch: ['ARRASTRA', 'DE LADO Y', 'HACIA ABAJO'],
    done: ['SE BORRAN', 'PALABRAS DE', '3 LETRAS', 'O MAS'],
  },
  {
    rows: ['..Pan...'],
    piece: 'NA',
    goal: 'PAN',
    text: ['GIRA Y', 'FORMA PAN'],
    keys: ['↑ GIRAR'],
    touch: ['TOCA: GIRAR'],
    done: ['SE LEEN', 'DE LADO O', 'HACIA ABAJO'],
  },
  {
    rows: ['.HV.....', '.LUnaGD.'],
    piece: 'AN',
    goal: 'LUNA',
    text: ['4 LETRAS', 'O MAS HACEN', 'ALGO EXTRA.', 'FORMA LUNA'],
    done: ['EXPLOTA!', 'Y SE LLEVA', 'LOS BLOQUES', 'QUE TOCA'],
  },
  {
    rows: ['.FL*r...'],
    piece: 'R*',
    goal: 'FLOR',
    text: ['TU PREMIO:', '* PUEDE SER', 'CUALQUIER', 'LETRA.', 'FORMA FL*R'],
    done: ['* SIRVE EN', 'PALABRAS DE', '4 LETRAS', 'O MAS'],
  },
  {
    rows: ['..GaT...', '..PaZO..'],
    piece: 'AA',
    goal: 'GATO',
    text: ['FORMA PAZ', 'Y MIRA', 'QUE CAE'],
    done: ['CADENA!', 'SI AL CAER', 'SE FORMA', 'OTRA, VALE', 'MAS'],
  },
  {
    rows: ['..B.....', '..K.R...', '.NGDV...', 'TPLCMF..'],
    text: ['NO PASES', 'LA LINEA.', 'VA BAJANDO', 'MIENTRAS', 'JUEGAS'],
  },
];

export const TUTORIALS = {
  en: {
    lessons: EN_LESSONS,
    step: 'STEP',
    retry: 'TRY AGAIN',
    ready: 'READY?',
    readyKeys: 'ENTER: PLAY',
    readyTouch: 'TAP TO PLAY',
    skip: 'SKIP',
    menuLabel: 'HOW TO PLAY',
    ask: 'NEW HERE?',
    askTutorial: 'TUTORIAL',
    askPlay: 'JUST PLAY',
  },
  es: {
    lessons: ES_LESSONS,
    step: 'PASO',
    retry: 'OTRA VEZ',
    ready: 'LISTO?',
    readyKeys: 'ENTER:JUGAR',
    readyTouch: 'TOCA: JUGAR',
    skip: 'SALIR',
    menuLabel: 'COMO JUGAR',
    ask: 'PRIMERA VEZ?',
    askTutorial: 'TUTORIAL',
    askPlay: 'JUGAR YA',
  },
};

/** The tutorial of a language, or the English one if it has none yet. */
export function tutorialFor(langCode) {
  return TUTORIALS[langCode] || TUTORIALS.en;
}
