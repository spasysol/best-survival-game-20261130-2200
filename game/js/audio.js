// audio.js — all sound is synthesized live with WebAudio: no audio files, no network.
// A low drone, wind and a slow ember melody; hits, chops and pickups are short blips.
export class SoundBank {
  constructor() {
    this.ctx = null; this.muted = false; this.musicTimer = 0; this.note = 0;
    this.melody = [220, 261.6, 329.6, 392, 329.6, 261.6, 196, 246.9];
  }
  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  blip(freq, dur, type = 'sine', vol = 0.12, slide = 0) {
    if (this.muted || !this.ensure()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  chop() { this.blip(180, 0.08, 'square', 0.08, -80); }
  hit() { this.blip(120, 0.12, 'sawtooth', 0.12, -60); }
  hurt() { this.blip(90, 0.25, 'sawtooth', 0.16, -40); }
  pickup() { this.blip(660, 0.09, 'sine', 0.1, 220); }
  craft() { this.blip(520, 0.12, 'triangle', 0.12, 180); this.blip(780, 0.15, 'triangle', 0.1, 0); }
  eat() { this.blip(300, 0.1, 'sine', 0.1, 120); }
  level() { [523, 659, 784].forEach((f, i) => setTimeout(() => this.blip(f, 0.18, 'triangle', 0.12), i * 90)); }
  roar() { this.blip(55, 0.9, 'sawtooth', 0.2, 30); }
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.blip(f, 0.3, 'triangle', 0.14), i * 130)); }
  // Slow ambient music: one soft note every few seconds, lower at night.
  music(dt, isNight) {
    if (this.muted || !this.ctx) return;
    this.musicTimer -= dt;
    if (this.musicTimer <= 0) {
      this.musicTimer = isNight ? 2.2 : 3.4;
      const f = this.melody[this.note % this.melody.length] * (isNight ? 0.5 : 1);
      this.note++;
      this.blip(f, 1.6, 'triangle', 0.045, 0);
      this.blip(f / 2, 2.0, 'sine', 0.03, 0);
    }
  }
}
