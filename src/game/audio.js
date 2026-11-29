// Sound, synthesised with Web Audio so there are no files to load. Browsers
// only allow sound after a click or key press, so unlock() is called from the
// first one.

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.alarmOn = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted || this.hushed ? 0 : 0.6;
    this.master.connect(this.ctx.destination);
    this.ambient();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m || this.hushed ? 0 : 0.6;
  }

  /** Silence for as long as something else has the floor (the trailer on the title screen). */
  hush(on) {
    this.hushed = on;
    this.setMuted(this.muted);
  }

  /** The hiss of rain under everything: on where it rains, off on a dry night. */
  setRain(on) {
    this.raining = on;
    if (this.rainGain) this.rainGain.gain.value = on ? 0.035 : 0;
  }

  noiseBuffer(seconds) {
    const n = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  ambient() {
    const c = this.ctx;
    // Rain: filtered noise.
    const rain = c.createBufferSource();
    rain.buffer = this.noiseBuffer(3);
    rain.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200;
    bp.Q.value = 0.4;
    const rg = c.createGain();
    this.rainGain = rg;
    this.setRain(this.raining !== false);
    rain.connect(bp).connect(rg).connect(this.master);
    rain.start();
    // A low hum, two oscillators a little apart so it beats slowly.
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 160;
    const dg = c.createGain();
    dg.gain.value = 0.05;
    for (const f of [55, 55.6, 82.6]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(lp);
      o.start();
    }
    lp.connect(dg).connect(this.master);
    this.drone = dg;
  }

  tone(freq, dur, { type = 'sine', vol = 0.18, slide = 0, delay = 0 } = {}) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hiss(dur, { vol = 0.15, freq = 1800, q = 1, delay = 0, type = 'bandpass' } = {}) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(dur + 0.05);
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'click':
        this.tone(900, 0.04, { type: 'square', vol: 0.04 });
        break;
      case 'order':
        this.tone(520, 0.05, { type: 'triangle', vol: 0.06 });
        break;
      case 'plug':
        this.tone(420, 0.5, { type: 'sawtooth', vol: 0.09, slide: -340 });
        this.hiss(0.25, { vol: 0.08, freq: 3000 });
        break;
      case 'powerdown':
        this.tone(300, 0.7, { type: 'square', vol: 0.08, slide: -260 });
        this.tone(150, 0.9, { type: 'sine', vol: 0.12, slide: -110 });
        break;
      case 'throw':
        this.hiss(0.18, { vol: 0.1, freq: 900, q: 0.7 });
        break;
      case 'clip':
        this.tone(2900, 0.07, { type: 'triangle', vol: 0.1 });
        this.tone(3600, 0.09, { type: 'triangle', vol: 0.08, delay: 0.09 });
        this.tone(3200, 0.12, { type: 'triangle', vol: 0.05, delay: 0.2 });
        break;
      case 'place':
        this.tone(660, 0.08, { type: 'triangle', vol: 0.08 });
        this.tone(990, 0.12, { type: 'triangle', vol: 0.06, delay: 0.08 });
        break;
      case 'loop':
        for (let n = 0; n < 6; n++) this.tone(500 + n * 140, 0.09, { type: 'square', vol: 0.045, delay: n * 0.07 });
        break;
      case 'emp':
        this.hiss(0.5, { vol: 0.3, freq: 500, q: 0.5, type: 'lowpass' });
        this.tone(1400, 0.35, { type: 'sawtooth', vol: 0.12, slide: -1300 });
        break;
      case 'shot':
        this.tone(1900, 0.16, { type: 'sawtooth', vol: 0.12, slide: -1500 });
        this.hiss(0.12, { vol: 0.12, freq: 2500 });
        break;
      case 'hurt':
        this.tone(140, 0.25, { type: 'square', vol: 0.16, slide: -70 });
        break;
      case 'whistle':
        // Two notes, the second higher: a referee's whistle, more or less.
        this.tone(2350, 0.16, { type: 'square', vol: 0.05 });
        this.tone(2900, 0.34, { type: 'square', vol: 0.06, delay: 0.14 });
        this.hiss(0.5, { vol: 0.08, freq: 2800, q: 6 });
        break;
      case 'slow':
        // Everything winding down.
        this.tone(520, 0.9, { type: 'sine', vol: 0.12, slide: -380 });
        this.hiss(0.9, { vol: 0.1, freq: 900, q: 0.7, type: 'lowpass' });
        break;
      case 'race':
        this.hiss(0.45, { vol: 0.16, freq: 1600, q: 0.8 });
        this.tone(300, 0.3, { type: 'sawtooth', vol: 0.05, slide: 500 });
        break;
      case 'snap':
        // A camera shutter: two clicks.
        this.hiss(0.03, { vol: 0.2, freq: 5200, q: 2 });
        this.hiss(0.04, { vol: 0.16, freq: 3600, q: 2, delay: 0.07 });
        break;
      case 'charm':
        this.tone(660, 0.12, { type: 'triangle', vol: 0.08 });
        this.tone(880, 0.2, { type: 'triangle', vol: 0.08, delay: 0.1 });
        break;
      case 'gift':
        this.hiss(0.12, { vol: 0.12, freq: 900, q: 1 });
        this.tone(523, 0.16, { type: 'triangle', vol: 0.07, delay: 0.1 });
        break;
      case 'throttle':
        this.tone(900, 0.5, { type: 'sawtooth', vol: 0.07, slide: -600 });
        break;
      case 'update':
        this.tone(1200, 0.06, { type: 'square', vol: 0.05 });
        this.tone(1200, 0.06, { type: 'square', vol: 0.05, delay: 0.12 });
        this.tone(1600, 0.14, { type: 'square', vol: 0.05, delay: 0.24 });
        break;
      case 'compromised':
        this.tone(440, 0.5, { type: 'sine', vol: 0.12, slide: -200 });
        this.tone(660, 0.5, { type: 'sine', vol: 0.08, slide: -300, delay: 0.05 });
        break;
      case 'curious':
        this.tone(700, 0.08, { type: 'sine', vol: 0.07 });
        this.tone(940, 0.12, { type: 'sine', vol: 0.07, delay: 0.09 });
        break;
      case 'spotted':
        this.tone(220, 0.5, { type: 'sawtooth', vol: 0.16 });
        this.tone(233, 0.5, { type: 'sawtooth', vol: 0.16 });
        this.tone(880, 0.25, { type: 'square', vol: 0.08 });
        break;
      case 'alarm':
        for (let n = 0; n < 4; n++) this.tone(n % 2 ? 620 : 830, 0.2, { type: 'square', vol: 0.07, delay: n * 0.22 });
        break;
      case 'hack':
        for (let n = 0; n < 5; n++) this.tone(660 * Math.pow(1.26, n), 0.1, { type: 'triangle', vol: 0.07, delay: n * 0.06 });
        break;
      case 'door':
        this.hiss(0.3, { vol: 0.09, freq: 700, q: 2 });
        this.tone(110, 0.25, { type: 'square', vol: 0.05 });
        break;
      case 'clank':
        this.tone(95, 0.5, { type: 'square', vol: 0.16, slide: -40 });
        this.hiss(0.35, { vol: 0.2, freq: 900, q: 0.6 });
        this.tone(60, 0.9, { type: 'sine', vol: 0.2, slide: -25, delay: 0.1 });
        break;
      case 'lift':
      case 'drop':
      case 'stash':
        this.hiss(0.15, { vol: 0.12, freq: 300, q: 0.8, type: 'lowpass' });
        this.tone(90, 0.15, { type: 'sine', vol: 0.14 });
        break;
      case 'pickup':
      case 'objective':
        this.tone(784, 0.14, { type: 'triangle', vol: 0.1 });
        this.tone(1175, 0.3, { type: 'triangle', vol: 0.1, delay: 0.13 });
        break;
      case 'won':
        [523, 659, 784, 1047].forEach((f, n) => this.tone(f, 0.5, { type: 'triangle', vol: 0.1, delay: n * 0.14 }));
        break;
      case 'lost':
        this.tone(196, 1.6, { type: 'sawtooth', vol: 0.13, slide: -140 });
        this.tone(98, 2, { type: 'sine', vol: 0.2, slide: -50 });
        break;
      case 'step':
        this.hiss(0.05, { vol: 0.035, freq: 500, q: 1, type: 'lowpass' });
        break;
      default:
        break;
    }
  }
}
