/**
 * Pure Web Audio API retro chiptune synthesizer & rotating Brazilian soundtrack sequencer.
 * Zero external audio assets; unlocks cleanly on first user gesture.
 */

import { NOTE_FREQ, SONGS } from './songs.js';

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.musicPlaying = false;
    this.songIndex = 0;
    this.songLoops = 0;
    this.lockCurrentSong = false;
    this.stepIndex = 0;
    this.stepTimer = null;
    this.tempoBpm = 132;
    this.speedScale = 1.0;
  }

  getCurrentSong() {
    return SONGS[this.songIndex % SONGS.length];
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.24;
      this.masterGain.connect(this.ctx.destination);

      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 2300;
      this.musicFilter.Q.value = 0.7;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 1 : 0;
      this.musicGain.connect(this.musicFilter);
      this.musicFilter.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setValueAtTime(this.musicEnabled ? 1 : 0, this.ctx.currentTime);
    }
    if (!this.musicEnabled) this.stopMusic();
  }

  setTempo(bpm) {
    this.tempoBpm = Math.max(120, Math.min(176, bpm));
    // Gentle speed scaling relative to baseline 132 BPM so Bossa/Samba grooves stay musical
    this.speedScale = Math.max(0.95, Math.min(1.25, this.tempoBpm / 132));
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = enabled;
  }

  startMusic({ songId = null, lockSong = false, restart = false } = {}) {
    this.unlock();
    if (!this.musicEnabled || !this.ctx) return;
    this.lockCurrentSong = Boolean(lockSong);
    if (songId) {
      const idx = SONGS.findIndex((s) => s.id === songId);
      if (idx >= 0 && (idx !== this.songIndex || restart)) {
        this.songIndex = idx;
        this.songLoops = 0;
        this.stepIndex = 0;
      }
    } else if (restart) {
      this.songLoops = 0;
      this.stepIndex = 0;
    }
    if (this.musicPlaying) return;
    this.musicPlaying = true;
    this._scheduleStep();
  }

  playMenuMusic() {
    this.setTempo(132);
    this.startMusic({ songId: 'garota-de-ipanema', lockSong: true, restart: !this.musicPlaying || this.getCurrentSong().id !== 'garota-de-ipanema' });
  }

  playGameMusic() {
    const others = SONGS.filter((s) => s.id !== 'garota-de-ipanema');
    const pool = others.length > 0 ? others : SONGS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.startMusic({ songId: pick.id, lockSong: false, restart: true });
  }

  nextSong() {
    if (SONGS.length <= 1) return;
    this.songIndex = (this.songIndex + 1) % SONGS.length;
    this.songLoops = 0;
    this.stepIndex = 0;
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.stepTimer !== null) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
  }

  _playPerc(kind) {
    if (!this.ctx || !this.musicGain || !kind) return;
    if (kind.includes('b')) {
      // Warm chiptune surdo / tambor bass drum punch
      this._tone(118, 'triangle', 0.08, 0.24, 0, 46, false, this.musicGain);
      this._filteredNoise(0.014, 0.03, 'lowpass', 700, 0.8, this.musicGain);
    }
    if (kind.includes('r')) {
      // Dry woody Bossa/Samba rim-click / tamborim (bandpass noise burst — zero high-pitched chirp)
      this._filteredNoise(0.018, 0.055, 'bandpass', 1450, 2.5, this.musicGain);
    }
    if (kind.includes('s')) {
      // Soft cabasa / ganzá shaker tick
      this._filteredNoise(0.016, 0.016, 'highpass', 3600, 0.7, this.musicGain);
    }
  }

  _filteredNoise(duration, volume, filterType, freq, q, dest) {
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const sampleCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now);
  }

  _scheduleStep() {
    if (!this.musicPlaying || !this.musicEnabled || !this.ctx) return;
    const song = this.getCurrentSong();
    const effectiveBpm = song.baseBpm * this.speedScale;
    const stepSec = 60 / effectiveBpm / (song.stepsPerBeat || 2);
    const stepMs = stepSec * 1000;

    if (this.ctx.state === 'running' && this.musicEnabled) {
      const idx = this.stepIndex % song.length;
      const m = song.melody[idx];
      const ch = song.chords[idx];
      const b = song.bass[idx];
      const p = song.perc ? song.perc[idx] : null;

      // 1. Lead melody (warm mid-register NES/C64 square wave with note-length sustain)
      if (m && NOTE_FREQ[m.note]) {
        const dur = Math.max(0.055, m.len * stepSec * 0.9);
        this._tone(NOTE_FREQ[m.note], 'square', dur, 0.14, 0, null, m.len >= 2, this.musicGain);
      }

      // 2. Syncopated Bossa/Samba chord comping (soft warm triangle triad)
      if (ch && ch.notes) {
        const dur = Math.max(0.05, ch.len * stepSec * 0.65);
        for (let i = 0; i < ch.notes.length; i++) {
          const freq = NOTE_FREQ[ch.notes[i]];
          if (freq) {
            this._tone(freq, 'triangle', dur, 0.065, i * 0.007, null, false, this.musicGain);
          }
        }
      }

      // 3. Warm Bossa bass (triangle channel)
      if (b && NOTE_FREQ[b.note]) {
        const dur = Math.max(0.09, b.len * stepSec * 0.85);
        this._tone(NOTE_FREQ[b.note], 'triangle', dur, 0.24, 0, null, b.len >= 2, this.musicGain);
      }

      // 4. Subtle chiptune shaker & rimshot clave
      if (p) {
        this._playPerc(p);
      }
    }

    this.stepIndex++;
    if (this.stepIndex >= song.length) {
      this.stepIndex = 0;
      this.songLoops++;
      if (!this.lockCurrentSong && SONGS.length > 1 && this.songLoops >= (song.loopsBeforeRotate || 2)) {
        this.songIndex = (this.songIndex + 1) % SONGS.length;
        this.songLoops = 0;
      }
    }

    this.stepTimer = setTimeout(() => this._scheduleStep(), stepMs);
  }

  _tone(freq, type, duration, volume = 0.22, delay = 0, slideTo = null, sustain = false, dest = null) {
    if (!this.ctx || !this.masterGain) return;
    const targetNode = dest || this.masterGain;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.006);
    if (sustain && duration > 0.025) {
      gain.gain.setValueAtTime(volume, now + duration - 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    } else {
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    }

    osc.connect(gain);
    gain.connect(targetNode);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise(duration, volume = 0.2, delay = 0, dest = null) {
    if (!this.ctx || !this.masterGain) return;
    const targetNode = dest || this.masterGain;
    const now = this.ctx.currentTime + delay;
    const sampleCount = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(gain);
    gain.connect(targetNode);
    src.start(now);
  }

  playSfx(name, extra = {}) {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') {
      this.ctx.resume().then(() => {
        if (this.ctx && this.ctx.state === 'running') {
          this._dispatchSfx(name, extra);
        }
      }).catch(() => {});
      return;
    }
    this._dispatchSfx(name, extra);
  }

  _dispatchSfx(name, extra = {}) {
    switch (name) {
      case 'move':
        this._tone(260, 'square', 0.035, 0.12);
        break;
      case 'rotate':
        this._tone(420, 'square', 0.06, 0.16, 0, 560);
        break;
      case 'kick':
        this._tone(360, 'square', 0.07, 0.18, 0, 680);
        break;
      case 'land':
        // Subtle solid metallic cube touchdown (body thump + soft metallic overtones + crisp tap)
        this._noise(0.014, 0.075);
        this._tone(165, 'triangle', 0.048, 0.17, 0, 92);
        this._tone(1380, 'triangle', 0.042, 0.05, 0, 1290);
        this._tone(2110, 'sine', 0.032, 0.035, 0, 1980);
        break;
      case 'lock':
        this._tone(130, 'triangle', 0.05, 0.12, 0, 82);
        break;
      case 'invalid':
        // Distinct retro double-buzz ("uh-uh" / illegal move) with sustained detuned square waves
        this._tone(210, 'square', 0.075, 0.32, 0, null, true);
        this._tone(224, 'sawtooth', 0.075, 0.24, 0, null, true);
        this._tone(152, 'square', 0.125, 0.36, 0.085, null, true);
        this._tone(162, 'sawtooth', 0.125, 0.28, 0.085, null, true);
        break;
      case 'line': {
        const count = extra.count || 1;
        const notes = count >= 4 ? [523, 659, 784, 1046] : [440, 554, 659];
        notes.forEach((f, i) => this._tone(f, 'square', 0.1, 0.2, i * 0.055));
        break;
      }
      case 'word': {
        const chain = Math.min(5, extra.chain || 1);
        const shift = Math.pow(1.08, chain - 1);
        const notes = [392, 494, 587, 784];
        notes.forEach((f, i) => this._tone(f * shift, 'square', 0.11, 0.22, i * 0.05));
        break;
      }
      case 'blast':
        this._noise(0.22, 0.26);
        this._tone(180, 'sawtooth', 0.2, 0.22, 0, 55);
        break;
      case 'wildcard':
        // Bright golden prize chime when a spawning letter surprises into *
        [659, 784, 988, 1318].forEach((f, i) => {
          this._tone(f, 'triangle', 0.11, 0.24, i * 0.045);
          this._tone(f, 'square', 0.06, 0.08, i * 0.045);
        });
        break;
      case 'curse':
        this._tone(310, 'sawtooth', 0.12, 0.2, 0, 175);
        this._tone(230, 'sawtooth', 0.16, 0.2, 0.09, 110);
        break;
      case 'garbage':
        this._noise(0.12, 0.18);
        this._tone(110, 'square', 0.12, 0.22, 0, 65);
        break;
      case 'petrify':
        // Heavy stony crunch when blocks petrify into stone
        this._noise(0.15, 0.22);
        this._tone(135, 'sawtooth', 0.14, 0.22, 0, 58);
        this._tone(95, 'triangle', 0.16, 0.24, 0.04, 48);
        break;
      case 'danger': {
        // Authentic NES/C64 continuous stepped pulse-channel alarm (seamless HI-LO-HI-LO-HI-LO)
        if (!this.ctx || !this.masterGain) break;
        const now = this.ctx.currentTime;
        const step = 0.11;
        const notes = [988, 659, 988, 659, 988, 659];
        const total = notes.length * step;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        notes.forEach((freq, i) => {
          osc.frequency.setValueAtTime(freq, now + i * step);
        });

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.16, now + 0.008);
        gain.gain.setValueAtTime(0.16, now + total - 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + total);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + total + 0.02);
        break;
      }
      case 'levelup':
        [523, 659, 784, 1046].forEach((f, i) => this._tone(f, 'triangle', 0.12, 0.26, i * 0.07));
        break;
      case 'gameover':
        [392, 349, 311, 261, 196].forEach((f, i) => this._tone(f, 'sawtooth', 0.18, 0.2, i * 0.11));
        break;
      case 'menuMove':
        this._tone(330, 'square', 0.04, 0.14);
        break;
      case 'menuSelect':
        this._tone(523, 'square', 0.07, 0.18, 0);
        this._tone(659, 'square', 0.1, 0.18, 0.06);
        break;
      case 'pause':
        // Classic retro "ti-di" pause chime (high -> low)
        this._tone(784, 'square', 0.06, 0.22, 0, null, true);
        this._tone(587, 'square', 0.085, 0.22, 0.065, null, true);
        break;
      case 'unpause':
        // Mirror retro "ti-di" unpause chime (low -> high)
        this._tone(587, 'square', 0.06, 0.22, 0, null, true);
        this._tone(784, 'square', 0.085, 0.22, 0.065, null, true);
        break;
      default:
        break;
    }
  }
}
