// audio.js — tiny WebAudio bleeps made in code: countdown pips, the go tone,
// a scrape tick and a short finish jingle. No audio files, nothing loaded.

export class SoundBox {
  constructor() {
    this.ctx = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  tone(freq, at, dur, type = 'square', gain = 0.05) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  pip(final) {
    this.tone(final ? 880 : 440, 0, final ? 0.34 : 0.14, 'square', 0.06);
  }

  scrape() {
    this.tone(140 + Math.random() * 60, 0, 0.06, 'sawtooth', 0.02);
  }

  jingle() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => this.tone(f, i * 0.11, 0.22, 'triangle', 0.07));
  }
}
