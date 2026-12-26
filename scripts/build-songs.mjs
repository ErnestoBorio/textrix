#!/usr/bin/env node
/**
 * Zero-dependency Standard MIDI -> retro 4-channel chiptune compiler.
 *
 * Parses MIDI files listed in MIDI_SONGS from assets/ and emits compact
 * quantized step data into src/data/generated-songs.js so dist/textrix.html
 * stays self-contained with zero runtime dependencies.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');
const OUT_FILE = path.join(ROOT, 'src', 'data', 'generated-songs.js');

const NOTE_NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];

function midiToNote(midi) {
  const clamped = Math.max(24, Math.min(95, Math.round(midi))); // C1..B6
  const oct = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES[clamped % 12]}${oct}`;
}

/**
 * Declarative list of MIDI tracks to compile into chiptune songs.
 * Add new assets/*.mid files here to include them automatically!
 */
const MIDI_SONGS = [
  {
    id: 'lambada',
    title: 'LAMBADA',
    file: 'Lambada.mid',
    stepsPerBeat: 4,
    loopsBeforeRotate: 2,
    // Complete iconic A-A-B-B accordion theme (beats 20..76 = 56 beats = 28.5s @ 118 BPM)
    segments: [[20, 76]],
    melodyChannels: [1],
    melodyTranspose: -12, // Bring accordion G4..A5 down into warm chiptune G3..A4
    includeMelodyHarmonyInChords: false,
    chordChannels: [3],
    chordTranspose: 0,
    bassChannels: [6],
    bassTranspose: 12, // Lift F1..A2 into warm triangle F2..A3
    percChannels: [9],
  },
  {
    id: 'mas-que-nada',
    title: 'MAS QUE NADA',
    file: 'Mais que nada.mid',
    stepsPerBeat: 4,
    loopsBeforeRotate: 1,
    // Full iconic Chorus ("O-ariá raiô") + Verse ("Mas que nada") + Bridge ("Pois o samba...") = 80 beats (54.5s @ 88 BPM)
    segments: [[0, 80]],
    // Seamless octave-4 lead: ch 6 Trumpet (0..30.25 at 0, 30.25..47 at -12) + ch 1 Brass top voice (47..80 at -12)
    melodyRanges: [
      { startBeat: 0, endBeat: 30.25, channels: [6], transpose: 0 },
      { startBeat: 30.25, endBeat: 46.75, channels: [6], transpose: -12 },
      { startBeat: 46.75, endBeat: 80, channels: [1], transpose: -12 },
    ],
    includeMelodyHarmonyInChords: false,
    chordChannels: [3],
    chordMinMidi: 55, // Keep right-hand Samba piano voicings (G3+), let ch 2 own the bass
    chordMaxMidi: 76,
    chordTranspose: 0,
    bassChannels: [2],
    bassTranspose: 0, // Already warm C2..D3
    percChannels: [9],
    percLayered: true, // Layer Surdo + Tamborim/Caixa + Ganzá shaker from the 7 percussion tracks
    percSurdoTracks: [7], // Primary Surdo pulse (Track 7)
    percMinSnareVel: 115, // Accent caixa hits only (filter out quiet brush ghost notes on every 16th)
  },
  {
    id: 'samba-de-janeiro',
    title: 'SAMBA DE JANEIRO',
    file: 'Samba De Janeiro.mid',
    stepsPerBeat: 4,
    loopsBeforeRotate: 3,
    // Full iconic carnival brass anthem (beats 28..64 = 36 beats = 16.6s/loop @ 130 BPM)
    segments: [[28, 64]],
    melodyChannels: [0],
    melodyTranspose: 0, // Already warm A3..C5
    includeMelodyHarmonyInChords: false,
    chordChannels: [2],
    chordMinDur: 0.12, // Keep ringing off-beat guitar chords, skip muted downbeat scratches
    chordMinMidi: 52,
    chordMaxMidi: 76,
    chordTranspose: 0,
    bassChannels: [4],
    bassTranspose: 0, // Authentic A1..E3 octave disco-samba bass
    percChannels: [9],
    // MIDI has no drum track -> layer classic 4-on-the-floor Carnival Samba beat (8 steps = 2 beats)
    percFallbackPattern: 'BsRsBsRs',
  },
  {
    id: 'xibom-bombom',
    title: 'XIBOM BOMBOM',
    file: 'xibom bombom.mid',
    stepsPerBeat: 4,
    loopsBeforeRotate: 1,
    // Full "Bom Xibom" hook + "Analisando..." verse + "O de cima sobe..." chorus (beats 36..148 = 46s @ 146 BPM)
    segments: [[36, 148]],
    melodyChannels: [3],
    melodyTranspose: 0, // Already warm A3..A4
    includeMelodyHarmonyInChords: false,
    chordChannels: [2],
    chordMinMidi: 55,
    chordMaxMidi: 76,
    chordTranspose: 0,
    bassChannels: [1],
    bassTranspose: 12, // Lift E1..A2 into warm triangle E2..A3
    percChannels: [9],
    percLayered: true,
  },
  {
    id: 'tic-tic-tac',
    title: 'TIC TIC TAC',
    file: 'Tic tic tac.mid',
    stepsPerBeat: 4,
    loopsBeforeRotate: 1,
    // Intro steel-drum hook (20..32.8) + 2x full vocal chorus & verses (32.8..104) = 84 beats (50.4s @ 100 BPM)
    segments: [[20, 104]],
    melodyRanges: [
      { startBeat: 20, endBeat: 32.8, channels: [0], transpose: -12 },
      { startBeat: 32.8, endBeat: 104, channels: [3], transpose: -12 },
    ],
    includeMelodyHarmonyInChords: false,
    chordChannels: [4],
    chordMinMidi: 52,
    chordMaxMidi: 74,
    chordTranspose: 0,
    bassChannels: [1],
    bassTranspose: 12, // Lift E1..E2 into warm triangle E2..E3
    percChannels: [9],
    percLayered: true,
  },
  {
    id: 'te-terere-te',
    title: 'TE TERERE TE',
    file: 'gusttavo_lima-balada.mid',
    stepsPerBeat: 4,
    loopsBeforeRotate: 1,
    // "Tchê tcherere tchê tchê" hook (84..116) + verse (116..148) + "Gata, me liga..." chorus (148..180),
    // which leads straight back into the hook = 96 beats (45s @ 128 BPM)
    segments: [[84, 180]],
    melodyRanges: [
      { startBeat: 84, endBeat: 148, channels: [3], transpose: -12 },
      // Chorus vocal is sung slightly behind the beat -> pull it back so it snaps to the right 16ths
      { startBeat: 148, endBeat: 180, channels: [3], transpose: -12, nudgeBeats: -0.0375 },
    ],
    includeMelodyHarmonyInChords: false,
    chordChannels: [2], // Strummed guitar (A3..G4)
    chordTranspose: 0,
    bassChannels: [1],
    bassTranspose: 12, // Lift F#1..A2 into warm triangle F#2..A3
    percChannels: [9],
    percLayered: true,
    percMinSnareVel: 100, // Keep the accented snare groove, skip the quiet ghost notes in between
  },
];

function parseMidi(buffer) {
  let pos = 0;
  const readU32 = () => {
    const v = buffer.readUInt32BE(pos);
    pos += 4;
    return v;
  };
  const readU16 = () => {
    const v = buffer.readUInt16BE(pos);
    pos += 2;
    return v;
  };
  const readVLQ = () => {
    let val = 0;
    let b = 0;
    do {
      b = buffer[pos++];
      val = (val << 7) | (b & 0x7f);
    } while (b & 0x80);
    return val;
  };

  if (buffer.toString('ascii', 0, 4) !== 'MThd') {
    throw new Error('Invalid MIDI header (expected MThd)');
  }
  pos = 4;
  const hdrLen = readU32();
  readU16(); // format
  const trackCount = readU16();
  const ticksPerBeat = readU16();
  pos = 8 + hdrLen;

  let bpm = 120;
  const tempoChanges = [];
  const notes = [];

  for (let t = 0; t < trackCount; t++) {
    if (buffer.toString('ascii', pos, pos + 4) !== 'MTrk') {
      throw new Error(`Invalid MIDI track chunk at offset ${pos}`);
    }
    pos += 4;
    const trackLen = readU32();
    const trackEnd = pos + trackLen;

    let tick = 0;
    let runningStatus = 0;
    const active = new Map(); // `${ch}:${midi}` -> Array<{ start, vel }>

    while (pos < trackEnd) {
      tick += readVLQ();
      let status = buffer[pos];
      if (status & 0x80) {
        runningStatus = status;
        pos++;
      } else {
        status = runningStatus;
      }

      if (status === 0xff) {
        const metaType = buffer[pos++];
        const len = readVLQ();
        if (metaType === 0x51 && len === 3) {
          const usPerBeat = (buffer[pos] << 16) | (buffer[pos + 1] << 8) | buffer[pos + 2];
          if (usPerBeat > 0) {
            tempoChanges.push({ beat: tick / ticksPerBeat, bpm: 60_000_000 / usPerBeat });
          }
        }
        pos += len;
      } else if (status === 0xf0 || status === 0xf7) {
        const len = readVLQ();
        pos += len;
      } else {
        const type = status & 0xf0;
        const ch = status & 0x0f;
        if (type === 0xc0 || type === 0xd0) {
          pos += 1;
        } else {
          const d1 = buffer[pos++];
          const d2 = buffer[pos++];
          const key = `${ch}:${d1}`;
          if (type === 0x90 && d2 > 0) {
            let q = active.get(key);
            if (!q) {
              q = [];
              active.set(key, q);
            }
            q.push({ start: tick, vel: d2 });
          } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
            const q = active.get(key);
            if (q && q.length > 0) {
              const ev = q.shift();
              notes.push({
                track: t,
                ch,
                midi: d1,
                vel: ev.vel,
                startBeat: ev.start / ticksPerBeat,
                durBeats: Math.max(0, (tick - ev.start) / ticksPerBeat),
              });
            }
          }
        }
      }
    }

    // Close any dangling notes at track end
    for (const [key, q] of active.entries()) {
      const [chStr, midiStr] = key.split(':');
      const ch = Number(chStr);
      const midi = Number(midiStr);
      for (const ev of q) {
        notes.push({
          track: t,
          ch,
          midi,
          vel: ev.vel,
          startBeat: ev.start / ticksPerBeat,
          durBeats: Math.max(0.25, (tick - ev.start) / ticksPerBeat),
        });
      }
    }

    pos = trackEnd;
  }

  tempoChanges.sort((a, b) => a.beat - b.beat);
  if (tempoChanges.length > 0) bpm = tempoChanges[0].bpm;

  return { ticksPerBeat, bpm, tempoChanges, notes };
}

function collectSegmentNotes(allNotes, channels, segments, transpose = 0, minDurBeats = 0.05, opts = {}) {
  const chSet = new Set(channels);
  const out = [];
  let offsetBeats = 0;
  const minMidi = opts.minMidi ?? -Infinity;
  const maxMidi = opts.maxMidi ?? Infinity;

  for (const [segStart, segEnd] of segments) {
    const segLen = segEnd - segStart;
    // Allow tiny human pickup tolerance (-0.10 beats) at start of segment
    for (const n of allNotes) {
      if (!chSet.has(n.ch)) continue;
      if (n.durBeats < minDurBeats) continue;
      if (n.midi < minMidi || n.midi > maxMidi) continue;
      const rel = n.startBeat - segStart;
      if (rel < -0.10 || rel >= segLen - 0.10) continue;
      out.push({
        track: n.track,
        beat: offsetBeats + Math.max(0, rel),
        midi: n.midi + transpose,
        durBeats: Math.min(n.durBeats, segLen - Math.max(0, rel)),
        vel: n.vel,
      });
    }
    offsetBeats += segLen;
  }

  out.sort((a, b) => a.beat - b.beat || b.midi - a.midi);
  return { notes: out, totalBeats: offsetBeats };
}

function collectMelodyRangeNotes(allNotes, ranges, baseOffset = 0, minDurBeats = 0.05) {
  const out = [];
  for (const range of ranges) {
    const chSet = new Set(range.channels);
    const transpose = range.transpose || 0;
    for (const n of allNotes) {
      if (!chSet.has(n.ch)) continue;
      if (n.durBeats < minDurBeats) continue;
      if (n.startBeat < range.startBeat - 0.05 || n.startBeat >= range.endBeat - 0.05) continue;
      out.push({
        track: n.track,
        beat: Math.max(0, n.startBeat - baseOffset + (range.nudgeBeats || 0)),
        midi: n.midi + transpose,
        durBeats: Math.min(n.durBeats, range.endBeat - Math.max(range.startBeat, n.startBeat)),
        vel: n.vel,
      });
    }
  }
  out.sort((a, b) => a.beat - b.beat || b.midi - a.midi);
  return out;
}

function clusterSimultaneous(notes, windowBeats = 0.08) {
  const clusters = [];
  for (const n of notes) {
    const last = clusters[clusters.length - 1];
    if (last && n.beat - last.beat <= windowBeats) {
      last.notes.push(n);
    } else {
      clusters.push({ beat: n.beat, notes: [n] });
    }
  }
  return clusters;
}

// Compact single-char encoding for layered percussion combinations:
// '.' = rest, 's' = shaker, 'r' = rim/tamborim, 'b' = surdo/kick,
// 'R' = r+s, 'B' = b+s, 'X' = b+r, 'A' = b+r+s
const PERC_MASK_TO_CHAR = ['.', 's', 'r', 'R', 'b', 'B', 'X', 'A'];

function classifyPercNote(n, spec) {
  const midi = n.midi;
  // Kick & Surdo -> warm bass drum 'b'
  if (midi === 35 || midi === 36 || midi === 41 || midi === 43 || midi === 86 || midi === 87) {
    if (spec.percSurdoTracks && !spec.percSurdoTracks.includes(n.track)) {
      return null;
    }
    return 'b';
  }
  // Rimshot / tamborim / toms -> woody 'r'
  if (midi === 37 || midi === 45 || midi === 47 || midi === 48 || midi === 50) {
    return 'r';
  }
  // Acoustic (38) & electric (40) snare: optionally gate by velocity so quiet brushed ghost notes don't drown the clave
  if (midi === 38 || midi === 40) {
    if (spec.percMinSnareVel && n.vel < spec.percMinSnareVel) return null;
    return 'r';
  }
  // Hi-hats, hand clap, shaker, cabasa, maracas -> crisp shaker 's'
  if (midi === 39 || midi === 42 || midi === 44 || midi === 46 || midi === 69 || midi === 70) {
    return 's';
  }
  return null;
}

function compileMidiSong(spec) {
  const filePath = path.join(ASSETS_DIR, spec.file);
  const midi = parseMidi(fs.readFileSync(filePath));
  const spb = spec.stepsPerBeat || 4;
  const segments = spec.segments;
  const totalBeats = segments.reduce((acc, [a, b]) => acc + (b - a), 0);
  const totalSteps = Math.round(totalBeats * spb);

  // 1. Lead melody (monophonic top voice, collision-safe for rapid trills)
  const rawMelody = spec.melodyRanges
    ? collectMelodyRangeNotes(midi.notes, spec.melodyRanges, segments[0][0], 0.06)
    : collectSegmentNotes(
        midi.notes,
        spec.melodyChannels,
        segments,
        spec.melodyTranspose || 0,
        0.06
      ).notes;
  const melodyClusters = clusterSimultaneous(rawMelody, 0.08);
  const melodyEvents = []; // [step, noteName, len]
  const melodyPitchAtStep = new Map();
  const extraChordNotes = [];

  let prevStep = -1;
  for (const cl of melodyClusters) {
    // Prefer sustained main note over short grace notes; break ties by highest pitch
    cl.notes.sort((a, b) => {
      const aGrace = a.durBeats < 0.3 && b.durBeats >= a.durBeats * 1.5;
      const bGrace = b.durBeats < 0.3 && a.durBeats >= b.durBeats * 1.5;
      if (aGrace !== bGrace) return aGrace ? 1 : -1;
      return b.midi - a.midi;
    });
    const top = cl.notes[0];
    let step = Math.round(cl.beat * spb);
    if (step <= prevStep && prevStep + 1 < totalSteps) {
      step = prevStep + 1;
    }
    if (step >= totalSteps) continue;
    prevStep = step;

    const len = Math.max(1, Math.min(16, Math.round(top.durBeats * spb)));
    melodyEvents.push([step, midiToNote(top.midi), len]);
    melodyPitchAtStep.set(step, top.midi);

    // Optional lower harmony voice from parallel thirds/sixths
    if (spec.includeMelodyHarmonyInChords && cl.notes.length > 1) {
      for (let i = 1; i < cl.notes.length; i++) {
        const h = cl.notes[i];
        if (h.midi !== top.midi) {
          extraChordNotes.push({ beat: step / spb, midi: h.midi, durBeats: h.durBeats, vel: h.vel });
        }
      }
    }
  }

  // Trim melody lengths so consecutive notes never overlap awkwardly
  for (let i = 0; i < melodyEvents.length - 1; i++) {
    const gap = melodyEvents[i + 1][0] - melodyEvents[i][0];
    if (gap > 0 && melodyEvents[i][2] > gap) {
      melodyEvents[i][2] = gap;
    }
  }

  // 2. Chords / harmony comping (up to 3 simultaneous triangle voices)
  const { notes: rawChords } = collectSegmentNotes(
    midi.notes,
    spec.chordChannels || [],
    segments,
    spec.chordTranspose || 0,
    spec.chordMinDur ?? 0.06,
    { minMidi: spec.chordMinMidi, maxMidi: spec.chordMaxMidi }
  );
  const chordMap = new Map(); // step -> { midis: Set, maxDur: number }
  for (const n of [...rawChords, ...extraChordNotes]) {
    const step = Math.round(n.beat * spb);
    if (step < 0 || step >= totalSteps) continue;
    let entry = chordMap.get(step);
    if (!entry) {
      entry = { midis: new Set(), maxDur: 0 };
      chordMap.set(step, entry);
    }
    entry.midis.add(n.midi);
    entry.maxDur = Math.max(entry.maxDur, n.durBeats);
  }

  const chordEvents = []; // [step, noteNames[], len]
  for (const step of [...chordMap.keys()].sort((a, b) => a - b)) {
    const { midis, maxDur } = chordMap.get(step);
    let pitches = [...midis].sort((a, b) => a - b);
    const melMidi = melodyPitchAtStep.get(step);
    if (melMidi !== undefined && pitches.length > 1) {
      pitches = pitches.filter((p) => p !== melMidi);
    }
    pitches = pitches.slice(0, 3);
    if (pitches.length === 0) continue;
    const len = Math.max(1, Math.min(8, Math.round(maxDur * spb)));
    chordEvents.push([step, pitches.map(midiToNote), len]);
  }

  // 3. Bass (monophonic triangle channel)
  const { notes: rawBass } = collectSegmentNotes(
    midi.notes,
    spec.bassChannels || [],
    segments,
    spec.bassTranspose || 0,
    0.08
  );
  const bassClusters = clusterSimultaneous(rawBass, 0.08);
  const bassEvents = []; // [step, noteName, len]
  let prevBassStep = -1;
  for (const cl of bassClusters) {
    cl.notes.sort((a, b) => a.midi - b.midi); // lowest bass note
    const low = cl.notes[0];
    let step = Math.round(cl.beat * spb);
    if (step <= prevBassStep) continue;
    if (step >= totalSteps) continue;
    prevBassStep = step;
    const len = Math.max(1, Math.min(12, Math.round(low.durBeats * spb)));
    bassEvents.push([step, midiToNote(low.midi), len]);
  }
  for (let i = 0; i < bassEvents.length - 1; i++) {
    const gap = bassEvents[i + 1][0] - bassEvents[i][0];
    if (gap > 0 && bassEvents[i][2] > gap) {
      bassEvents[i][2] = gap;
    }
  }

  // 4. Percussion (either single-voice priority or layered Surdo + Tamborim + Ganzá bitmask)
  const { notes: rawPerc } = collectSegmentNotes(
    midi.notes,
    spec.percChannels || [9],
    segments,
    0,
    0
  );
  let percStr;
  if (rawPerc.length === 0 && spec.percFallbackPattern) {
    const pat = spec.percFallbackPattern;
    percStr = Array.from({ length: totalSteps }, (_, i) => pat[i % pat.length]).join('');
  } else if (spec.percLayered) {
    const masks = new Uint8Array(totalSteps);
    for (const n of rawPerc) {
      const step = Math.round(n.beat * spb);
      if (step < 0 || step >= totalSteps) continue;
      const kind = classifyPercNote(n, spec);
      if (kind === 's') masks[step] |= 1;
      else if (kind === 'r') masks[step] |= 2;
      else if (kind === 'b') masks[step] |= 4;
    }
    percStr = Array.from(masks, (m) => PERC_MASK_TO_CHAR[m]).join('');
  } else {
    const percArr = new Array(totalSteps).fill('.');
    const prio = { '.': 0, s: 1, r: 2, b: 3 };
    for (const n of rawPerc) {
      const step = Math.round(n.beat * spb);
      if (step < 0 || step >= totalSteps) continue;
      const kind = classifyPercNote(n, spec);
      if (kind && prio[kind] > prio[percArr[step]]) {
        percArr[step] = kind;
      }
    }
    percStr = percArr.join('');
  }

  // Pick tempo active at the start of the first segment (skips 0.01-beat dummy init tempos)
  const firstBeat = segments[0][0];
  let songBpm = midi.bpm;
  for (const tc of midi.tempoChanges || []) {
    if (tc.beat <= firstBeat + 0.1) songBpm = tc.bpm;
  }

  return {
    id: spec.id,
    title: spec.title,
    baseBpm: Math.round(songBpm * 10) / 10,
    stepsPerBeat: spb,
    loopsBeforeRotate: spec.loopsBeforeRotate || 2,
    length: totalSteps,
    melody: melodyEvents,
    chords: chordEvents,
    bass: bassEvents,
    perc: percStr,
  };
}

export function buildSongs() {
  const compiled = {};
  for (const spec of MIDI_SONGS) {
    compiled[spec.id] = compileMidiSong(spec);
  }

  const lines = [
    '// Auto-generated from assets/*.mid by scripts/build-songs.mjs — do not edit manually.',
    `export const GENERATED_SONGS = ${JSON.stringify(compiled)};`,
    '',
  ];
  const out = lines.join('\n');
  const existing = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : null;
  if (existing !== out) {
    fs.writeFileSync(OUT_FILE, out, 'utf8');
  }
  const summary = Object.values(compiled)
    .map((s) => `${s.id} (${s.length} steps @ ${s.baseBpm} BPM, ${s.melody.length} lead notes)`)
    .join(', ');
  console.log(`Built ${path.relative(ROOT, OUT_FILE)} (${summary})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildSongs();
}
