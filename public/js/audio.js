// All sounds are made with Web Audio at play time: no audio files.
let ctx = null, master = null, noiseBuf = null;
let enabled = true;

export function setSound(on) {
  enabled = on;
  if (master) master.gain.value = on ? 0.55 : 0;
}

// Browsers start audio only after a user gesture; call this from the first tap.
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.55 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (s / 0x7fffffff) * 2 - 1;
    }
  }
  if (ctx.state === 'suspended') ctx.resume();
}

const ok = () => ctx && enabled && ctx.state === 'running';

function env(g, t, a, peak, d, end = 0.0001) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(end, t + a + d);
}

function tone({ type = 'sine', f0, f1 = f0, t = 0, dur = 0.15, vol = 0.3, attack = 0.005, curve = 'exp', filter = null, q = 1, vib = 0, vibRate = 0, dest = master }) {
  const now = ctx.currentTime + t;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, now);
  if (f1 !== f0) {
    if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    else o.frequency.linearRampToValueAtTime(f1, now + dur);
  }
  let node = o;
  if (vib) {
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = vibRate;
    lg.gain.value = vib;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(now);
    lfo.stop(now + dur + 0.05);
  }
  if (filter) {
    const f = ctx.createBiquadFilter();
    f.type = filter.type || 'lowpass';
    f.frequency.setValueAtTime(filter.f0, now);
    if (filter.f1) f.frequency.exponentialRampToValueAtTime(filter.f1, now + dur);
    f.Q.value = q;
    node.connect(f);
    node = f;
  }
  node.connect(g).connect(dest);
  env(g, now, attack, vol, dur);
  o.start(now);
  o.stop(now + attack + dur + 0.05);
}

function noise({ t = 0, dur = 0.2, vol = 0.3, type = 'bandpass', f0 = 1200, f1 = f0, q = 1, attack = 0.004 }) {
  const now = ctx.currentTime + t;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(f0, now);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, now + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  src.connect(f).connect(g).connect(master);
  env(g, now, attack, vol, dur);
  src.start(now, Math.random() * 0.5);
  src.stop(now + attack + dur + 0.05);
}

const SOUNDS = {
  tap() {
    tone({ type: 'triangle', f0: 900, f1: 1300, dur: 0.06, vol: 0.18 });
  },
  select(side) {
    if (side === 'b') tone({ type: 'sine', f0: 380, f1: 620, dur: 0.12, vol: 0.28, vib: 40, vibRate: 22 });
    else {
      tone({ type: 'square', f0: 1320, dur: 0.04, vol: 0.08, filter: { f0: 3000 } });
      tone({ type: 'square', f0: 1760, t: 0.05, dur: 0.05, vol: 0.08, filter: { f0: 3000 } });
    }
  },
  move(side) {
    if (side === 'b') {
      noise({ dur: 0.22, vol: 0.22, f0: 500, f1: 1400, q: 6 });
      tone({ type: 'sine', f0: 160, f1: 90, dur: 0.2, vol: 0.3, vib: 18, vibRate: 16 });
    } else {
      tone({ type: 'sawtooth', f0: 220, f1: 420, dur: 0.18, vol: 0.12, filter: { f0: 900 }, q: 4, vib: 25, vibRate: 40 });
      tone({ type: 'square', f0: 120, f1: 60, t: 0.2, dur: 0.06, vol: 0.18, filter: { f0: 600 } });
      noise({ t: 0.2, dur: 0.05, vol: 0.15, f0: 2500, q: 2 });
    }
  },
  hop() {
    tone({ type: 'triangle', f0: 300, f1: 700, dur: 0.14, vol: 0.18 });
  },
  lock(side) {
    if (side === 'b') {
      tone({ type: 'sine', f0: 300, f1: 520, dur: 0.12, vol: 0.22, vib: 45, vibRate: 24 });
      tone({ type: 'sine', f0: 360, f1: 640, t: 0.15, dur: 0.14, vol: 0.22, vib: 45, vibRate: 24 });
    } else {
      tone({ type: 'square', f0: 1480, dur: 0.035, vol: 0.07, filter: { f0: 3500 } });
      tone({ type: 'square', f0: 1480, t: 0.08, dur: 0.035, vol: 0.07, filter: { f0: 3500 } });
      tone({ type: 'square', f0: 1980, t: 0.17, dur: 0.1, vol: 0.08, filter: { f0: 3500 } });
    }
  },
  charge(side) {
    if (side === 'b') {
      tone({ type: 'sine', f0: 130, f1: 260, dur: 0.3, vol: 0.28, vib: 35, vibRate: 26 });
      noise({ dur: 0.28, vol: 0.12, f0: 300, f1: 900, q: 5 });
    } else {
      tone({ type: 'sawtooth', f0: 180, f1: 1500, dur: 0.32, vol: 0.07, filter: { f0: 500, f1: 4000 }, q: 5 });
      tone({ type: 'sine', f0: 400, f1: 2400, dur: 0.32, vol: 0.06 });
    }
  },
  impact() {
    tone({ type: 'sine', f0: 190, f1: 45, dur: 0.14, vol: 0.5 });
    noise({ dur: 0.09, vol: 0.32, type: 'lowpass', f0: 4000, f1: 500, q: 0.8 });
  },
  laser() {
    tone({ type: 'sawtooth', f0: 2400, f1: 180, dur: 0.22, vol: 0.16, filter: { f0: 5000, f1: 800 } });
    tone({ type: 'square', f0: 1800, f1: 300, dur: 0.18, vol: 0.06 });
  },
  goo() {
    tone({ type: 'sine', f0: 700, f1: 180, dur: 0.22, vol: 0.32, vib: 60, vibRate: 30 });
  },
  boom() {
    noise({ dur: 0.45, vol: 0.5, type: 'lowpass', f0: 2200, f1: 120, q: 0.7 });
    tone({ type: 'sine', f0: 110, f1: 40, dur: 0.35, vol: 0.45 });
    for (let i = 0; i < 3; i++) tone({ type: 'square', f0: 2200 + i * 700, t: 0.06 + i * 0.07, dur: 0.05, vol: 0.05 });
  },
  splat() {
    noise({ dur: 0.3, vol: 0.45, f0: 900, f1: 250, q: 1.5 });
    tone({ type: 'sine', f0: 240, f1: 70, dur: 0.25, vol: 0.4, vib: 30, vibRate: 20 });
    tone({ type: 'sine', f0: 900, f1: 1500, t: 0.18, dur: 0.06, vol: 0.12 });
    tone({ type: 'sine', f0: 700, f1: 1300, t: 0.27, dur: 0.05, vol: 0.08 });
  },
  check() {
    for (let i = 0; i < 3; i++) {
      tone({ type: 'square', f0: 880, t: i * 0.16, dur: 0.07, vol: 0.12, filter: { f0: 2500 } });
      tone({ type: 'square', f0: 660, t: i * 0.16 + 0.08, dur: 0.07, vol: 0.12, filter: { f0: 2500 } });
    }
  },
  castle() {
    noise({ dur: 0.25, vol: 0.2, f0: 400, f1: 2400, q: 3 });
    noise({ t: 0.18, dur: 0.25, vol: 0.2, f0: 2400, f1: 400, q: 3 });
  },
  promote() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: 'triangle', f0: f, t: i * 0.07, dur: 0.18, vol: 0.2 }));
    tone({ type: 'sine', f0: 2093, t: 0.36, dur: 0.4, vol: 0.12, vib: 20, vibRate: 7 });
  },
  nope() {
    tone({ type: 'square', f0: 140, dur: 0.12, vol: 0.12, filter: { f0: 700 } });
    tone({ type: 'square', f0: 110, t: 0.13, dur: 0.14, vol: 0.12, filter: { f0: 700 } });
  },
  hint() {
    [784, 988, 1175].forEach((f, i) => tone({ type: 'sine', f0: f, t: i * 0.08, dur: 0.2, vol: 0.18 }));
  },
  win() {
    const notes = [523, 659, 784, 1047, 784, 1047, 1319];
    notes.forEach((f, i) => {
      tone({ type: 'square', f0: f, t: i * 0.12, dur: 0.16, vol: 0.09, filter: { f0: 3000 } });
      tone({ type: 'triangle', f0: f / 2, t: i * 0.12, dur: 0.16, vol: 0.18 });
    });
    tone({ type: 'triangle', f0: 1568, t: 0.9, dur: 0.7, vol: 0.18, vib: 14, vibRate: 6 });
  },
  lose() {
    [392, 370, 349, 262].forEach((f, i) => tone({ type: 'sawtooth', f0: f, f1: i === 3 ? 196 : f, t: i * 0.32, dur: 0.3, vol: 0.1, filter: { f0: 1200 }, vib: i === 3 ? 8 : 0, vibRate: 6 }));
  },
  draw() {
    tone({ type: 'triangle', f0: 523, dur: 0.25, vol: 0.2 });
    tone({ type: 'triangle', f0: 523, t: 0.3, dur: 0.4, vol: 0.2 });
    tone({ type: 'triangle', f0: 659, t: 0.3, dur: 0.4, vol: 0.12 });
  },
  start() {
    tone({ type: 'sawtooth', f0: 110, f1: 880, dur: 0.5, vol: 0.1, filter: { f0: 400, f1: 4000 }, q: 6 });
    tone({ type: 'sine', f0: 660, f1: 220, t: 0.1, dur: 0.5, vol: 0.18, vib: 50, vibRate: 18 });
  },
};

export function play(name, ...args) {
  if (!ok() || !SOUNDS[name]) return;
  try {
    SOUNDS[name](...args);
  } catch {
    // A sound must never break the game.
  }
}
