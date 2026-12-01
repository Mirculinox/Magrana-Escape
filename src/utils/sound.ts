/**
 * Efectos de sonido sintéticos ligeros con Web Audio API (0 KB de archivos externos).
 * Silenciado por defecto para no molestar en aulas de 30 alumnos sin auriculares.
 */
class EscapeSoundEngine {
  private ctx: AudioContext | null = null;
  public muted = true;

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private beep(freq: number, duration: number, type: OscillatorType = 'sine', gainPeak = 0.08, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.beep(520, 0.045, 'triangle', 0.05);
  }

  playPickup() {
    this.beep(587, 0.09, 'sine', 0.07, 0);
    this.beep(880, 0.14, 'sine', 0.08, 0.08);
  }

  playUnlock() {
    this.beep(440, 0.09, 'triangle', 0.08, 0);
    this.beep(554, 0.09, 'triangle', 0.08, 0.08);
    this.beep(659, 0.16, 'triangle', 0.09, 0.16);
  }

  playError() {
    this.beep(220, 0.12, 'sawtooth', 0.06, 0);
    this.beep(175, 0.18, 'sawtooth', 0.06, 0.1);
  }

  playVictory() {
    [523, 659, 784, 1046].forEach((f, idx) => {
      this.beep(f, 0.18, 'triangle', 0.09, idx * 0.11);
    });
  }
}

export const escapeSound = new EscapeSoundEngine();
