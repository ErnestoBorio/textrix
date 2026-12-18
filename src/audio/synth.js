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
    this.sidDryGain = null;
    this.sidFlangerSend = null;
    this.sidDelaySend = null;
    this.sidDelayNode = null;
    this.sidNoiseBuffer = null;
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.musicPlaying = false;
    this.hasSelectedSong = false;
    this.songIndex = 0;
    this.songLoops = 0;
    this.pendingEndingSong = null;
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

      this._initSidBus();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /**
   * Initializes the C64 MOS 6581/8580 SID effects bus inspired by Era_of_Eidolon.sid:
   * warm resonant 6581 master filter + sweeping analog flanger + tempo-synced echo delay.
   */
  _initSidBus() {
    const ctx = this.ctx;
    this.sidMasterFilter = ctx.createBiquadFilter();
    this.sidMasterFilter.type = 'lowpass';
    this.sidMasterFilter.frequency.value = 3400;
    this.sidMasterFilter.Q.value = 1.3;
    this.sidMasterFilter.connect(this.musicGain);

    // Dry bus
    this.sidDryGain = ctx.createGain();
    this.sidDryGain.gain.value = 0.9;
    this.sidDryGain.connect(this.sidMasterFilter);

    // Sweeping C64 Flanger / Chorus bus (4..10ms LFO-modulated comb delay with feedback)
    this.sidFlangerSend = ctx.createGain();
    this.sidFlangerSend.gain.value = 0.55;
    const flangerDelay = ctx.createDelay(0.05);
    flangerDelay.delayTime.value = 0.0065;
    const flangerFb = ctx.createGain();
    flangerFb.gain.value = 0.42;
    const flangerWet = ctx.createGain();
    flangerWet.gain.value = 0.48;
    const flangerLfo = ctx.createOscillator();
    flangerLfo.type = 'sine';
    flangerLfo.frequency.value = 0.42; // Slow hypnotic Rob Hubbard sweep
    const flangerDepth = ctx.createGain();
    flangerDepth.gain.value = 0.0032;
    flangerLfo.connect(flangerDepth);
    flangerDepth.connect(flangerDelay.delayTime);
    flangerLfo.start();

    this.sidFlangerSend.connect(flangerDelay);
    flangerDelay.connect(flangerFb);
    flangerFb.connect(flangerDelay);
    flangerDelay.connect(flangerWet);
    flangerWet.connect(this.sidMasterFilter);

    // Warm C64 Echo Delay bus (tempo-synced feedback delay with dark analog damping)
    this.sidDelaySend = ctx.createGain();
    this.sidDelaySend.gain.value = 0.44;
    this.sidDelayNode = ctx.createDelay(1.0);
    this.sidDelayNode.delayTime.value = 0.34; // Updated dynamically to dotted-8th per song BPM
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 1850;
    const delayFb = ctx.createGain();
    delayFb.gain.value = 0.34;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.52;

    this.sidDelaySend.connect(this.sidDelayNode);
    this.sidDelayNode.connect(delayTone);
    delayTone.connect(delayFb);
    delayFb.connect(this.sidDelayNode);
    delayTone.connect(delayWet);
    delayWet.connect(this.sidMasterFilter);

    // Pre-baked LFSR-like metallic SID noise buffer (0.25s reusable)
    const len = Math.floor(ctx.sampleRate * 0.25);
    this.sidNoiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = this.sidNoiseBuffer.getChannelData(0);
    let lfsr = 0x7ffff8;
    for (let i = 0; i < len; i++) {
      // Authentic 23-bit SID Galois LFSR stepped every 3 samples for crunchy C64 grit
      if (i % 3 === 0) {
        const bit = ((lfsr >> 22) ^ (lfsr >> 17)) & 1;
        lfsr = ((lfsr << 1) | bit) & 0x7fffff;
      }
      ch[i] = ((lfsr & 0xff) / 127.5) - 1;
    }
  }

  /**
   * True continuous PWM (Pulse Width Modulation) voice via phase-subtracted sawtooth pair:
   * saw(t) - saw(t - duty/f) produces an exact band-limited C64 SID pulse wave whose duty
   * cycle sweeps smoothly in real time (creating the liquid Rob Hubbard PWM shimmer).
   */
  _sidPwmVoice(freq, duration, volume, {
    dutyStart = 0.16,
    dutyEnd = 0.48,
    attack = 0.008,
    sustainRatio = 0.72,
    release = 0.065,
    vibrato = false,
    sawBlend = 0,
    cutoffStart = null,
    cutoffEnd = null,
    q = 1.8,
    flanger = 0,
    delay = 0,
    startOffset = 0,
  } = {}) {
    if (!this.ctx || !this.sidDryGain || freq <= 0) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + startOffset;
    const period = 1 / freq;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, now);
    oscB.frequency.setValueAtTime(freq, now);

    // Optional delayed Rob Hubbard pitch vibrato on sustained notes
    let vibOsc = null;
    if (vibrato && duration >= 0.18) {
      vibOsc = ctx.createOscillator();
      vibOsc.type = 'sine';
      vibOsc.frequency.setValueAtTime(5.1, now);
      const vibGain = ctx.createGain();
      vibGain.gain.setValueAtTime(0.0001, now);
      vibGain.gain.setValueAtTime(0.0001, now + 0.08);
      vibGain.gain.linearRampToValueAtTime(freq * 0.0065, now + Math.min(duration, 0.24));
      vibOsc.connect(vibGain);
      vibGain.connect(oscA.frequency);
      vibGain.connect(oscB.frequency);
      vibOsc.start(now);
      vibOsc.stop(now + duration + release + 0.03);
    }

    const pwDelay = ctx.createDelay(0.08);
    const tStart = Math.max(0.0001, Math.min(0.04, period * dutyStart));
    const tEnd = Math.max(0.0001, Math.min(0.04, period * dutyEnd));
    pwDelay.delayTime.setValueAtTime(tStart, now);
    pwDelay.delayTime.linearRampToValueAtTime(tEnd, now + Math.max(0.04, duration));

    const invGain = ctx.createGain();
    invGain.gain.value = -1;

    const sumGain = ctx.createGain();
    sumGain.gain.value = 0.55;

    oscA.connect(sumGain);
    oscB.connect(pwDelay);
    pwDelay.connect(invGain);
    invGain.connect(sumGain);

    // Optional slightly detuned sawtooth harmonic layer for thick 6581 lead/chord warmth
    let oscSaw = null;
    if (sawBlend > 0) {
      oscSaw = ctx.createOscillator();
      oscSaw.type = 'sawtooth';
      oscSaw.frequency.setValueAtTime(freq * 1.0025, now);
      const sawG = ctx.createGain();
      sawG.gain.value = sawBlend;
      oscSaw.connect(sawG);
      sawG.connect(sumGain);
      oscSaw.start(now);
      oscSaw.stop(now + duration + release + 0.03);
    }

    let lastNode = sumGain;
    if (cutoffStart !== null) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.Q.value = q;
      filt.frequency.setValueAtTime(cutoffStart, now);
      if (cutoffEnd !== null && cutoffEnd !== cutoffStart) {
        filt.frequency.exponentialRampToValueAtTime(Math.max(120, cutoffEnd), now + Math.max(0.05, duration));
      }
      lastNode.connect(filt);
      lastNode = filt;
    }

    // SID ADSR amplitude envelope
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(volume, now + attack);
    const susLevel = Math.max(0.0002, volume * sustainRatio);
    env.gain.exponentialRampToValueAtTime(susLevel, now + Math.min(duration, attack + 0.09));
    env.gain.setValueAtTime(susLevel, now + duration);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration + release);

    lastNode.connect(env);
    env.connect(this.sidDryGain);

    if (flanger > 0 && this.sidFlangerSend) {
      const fg = ctx.createGain();
      fg.gain.value = flanger;
      env.connect(fg);
      fg.connect(this.sidFlangerSend);
    }
    if (delay > 0 && this.sidDelaySend) {
      const dg = ctx.createGain();
      dg.gain.value = delay;
      env.connect(dg);
      dg.connect(this.sidDelaySend);
    }

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + duration + release + 0.03);
    oscB.stop(now + duration + release + 0.03);
  }

  _sidPerc(kind) {
    if (!this.ctx || !this.sidDryGain || !kind) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (kind.includes('b')) {
      // Punchy C64 SID triangle pitch-drop surdo/kick + brief LFSR click
      this._tone(148, 'triangle', 0.09, 0.28, 0, 42, false, this.sidDryGain);
      this._sidNoiseHit(0.012, 0.05, 'lowpass', 900, 1.0, false);
    }
    if (kind.includes('r')) {
      // Crunchy C64 LFSR snare/tamborim (Eidolon Voice 1 0x81 style) + subtle echo tail
      this._tone(220, 'triangle', 0.045, 0.09, 0, 115, false, this.sidDryGain);
      this._sidNoiseHit(0.055, 0.11, 'bandpass', 1850, 2.0, true);
    }
    if (kind.includes('s')) {
      // Crisp short C64 LFSR hi-hat/ganzá tick
      this._sidNoiseHit(0.018, 0.032, 'highpass', 4600, 0.8, false);
    }
    void now;
  }

  _sidNoiseHit(duration, volume, filterType, freq, q, sendDelay) {
    if (!this.ctx || !this.sidNoiseBuffer || !this.sidDryGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.sidNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sidDryGain);
    if (sendDelay && this.sidDelaySend) {
      const dg = ctx.createGain();
      dg.gain.value = 0.25;
      gain.connect(dg);
      dg.connect(this.sidDelaySend);
    }
    src.start(now, Math.random() * 0.12, duration + 0.01);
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
        this.pendingEndingSong = null;
      }
    } else if (restart) {
      this.songLoops = 0;
      this.stepIndex = 0;
      this.pendingEndingSong = null;
    }
    if (this.musicPlaying) return;
    this.hasSelectedSong = true;
    this.musicPlaying = true;
    this._scheduleStep();
  }

  playMenuMusic({ pickRandom = false } = {}) {
    this.setTempo(132);
    if (this.musicPlaying) {
      this.lockCurrentSong = false;
      return;
    }
    if (!pickRandom && this.hasSelectedSong) {
      this.startMusic({ lockSong: false, restart: false });
      return;
    }
    const pick = SONGS[Math.floor(Math.random() * SONGS.length)];
    this.startMusic({ songId: pick.id, lockSong: false, restart: true });
  }

  playGameMusic() {
    if (this.musicPlaying) {
      this.lockCurrentSong = false;
      return;
    }
    if (this.hasSelectedSong) {
      this.startMusic({ lockSong: false, restart: false });
      return;
    }
    const pick = SONGS[Math.floor(Math.random() * SONGS.length)];
    this.startMusic({ songId: pick.id, lockSong: false, restart: true });
  }

  nextSong() {
    if (SONGS.length <= 1) return;
    this.hasSelectedSong = true;
    this.pendingEndingSong = null;
    this.songIndex = (this.songIndex + 1) % SONGS.length;
    this.songLoops = 0;
    this.stepIndex = 0;
    if (this.musicPlaying && this.stepTimer !== null) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
      this._scheduleStep();
    }
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.stepTimer !== null) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
  }

  _playEndingCadence(song) {
    if (!song || !song.ending || !this.ctx || this.ctx.state !== 'running' || !this.musicEnabled) return;
    const end = song.ending;

    // 1. Sustained resolving lead note with delayed Rob Hubbard vibrato & glowing echo tail
    if (end.note && NOTE_FREQ[end.note]) {
      this._sidPwmVoice(NOTE_FREQ[end.note], 1.05, 0.165, {
        dutyStart: 0.18,
        dutyEnd: 0.52,
        attack: 0.012,
        sustainRatio: 0.80,
        release: 0.45,
        vibrato: true,
        sawBlend: 0.24,
        cutoffStart: 3200,
        cutoffEnd: 1400,
        q: 1.8,
        flanger: 0.72,
        delay: 0.62,
      });
    }

    // 2. Expressive strummed tonic 6581 chord ringing out cleanly
    if (end.chord) {
      for (let i = 0; i < end.chord.length; i++) {
        const freq = NOTE_FREQ[end.chord[i]];
        if (freq) {
          this._sidPwmVoice(freq, 0.95, 0.058, {
            dutyStart: 0.24,
            dutyEnd: 0.46,
            attack: 0.01,
            sustainRatio: 0.68,
            release: 0.42,
            sawBlend: 0.42,
            cutoffStart: 2500,
            cutoffEnd: 720,
            q: 2.3,
            flanger: 0.78,
            delay: 0.28,
            startOffset: i * 0.018,
          });
        }
      }
    }

    // 3. Deep resolving tonic bass root (PWM + warm sub-triangle)
    if (end.bass && NOTE_FREQ[end.bass]) {
      this._sidPwmVoice(NOTE_FREQ[end.bass], 1.0, 0.175, {
        dutyStart: 0.14,
        dutyEnd: 0.44,
        attack: 0.005,
        sustainRatio: 0.76,
        release: 0.35,
        cutoffStart: 1300,
        cutoffEnd: 420,
        q: 2.0,
        flanger: 0,
        delay: 0,
      });
      this._tone(NOTE_FREQ[end.bass], 'triangle', 1.15, 0.16, 0, null, true, this.sidDryGain);
    }

    // 4. Final kick + shimmering C64 LFSR crash cymbal
    this._sidPerc('b');
    this._sidNoiseHit(0.55, 0.075, 'highpass', 3600, 0.7, true);
  }

  _scheduleStep() {
    if (!this.musicPlaying || !this.musicEnabled || !this.ctx) return;

    // Play the finalizing resolving tonic cadence on the downbeat, then leave 2s of silence
    if (this.pendingEndingSong) {
      const endingSong = this.pendingEndingSong;
      this.pendingEndingSong = null;
      this._playEndingCadence(endingSong);
      this.stepTimer = setTimeout(() => this._scheduleStep(), 1200 + 2000);
      return;
    }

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

      // Tempo-sync the SID echo delay cleanly to a dotted-8th (0.75 beats) for every song
      if (this.sidDelayNode) {
        const dottedEighth = Math.max(0.16, Math.min(0.56, (60 / effectiveBpm) * 0.75));
        this.sidDelayNode.delayTime.setTargetAtTime(dottedEighth, this.ctx.currentTime, 0.05);
      }

      // 1. Eidolon Voice 2 inspired PWM-sweeping lead + delayed vibrato + flanger + echo delay
      if (m && NOTE_FREQ[m.note]) {
        const dur = Math.max(0.065, m.len * stepSec * 0.92);
        this._sidPwmVoice(NOTE_FREQ[m.note], dur, 0.16, {
          dutyStart: 0.15,
          dutyEnd: 0.50,
          attack: 0.008,
          sustainRatio: 0.78,
          release: 0.075,
          vibrato: dur >= 0.18,
          sawBlend: 0.22,
          cutoffStart: 3200,
          cutoffEnd: 2000,
          q: 1.6,
          flanger: 0.65,
          delay: 0.55,
        });
      }

      // 2. Eidolon Voice 0 inspired resonant 6581 sawtooth/PWM chord stabs with flanger shimmer
      if (ch && ch.notes) {
        const dur = Math.max(0.06, ch.len * stepSec * 0.72);
        for (let i = 0; i < ch.notes.length; i++) {
          const freq = NOTE_FREQ[ch.notes[i]];
          if (freq) {
            this._sidPwmVoice(freq, dur, 0.055, {
              dutyStart: 0.24,
              dutyEnd: 0.42,
              attack: 0.006,
              sustainRatio: 0.55,
              release: 0.055,
              sawBlend: 0.45,
              cutoffStart: 2400,
              cutoffEnd: 780,
              q: 2.6,
              flanger: 0.75,
              delay: 0.18,
              startOffset: i * 0.006,
            });
          }
        }
      }

      // 3. Eidolon Voice 1 inspired fat, rubbery zero-attack PWM bass + warm sub-triangle
      if (b && NOTE_FREQ[b.note]) {
        const dur = Math.max(0.09, b.len * stepSec * 0.88);
        this._sidPwmVoice(NOTE_FREQ[b.note], dur, 0.17, {
          dutyStart: 0.12,
          dutyEnd: 0.44,
          attack: 0.003,
          sustainRatio: 0.82,
          release: 0.04,
          cutoffStart: 1350,
          cutoffEnd: 520,
          q: 2.2,
          flanger: 0,
          delay: 0,
        });
        this._tone(NOTE_FREQ[b.note], 'triangle', dur, 0.16, 0, null, b.len >= 2, this.sidDryGain);
      }

      // 4. Crunchy C64 LFSR noise & pitch-drop triangle percussion
      if (p) {
        this._sidPerc(p);
      }
    }

    let nextDelayMs = stepMs;
    this.stepIndex++;
    if (this.stepIndex >= song.length) {
      this.stepIndex = 0;
      this.songLoops++;
      if (!this.lockCurrentSong && SONGS.length > 1 && this.songLoops >= (song.loopsBeforeRotate || 2)) {
        this.songIndex = (this.songIndex + 1) % SONGS.length;
        this.songLoops = 0;
        if (song.ending) {
          this.pendingEndingSong = song;
        } else {
          nextDelayMs = stepMs + 2000; // 2 seconds of silence between songs
        }
      }
    }

    this.stepTimer = setTimeout(() => this._scheduleStep(), nextDelayMs);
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
      case 'land': {
        // Heavy stone/anvil ground impact thud (deep sub boom + filtered low punch + dull ground crunch)
        if (!this.ctx || !this.masterGain) break;
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const impact = extra && typeof extra.impact === 'number' ? extra.impact : 0.35;
        const weight = 0.85 + 0.35 * impact;

        // 1. Deep sub-bass ground boom (115 Hz -> 36 Hz)
        this._tone(115, 'triangle', 0.15, 0.34 * weight, 0, 36);

        // 2. Lowpass-filtered heavy body thud (165 Hz -> 44 Hz)
        const bodyOsc = ctx.createOscillator();
        const bodyFlt = ctx.createBiquadFilter();
        const bodyGain = ctx.createGain();
        bodyOsc.type = 'sawtooth';
        bodyOsc.frequency.setValueAtTime(165, now);
        bodyOsc.frequency.exponentialRampToValueAtTime(44, now + 0.11);
        bodyFlt.type = 'lowpass';
        bodyFlt.frequency.setValueAtTime(360, now);
        bodyFlt.Q.setValueAtTime(1.6, now);
        bodyGain.gain.setValueAtTime(0.0001, now);
        bodyGain.gain.linearRampToValueAtTime(0.24 * weight, now + 0.005);
        bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        bodyOsc.connect(bodyFlt);
        bodyFlt.connect(bodyGain);
        bodyGain.connect(this.masterGain);
        bodyOsc.start(now);
        bodyOsc.stop(now + 0.13);

        // 3. Low-end impact crunch / floor rumble noise burst
        const nLen = Math.floor(ctx.sampleRate * 0.10);
        const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
        const nData = nBuf.getChannelData(0);
        for (let i = 0; i < nLen; i++) {
          nData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / nLen, 1.8);
        }
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = nBuf;
        const nFlt = ctx.createBiquadFilter();
        nFlt.type = 'lowpass';
        nFlt.frequency.setValueAtTime(480, now);
        nFlt.frequency.exponentialRampToValueAtTime(120, now + 0.10);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.28 * weight, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.10);
        nSrc.connect(nFlt);
        nFlt.connect(nGain);
        nGain.connect(this.masterGain);
        nSrc.start(now);
        break;
      }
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
        // Classic WWII / civil-defense dual-rotor airstrike siren: 3 faster continuous wails
        if (!this.ctx || !this.masterGain) break;
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const cycles = 3;
        const upDur = 0.42;
        const holdDur = 0.08;
        const downDur = 0.40;
        const finalDownDur = 0.50;
        const cycleDur = upDur + holdDur + downDur;
        const total = (cycles - 1) * cycleDur + upDur + holdDur + finalDownDur;

        // Rooftop megaphone horn shaping: highpass removes mud, resonant lowpass sweeps with each wail
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(170, now);

        const horn = ctx.createBiquadFilter();
        horn.type = 'lowpass';
        horn.Q.setValueAtTime(3.6, now);
        horn.frequency.setValueAtTime(520, now);

        // Master amplitude swells with each of the 3 wails and fades cleanly on final coast-down
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);

        for (let i = 0; i < cycles; i++) {
          const t0 = now + i * cycleDur;
          const tPeak = t0 + upDur;
          const tHold = tPeak + holdDur;
          const isLast = i === cycles - 1;
          const tEnd = tHold + (isLast ? finalDownDur : downDur);

          horn.frequency.exponentialRampToValueAtTime(2400, tPeak);
          horn.frequency.setValueAtTime(2400, tHold);
          horn.frequency.exponentialRampToValueAtTime(isLast ? 400 : 600, tEnd);

          env.gain.linearRampToValueAtTime(0.22, tPeak);
          env.gain.setValueAtTime(0.22, tHold);
          if (isLast) {
            env.gain.linearRampToValueAtTime(0.10, tEnd - 0.16);
            env.gain.exponentialRampToValueAtTime(0.0001, tEnd);
          } else {
            env.gain.linearRampToValueAtTime(0.12, tEnd);
          }
        }

        // Subtle distant rooftop slapback echo (independent of music mute)
        const echoDelay = ctx.createDelay(0.3);
        echoDelay.delayTime.setValueAtTime(0.16, now);
        const echoGain = ctx.createGain();
        echoGain.gain.setValueAtTime(0.28, now);

        hp.connect(horn);
        horn.connect(env);
        env.connect(this.masterGain);
        env.connect(echoDelay);
        echoDelay.connect(echoGain);
        echoGain.connect(this.masterGain);

        // Dual-port air-raid rotor: fundamental + minor-third 10:12 harmonic pair + sub rumble
        const rotors = [
          { type: 'sawtooth', fStart: 215, fDip: 245, fPeak: 710, fEnd: 185, vol: 0.65 },
          { type: 'sawtooth', fStart: 258, fDip: 294, fPeak: 852, fEnd: 222, vol: 0.42 },
          { type: 'triangle', fStart: 108, fDip: 122, fPeak: 355, fEnd: 92, vol: 0.35 },
        ];
        for (const r of rotors) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = r.type;
          osc.frequency.setValueAtTime(r.fStart, now);
          for (let i = 0; i < cycles; i++) {
            const t0 = now + i * cycleDur;
            const tPeak = t0 + upDur;
            const tHold = tPeak + holdDur;
            const isLast = i === cycles - 1;
            const tEnd = tHold + (isLast ? finalDownDur : downDur);
            osc.frequency.exponentialRampToValueAtTime(r.fPeak, tPeak);
            osc.frequency.setValueAtTime(r.fPeak, tHold);
            osc.frequency.exponentialRampToValueAtTime(isLast ? r.fEnd : r.fDip, tEnd);
          }
          g.gain.setValueAtTime(r.vol, now);
          osc.connect(g);
          g.connect(hp);
          osc.start(now);
          osc.stop(now + total + 0.04);
        }
        break;
      }
      case 'levelup':
        [523, 659, 784, 1046].forEach((f, i) => this._tone(f, 'triangle', 0.12, 0.26, i * 0.07));
        break;
      case 'questStart':
        // Crisp 2-note arcade alert chime when a new 5-piece quest arrives
        this._tone(659, 'triangle', 0.07, 0.16, 0, null, true);
        this._tone(988, 'triangle', 0.10, 0.18, 0.065, null, true);
        break;
      case 'quest':
        // Bright triumphant major-9th arcade fanfare on quest completion
        [523, 659, 784, 988, 1175].forEach((f, i) => {
          this._tone(f, 'square', i === 4 ? 0.22 : 0.09, 0.17, i * 0.055, null, true);
          this._tone(f * 0.5, 'triangle', i === 4 ? 0.24 : 0.09, 0.16, i * 0.055, null, true);
        });
        break;
      case 'gameover':
        [392, 349, 311, 261, 196].forEach((f, i) => {
          const isLast = i === 4;
          const dur = isLast ? 0.40 : 0.16;
          this._tone(f, 'sawtooth', dur, 0.26, i * 0.11, null, true);
          this._tone(f * 0.5, 'square', dur, 0.15, i * 0.11, null, true);
        });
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
