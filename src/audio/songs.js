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

// Full chromatic frequency table (C2..C6) with sharp & flat aliases
export const NOTE_FREQ = (() => {
  const names = [
    ['C'], ['Cs', 'Db'], ['D'], ['Ds', 'Eb'], ['E'], ['F'],
    ['Fs', 'Gb'], ['G'], ['Gs', 'Ab'], ['A'], ['As', 'Bb'], ['B'],
  ];
  const table = {};
  for (let oct = 2; oct <= 6; oct++) {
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
 * Expands an array of 8th-note bars (each bar summing to 8 steps) of tokens like
 * 'G5:3' or 'R:2' (rest) into a flat step array of { note, len } | null.
 */
function compileMelody(bars) {
  const out = [];
  for (let b = 0; b < bars.length; b++) {
    let used = 0;
    for (const tok of bars[b]) {
      const [note, lenStr] = tok.split(':');
      const len = Number(lenStr || 1);
      out.push(note === 'R' ? null : { note, len });
      for (let k = 1; k < len; k++) out.push(null);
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
    loopsBeforeRotate: 2,
    length: melody.length,
    melody,
    chords,
    bass,
    perc,
  };
}

export const SONGS = [
  buildGarotaDeIpanema(),
];
