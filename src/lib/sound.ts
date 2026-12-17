class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.08, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  click() {
    this.playTone(520, 0.055, 'triangle', 0.05);
  }

  safeTile(step = 0) {
    const base = 440 * Math.pow(1.06, Math.min(step, 14));
    this.playTone(base, 0.11, 'sine', 0.08);
  }

  win() {
    this.playTone(523.25, 0.14, 'triangle', 0.08, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.08, 0.07);
    this.playTone(783.99, 0.22, 'sine', 0.09, 0.14);
  }

  bust() {
    this.playTone(190, 0.18, 'sawtooth', 0.07, 0);
    this.playTone(130, 0.25, 'sawtooth', 0.07, 0.08);
  }

  card() {
    this.playTone(680, 0.045, 'sine', 0.04);
  }

  rain() {
    this.playTone(587.33, 0.12, 'sine', 0.07, 0);
    this.playTone(880, 0.16, 'sine', 0.07, 0.08);
    this.playTone(1174.66, 0.22, 'sine', 0.07, 0.16);
  }

  diceRattle() {
    this.playTone(320, 0.045, 'triangle', 0.05, 0);
    this.playTone(460, 0.045, 'triangle', 0.045, 0.055);
    this.playTone(390, 0.055, 'triangle', 0.05, 0.11);
    this.playTone(580, 0.065, 'sine', 0.055, 0.165);
  }

  pawnHop(step = 0) {
    const freq = 460 * Math.pow(1.05, Math.min(step, 6));
    this.playTone(freq, 0.065, 'sine', 0.055, 0);
  }

  pawnCapture() {
    this.playTone(260, 0.12, 'sawtooth', 0.06, 0);
    this.playTone(440, 0.14, 'triangle', 0.065, 0.06);
    this.playTone(620, 0.16, 'sine', 0.07, 0.12);
  }

  pawnHome() {
    this.playTone(523.25, 0.12, 'triangle', 0.07, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.07, 0.07);
    this.playTone(783.99, 0.16, 'triangle', 0.075, 0.14);
    this.playTone(1046.5, 0.24, 'sine', 0.08, 0.21);
  }
}

export const soundFX = new SoundEngine();
