/**
 * Tutorial content. It's in English, words included, whatever language the game is set to.
 *
 * `rows` are the bottom rows of the board: capitals are blocks already there, lowercase
 * letters (and *) mark where the falling piece has to go, dots are empty.
 * `piece` is the falling piece, top letter first; it can only reach its place by moving
 * it, and by turning it once where the lesson is about that.
 * `goal` is the word that completes the lesson (the last one of a chain). Pick blocks that
 * allow no other word: making a real word and being told to try again is confusing
 * (the engine tests try every placement).
 * Text lines hold 11 characters at most.
 */

const LESSONS = [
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

export const TUTORIAL = {
  lang: 'en',
  lessons: LESSONS,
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
};
