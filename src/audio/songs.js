/**
 * Chiptune Brazilian popular music soundtrack for Textrix.
 *
 * Each song uses an 8th-note grid (8 steps per 4/4 bar) with four classic
 * chiptune channels:
 *   - melody: square lead with exact note durations ('G5:3', 'E5:2', etc.)
 *   - chords: soft syncopated accompaniment (3-3-4-3-3 Bossa Nova clave)
 *   - bass:   triangle bassline
 *   - perc:   soft noise shaker ('s') & rim-click ('r')
 *
 * Add more Brazilian classics to SONGS to rotate automatically mid-game!
 */

import { GENERATED_SONGS } from '../data/generated-songs.js';

// Full chromatic frequency table (C1..B6) with sharp & flat aliases
export const NOTE_FREQ = (() => {
  const names = [
    ['C'], ['Cs', 'Db'], ['D'], ['Ds', 'Eb'], ['E'], ['F'],
    ['Fs', 'Gb'], ['G'], ['Gs', 'Ab'], ['A'], ['As', 'Bb'], ['B'],
  ];
  const table = {};
  for (let oct = 1; oct <= 6; oct++) {
    for (let semi = 0; semi < 12; semi++) {
      const midi = (oct + 1) * 12 + semi;
      const freq = +(440 * Math.pow(2, (midi - 69) / 12)).toFixed(2);
      for (const n of names[semi]) {
        table[`${n}${oct}`] = freq;
      }
    }
  }
  return table;
})();

/**
 * Expands an array of bars (each bar summing to 8 steps) of tokens like
 * 'G5:3', 'R:2' (rest), or '-:4' (tie extending the previous note) into
 * a flat step array of { note, len } | null.
 */
function compileMelody(bars) {
  const out = [];
  let lastNoteIdx = -1;
  for (let b = 0; b < bars.length; b++) {
    let used = 0;
    for (const tok of bars[b]) {
      const [note, lenStr] = tok.split(':');
      const len = Number(lenStr || 1);
      if (note === '-' && lastNoteIdx >= 0) {
        out[lastNoteIdx].len += len;
        for (let k = 0; k < len; k++) out.push(null);
      } else if (note === 'R') {
        lastNoteIdx = -1;
        for (let k = 0; k < len; k++) out.push(null);
      } else {
        lastNoteIdx = out.length;
        out.push({ note, len });
        for (let k = 1; k < len; k++) out.push(null);
      }
      used += len;
    }
    if (used !== 8) {
      throw new Error(`Melody bar ${b + 1} has ${used} steps (expected 8)`);
    }
  }
  return out;
}

/**
 * Generates authentic Bossa Nova bass, syncopated 3-3-4-3-3 guitar chord comping,
 * and subtle shaker/rimshot percussion from a per-bar chord progression.
 */
function compileBossaAccompaniment(chordBars) {
  const bass = [];
  const chords = [];
  const perc = [];

  for (let b = 0; b < chordBars.length; b++) {
    const { root, fifth, notes } = chordBars[b];
    const even = b % 2 === 0;

    // 8th-note Bossa bass: dotted-quarter root, 8th fifth, dotted-quarter fifth/root
    const barBass = [
      { note: root, len: 3 }, null, null,
      { note: fifth, len: 1 },
      { note: fifth, len: 3 }, null, null,
      { note: root, len: 1 },
    ];
    bass.push(...barBass);

    // Classic 2-bar Bossa Nova guitar clave (hits at 0, 3, 6 | 2, 5)
    const hitSteps = even ? [0, 3, 6] : [2, 5];
    for (let s = 0; s < 8; s++) {
      if (hitSteps.includes(s)) {
        chords.push({ notes, len: 2 });
        perc.push('r'); // rim-click accent on clave
      } else {
        chords.push(null);
        perc.push('s'); // soft shaker tick
      }
    }
  }

  return { bass, chords, perc };
}

// --- Song 1: Garota de Ipanema (Tom Jobim, F Major, full 40-bar A-A-B-A form) ---

const CHORD_VOICINGS = {
  // F Major / Bossa (Garota de Ipanema)
  Fmaj7:  { root: 'F2',  fifth: 'C3',  notes: ['A3', 'C4', 'E4'] },
  G7:     { root: 'G2',  fifth: 'D3',  notes: ['B3', 'D4', 'F4'] },
  Gm7:    { root: 'G2',  fifth: 'D3',  notes: ['Bb3', 'D4', 'F4'] },
  Gb7:    { root: 'Gb2', fifth: 'Db3', notes: ['Bb3', 'Db4', 'E4'] },
  Gbmaj7: { root: 'Gb2', fifth: 'Db3', notes: ['Bb3', 'Db4', 'F4'] },
  B7:     { root: 'B2',  fifth: 'Gb3', notes: ['A3', 'B3', 'Eb4'] },
  Fsm7:   { root: 'Fs2', fifth: 'Cs3', notes: ['A3', 'Cs4', 'E4'] },
  D7:     { root: 'D2',  fifth: 'A2',  notes: ['Fs3', 'C4', 'E4'] },
  Eb7:    { root: 'Eb2', fifth: 'Bb2', notes: ['G3', 'Db4', 'F4'] },
  Am7:    { root: 'A2',  fifth: 'E3',  notes: ['C4', 'E4', 'G4'] },
  C7:     { root: 'C3',  fifth: 'G2',  notes: ['Bb3', 'D4', 'E4'] },
  // D Mixolydian / Baião (Magalenha)
  D:      { root: 'D2',  fifth: 'A2',  notes: ['D3', 'Fs3', 'A3'] },
  C:      { root: 'C3',  fifth: 'G2',  notes: ['C3', 'E3', 'G3'] },
  G:      { root: 'G2',  fifth: 'D3',  notes: ['B3', 'D4', 'G4'] },
  Am:     { root: 'A2',  fifth: 'E3',  notes: ['A3', 'C4', 'E4'] },
};

const IPANEMA_A_MELODY = [
  ['G4:3', 'E4:2', 'E4:1', 'D4:2'],         // Bar 1 (Fmaj7)
  ['G4:2', 'E4:2', 'E4:1', 'E4:1', 'D4:2'], // Bar 2 (Fmaj7)
  ['G4:3', 'E4:2', 'E4:1', 'D4:2'],         // Bar 3 (G7)
  ['G4:2', 'G4:1', 'E4:2', 'E4:1', 'D4:2'], // Bar 4 (G7)
  ['F4:3', 'D4:2', 'D4:1', 'C4:2'],         // Bar 5 (Gm7)
  ['E4:2', 'C4:2', 'C4:1', 'C4:1', 'Bb3:2'],// Bar 6 (Gb7)
  ['C4:8'],                                  // Bar 7 (Fmaj7)
];

const IPANEMA_B_MELODY = [
  // Gbmaj7 (2 bars): "Ah, por que estou tão sozinho..."
  ['F4:6', 'Gb4:1', 'F4:1'],
  ['Eb4:2', 'F4:1', 'Eb4:2', 'Db4:1', 'Eb4:2'],
  // B7 (2 bars)
  ['Eb4:4', 'R:4'],
  ['R:4', 'B3:2', 'Db4:2'],
  // F#m7 (2 bars): sequence up a minor third
  ['Ab4:6', 'A4:1', 'Ab4:1'],
  ['Gb4:2', 'Ab4:1', 'Gb4:2', 'E4:1', 'Gb4:2'],
  // D7 (2 bars)
  ['Gb4:4', 'R:4'],
  ['R:4', 'D4:2', 'E4:2'],
  // Gm7 (2 bars): sequence up a half step
  ['A4:6', 'Bb4:1', 'A4:1'],
  ['G4:2', 'A4:1', 'G4:2', 'F4:1', 'G4:2'],
  // Eb7 (2 bars)
  ['G4:4', 'R:4'],
  ['R:4', 'F4:2', 'G4:2'],
  // Am7 -> D7 -> Gm7 -> C7 (4-bar turnaround back to Fmaj7)
  ['R:2', 'G4:1', 'A4:1', 'C5:2', 'A4:1', 'G4:1'],
  ['A4:2', 'G4:1', 'Fs4:2', 'D4:3'],
  ['R:2', 'F4:1', 'G4:1', 'Bb4:2', 'G4:1', 'F4:1'],
  ['G4:2', 'F4:1', 'E4:2', 'D4:3'],
];

const IPANEMA_MELODY_BARS = [
  ...IPANEMA_A_MELODY, ['C4:4', 'R:4'],     // A1 (turnaround Gb7)
  ...IPANEMA_A_MELODY, ['C4:4', 'R:4'],     // A2 (into bridge)
  ...IPANEMA_B_MELODY,                      // B  (16-bar bridge)
  ...IPANEMA_A_MELODY, ['C4:4', 'R:4'],     // A3 (closing turnaround)
];

const IPANEMA_CHORD_NAMES = [
  // A1
  'Fmaj7', 'Fmaj7', 'G7', 'G7', 'Gm7', 'Gb7', 'Fmaj7', 'Gb7',
  // A2
  'Fmaj7', 'Fmaj7', 'G7', 'G7', 'Gm7', 'Gb7', 'Fmaj7', 'Fmaj7',
  // B
  'Gbmaj7', 'Gbmaj7', 'B7', 'B7', 'Fsm7', 'Fsm7', 'D7', 'D7',
  'Gm7', 'Gm7', 'Eb7', 'Eb7', 'Am7', 'D7', 'Gm7', 'C7',
  // A3
  'Fmaj7', 'Fmaj7', 'G7', 'G7', 'Gm7', 'Gb7', 'Fmaj7', 'Gb7',
];

function buildGarotaDeIpanema() {
  const melody = compileMelody(IPANEMA_MELODY_BARS);
  const chordBars = IPANEMA_CHORD_NAMES.map((name) => CHORD_VOICINGS[name]);
  const { bass, chords, perc } = compileBossaAccompaniment(chordBars);
  return {
    id: 'garota-de-ipanema',
    title: 'GAROTA DE IPANEMA',
    baseBpm: 128,
    stepsPerBeat: 2,
    loopsBeforeRotate: 1,
    length: melody.length,
    melody,
    chords,
    bass,
    perc,
  };
}

const PERC_CHAR_DECODE = {
  s: 's',
  r: 'r',
  b: 'b',
  R: 'rs',
  B: 'bs',
  X: 'br',
  A: 'brs',
};

/**
 * Expands a compact MIDI-compiled song from src/data/generated-songs.js
 * into step-indexed arrays matching the sequencer format.
 */
function unpackGeneratedSong(raw) {
  const melody = new Array(raw.length).fill(null);
  for (const [step, note, len] of raw.melody) {
    melody[step] = { note, len };
  }
  const chords = new Array(raw.length).fill(null);
  for (const [step, notes, len] of raw.chords) {
    chords[step] = { notes, len };
  }
  const bass = new Array(raw.length).fill(null);
  for (const [step, note, len] of raw.bass) {
    bass[step] = { note, len };
  }
  const perc = new Array(raw.length).fill(null);
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.perc[i];
    perc[i] = PERC_CHAR_DECODE[ch] || null;
  }
  return {
    id: raw.id,
    title: raw.title,
    baseBpm: raw.baseBpm,
    stepsPerBeat: raw.stepsPerBeat,
    loopsBeforeRotate: raw.loopsBeforeRotate,
    length: raw.length,
    melody,
    chords,
    bass,
    perc,
  };
}

// --- Song 2: Lambada / Chorando Se Foi (Kaoma — imported directly from assets/Lambada.mid) ---
function buildLambada() {
  return unpackGeneratedSong(GENERATED_SONGS.lambada);
}

// --- Song 3: Mas Que Nada (Jorge Ben Jor — imported directly from assets/Mais que nada.mid) ---
function buildMasQueNada() {
  return unpackGeneratedSong(GENERATED_SONGS['mas-que-nada']);
}

// --- Song 4: Magalenha (Carlinhos Brown / Sérgio Mendes, D Mixolydian, 2/4 @ 106 BPM) ---
// Transcribed directly from the 1992 vocal/harmony score (8 sixteenth-note steps per 2/4 bar).

const MAGALENHA_A_BARS = [
  ['D5:4', 'A4:2', 'B4:2'],           // 1: Vem Ma-ga-
  ['C5:2', 'C5:2', 'B4:2', 'A4:2'],   // 2: -le-nha ro-jão,
  ['R:4', 'A4:2', 'B4:2'],            // 3: traz a
  ['C5:2', 'C5:2', 'B4:4'],           // 4: le-nha pro
  ['A4:2', 'G4:2', 'A4:2', 'B4:2'],   // 5: fo-gão; vem fa-
  ['C5:2', 'C5:2', 'B4:2', 'B4:2'],   // 6: -zer ar-ma-cã-
  ['A4:8'],                           // 7: -o (tied)
  ['-:4', 'R:4'],                     // 8: -o.
  ['D5:4', 'A4:2', 'B4:2'],           // 9: Ho-je é um
  ['C5:2', 'C5:2', 'C5:2', 'B4:2'],   // 10: di-a de sol;
  ['R:4', 'A4:2', 'B4:2'],            // 11: al-e-
  ['C5:2', 'C5:2', 'B4:4'],           // 12: -grí-a de
  ['A4:2', 'G4:2', 'A4:2', 'B4:2'],   // 13: co-ió é cur-
  ['C5:2', 'C5:2', 'B4:2', 'B4:2'],   // 14: -tir o ver-
  ['A4:8'],                           // 15: -ão.
  ['R:8'],                            // 16: (break)
];

const MAGALENHA_HOOK_BARS = [
  ['D5:4', 'A4:4'],                   // Te, Te
  ['C5:2', 'C5:2', 'B4:2', 'C5:2'],   // Te Te__ Te
  ['R:8'],                            // (batucada)
  ['R:8'],                            // (batucada)
];

const MAGALENHA_HOOK_TO_B_BARS = [
  ['D5:4', 'A4:4'],                   // Te, Te
  ['C5:2', 'C5:2', 'B4:2', 'C5:2'],   // Te Te__ Te
  ['R:8'],                            // (batucada)
  ['R:5', 'C5:1', 'B4:1', 'A4:1'],    // (batucada) + Ca-lan-gu-
];

const MAGALENHA_B_BODY = [
  ['C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'B4:1', 'A4:1'], // lan-go do ca-lan-go da pre-
  ['C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'B4:1', 'A4:1'], // ti-nha, 'To can-tan-do es-sa mu-
  ['C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'B4:1', 'A4:1'], // di-nha pra se-nho-ra se lem-
  ['C5:2', 'R:3', 'C5:1', 'B4:1', 'A4:1'],                          // bra. Da-que-le
  ['C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'B4:1', 'A4:1'], // tem-po que vi-vi-a la na
  ['C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'B4:1', 'A4:1'], // ro-ça com'ma fi-lha Na ba-
  ['C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'C5:1', 'B4:1', 'A4:1'], // rri-ga é ou-tra fi-lha pra cri-
];

const MAGALENHA_MELODY_BARS = [
  ...MAGALENHA_A_BARS,
  ...MAGALENHA_HOOK_BARS,
  ...MAGALENHA_HOOK_TO_B_BARS,
  ...MAGALENHA_B_BODY,
  ['A4:3', 'R:2', 'C5:1', 'B4:1', 'A4:1'], // 1st ending: ar, Ca-lan-gu-
  ...MAGALENHA_B_BODY,
  ['A4:2', 'R:6'],                         // 2nd ending: ar.
  ...MAGALENHA_HOOK_BARS,
  ...MAGALENHA_HOOK_BARS,
];

const MAGALENHA_CHORD_SPEC = [
  // A (16 bars): [chord, isBatucadaBreak]
  ['D', false],  ['C', false],  ['Am', false], ['C', false],
  ['G', false],  ['C', false],  ['Am', false], ['Am', false],
  ['D', false],  ['C', false],  ['Am', false], ['C', false],
  ['G', false],  ['C', false],  ['Am', false], ['Am', true],
  // Hook 1 (2x4 bars)
  ['D', false],  ['C', false],  ['D', true],   ['Am', true],
  ['D', false],  ['C', false],  ['D', true],   ['Am', true],
  // B pass 1 (8 bars)
  ['C', false],  ['C', false],  ['C', false],  ['Am', false],
  ['C', false],  ['C', false],  ['C', false],  ['Am', false],
  // B pass 2 (8 bars)
  ['C', false],  ['C', false],  ['C', false],  ['Am', false],
  ['C', false],  ['C', false],  ['C', false],  ['Am', true],
  // Hook 2 (2x4 bars)
  ['D', false],  ['C', false],  ['D', true],   ['Am', true],
  ['D', false],  ['C', false],  ['D', true],   ['Am', true],
];

function compileMagalenhaAccompaniment(chordSpec) {
  const bass = [];
  const chords = [];
  const perc = [];

  for (let b = 0; b < chordSpec.length; b++) {
    const [chordName, isBreak] = chordSpec[b];
    const { root, fifth, notes } = CHORD_VOICINGS[chordName];
    const even = b % 2 === 0;

    // Driving Bahian Samba-Reggae / Baião bass (8 sixteenth-note steps per 2/4 bar)
    bass.push(
      { note: root, len: 3 }, null, null,
      { note: fifth, len: 1 },
      { note: root, len: 2 }, null,
      { note: fifth, len: 2 }, null
    );

    // Syncopated chord comping (muted on pure batucada breaks so the drums punch through!)
    const hitSteps = isBreak ? [] : [0, 3, 6];
    const barPerc = isBreak
      ? (even
        ? ['b', 's', 'r', 'b', 'br', 's', 'r', 'r']
        : ['b', 'r', 's', 'b', 'br', 'r', 'b', 'rs'])
      : (even
        ? ['bs', 's', 'rs', 'bs', 'bs', 'rs', 'rs', 's']
        : ['bs', 's', 'rs', 's', 'bs', 'rs', 'bs', 'rs']);

    for (let s = 0; s < 8; s++) {
      chords.push(hitSteps.includes(s) ? { notes, len: 2 } : null);
      perc.push(barPerc[s]);
    }
  }

  return { bass, chords, perc };
}

function buildMagalenha() {
  const melody = compileMelody(MAGALENHA_MELODY_BARS);
  const { bass, chords, perc } = compileMagalenhaAccompaniment(MAGALENHA_CHORD_SPEC);
  return {
    id: 'magalenha',
    title: 'MAGALENHA',
    baseBpm: 106,
    stepsPerBeat: 4,
    loopsBeforeRotate: 1,
    length: melody.length,
    melody,
    chords,
    bass,
    perc,
  };
}

// --- Song 5: Samba de Janeiro (Bellini — imported directly from assets/Samba De Janeiro.mid) ---
function buildSambaDeJaneiro() {
  return unpackGeneratedSong(GENERATED_SONGS['samba-de-janeiro']);
}

// --- Song 6: Xibom Bombom (As Meninas — imported directly from assets/xibom bombom.mid) ---
function buildXibomBombom() {
  return unpackGeneratedSong(GENERATED_SONGS['xibom-bombom']);
}

// --- Song 7: Tic Tic Tac (Carrapicho — imported directly from assets/Tic tic tac.mid) ---
function buildTicTicTac() {
  return unpackGeneratedSong(GENERATED_SONGS['tic-tic-tac']);
}

// --- Song 8: Te Terere Te (Balada, Gusttavo Lima — imported directly from assets/gusttavo_lima-balada.mid) ---
function buildTeTerereTe() {
  return unpackGeneratedSong(GENERATED_SONGS['te-terere-te']);
}

// Musical tonic cadence ("button" note + chord + bass root) played on the final downbeat
// right before rotating to the next track so no song ends abruptly on a turnaround.
const SONG_ENDINGS = {
  'garota-de-ipanema': { note: 'F4', chord: ['A3', 'C4', 'E4', 'G4'], bass: 'F2' },
  'lambada':           { note: 'D4', chord: ['F3', 'A3', 'D4'],       bass: 'D2' },
  'mas-que-nada':      { note: 'G4', chord: ['Bb3', 'D4', 'F4'],      bass: 'G2' },
  'magalenha':         { note: 'D5', chord: ['D3', 'Fs3', 'A3'],      bass: 'D2' },
  'samba-de-janeiro':  { note: 'A4', chord: ['E3', 'A3', 'C4'],       bass: 'A2' },
  'xibom-bombom':      { note: 'A4', chord: ['Cs4', 'E4', 'A4'],      bass: 'A2' },
  'tic-tic-tac':       { note: 'A4', chord: ['C4', 'E4', 'A4'],       bass: 'A2' },
  'te-terere-te':      { note: 'B3', chord: ['B3', 'D4', 'Fs4'],      bass: 'B2' },
};

export const SONGS = [
  buildGarotaDeIpanema(),
  buildLambada(),
  buildMasQueNada(),
  buildMagalenha(),
  buildSambaDeJaneiro(),
  buildXibomBombom(),
  buildTicTicTac(),
  buildTeTerereTe(),
].map((song) => ({
  ...song,
  ending: SONG_ENDINGS[song.id] || null,
}));
