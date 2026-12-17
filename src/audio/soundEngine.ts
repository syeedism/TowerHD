import type { AudioSettings } from '../types/game';

const PENTATONIC_SCALE_HZ = [
  293.66, // D4
  349.23, // F4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  698.46, // F5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
];

// D minor 9 -> Bb maj7 -> G min9 -> A sus4/min7 warm luxury chord progression
const CHORD_PROGRESSION = [
  [146.83, 220.0, 261.63, 329.63], // Dm9 (D3, A3, C4, E4)
  [116.54, 174.61, 220.0, 293.66], // Bbmaj7 (Bb2, F3, A3, D4)
  [98.0, 146.83, 220.0, 293.66],   // Gm9 (G2, D3, A3, D4)
  [110.0, 164.81, 220.0, 261.63],  // Am7 (A2, E3, A3, C4)
];

const ARPEGGIO_PATTERN = [0, 2, 4, 3, 5, 4, 2, 1];

class AureliaSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private musicTimer: number | null = null;
  private stepIndex = 0;
  private isMusicPlaying = false;

  private settings: AudioSettings = {
    muted: false,
    musicEnabled: true,
    sfxEnabled: true,
    musicVolume: 0.35,
    sfxVolume: 0.65,
  };

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.settings.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.settings.musicEnabled ? this.settings.musicVolume : 0;

      // Subtle atmospheric stereo/echo delay bus for music & chimes
      this.delayNode = this.ctx.createDelay(1.0);
      this.delayNode.delayTime.value = 0.36;
      const delayFeedback = this.ctx.createGain();
      delayFeedback.gain.value = 0.32;
      const delayFilter = this.ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 1800;

      this.delayNode.connect(delayFilter);
      delayFilter.connect(delayFeedback);
      delayFeedback.connect(this.delayNode);
      delayFilter.connect(this.masterGain);

      this.musicGain.connect(this.masterGain);
      this.musicGain.connect(this.delayNode);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.settings.sfxEnabled ? this.settings.sfxVolume : 0;
      this.sfxGain.connect(this.masterGain);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public updateSettings(next: AudioSettings) {
    this.settings = { ...next };
    if (this.ctx && this.masterGain && this.musicGain && this.sfxGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(next.muted ? 0 : 1, now, 0.04);
      this.musicGain.gain.setTargetAtTime(
        next.musicEnabled ? next.musicVolume : 0,
        now,
        0.08
      );
      this.sfxGain.gain.setTargetAtTime(
        next.sfxEnabled ? next.sfxVolume : 0,
        now,
        0.04
      );
    }

    if (next.musicEnabled && !next.muted) {
      if (this.ctx && this.ctx.state === 'running') {
        this.startMusicLoop();
      }
    } else if (!next.musicEnabled || next.muted) {
      this.stopMusicLoop();
    }
  }

  public unlockAndStartMusic() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.settings.musicEnabled && !this.settings.muted && !this.isMusicPlaying) {
      this.startMusicLoop();
    }
  }

  private startMusicLoop() {
    if (this.isMusicPlaying || typeof window === 'undefined') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.isMusicPlaying = true;

    const tick = () => {
      if (!this.isMusicPlaying || this.settings.muted || !this.settings.musicEnabled) {
        return;
      }
      this.playMusicStep(this.stepIndex);
      this.stepIndex = (this.stepIndex + 1) % 32;
    };

    tick();
    this.musicTimer = window.setInterval(tick, 420);
  }

  public stopMusicLoop() {
    this.isMusicPlaying = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playMusicStep(step: number) {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Every 8 steps, swell a lush warm pad chord
    if (step % 8 === 0) {
      const chordIdx = Math.floor(step / 8) % CHORD_PROGRESSION.length;
      const chord = CHORD_PROGRESSION[chordIdx];
      chord.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const padGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime((i % 2 === 0 ? -4 : 4), now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, now);
        filter.frequency.exponentialRampToValueAtTime(920, now + 1.6);
        filter.frequency.exponentialRampToValueAtTime(380, now + 3.4);

        padGain.gain.setValueAtTime(0.0001, now);
        padGain.gain.linearRampToValueAtTime(i === 0 ? 0.14 : 0.075, now + 0.9);
        padGain.gain.exponentialRampToValueAtTime(0.0001, now + 3.35);

        osc.connect(filter);
        filter.connect(padGain);
        padGain.connect(this.musicGain!);

        osc.start(now);
        osc.stop(now + 3.45);
      });
    }

    // Soft crystalline bell pulse on alternating eighth steps
    if (step % 2 === 0 || step % 7 === 0) {
      const arpIdx = ARPEGGIO_PATTERN[step % ARPEGGIO_PATTERN.length];
      const freq = PENTATONIC_SCALE_HZ[arpIdx];
      const osc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(freq * 2, now);

      const subGain = ctx.createGain();
      subGain.gain.value = 0.15;

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.055, now + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

      osc.connect(env);
      subOsc.connect(subGain);
      subGain.connect(env);
      env.connect(this.musicGain);

      osc.start(now);
      subOsc.start(now);
      osc.stop(now + 1.2);
      subOsc.stop(now + 1.2);
    }
  }

  public playClick() {
    this.unlockAndStartMusic();
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.045);

    env.gain.setValueAtTime(0.14, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playPanelToggle() {
    this.unlockAndStartMusic();
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(580, now + 0.08);

    env.gain.setValueAtTime(0.12, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playBetPlace() {
    this.unlockAndStartMusic();
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    [392.0, 587.33].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + idx * 0.055;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.18, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

      osc.connect(env);
      env.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playClimbSafe(floorIndex: number) {
    this.unlockAndStartMusic();
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const baseFreq = PENTATONIC_SCALE_HZ[Math.min(floorIndex + 1, PENTATONIC_SCALE_HZ.length - 1)];

    // Crystal chime + harmonic fifth
    [baseFreq, baseFreq * 1.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const t = now + idx * 0.035;
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.12, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);

      osc.connect(env);
      env.connect(this.sfxGain!);
      if (this.delayNode) env.connect(this.delayNode);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playMineHit() {
    this.unlockAndStartMusic();
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Deep sub impact drop
    const sub = ctx.createOscillator();
    const subEnv = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.42);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(480, now);
    lowpass.frequency.exponentialRampToValueAtTime(90, now + 0.42);

    subEnv.gain.setValueAtTime(0.32, now);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

    sub.connect(lowpass);
    lowpass.connect(subEnv);
    subEnv.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.5);

    // Filtered metallic crackle noise
    const bufferSize = Math.floor(ctx.sampleRate * 0.24);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 950;
    const noiseEnv = ctx.createGain();
    noiseEnv.gain.setValueAtTime(0.24, now);
    noiseEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    noise.connect(bandpass);
    bandpass.connect(noiseEnv);
    noiseEnv.connect(this.sfxGain);
    noise.start(now);
  }

  public playCashOut() {
    this.unlockAndStartMusic();
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Golden cascade arpeggio (D5 -> F#5 -> A5 -> D6)
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.06;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.22, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);

      osc.connect(env);
      env.connect(this.sfxGain!);
      if (this.delayNode) env.connect(this.delayNode);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  public playSummitWin() {
    this.unlockAndStartMusic();
    if (this.settings.muted || !this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const fanfare = [587.33, 739.99, 880.0, 1174.66, 1479.98];
    fanfare.forEach((freq, idx) => {
      const t = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, t);

      const overGain = ctx.createGain();
      overGain.gain.value = 0.25;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.24, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);

      osc.connect(env);
      overtone.connect(overGain);
      overGain.connect(env);
      env.connect(this.sfxGain!);
      if (this.delayNode) env.connect(this.delayNode);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.88);
      overtone.stop(t + 0.88);
    });
  }
}

export const soundEngine = new AureliaSoundEngine();
