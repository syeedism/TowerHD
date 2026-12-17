export interface AureliaAudioSettings {
  sfxEnabled: boolean;
  sfxVolume: number;
  musicEnabled: boolean;
  musicVolume: number;
  globalMuted?: boolean;
}

class AureliaAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private stepIdx = 0;

  private settings: AureliaAudioSettings = {
    sfxEnabled: true,
    sfxVolume: 0.72,
    musicEnabled: true,
    musicVolume: 0.4,
    globalMuted: false,
  };

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyGains();
    }
    return this.ctx;
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const muted = Boolean(this.settings.globalMuted);
    this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(
      this.settings.sfxEnabled ? this.settings.sfxVolume : 0,
      now,
      0.03
    );
    this.musicGain.gain.setTargetAtTime(
      this.settings.musicEnabled ? this.settings.musicVolume * 0.28 : 0,
      now,
      0.12
    );
  }

  public unlockAndStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        if (this.settings.musicEnabled && !this.settings.globalMuted) {
          this.startMusicLoop();
        }
      });
    } else if (this.settings.musicEnabled && !this.settings.globalMuted) {
      this.startMusicLoop();
    }
    this.applyGains();
  }

  public updateSettings(next: Partial<AureliaAudioSettings>): void {
    this.settings = { ...this.settings, ...next };
    this.applyGains();
    if (this.settings.musicEnabled && !this.settings.globalMuted) {
      if (this.ctx && this.ctx.state === 'running') {
        this.startMusicLoop();
      }
    } else {
      this.stopMusicLoop();
    }
  }

  public dispose(): void {
    this.stopMusicLoop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => undefined);
    }
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    endFreq?: number
  ): void {
    if (!this.settings.sfxEnabled || this.settings.globalMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  public playClick(): void {
    this.playTone(620, 0.055, 'triangle', 0.14, 0, 480);
  }

  public playPanelToggle(): void {
    this.playTone(420, 0.09, 'sine', 0.12, 0, 660);
    this.playTone(840, 0.11, 'triangle', 0.08, 0.04);
  }

  public playBetPlace(): void {
    this.playTone(130, 0.14, 'sine', 0.24, 0, 72);
    this.playTone(587.33, 0.12, 'triangle', 0.13, 0.03);
    this.playTone(880, 0.16, 'sine', 0.11, 0.075);
  }

  public playClimbSafe(floorOneBased: number): void {
    // Pentatonic D minor ascending frequencies across 9 floors
    const scale = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46, 783.99, 880.0];
    const idx = Math.max(0, Math.min(scale.length - 1, floorOneBased - 1));
    const root = scale[idx];
    this.playTone(root, 0.18, 'triangle', 0.22, 0);
    this.playTone(root * 1.5, 0.24, 'sine', 0.14, 0.04);
    this.playTone(root * 2, 0.2, 'sine', 0.08, 0.08);
  }

  public playMineHit(): void {
    if (!this.settings.sfxEnabled || this.settings.globalMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    if (ctx.state === 'suspended') void ctx.resume();

    // Low impact rumble
    this.playTone(145, 0.34, 'sawtooth', 0.26, 0, 42);
    this.playTone(98, 0.4, 'triangle', 0.24, 0.04, 36);

    // Short filtered noise burst
    const bufferSize = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.32));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(160, ctx.currentTime + 0.26);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28, ctx.currentTime);
    nGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start();
  }

  public playCashOut(): void {
    const notes = [587.33, 698.46, 880, 1174.66];
    notes.forEach((freq, i) => {
      this.playTone(freq, 0.26, i % 2 === 0 ? 'triangle' : 'sine', 0.16, i * 0.06);
    });
  }

  public playSummitWin(): void {
    const fanfare = [587.33, 739.99, 880, 1174.66, 1479.98];
    fanfare.forEach((freq, i) => {
      this.playTone(freq, 0.36, 'triangle', 0.18, i * 0.075);
      this.playTone(freq * 0.5, 0.38, 'sine', 0.11, i * 0.075);
    });
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null || !this.ctx || !this.musicGain) return;

    // 4-bar atmospheric progression: Dm9 -> Bbmaj7 -> Gm9 -> Am7
    const chords: number[][] = [
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [116.54, 174.61, 220.0, 293.66], // Bbmaj7
      [98.0, 146.83, 174.61, 261.63], // Gm7/9
      [110.0, 164.81, 196.0, 261.63], // Am7
    ];
    const arpNotes = [587.33, 698.46, 880.0, 659.25, 523.25, 698.46, 587.33, 440.0];

    const scheduleStep = () => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      if (!this.settings.musicEnabled || this.settings.globalMuted) return;

      const now = this.ctx.currentTime;
      const chordIdx = Math.floor(this.stepIdx / 4) % chords.length;
      const isChordStart = this.stepIdx % 4 === 0;

      if (isChordStart) {
        const chord = chords[chordIdx];
        chord.forEach((freq, nIdx) => {
          if (!this.ctx || !this.musicGain) return;
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const gain = this.ctx.createGain();
          osc.type = nIdx === 0 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          osc.detune.setValueAtTime(nIdx % 2 === 0 ? -4 : 4, now);

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(640, now);

          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(nIdx === 0 ? 0.14 : 0.08, now + 0.45);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.1);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(this.musicGain);
          osc.start(now);
          osc.stop(now + 3.15);
        });
      }

      // Soft crystalline ambient pluck on alternating beats
      if (this.stepIdx % 2 === 1) {
        const arpFreq = arpNotes[this.stepIdx % arpNotes.length];
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(arpFreq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        osc.connect(gain);
        gain.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.9);
      }

      this.stepIdx = (this.stepIdx + 1) % 16;
    };

    scheduleStep();
    this.musicTimer = window.setInterval(scheduleStep, 750);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const aureliaAudio = new AureliaAudioEngine();
