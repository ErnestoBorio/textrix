/**
 * Pure Web Audio API retro chiptune synthesizer & music sequencer.
 * Zero external audio assets; unlocks cleanly on first user gesture.
 */

const NOTE_FREQ = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, Gs4: 415.3, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
};

// Original upbeat 32-step retro puzzle melody + bass loop (A minor / C major)
const MELODY = [
  'E5', null, 'B4', 'C5', 'D5', null, 'C5', 'B4',
  'A4', null, 'A4', 'C5', 'E5', null, 'D5', 'C5',
  'B4', null, null, 'C5', 'D5', null, 'E5', null,
  'C5', null, 'A4', null, 'A4', null, null, null,
  null, 'D5', null, 'F5', 'A5', null, 'G5', 'F5',
  'E5', null, null, 'C5', 'E5', null, 'D5', 'C5',
  'B4', null, 'B4', 'C5', 'D5', null, 'E5', null,
  'C5', null, 'A4', null, 'A4', null, null, null,
];

const BASS = [
  'A3', 'E3', 'A3', 'E3', 'G3', 'D3', 'G3', 'D3',
  'A3', 'E3', 'A3', 'E3', 'C3', 'G3', 'C3', 'G3',
  'E3', 'B3', 'E3', 'B3', 'G3', 'D3', 'G3', 'D3',
  'A3', 'E3', 'A3', 'E3', 'A3', 'E3', 'A3', null,
  'D3', 'A3', 'D3', 'A3', 'F3', 'C3', 'F3', 'C3',
  'C3', 'G3', 'C3', 'G3', 'C3', 'G3', 'E3', 'G3',
  'E3', 'B3', 'E3', 'B3', 'G3', 'D3', 'E3', 'B3',
  'A3', 'E3', 'A3', 'E3', 'A3', 'E3', 'A3', null,
];

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.musicPlaying = false;
    this.stepIndex = 0;
    this.stepTimer = null;
    this.tempoBpm = 132;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.24;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 1 : 0;
      this.musicGain.connect(this.masterGain);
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
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = enabled;
  }

  startMusic() {
    this.unlock();
    if (!this.musicEnabled || !this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    this.stepIndex = 0;
    this._scheduleStep();
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.stepTimer !== null) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
  }

  _scheduleStep() {
    if (!this.musicPlaying || !this.musicEnabled || !this.ctx) return;
    const stepMs = (60 / this.tempoBpm / 2) * 1000; // 8th-note steps

    if (this.ctx.state === 'running' && this.musicEnabled) {
      const mNote = MELODY[this.stepIndex % MELODY.length];
      const bNote = BASS[this.stepIndex % BASS.length];
      if (mNote && NOTE_FREQ[mNote]) {
        this._tone(NOTE_FREQ[mNote], 'square', 0.13, 0.14, 0, null, false, this.musicGain);
      }
      if (bNote && NOTE_FREQ[bNote]) {
        this._tone(NOTE_FREQ[bNote], 'triangle', 0.15, 0.22, 0, null, false, this.musicGain);
      }
    }

    this.stepIndex = (this.stepIndex + 1) % MELODY.length;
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

  _noise(duration, volume = 0.2, delay = 0) {
    if (!this.ctx || !this.masterGain) return;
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
    gain.connect(this.masterGain);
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
      case 'swap':
        this._tone(360, 'square', 0.055, 0.18, 0, 560);
        this._tone(540, 'square', 0.065, 0.18, 0.045, 740);
        break;
      case 'swapStar': {
        // Distinct crystalline star-collect chime when a swap star reaches the meter
        const idx = Math.min(4, extra.index || 0);
        const shift = Math.pow(1.12, idx);
        this._tone(988 * shift, 'triangle', 0.08, 0.24, 0, null, false);
        this._tone(1480 * shift, 'sine', 0.13, 0.22, 0.04, null, false);
        this._tone(1976 * shift, 'triangle', 0.11, 0.14, 0.075, null, false);
        break;
      }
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
