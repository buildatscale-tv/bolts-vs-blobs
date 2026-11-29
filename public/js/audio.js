// All sounds and the music are made with Web Audio at play time: no audio files.
let ctx = null, master = null, comp = null, noiseBuf = null;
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
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    buildMusicBus();
    ctx.onstatechange = () => { if (ctx.state === 'running') startMusic(); };
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (s / 0x7fffffff) * 2 - 1;
    }
  }
  if (ctx.state === 'suspended') ctx.resume();
  else startMusic();
}

// Pause all audio while the page is hidden.
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend();
  else ctx.resume();
});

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

function noise({ t = 0, dur = 0.2, vol = 0.3, type = 'bandpass', f0 = 1200, f1 = f0, q = 1, attack = 0.004, dest = master }) {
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
  src.connect(f).connect(g).connect(dest);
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

// The music gets quieter under the big moments.
const DUCK = { lock: [0.4, 1.4, 0.7], check: [0.55, 0.6, 0.5], win: [0, 2.3, 1.6], lose: [0, 1.6, 1.6], draw: [0.1, 1.0, 1.0] };

export function play(name, ...args) {
  if (!ok() || !SOUNDS[name]) return;
  if (DUCK[name]) duck(...DUCK[name]);
  try {
    SOUNDS[name](...args);
  } catch {
    // A sound must never break the game.
  }
}

// ---------- Music ----------
// A 16-bar loop from a small step sequencer: pads, bass, an arpeggio with echo, drums, and a
// tune. The menu plays a calm version; in a game the drums and the tune join at the next bar.
const BPM = 108;
const STEP = 60 / BPM / 4;
const MUSIC_VOL = 0.62;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const CHORDS = {
  C: { b: 48, pad: [60, 64, 67, 71] },
  Am: { b: 45, pad: [57, 60, 64, 67] },
  F: { b: 41, pad: [53, 57, 60, 64] },
  G: { b: 43, pad: [55, 59, 62, 65] },
  Em: { b: 40, pad: [55, 59, 62, 64] },
  Dm: { b: 38, pad: [57, 60, 62, 65] },
};
const SONG = ['C', 'Am', 'F', 'G', 'C', 'Am', 'Dm', 'G', 'F', 'Em', 'Dm', 'C', 'F', 'Em', 'Dm', 'G'];
// The tune for the second half: [step, note, length in steps] per bar.
const TUNE = [
  [[0, 72, 2], [2, 74, 2], [4, 76, 4], [8, 74, 2], [10, 72, 2], [12, 69, 4]],
  [[0, 71, 4], [4, 67, 2], [6, 71, 2], [8, 74, 6]],
  [[0, 72, 2], [2, 74, 2], [4, 77, 4], [8, 76, 2], [10, 74, 2], [12, 72, 4]],
  [[0, 76, 8], [8, 79, 4], [12, 76, 4]],
  [[0, 72, 2], [2, 74, 2], [4, 76, 4], [8, 74, 2], [10, 72, 2], [12, 69, 4]],
  [[0, 71, 2], [2, 72, 2], [4, 74, 4], [8, 79, 4], [12, 76, 4]],
  [[0, 77, 4], [4, 76, 4], [8, 74, 4], [12, 72, 4]],
  [[0, 71, 6], [6, 74, 2], [8, 79, 8]],
];
// Robot beeps that answer at the end of some bars in the first half.
const BEEPS = { 3: [[12, 79], [13, 83], [14, 86]], 7: [[12, 86], [13, 83], [14, 79]] };
const ARP = [0, 1, 2, 3, 2, 1, 2, 3];
const BASS = [[0, 0], [3, 0], [6, 12], [8, 0], [10, 7], [11, 12], [14, 0]];

let musicOn = true, playing = false, scene = 'menu', barScene = 'menu';
let mGain = null, duckGain = null, echoIn = null, seqTimer = 0, nextT = 0, step = 0;

function buildMusicBus() {
  mGain = ctx.createGain();
  mGain.gain.value = 0;
  duckGain = ctx.createGain();
  duckGain.connect(mGain).connect(comp);
  echoIn = ctx.createGain();
  const delay = ctx.createDelay(1);
  delay.delayTime.value = STEP * 3;
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  const damp = ctx.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 2600;
  echoIn.connect(delay);
  delay.connect(damp).connect(fb).connect(delay);
  delay.connect(wet).connect(duckGain);
}

function duck(level, hold, release) {
  if (!duckGain) return;
  const g = duckGain.gain, t = ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(level, t + 0.08);
  g.setValueAtTime(level, t + 0.08 + hold);
  g.linearRampToValueAtTime(1, t + 0.08 + hold + release);
}

function playStep(n, t) {
  const bar = Math.floor(n / 16) % SONG.length, s16 = n % 16;
  if (s16 === 0) barScene = scene;
  const game = barScene === 'game';
  const ch = CHORDS[SONG[bar]];
  const D = duckGain;

  if (s16 === 0) {
    for (const m of ch.pad) {
      for (const d of [0.997, 1.003]) {
        tone({ type: 'sawtooth', f0: mtof(m) * d, t, dur: STEP * 16, attack: 0.35, vol: game ? 0.016 : 0.022, filter: { f0: 1100 }, dest: D });
      }
    }
  }
  if (game || s16 % 2 === 0) {
    const m = ch.pad[ARP[s16 % 8]] + 12;
    const vol = game ? 0.04 : 0.045;
    tone({ type: 'square', f0: mtof(m), t, dur: STEP * 0.7, vol, filter: { f0: 2400 }, dest: D });
    tone({ type: 'square', f0: mtof(m), t, dur: STEP * 0.7, vol: vol * 0.8, filter: { f0: 2400 }, dest: echoIn });
  }
  for (const [at, iv] of game ? BASS : [[0, 0], [8, 0]]) {
    if (at !== s16) continue;
    tone({ type: 'sawtooth', f0: mtof(ch.b + iv), t, dur: game ? STEP * 1.5 : STEP * 7, vol: game ? 0.12 : 0.115, filter: { f0: 650 }, q: 3, dest: D });
  }
  if (!game) return;

  if (s16 === 0 || s16 === 8 || (s16 === 10 && bar % 4 === 3)) {
    tone({ type: 'sine', f0: 150, f1: 45, t, dur: 0.16, vol: 0.4, dest: D });
  }
  if (s16 === 4 || s16 === 12) {
    noise({ t, dur: 0.12, vol: 0.15, f0: 1800, q: 0.8, dest: D });
    tone({ type: 'triangle', f0: 220, f1: 150, t, dur: 0.08, vol: 0.08, dest: D });
  }
  if (s16 % 2 === 0) noise({ t, dur: 0.03, vol: s16 % 4 === 2 ? 0.06 : 0.04, type: 'highpass', f0: 7000, dest: D });

  if (bar >= 8) {
    for (const [at, m, len] of TUNE[bar - 8]) {
      if (at !== s16) continue;
      tone({ type: 'square', f0: mtof(m), t, dur: STEP * len * 0.9, vol: 0.05, filter: { f0: 3000 }, vib: 5, vibRate: 5.5, dest: D });
      tone({ type: 'triangle', f0: mtof(m), t, dur: STEP * len * 0.9, vol: 0.07, dest: echoIn });
    }
  } else if (BEEPS[bar % 8]) {
    for (const [at, m] of BEEPS[bar % 8]) {
      if (at === s16) tone({ type: 'square', f0: mtof(m), t, dur: STEP * 0.5, vol: 0.035, filter: { f0: 4000 }, dest: echoIn });
    }
  }
}

function tick() {
  if (!playing) return;
  const nowT = ctx.currentTime;
  if (nextT < nowT - 0.05) nextT = nowT + 0.05;
  while (nextT < nowT + 0.15) {
    try {
      playStep(step, nextT - nowT);
    } catch {
      // A note must never break the game.
    }
    step = (step + 1) % (SONG.length * 16);
    nextT += STEP;
  }
  seqTimer = setTimeout(tick, 30);
}

function startMusic() {
  if (!ctx || !mGain || !musicOn || playing || ctx.state !== 'running') return;
  playing = true;
  const g = mGain.gain, t = ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(MUSIC_VOL, t + 1.2);
  step = 0;
  barScene = scene;
  nextT = t + 0.08;
  tick();
}

function stopMusic() {
  if (!playing) return;
  playing = false;
  clearTimeout(seqTimer);
  const g = mGain.gain, t = ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(0, t + 0.4);
}

export function setMusic(on) {
  musicOn = on;
  if (on) startMusic();
  else stopMusic();
}

// 'menu' plays the calm version, 'game' adds drums and the tune from the next bar.
export function setMusicScene(name) {
  scene = name;
}
