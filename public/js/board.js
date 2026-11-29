// The board canvas: squares, pieces with idle animation, tap and drag input, move animations,
// lasers and goo shots, explosions, splats, the hint arrow and the board flip.
import { drawPiece, INK } from './pieces.js';
import { TAU, clamp, lerp, easeInOut, easeOut, easeOutBack } from './util.js';

const LIGHT = '#b9c3ec', DARK = '#5a5f9e';
const ROBOT_GLOW = '#5ff3ff', ALIEN_GLOW = '#9cf04a';
const now = () => performance.now();
const easeIn = (t) => t * t * t;
const linear = (t) => t;
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Durations of the capture show in ms. The computer's moves take longer so you can follow them.
const PACE = {
  ai: { focus: 520, charge: 320, lift: 420, goo: 440 },
  human: { focus: 320, charge: 200, lift: 150, goo: 360 },
};

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export class Board {
  constructor(canvas, hooks = {}) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.hooks = hooks;
    this.orient = 'w';
    this.pieces = [];
    this.nextId = 1;
    this.sel = -1;
    this.targets = [];
    this.last = null;
    this.checkSq = -1;
    this.hint = null;
    this.parts = [];
    this.decals = [];
    this.fxs = [];
    this.texts = [];
    this.anims = [];
    this.moods = new Map();
    this.drag = null;
    this.flip = null;
    this.shake = 0;
    this.dots = true;
    this.coords = true;
    this.zoom = true;
    this.turn = 'w';
    this.visible = false;
    this.party = null;
    this.sprites = new Map();
    this.S = 0;
    this.lastT = now();
    // Animation time in ms. It stops for a hit-stop and runs slow after an impact.
    this.clock = 0;
    this.freezeUntil = 0;
    this.slowmo = null;
    // Camera focus in board units (0..1) and zoom; spot dims everything but the actors.
    this.cam = { x: 0.5, y: 0.5, z: 1 };
    this.camTok = 0;
    this.spot = 0;
    this.spotTok = 0;
    this.actors = new Set();
    this.watch = null;
    this.lock = null;
    this.path = null;
    this.confetti = 0;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', () => this.cancelDrag());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  // ---------- Geometry ----------
  resize(S) {
    S = Math.max(200, Math.floor(S));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (S === this.S && dpr === this.dpr) return;
    this.S = S;
    this.dpr = dpr;
    this.cv.style.width = this.cv.style.height = S + 'px';
    this.cv.width = this.cv.height = Math.round(S * dpr);
    this.F = clamp(S * 0.045, 14, 32);
    this.sq = (S - 2 * this.F) / 8;
    this.cv.style.borderRadius = Math.round(this.F * 0.8 + 1.5) + 'px';
    this.sprites.clear();
    this.renderBase();
    this.prewarm();
  }

  // Draws the sprites a capture needs in idle time, so the first capture does not stutter.
  prewarm() {
    const jobs = [];
    for (const side of 'wb') {
      for (const type of 'pnbrqk') {
        for (const look of [-1, 0, 1]) jobs.push(() => this.sprite(side, type, 0, 'idle', look, 0));
        jobs.push(() => this.sprite(side, type, 0, 'scared', 0, 0), () => this.sprite(side, type, 0, 'happy', 0, 1), () => this.whiteSprite(side, type));
      }
    }
    const tok = (this.warmTok = (this.warmTok || 0) + 1);
    const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 400 }) : (f) => setTimeout(f, 40);
    const run = () => {
      if (tok !== this.warmTok) return;
      const end = now() + 4;
      while (jobs.length && now() < end) jobs.shift()();
      if (jobs.length) idle(run);
    };
    idle(run);
  }

  col(f) { return this.orient === 'w' ? f : 7 - f; }
  row(r) { return this.orient === 'w' ? 7 - r : r; }
  center(fx, fr) {
    return { x: this.F + (this.col(fx) + 0.5) * this.sq, y: this.F + (this.row(fr) + 0.5) * this.sq };
  }
  sqCenter(sq) { return this.center(sq & 7, sq >> 4); }
  sqAt(x, y) {
    const c = Math.floor((x - this.F) / this.sq), r = Math.floor((y - this.F) / this.sq);
    if (c < 0 || c > 7 || r < 0 || r > 7) return -1;
    const file = this.orient === 'w' ? c : 7 - c, rank = this.orient === 'w' ? 7 - r : r;
    return rank * 16 + file;
  }
  toBoard(x, y) {
    const c = (x - this.F) / this.sq - 0.5, r = (y - this.F) / this.sq - 0.5;
    return this.orient === 'w' ? { fx: c, fr: 7 - r } : { fx: 7 - c, fr: r };
  }
  pt(e) {
    const rect = this.cv.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * this.S, y: ((e.clientY - rect.top) / rect.height) * this.S };
  }

  renderBase() {
    const c = (this.base ||= document.createElement('canvas'));
    c.width = c.height = this.cv.width;
    const g = c.getContext('2d');
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const { S, F, sq } = this;
    g.clearRect(0, 0, S, S);

    roundRect(g, 1.5, 1.5, S - 3, S - 3, F * 0.8);
    const fg = g.createLinearGradient(0, 0, S * 0.3, S);
    fg.addColorStop(0, '#4d4192');
    fg.addColorStop(1, '#271d55');
    g.fillStyle = fg;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = INK;
    g.stroke();
    roundRect(g, 5, 5, S - 10, S - 10, F * 0.62);
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.lineWidth = 1.5;
    g.stroke();

    for (const [x, y] of [[F * 0.5, F * 0.5], [S - F * 0.5, F * 0.5], [F * 0.5, S - F * 0.5], [S - F * 0.5, S - F * 0.5]]) {
      g.beginPath();
      g.arc(x, y, F * 0.2, 0, TAU);
      g.fillStyle = '#8f86c9';
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = INK;
      g.stroke();
      g.beginPath();
      g.moveTo(x - F * 0.1, y);
      g.lineTo(x + F * 0.1, y);
      g.strokeStyle = 'rgba(27,16,48,0.7)';
      g.stroke();
    }

    const bev = Math.max(1, sq * 0.035);
    for (let r = 0; r < 8; r++) {
      for (let cc = 0; cc < 8; cc++) {
        const x = F + cc * sq, y = F + r * sq;
        const file = this.orient === 'w' ? cc : 7 - cc, rank = this.orient === 'w' ? 7 - r : r;
        const light = (file + rank) % 2 === 1;
        g.fillStyle = light ? LIGHT : DARK;
        g.fillRect(x, y, sq + 0.6, sq + 0.6);
        g.fillStyle = light ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.13)';
        g.fillRect(x, y, sq, bev);
        g.fillRect(x, y, bev, sq);
        g.fillStyle = 'rgba(20,10,60,0.2)';
        g.fillRect(x, y + sq - bev, sq, bev);
        g.fillRect(x + sq - bev, y, bev, sq);
        g.fillStyle = light ? 'rgba(80,90,160,0.35)' : 'rgba(20,16,60,0.35)';
        const d = sq * 0.11, rr = Math.max(0.8, sq * 0.022);
        for (const [px, py] of [[x + d, y + d], [x + sq - d, y + d], [x + d, y + sq - d], [x + sq - d, y + sq - d]]) {
          g.beginPath();
          g.arc(px, py, rr, 0, TAU);
          g.fill();
        }
      }
    }
    const sg = g.createLinearGradient(F, F, F + 8 * sq, F + 8 * sq);
    sg.addColorStop(0, 'rgba(255,255,255,0.12)');
    sg.addColorStop(0.45, 'rgba(255,255,255,0)');
    sg.addColorStop(1, 'rgba(10,0,40,0.16)');
    g.fillStyle = sg;
    g.fillRect(F, F, 8 * sq, 8 * sq);
    g.lineWidth = 2.5;
    g.strokeStyle = INK;
    g.strokeRect(F, F, 8 * sq, 8 * sq);

    if (this.coords) {
      g.font = `800 ${Math.round(F * 0.56)}px Nunito, system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgba(225,230,255,0.82)';
      for (let i = 0; i < 8; i++) {
        const file = this.orient === 'w' ? i : 7 - i;
        g.fillText('abcdefgh'[file], F + (i + 0.5) * sq, S - F * 0.5);
        const rank = this.orient === 'w' ? 7 - i : i;
        g.fillText(String(rank + 1), F * 0.5, F + (i + 0.5) * sq);
      }
    }
  }

  // ---------- Pieces ----------
  makePiece(side, type, sq) {
    const id = this.nextId++;
    return {
      id, side, type, sq, fx: sq & 7, fr: sq >> 4, lift: 0, scale: 1, alpha: 1, phase: ((id * 2.399) % TAU), hidden: false, gone: false,
      sx: 1, sy: 1, rot: 0, tremble: 0, flash: 0, glow: false, trail: null,
    };
  }

  // Stops every running effect, for a new position or an undo.
  resetFx() {
    this.anims.length = 0;
    this.fxs.length = 0;
    this.actors.clear();
    this.watch = this.lock = this.path = null;
    this.spot = 0;
    this.cam = { x: 0.5, y: 0.5, z: 1 };
    this.camTok++;
    this.spotTok++;
    this.freezeUntil = 0;
    this.slowmo = null;
  }

  setPosition(chess) {
    this.resetFx();
    this.pieces = [];
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const pc = chess.pieceAt(sq);
      if (pc) this.pieces.push(this.makePiece(pc.side, pc.type, sq));
    }
  }

  pieceOn(sq) {
    return this.pieces.find((p) => p.sq === sq && !p.gone);
  }

  // Pieces beam (robots) or ooze (aliens) in, row by row.
  intro() {
    for (const p of this.pieces) {
      p.scale = 0;
      const rel = p.side === 'w' ? p.fr : 7 - p.fr;
      const delay = rel * 110 + (p.fx * 22);
      setTimeout(() => {
        const c = this.sqCenter(p.sq);
        if (p.side === 'w') this.spawn('beam-in', c.x, c.y);
        this.tween(380, (k) => { p.scale = k; }, easeOutBack);
      }, delay);
    }
  }

  sprite(side, type, blink, mood, look, glow) {
    const px = Math.max(8, Math.round(this.sq * this.dpr));
    const key = `${side}${type}${blink}${mood}${look}${glow}`;
    let c = this.sprites.get(key);
    if (!c) {
      c = document.createElement('canvas');
      const W = Math.ceil(px * 1.3);
      c.width = c.height = W;
      drawPiece(c.getContext('2d'), side, type, W / 2, W / 2, px, { blink, mood, look, glow });
      this.sprites.set(key, c);
    }
    return c;
  }

  // A white silhouette of the piece, for the flash when it is hit.
  whiteSprite(side, type) {
    const key = `W${side}${type}`;
    let c = this.sprites.get(key);
    if (!c) {
      const src = this.sprite(side, type, 0, 'scared', 0, 0);
      c = document.createElement('canvas');
      c.width = c.height = src.width;
      const g = c.getContext('2d');
      g.drawImage(src, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, c.width, c.height);
      this.sprites.set(key, c);
    }
    return c;
  }

  setMoods(map) {
    this.moods = map || new Map();
  }

  // ---------- Selection and hints ----------
  select(sq, targets) {
    this.sel = sq;
    this.targets = targets;
  }

  deselect() {
    this.sel = -1;
    this.targets = [];
  }

  showHint(from, to) {
    this.hint = { from, to, t0: now() };
  }

  setCheck(sq) {
    this.checkSq = sq;
  }

  setLast(m) {
    this.last = m;
  }

  // ---------- Input ----------
  down(e) {
    if (!this.S || this.flip) return;
    this.hooks.unlock?.();
    const { x, y } = this.pt(e);
    const sq = this.sqAt(x, y);
    if (sq < 0) { this.deselect(); return; }
    if (this.sel >= 0 && this.targets.some((t) => t.to === sq)) {
      const from = this.sel;
      this.deselect();
      this.hooks.drop?.(from, sq, false);
      return;
    }
    const targets = this.hooks.pick?.(sq);
    if (targets) {
      const wasSel = this.sel === sq;
      if (!wasSel) {
        this.select(sq, targets);
        const p = this.pieceOn(sq);
        this.hooks.sound?.('select', p?.side);
      }
      this.drag = { sq, x0: x, y0: y, x, y, active: false, wasSel, id: e.pointerId };
      e.preventDefault();
      return;
    }
    const had = this.sel >= 0;
    this.deselect();
    this.hooks.tapOther?.(sq, had);
  }

  move(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const { x, y } = this.pt(e);
    d.x = x;
    d.y = y;
    if (!d.active && Math.hypot(x - d.x0, y - d.y0) > Math.max(6, this.sq * 0.2)) {
      d.active = true;
      const p = this.pieceOn(d.sq);
      if (p) p.hidden = true;
    }
  }

  up(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    const p = this.pieceOn(d.sq);
    if (!d.active) {
      if (d.wasSel) this.deselect();
      return;
    }
    const { x, y } = this.pt(e);
    const to = this.sqAt(x, y);
    if (to >= 0 && this.targets.some((t) => t.to === to)) {
      if (p) {
        p.hidden = false;
        p.fx = to & 7;
        p.fr = to >> 4;
      }
      this.deselect();
      this.hooks.drop?.(d.sq, to, true);
      return;
    }
    if (p) {
      p.hidden = false;
      const b = this.toBoard(x, y - this.sq * 0.3);
      p.fx = b.fx;
      p.fr = b.fr;
      this.slide(p, d.sq, { quiet: true });
    }
    if (to >= 0 && to !== d.sq) this.hooks.sound?.('nope');
  }

  cancelDrag() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const p = this.pieceOn(d.sq);
    if (p) { p.hidden = false; p.fx = d.sq & 7; p.fr = d.sq >> 4; }
  }

  // ---------- Animation ----------
  // Tweens run on this.clock, so a hit-stop pauses them and slow motion slows them.
  tween(dur, step, ease = easeInOut) {
    return new Promise((resolve) => this.anims.push({ t0: this.clock, dur, step, ease, resolve }));
  }

  delay(ms) {
    return this.tween(ms, () => {});
  }

  timeScale(t) {
    if (t < this.freezeUntil) return 0;
    const s = this.slowmo;
    if (s) {
      const k = (t - s.t0) / s.dur;
      if (k >= 1) this.slowmo = null;
      else return lerp(s.from, 1, k * k);
    }
    return 1;
  }

  // Freezes the action for a moment, then plays on in slow motion.
  hitStop(ms, slow = 0.3, slowDur = 420) {
    if (calm()) return;
    this.freezeUntil = this.lastT + ms;
    this.slowmo = { t0: this.lastT + ms, dur: slowDur, from: slow };
  }

  camTo(x, y, z, dur, ease = easeInOut) {
    const tok = ++this.camTok, c = this.cam;
    const x0 = c.x, y0 = c.y, z0 = c.z;
    return this.tween(dur, (k) => {
      if (tok !== this.camTok) return;
      c.x = lerp(x0, x, k);
      c.y = lerp(y0, y, k);
      c.z = lerp(z0, z, k);
    }, ease);
  }

  // Zooms in on the space between two points (in px), as far as both stay in view.
  focus(a, b, dur) {
    if (!this.zoom || calm()) return Promise.resolve();
    const { S, sq } = this;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const z = clamp((S * 0.86) / (d + sq * 2.4), 1, 1.18);
    return this.camTo((a.x + b.x) / 2 / S, ((a.y + b.y) / 2 - sq * 0.12) / S, z, dur);
  }

  camHome(dur) {
    const c = this.cam;
    if (c.z === 1 && c.x === 0.5 && c.y === 0.5) return Promise.resolve();
    return this.camTo(0.5, 0.5, 1, dur);
  }

  spotTo(v, dur) {
    const tok = ++this.spotTok, v0 = this.spot;
    if (v0 === v) return Promise.resolve();
    return this.tween(dur, (k) => { if (tok === this.spotTok) this.spot = lerp(v0, v, k); });
  }

  // Crouch, then rise: the wind-up before a piece moves.
  async lift(p, dur, { crouch = true, height = 0.16 } = {}) {
    if (crouch) {
      await this.tween(dur * 0.38, (k) => { p.sy = 1 - 0.15 * k; p.sx = 1 + 0.11 * k; }, easeOut);
    }
    const sy0 = p.sy, sx0 = p.sx, l0 = p.lift;
    await this.tween(dur * (crouch ? 0.62 : 1), (k) => {
      p.sy = lerp(sy0, 1.05, k);
      p.sx = lerp(sx0, 0.97, k);
      p.lift = lerp(l0, height, k);
    }, easeOutBack);
  }

  slide(p, toSq, { hop = false, quiet = false } = {}) {
    const f0 = p.fx, r0 = p.fr, f1 = toSq & 7, r1 = toSq >> 4, l0 = p.lift, sy0 = p.sy, sx0 = p.sx;
    const dist = Math.hypot(f1 - f0, r1 - r0);
    const dur = quiet ? 170 : clamp(250 + dist * 70, 320, 700);
    const arc = hop ? 0.75 : 0.1 + Math.min(0.14, dist * 0.025);
    const dir = Math.sign(this.col(f1) - this.col(f0));
    p.sq = toSq;
    p.trail = quiet ? null : [];
    let lastEmit = 0, lastRec = -1e9;
    return this.tween(dur, (k) => {
      const up = Math.sin(Math.PI * k);
      p.fx = lerp(f0, f1, k);
      p.fr = lerp(r0, r1, k);
      p.lift = lerp(l0, 0, k) + up * arc;
      p.sy = lerp(sy0, 1, k) + up * 0.06;
      p.sx = lerp(sx0, 1, k) - up * 0.04;
      p.rot = up * dir * (hop ? 0.28 : 0.12);
      if (p.trail && this.clock - lastRec >= 18) {
        lastRec = this.clock;
        p.trail.push({ fx: p.fx, fr: p.fr, lift: p.lift });
        if (p.trail.length > 6) p.trail.shift();
      }
      if (!quiet && k - lastEmit > 0.07 && k < 0.95) {
        lastEmit = k;
        const c = this.center(p.fx, p.fr);
        this.spawn(p.side === 'w' ? 'jet' : 'drip', c.x, c.y + this.sq * 0.35 - p.lift * this.sq);
      }
    }).then(() => {
      p.trail = null;
      p.rot = 0;
      p.lift = 0;
    });
  }

  // Squash on landing, a dust ring and a glow on the square.
  land(p, big = false) {
    const c = this.sqCenter(p.sq), s = this.sq;
    this.spawn('land', c.x, c.y + s * 0.38, p.side);
    const col = p.side === 'w' ? ROBOT_GLOW : ALIEN_GLOW;
    this.fxs.push({
      t0: this.clock, dur: 420,
      draw: (g, k) => {
        const e = easeOut(k), w = s * (0.92 + 0.14 * e);
        g.save();
        g.globalAlpha = (1 - k) * 0.85;
        g.lineWidth = s * 0.07 * (1 - k) + 1;
        g.strokeStyle = col;
        g.strokeRect(c.x - w / 2, c.y - w / 2, w, w);
        g.restore();
      },
    });
    const q0 = big ? 0.24 : 0.16;
    return this.tween(big ? 300 : 240, (k) => {
      const q = Math.sin(k * Math.PI) * (1 - k * 0.4) * q0;
      p.sy = 1 - q;
      p.sx = 1 + q * 0.75;
    }, linear).then(() => { p.sx = p.sy = 1; });
  }

  // Shows where the computer's piece goes before it moves.
  telegraph(from, to, side) {
    this.path = { from, to, side, t0: this.clock };
  }

  // The muzzle of a robot or the mouth of an alien, in px.
  mouth(p) {
    const c = this.center(p.fx, p.fr);
    return { x: c.x, y: c.y - this.sq * (0.14 + p.lift) };
  }

  // Robots gather energy into a glowing ball; aliens crouch and swell.
  async charge(p, dur) {
    const s = this.sq;
    this.hooks.sound?.('charge', p.side);
    if (p.side === 'w') {
      let n = 0;
      this.fxs.push({
        t0: this.clock, dur: dur + 40,
        draw: (g, k) => {
          const m = this.mouth(p);
          const r = s * (0.05 + 0.13 * easeOut(Math.min(1, k * 1.1))) * (1 + 0.12 * Math.sin(this.clock * 0.06));
          const gr = g.createRadialGradient(m.x, m.y, 0, m.x, m.y, r * 2.4);
          gr.addColorStop(0, 'rgba(255,255,255,0.95)');
          gr.addColorStop(0.35, 'rgba(95,243,255,0.75)');
          gr.addColorStop(1, 'rgba(95,243,255,0)');
          g.fillStyle = gr;
          g.beginPath(); g.arc(m.x, m.y, r * 2.4, 0, TAU); g.fill();
        },
      });
      await this.tween(dur, (k) => {
        const m = this.mouth(p);
        while (n < k * 16) { n++; this.spawn('charge', m.x, m.y); }
        p.sy = 1.05 + 0.03 * k;
      }, linear);
    } else {
      let n = 0;
      await this.tween(dur, (k) => {
        p.sy = 1.05 - 0.27 * k;
        p.sx = 0.97 + 0.2 * k;
        const c = this.center(p.fx, p.fr);
        while (n < k * 6) { n++; this.spawn('bubble', c.x + (Math.random() - 0.5) * s * 0.5, c.y - s * 0.1); }
      }, easeOut);
      this.tween(160, (k) => { p.sy = lerp(0.78, 1.12, k); p.sx = lerp(1.17, 0.92, k); }, easeOutBack);
    }
  }

  // A robot fires a laser, an alien spits a goo ball. Resolves when the shot hits.
  async shoot(att, target, pace) {
    const s = this.sq;
    const a = this.mouth(att);
    const b = this.center(target.fx, target.fr);
    b.y -= s * 0.08;
    if (att.side === 'w') {
      this.hooks.sound?.('laser');
      const dur = 420, grow = 0.24;
      this.fxs.push({
        t0: this.clock, dur,
        draw: (g, k) => {
          const e = easeOut(Math.min(1, k / grow));
          const ex = lerp(a.x, b.x, e), ey = lerp(a.y, b.y, e);
          const alpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
          const wob = 1 + 0.15 * Math.sin(this.clock * 0.09);
          g.save();
          g.globalAlpha = alpha;
          g.lineCap = 'round';
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(ex, ey);
          g.strokeStyle = 'rgba(95,243,255,0.3)';
          g.lineWidth = s * 0.34 * wob;
          g.stroke();
          g.strokeStyle = ROBOT_GLOW;
          g.lineWidth = s * 0.14 * wob;
          g.stroke();
          g.strokeStyle = '#ffffff';
          g.lineWidth = s * 0.05;
          g.stroke();
          g.fillStyle = '#ffffff';
          g.beginPath(); g.arc(a.x, a.y, s * (0.12 + 0.04 * Math.sin(this.clock * 0.05)), 0, TAU); g.fill();
          if (e >= 1) { g.beginPath(); g.arc(ex, ey, s * 0.14 * wob, 0, TAU); g.fill(); }
          g.restore();
        },
      });
      await this.delay(dur * grow);
    } else {
      this.hooks.sound?.('goo');
      const dur = pace.goo;
      let drips = 0;
      this.fxs.push({
        t0: this.clock, dur,
        draw: (g, k) => {
          const e = easeInOut(k);
          const x = lerp(a.x, b.x, e), y = lerp(a.y, b.y, e) - Math.sin(Math.PI * e) * s * 1.1;
          const r = s * 0.22;
          const wob = Math.sin(this.clock * 0.04) * 0.12;
          g.save();
          g.translate(x, y);
          g.rotate(Math.atan2(b.y - a.y, b.x - a.x) + (0.5 - e) * 1.2);
          g.scale(1.22 + wob, 0.86 - wob);
          g.beginPath(); g.arc(0, 0, r, 0, TAU);
          g.fillStyle = ALIEN_GLOW; g.fill();
          g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
          g.fillStyle = 'rgba(255,255,255,0.7)';
          g.beginPath(); g.arc(-r * 0.3, -r * 0.35, r * 0.28, 0, TAU); g.fill();
          g.restore();
          while (drips < k * 18) { drips++; this.spawn('drip', x, y); }
        },
      });
      await this.delay(dur);
    }
  }

  // The dragged piece slams down on its target.
  async stomp(p) {
    this.hooks.sound?.('hop');
    const l0 = p.lift;
    await this.tween(130, (k) => { p.lift = lerp(l0, 0, k); p.sy = 1 + 0.12 * k; p.sx = 1 - 0.08 * k; }, easeIn);
  }

  // The hit: a white flash, a shake and a short freeze.
  impact(target, by) {
    const c = this.center(target.fx, target.fr);
    target.flash = 1;
    target.tremble = 0;
    this.shake = calm() ? 0 : 1.4;
    this.spawn('impact', c.x, c.y - this.sq * 0.08, by);
    this.hooks.sound?.('impact');
    this.hitStop(120);
  }

  // The captured piece pops and bursts: robots into sparks and bolts, aliens into goo.
  burst(p) {
    const c = this.center(p.fx, p.fr);
    const robot = p.side === 'w';
    this.hooks.sound?.(robot ? 'boom' : 'splat');
    this.shake = calm() ? 0 : Math.max(this.shake, 1);
    this.spawn(robot ? 'boom' : 'splat', c.x, c.y);
    this.decals.push({ fx: p.fx, fr: p.fr, kind: robot ? 'scorch' : 'splat', t0: this.clock, seed: p.id });
    p.sq = -1;
    return this.tween(170, (k) => { p.scale = 1 + k * 0.35; p.alpha = 1 - k; p.flash = 1 - k; }).then(() => { p.gone = true; });
  }

  // The capture show: focus, lock-on, charge, shot, hit-stop and explosion.
  async attack(p, cap, { ai, dragged }) {
    const pace = ai ? PACE.ai : PACE.human;
    const a = this.center(p.fx, p.fr), b = this.center(cap.fx, cap.fr);
    this.actors.add(cap);
    this.watch = cap;
    cap.mood = 'scared';
    this.lock = { piece: cap, by: p, side: p.side, t0: this.clock, aim: !dragged };
    this.hooks.sound?.('lock', p.side);
    this.tween(pace.focus, (k) => { cap.tremble = k; }, easeOut);
    const jobs = [this.focus(a, b, pace.focus), this.spotTo(1, pace.focus)];
    if (dragged) jobs.push(this.lift(p, pace.focus, { crouch: false, height: 0.5 }));
    else jobs.push(this.lift(p, pace.focus));
    await Promise.all(jobs);
    if (dragged) await this.stomp(p);
    else {
      await this.charge(p, pace.charge);
      await this.shoot(p, cap, pace);
    }
    this.lock = null;
    this.impact(cap, p.side);
    await this.delay(16);
    this.burst(cap);
    this.watch = null;
    await this.delay(dragged ? 120 : 190);
  }

  // d is Chess.describe(move); dragged = the piece already sits on the target square;
  // ai = the computer's move, which gets a longer wind-up so it is easy to follow.
  async animateMove(d, { dragged = false, ai = false } = {}) {
    const p = this.pieceOn(d.from);
    const cap = d.captured ? this.pieceOn(d.capSq) : null;
    this.deselect();
    this.hint = null;
    if (!p) return;
    const pace = ai ? PACE.ai : PACE.human;
    this.actors.add(p);
    p.glow = true;
    if (cap) {
      await this.attack(p, cap, { ai, dragged });
    } else if (!dragged) {
      if (ai) {
        this.hooks.sound?.('select', p.side);
        this.telegraph(d.from, d.to, p.side);
        this.spotTo(0.5, pace.lift);
        await this.lift(p, pace.lift);
      } else await this.lift(p, pace.lift, { crouch: false, height: 0.12 });
    }
    const jobs = [];
    if (dragged) {
      p.sq = d.to;
      p.fx = d.to & 7;
      p.fr = d.to >> 4;
      p.lift = 0;
      if (!cap) this.hooks.sound?.('move', p.side);
      jobs.push(this.land(p, !!cap));
    } else {
      const hop = d.type === 'n';
      this.hooks.sound?.(hop ? 'hop' : 'move', p.side);
      if (this.path) this.path.go = this.clock;
      jobs.push(this.slide(p, d.to, { hop }).then(() => this.land(p, hop)));
    }
    if (d.castle) {
      const r = this.pieceOn(d.castle.from);
      this.hooks.sound?.('castle');
      if (r) {
        this.actors.add(r);
        jobs.push(this.slide(r, d.castle.to).then(() => this.land(r)));
      }
    }
    const back = cap ? 640 : 420;
    jobs.push(this.camHome(back), this.spotTo(0, back));
    this.last = { from: d.from, to: d.to };
    await Promise.all(jobs);
    this.path = null;
    p.glow = false;
    this.actors.clear();
    if (d.promo) await this.promote(p, d.promo);
  }

  async promote(p, type) {
    const c = this.sqCenter(p.sq);
    this.hooks.sound?.('promote');
    this.spawn('stars', c.x, c.y);
    await this.tween(160, (k) => { p.scale = 1 + k * 0.25; });
    p.type = type;
    this.spawn('ring', c.x, c.y, p.side);
    await this.tween(260, (k) => { p.scale = 1.25 - 0.25 * k; }, easeOutBack);
  }

  flipTo(side) {
    if (side === this.orient && !this.flip) return Promise.resolve();
    return new Promise((resolve) => {
      this.flip = { t0: now(), dur: 620, to: side, swapped: false, resolve };
    });
  }

  setOrientation(side) {
    this.orient = side;
    if (this.S) this.renderBase();
  }

  popText(text, color = '#ff5a4a') {
    this.texts.push({ text, color, t0: now(), dur: 1100 });
  }

  celebrate(winner) {
    this.party = { winner, t0: now(), dur: 3200 };
    for (const p of this.pieces) {
      if (p.gone) continue;
      if (!winner) continue;
      p.mood = p.side === winner ? 'happy' : 'scared';
    }
  }

  calm() {
    this.party = null;
    for (const p of this.pieces) p.mood = null;
  }

  // ---------- Particles ----------
  spawn(kind, x, y, side) {
    const s = this.sq, P = this.parts;
    const add = (o) => P.push({ x, y, vx: 0, vy: 0, g: 0, life: 0.6, age: 0, size: s * 0.06, color: '#fff', shape: 'dot', spin: 0, rot: 0, drag: 0, ...o });
    const rnd = (a, b) => a + Math.random() * (b - a);
    if (kind === 'jet') {
      for (let i = 0; i < 2; i++) add({ vx: rnd(-20, 20), vy: rnd(10, 50), life: rnd(0.25, 0.4), size: s * rnd(0.03, 0.06), color: Math.random() < 0.5 ? ROBOT_GLOW : '#ffb43a', shape: 'glow' });
    } else if (kind === 'drip') {
      add({ vx: rnd(-15, 15), vy: rnd(-20, 10), g: 300, life: rnd(0.3, 0.5), size: s * rnd(0.03, 0.055), color: ALIEN_GLOW, shape: 'blob' });
    } else if (kind === 'land') {
      const col = side === 'w' ? ROBOT_GLOW : ALIEN_GLOW;
      for (let i = 0; i < 7; i++) {
        const a = Math.PI + (i / 6) * Math.PI;
        add({ vx: Math.cos(a) * s * 2.2, vy: Math.sin(a) * s * 0.8, drag: 6, life: 0.35, size: s * 0.045, color: col, shape: side === 'w' ? 'glow' : 'blob' });
      }
    } else if (kind === 'boom') {
      add({ shape: 'flash', life: 0.28, size: s * 1.3, color: '#fff7c2' });
      add({ shape: 'fireball', life: 0.5, size: s * 0.42, grow: s * 0.45, color: '#ff9a3a' });
      add({ shape: 'ring', life: 0.4, size: s * 0.2, grow: s * 2.2, color: '#ffb43a' });
      for (let i = 0; i < 26; i++) {
        const a = rnd(0, TAU), v = rnd(s * 2, s * 6);
        add({ vx: Math.cos(a) * v, vy: Math.sin(a) * v - s * 1.5, g: s * 9, drag: 1.5, life: rnd(0.35, 0.7), size: s * rnd(0.025, 0.05), color: ['#ffe066', '#ffb43a', '#ff7a3a', '#ffffff', ROBOT_GLOW][i % 5], shape: 'spark' });
      }
      for (let i = 0; i < 7; i++) {
        const a = rnd(0, TAU), v = rnd(s * 1.5, s * 3.5);
        add({ vx: Math.cos(a) * v, vy: Math.sin(a) * v - s * 3, g: s * 12, life: rnd(0.6, 0.9), size: s * rnd(0.06, 0.1), color: i % 2 ? '#c9d4e6' : '#8b9bb4', shape: i % 3 === 0 ? 'gear' : 'bolt', spin: rnd(-14, 14) });
      }
      for (let i = 0; i < 5; i++) add({ vx: rnd(-s, s), vy: rnd(-s * 1.6, -s * 0.4), drag: 2, life: rnd(0.6, 1), size: s * rnd(0.14, 0.24), grow: s * 0.4, color: 'rgba(70,60,90,0.5)', shape: 'smoke' });
    } else if (kind === 'splat') {
      add({ shape: 'ring', life: 0.35, size: s * 0.2, grow: s * 2.2, color: ALIEN_GLOW });
      for (let i = 0; i < 22; i++) {
        const a = rnd(0, TAU), v = rnd(s * 1.5, s * 5);
        add({ vx: Math.cos(a) * v, vy: Math.sin(a) * v - s * 2, g: s * 11, drag: 1.2, life: rnd(0.45, 0.8), size: s * rnd(0.04, 0.1), color: i % 3 === 0 ? '#c08cff' : i % 3 === 1 ? ALIEN_GLOW : '#6fd13a', shape: 'blob' });
      }
      for (let i = 0; i < 6; i++) add({ vx: rnd(-s * 0.6, s * 0.6), vy: rnd(-s * 2, -s * 0.8), life: rnd(0.6, 1.1), size: s * rnd(0.04, 0.08), color: 'rgba(220,255,200,0.8)', shape: 'bubble' });
    } else if (kind === 'stars') {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU, v = rnd(s * 1.2, s * 2.6);
        add({ vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.5, life: rnd(0.6, 0.9), size: s * rnd(0.07, 0.12), color: i % 2 ? '#ffe066' : '#ffffff', shape: 'star', spin: rnd(-6, 6) });
      }
    } else if (kind === 'ring') {
      add({ shape: 'ring', life: 0.5, size: s * 0.3, grow: s * 1.8, color: side === 'w' ? ROBOT_GLOW : ALIEN_GLOW });
      add({ shape: 'flash', life: 0.25, size: s * 0.8, color: '#ffffff' });
    } else if (kind === 'charge') {
      const a = rnd(0, TAU), r = s * rnd(0.55, 0.95), life = rnd(0.18, 0.28);
      add({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: (-Math.cos(a) * r) / life, vy: (-Math.sin(a) * r) / life, life, size: s * rnd(0.025, 0.045), color: Math.random() < 0.6 ? ROBOT_GLOW : '#ffffff', shape: 'glow' });
    } else if (kind === 'bubble') {
      add({ vx: rnd(-s * 0.3, s * 0.3), vy: rnd(-s * 1.6, -s * 0.8), drag: 1, life: rnd(0.35, 0.6), size: s * rnd(0.03, 0.06), color: 'rgba(220,255,200,0.9)', shape: 'bubble' });
    } else if (kind === 'impact') {
      add({ shape: 'flash', life: 0.22, size: s * 1.1, color: '#ffffff' });
      const col = side === 'w' ? ROBOT_GLOW : ALIEN_GLOW;
      for (let i = 0; i < 10; i++) {
        add({ shape: 'streak', ang: (i / 10) * TAU + rnd(-0.15, 0.15), life: rnd(0.22, 0.32), size: s * rnd(0.03, 0.05), color: i % 2 ? '#ffffff' : col });
      }
    } else if (kind === 'beam-in') {
      add({ shape: 'beam', life: 0.35, size: s * 0.5, color: ROBOT_GLOW, y: y });
    } else if (kind === 'confetti') {
      const robot = side === 'w';
      add({
        vx: rnd(-s, s), vy: rnd(s * 0.5, s * 2), g: s * 2, drag: 0.6, life: rnd(1.6, 2.6), size: s * rnd(0.06, 0.11),
        color: robot ? ['#5ff3ff', '#ffffff', '#ffb43a', '#c9d4e6'][Math.floor(rnd(0, 4))] : ['#9cf04a', '#c08cff', '#ff6fae', '#8a4fd8'][Math.floor(rnd(0, 4))],
        shape: robot ? (Math.random() < 0.3 ? 'bolt' : 'confetti') : (Math.random() < 0.4 ? 'blob' : 'confetti'), spin: rnd(-10, 10),
      });
    }
  }

  drawParticle(g, p) {
    const k = p.age / p.life;
    const a = 1 - k;
    const size = p.size + (p.grow || 0) * k;
    g.save();
    g.translate(p.x, p.y);
    switch (p.shape) {
      case 'glow': {
        g.globalAlpha = a;
        g.fillStyle = p.color;
        g.beginPath(); g.arc(0, 0, size, 0, TAU); g.fill();
        g.globalAlpha = a * 0.35;
        g.beginPath(); g.arc(0, 0, size * 2.2, 0, TAU); g.fill();
        break;
      }
      case 'blob': {
        g.globalAlpha = Math.min(1, a * 1.6);
        g.fillStyle = p.color;
        g.beginPath(); g.arc(0, 0, size, 0, TAU); g.fill();
        g.lineWidth = Math.max(1, size * 0.35); g.strokeStyle = INK; g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.6)';
        g.beginPath(); g.arc(-size * 0.3, -size * 0.3, size * 0.3, 0, TAU); g.fill();
        break;
      }
      case 'spark': {
        g.globalAlpha = a;
        g.strokeStyle = p.color;
        g.lineWidth = size;
        g.lineCap = 'round';
        g.beginPath(); g.moveTo(0, 0); g.lineTo(-p.vx * 0.03, -p.vy * 0.03); g.stroke();
        break;
      }
      case 'bolt':
      case 'gear': {
        g.globalAlpha = Math.min(1, a * 2);
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.strokeStyle = INK;
        g.lineWidth = Math.max(1, size * 0.28);
        if (p.shape === 'bolt') {
          g.beginPath();
          for (let i = 0; i < 6; i++) { const t = (i / 6) * TAU; g.lineTo(Math.cos(t) * size, Math.sin(t) * size); }
          g.closePath(); g.fill(); g.stroke();
          g.beginPath(); g.arc(0, 0, size * 0.35, 0, TAU); g.fillStyle = '#5a6680'; g.fill();
        } else {
          g.beginPath();
          for (let i = 0; i < 16; i++) { const t = (i / 16) * TAU, r = i % 2 ? size : size * 0.75; g.lineTo(Math.cos(t) * r, Math.sin(t) * r); }
          g.closePath(); g.fill(); g.stroke();
          g.beginPath(); g.arc(0, 0, size * 0.3, 0, TAU); g.fillStyle = '#3c4660'; g.fill();
        }
        break;
      }
      case 'smoke': {
        g.globalAlpha = a * 0.7 * Math.min(1, k * 3);
        g.fillStyle = p.color;
        g.beginPath(); g.arc(0, 0, size, 0, TAU); g.fill();
        break;
      }
      case 'bubble': {
        g.globalAlpha = a;
        g.strokeStyle = p.color;
        g.lineWidth = Math.max(1, size * 0.25);
        g.beginPath(); g.arc(0, 0, size, 0, TAU); g.stroke();
        break;
      }
      case 'ring': {
        g.globalAlpha = a;
        g.strokeStyle = p.color;
        g.lineWidth = this.sq * 0.08 * a + 1;
        g.beginPath(); g.arc(0, 0, size, 0, TAU); g.stroke();
        break;
      }
      case 'fireball': {
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, size);
        gr.addColorStop(0, `rgba(255,255,220,${a})`);
        gr.addColorStop(0.35, `rgba(255,200,80,${a})`);
        gr.addColorStop(0.7, `rgba(255,110,50,${a * 0.8})`);
        gr.addColorStop(1, 'rgba(255,80,40,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(0, 0, size, 0, TAU); g.fill();
        break;
      }
      case 'flash': {
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, size);
        gr.addColorStop(0, p.color);
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.globalAlpha = a;
        g.fillStyle = gr;
        g.beginPath(); g.arc(0, 0, size, 0, TAU); g.fill();
        break;
      }
      case 'star': {
        g.globalAlpha = a;
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.strokeStyle = INK;
        g.lineWidth = Math.max(1, size * 0.2);
        g.beginPath();
        for (let i = 0; i < 8; i++) { const t = (i / 8) * TAU, r = i % 2 ? size * 0.4 : size; g.lineTo(Math.cos(t) * r, Math.sin(t) * r); }
        g.closePath(); g.fill(); g.stroke();
        break;
      }
      case 'streak': {
        const d1 = this.sq * (0.32 + 0.9 * easeOut(k)), d2 = d1 + this.sq * 0.42 * (1 - k);
        g.globalAlpha = a;
        g.strokeStyle = p.color;
        g.lineWidth = size;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(Math.cos(p.ang) * d1, Math.sin(p.ang) * d1);
        g.lineTo(Math.cos(p.ang) * d2, Math.sin(p.ang) * d2);
        g.stroke();
        break;
      }
      case 'beam': {
        g.globalAlpha = a;
        const w = size * (1 - k * 0.6);
        const gr = g.createLinearGradient(-w, 0, w, 0);
        gr.addColorStop(0, 'rgba(95,243,255,0)');
        gr.addColorStop(0.5, 'rgba(200,255,255,0.85)');
        gr.addColorStop(1, 'rgba(95,243,255,0)');
        g.fillStyle = gr;
        g.fillRect(-w, -this.sq * 2, w * 2, this.sq * 2.45);
        break;
      }
      case 'confetti': {
        g.globalAlpha = Math.min(1, a * 3);
        g.rotate(p.rot);
        g.scale(1, Math.abs(Math.cos(p.age * 6 + p.spin)));
        g.fillStyle = p.color;
        g.fillRect(-size, -size * 0.5, size * 2, size);
        break;
      }
      default: {
        g.globalAlpha = a;
        g.fillStyle = p.color;
        g.beginPath(); g.arc(0, 0, size, 0, TAU); g.fill();
      }
    }
    g.restore();
  }

  drawDecal(g, d, t) {
    const age = (t - d.t0) / 1000;
    const a = age < 0.35 ? age / 0.35 : age < 3 ? 1 : 1 - (age - 3) / 1.5;
    if (a <= 0) return false;
    const c = this.center(d.fx, d.fr);
    const s = this.sq;
    g.save();
    g.globalAlpha = a * (d.kind === 'splat' ? 0.85 : 0.55);
    g.translate(c.x, c.y + s * 0.12);
    g.scale(1, 0.55);
    let seed = d.seed * 9301 + 49297;
    const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    if (d.kind === 'splat') {
      g.fillStyle = '#7fd43f';
      g.beginPath();
      for (let i = 0; i <= 16; i++) {
        const ang = (i / 16) * TAU, rad = s * (0.26 + r() * 0.14);
        g.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      g.closePath();
      g.fill();
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc((r() - 0.5) * s * 0.9, (r() - 0.5) * s * 0.9, s * (0.04 + r() * 0.05), 0, TAU);
        g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath(); g.arc(-s * 0.08, -s * 0.06, s * 0.06, 0, TAU); g.fill();
    } else {
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.42);
      gr.addColorStop(0, 'rgba(20,12,30,0.9)');
      gr.addColorStop(0.6, 'rgba(40,25,50,0.5)');
      gr.addColorStop(1, 'rgba(40,25,50,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(0, 0, s * 0.42, 0, TAU); g.fill();
    }
    g.restore();
    return true;
  }

  // ---------- Frame ----------
  frame(tNow) {
    requestAnimationFrame(this.frame);
    const real = Math.min(50, Math.max(0, tNow - this.lastT));
    this.lastT = tNow;
    const step = real * this.timeScale(tNow);
    this.clock += step;
    const dt = step / 1000;
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      if (!a) continue;
      const k = clamp((this.clock - a.t0) / a.dur, 0, 1);
      a.step(a.ease(k));
      if (k >= 1) {
        this.anims.splice(this.anims.indexOf(a), 1);
        a.resolve();
      }
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - real * 0.0045);
    if (!this.S || !this.visible) return;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.age += dt;
      if (p.age >= p.life) { this.parts.splice(i, 1); continue; }
      p.vy += p.g * dt;
      if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
    if (this.party) {
      const k = (tNow - this.party.t0) / this.party.dur;
      if (k < 1 && this.party.winner) {
        this.confetti += real * 0.042;
        for (; this.confetti >= 1; this.confetti--) this.spawn('confetti', Math.random() * this.S, -10, this.party.winner);
      }
    }
    this.draw(tNow);
  }

  draw(tNow) {
    const g = this.g, { S, dpr, sq } = this;
    const t = this.clock / 1000;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, S, S);

    let squash = 1;
    if (this.flip) {
      const f = this.flip;
      const k = clamp((tNow - f.t0) / f.dur, 0, 1);
      if (k >= 0.5 && !f.swapped) {
        f.swapped = true;
        this.setOrientation(f.to);
      }
      squash = Math.max(0.03, Math.abs(Math.cos(easeInOut(k) * Math.PI)));
      if (k >= 1) {
        this.flip = null;
        f.resolve();
      }
    }
    g.translate(S / 2, S / 2);
    g.scale(1, squash);
    const { z } = this.cam;
    if (z !== 1 || this.cam.x !== 0.5 || this.cam.y !== 0.5) {
      const h = 0.5 / z;
      g.scale(z, z);
      g.translate(-clamp(this.cam.x, h, 1 - h) * S, -clamp(this.cam.y, h, 1 - h) * S);
    } else g.translate(-S / 2, -S / 2);
    if (this.shake > 0) {
      const m = this.shake * sq * 0.07;
      g.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }

    g.drawImage(this.base, 0, 0, S, S);

    const fill = (s, color) => {
      const c = this.sqCenter(s);
      g.fillStyle = color;
      g.fillRect(c.x - sq / 2, c.y - sq / 2, sq, sq);
    };
    if (this.last) {
      fill(this.last.from, 'rgba(255,190,60,0.32)');
      fill(this.last.to, 'rgba(255,190,60,0.42)');
    }
    this.decals = this.decals.filter((d) => this.drawDecal(g, d, this.clock));
    if (this.checkSq >= 0) {
      const c = this.sqCenter(this.checkSq);
      const pulse = 0.65 + 0.35 * Math.sin(t * 7);
      const gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, sq * 0.72);
      gr.addColorStop(0, `rgba(255,60,60,${0.95 * pulse})`);
      gr.addColorStop(0.55, `rgba(255,40,70,${0.5 * pulse})`);
      gr.addColorStop(1, 'rgba(255,40,70,0)');
      g.fillStyle = gr;
      g.fillRect(c.x - sq / 2, c.y - sq / 2, sq, sq);
    }
    if (this.sel >= 0) {
      fill(this.sel, this.turn === 'w' ? 'rgba(95,243,255,0.45)' : 'rgba(156,240,74,0.45)');
    }
    if (this.hint) {
      const age = (tNow - this.hint.t0) / 1000;
      if (age > 4) this.hint = null;
      else {
        const a = Math.min(1, age * 4) * (age > 3.4 ? (4 - age) / 0.6 : 1);
        g.globalAlpha = a;
        fill(this.hint.from, 'rgba(255,224,102,0.45)');
        fill(this.hint.to, 'rgba(255,224,102,0.45)');
        g.globalAlpha = 1;
      }
    }
    const dragTo = this.drag?.active ? this.sqAt(this.drag.x, this.drag.y) : -1;
    if (dragTo >= 0 && this.targets.some((x) => x.to === dragTo)) {
      const c = this.sqCenter(dragTo);
      g.strokeStyle = this.turn === 'w' ? ROBOT_GLOW : ALIEN_GLOW;
      g.lineWidth = sq * 0.08;
      g.strokeRect(c.x - sq / 2 + sq * 0.04, c.y - sq / 2 + sq * 0.04, sq * 0.92, sq * 0.92);
    }

    const list = this.pieces.filter((p) => !p.gone && !p.hidden);
    for (const p of list) p._y = this.center(p.fx, p.fr).y;
    list.sort((a, b) => a._y - b._y);
    const selP = this.sel >= 0 ? this.pieceOn(this.sel) : null;
    const focusP = this.watch || selP;
    const focusCol = focusP ? this.col(focusP.fx) : null;
    const lookOf = (p) => {
      if (focusCol === null || p === focusP) return 0;
      const dc = focusCol - this.col(p.fx);
      return dc > 0.5 ? 1 : dc < -0.5 ? -1 : 0;
    };
    const spot = this.spot > 0.001;
    const back = spot ? list.filter((p) => !this.actors.has(p)) : list;
    if (this.path && !spot) this.drawPath(g, this.path);
    for (const p of back) this.drawShadow(g, p, t);
    for (const p of back) this.drawOne(g, p, t, lookOf(p), p === selP);

    if (spot) {
      g.fillStyle = `rgba(8,4,26,${(0.52 * this.spot).toFixed(3)})`;
      g.fillRect(-S, -S, S * 3, S * 3);
      if (this.path) this.drawPath(g, this.path);
      const front = list.filter((p) => this.actors.has(p));
      for (const p of front) this.drawPool(g, p);
      for (const p of front) this.drawShadow(g, p, t);
      for (const p of front) this.drawOne(g, p, t, lookOf(p), p === selP);
    }

    if (this.dots && this.targets.length && !this.flip) {
      const col = this.turn === 'w' ? ROBOT_GLOW : ALIEN_GLOW;
      for (const tg of this.targets) {
        const c = this.sqCenter(tg.to);
        if (tg.capture) {
          g.save();
          g.translate(c.x, c.y);
          g.rotate(t * 1.4);
          this.drawReticle(g, sq * 0.42);
          g.restore();
        } else {
          const r = sq * (0.13 + 0.015 * Math.sin(t * 5 + tg.to));
          g.fillStyle = 'rgba(255,255,255,0.18)';
          g.beginPath(); g.arc(c.x, c.y, r * 1.8, 0, TAU); g.fill();
          g.beginPath(); g.arc(c.x, c.y, r, 0, TAU);
          g.fillStyle = col; g.fill();
          g.lineWidth = Math.max(1.5, sq * 0.04); g.strokeStyle = INK; g.stroke();
        }
      }
    }

    if (this.hint) this.drawArrow(g, this.hint, tNow);
    if (this.lock) this.drawLock(g, this.lock);

    for (let i = this.fxs.length - 1; i >= 0; i--) {
      const f = this.fxs[i];
      const k = (this.clock - f.t0) / f.dur;
      if (k >= 1) { this.fxs.splice(i, 1); continue; }
      f.draw(g, Math.max(0, k));
    }
    for (const p of this.parts) this.drawParticle(g, p);

    if (this.drag?.active) {
      const p = this.pieceOn(this.drag.sq);
      if (p) {
        const x = this.drag.x, y = this.drag.y - sq * 0.3;
        g.save();
        g.fillStyle = 'rgba(15,5,40,0.3)';
        g.beginPath(); g.ellipse(x, y + sq * 0.62, sq * 0.26, sq * 0.08, 0, 0, TAU); g.fill();
        const spr = this.sprite(p.side, p.type, 0, 'happy', 0, 1);
        const W = (spr.width / dpr) * 1.18;
        g.drawImage(spr, x - W / 2, y - W / 2, W, W);
        g.restore();
      }
    }

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const tx = this.texts[i];
      const k = (tNow - tx.t0) / tx.dur;
      if (k >= 1) { this.texts.splice(i, 1); continue; }
      const sc = k < 0.2 ? easeOutBack(k / 0.2) : 1;
      const a = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
      g.save();
      g.globalAlpha = a;
      g.translate(S / 2, S / 2);
      g.rotate(-0.06);
      g.scale(sc, sc);
      g.font = `${Math.round(sq * 1.05)}px "Lilita One", system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = sq * 0.26;
      g.strokeStyle = INK;
      g.strokeText(tx.text, 0, 0);
      g.fillStyle = tx.color;
      g.fillText(tx.text, 0, 0);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillText(tx.text, 0, -sq * 0.06);
      g.fillStyle = tx.color;
      g.fillText(tx.text, 0, sq * 0.02);
      g.restore();
    }
  }

  // A soft light under a piece in the spotlight.
  drawPool(g, p) {
    const c = this.center(p.fx, p.fr), s = this.sq;
    const enemy = this.lock && p === this.lock.piece;
    const rgb = enemy ? '255,80,70' : p.side === 'w' ? '95,243,255' : '156,240,74';
    const gr = g.createRadialGradient(c.x, c.y + s * 0.1, 0, c.x, c.y + s * 0.1, s * 0.85);
    gr.addColorStop(0, `rgba(${rgb},${(0.42 * this.spot).toFixed(3)})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(c.x - s, c.y - s, s * 2, s * 2);
  }

  // Red target ring with four ticks, centered at the origin.
  drawReticle(g, r) {
    g.lineWidth = this.sq * 0.1;
    g.strokeStyle = INK;
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
    g.lineWidth = this.sq * 0.055;
    g.strokeStyle = '#ff5a4a';
    g.stroke();
    for (let i = 0; i < 4; i++) {
      g.rotate(TAU / 4);
      g.lineWidth = this.sq * 0.1;
      g.strokeStyle = INK;
      g.beginPath(); g.moveTo(r * 0.72, 0); g.lineTo(r * 1.08, 0); g.stroke();
      g.lineWidth = this.sq * 0.05;
      g.strokeStyle = '#ff5a4a';
      g.stroke();
    }
  }

  // The lock-on: an aim line, a target that zooms in and locks, and a "!" over the victim.
  drawLock(g, L) {
    const s = this.sq, age = (this.clock - L.t0) / 1000;
    const p = L.piece, c = this.center(p.fx, p.fr);
    const k = clamp(age / 0.36, 0, 1);
    if (L.aim && age > 0.12) {
      const m = this.mouth(L.by), a = Math.min(1, (age - 0.12) * 5);
      g.save();
      if (L.side === 'w') {
        g.globalAlpha = a * (0.75 + 0.25 * Math.sin(this.clock * 0.05));
        g.strokeStyle = '#ff5a4a';
        g.lineWidth = Math.max(2, s * 0.05);
        g.setLineDash([s * 0.12, s * 0.08]);
        g.lineDashOffset = -this.clock * 0.08;
        g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(c.x, c.y - s * 0.08); g.stroke();
      } else {
        g.globalAlpha = a * 0.8;
        g.fillStyle = ALIEN_GLOW;
        g.strokeStyle = INK;
        g.lineWidth = 1.5;
        const n = 9, off = (this.clock * 0.0012) % 1;
        for (let i = 0; i < n; i++) {
          const e = (i + off) / n;
          const x = lerp(m.x, c.x, e), y = lerp(m.y, c.y - s * 0.08, e) - Math.sin(Math.PI * e) * s * 1.1;
          g.beginPath(); g.arc(x, y, s * 0.045, 0, TAU); g.fill(); g.stroke();
        }
      }
      g.restore();
    }
    g.save();
    g.translate(c.x, c.y);
    g.globalAlpha = Math.min(1, age * 6);
    const sc = lerp(2.4, 1, easeOutBack(k)) * (k >= 1 ? 1 + 0.05 * Math.sin(age * 18) : 1);
    g.rotate(age * 2 + (1 - k) * 2.5);
    this.drawReticle(g, s * 0.5 * sc);
    g.restore();
    if (age > 0.1) {
      const b = easeOutBack(clamp((age - 0.1) / 0.25, 0, 1));
      const x = c.x + s * 0.28, y = c.y - s * 0.78 + Math.sin(age * 9) * s * 0.03;
      g.save();
      g.translate(x, y);
      g.rotate(0.12);
      g.scale(b, b);
      const w = s * 0.34, h = s * 0.4;
      g.beginPath();
      g.moveTo(-w / 2 + s * 0.08, -h / 2);
      g.arcTo(w / 2, -h / 2, w / 2, h / 2, s * 0.09);
      g.arcTo(w / 2, h / 2, -w / 2, h / 2, s * 0.09);
      g.lineTo(-w * 0.15, h / 2);
      g.lineTo(-w * 0.42, h / 2 + s * 0.12);
      g.lineTo(-w * 0.4, h / 2);
      g.arcTo(-w / 2, h / 2, -w / 2, -h / 2, s * 0.09);
      g.arcTo(-w / 2, -h / 2, w / 2, -h / 2, s * 0.09);
      g.closePath();
      g.fillStyle = '#ffffff';
      g.fill();
      g.lineWidth = Math.max(2, s * 0.045);
      g.strokeStyle = INK;
      g.stroke();
      g.font = `${Math.round(s * 0.36)}px "Lilita One", system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ff3b3b';
      g.fillText('!', 0, s * 0.02);
      g.restore();
    }
  }

  // The computer's planned move: a glowing dashed path and a ring on the target square.
  drawPath(g, P) {
    const s = this.sq, age = (this.clock - P.t0) / 1000;
    const a = this.sqCenter(P.from), b = this.sqCenter(P.to);
    const col = P.side === 'w' ? ROBOT_GLOW : ALIEN_GLOW;
    const al = Math.min(1, age * 5) * (P.go ? clamp(1 - (this.clock - P.go) / 300, 0, 1) : 1);
    if (al <= 0) return;
    g.save();
    g.globalAlpha = al * 0.9;
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = s * 0.16;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    g.strokeStyle = col;
    g.lineWidth = s * 0.07;
    g.setLineDash([s * 0.14, s * 0.12]);
    g.lineDashOffset = -this.clock * 0.06;
    g.stroke();
    g.setLineDash([]);
    const r = s * (0.36 + 0.04 * Math.sin(age * 12));
    g.lineWidth = s * 0.09;
    g.strokeStyle = INK;
    g.beginPath(); g.arc(b.x, b.y, r, 0, TAU); g.stroke();
    g.lineWidth = s * 0.05;
    g.strokeStyle = col;
    g.stroke();
    g.restore();
  }

  drawShadow(g, p, t) {
    const s = this.sq;
    const c = this.center(p.fx, p.fr);
    const bob = p.side === 'w' ? (Math.sin(t * 2.4 + p.phase) * 0.5 + 0.5) * 0.04 : 0;
    const up = clamp(bob + p.lift * 0.8, 0, 0.8);
    const k = (1 - up * 0.5) * p.scale;
    g.fillStyle = `rgba(15,5,40,${(0.34 * (1 - up) * p.alpha).toFixed(3)})`;
    g.beginPath();
    g.ellipse(c.x, c.y + s * 0.37, s * 0.31 * k * p.sx, s * 0.09 * k, 0, 0, TAU);
    g.fill();
  }

  drawOne(g, p, t, look, selected) {
    const s = this.sq;
    const c = this.center(p.fx, p.fr);
    let bob = 0, sx = 1, sy = 1;
    if (p.side === 'w') bob = (Math.sin(t * 2.4 + p.phase) * 0.5 + 0.5) * s * 0.04;
    else {
      const k = Math.sin(t * 3.1 + p.phase) * 0.035;
      sy = 1 + k;
      sx = 1 - k * 0.8;
    }
    if (this.party && p.mood === 'happy') bob += Math.abs(Math.sin(t * 9 + p.phase)) * s * 0.12;
    const period = 3.2 + (p.phase / TAU) * 3.5;
    const blink = (t + p.phase * 3) % period < 0.14 ? 1 : 0;
    const lit = selected || p.glow;
    const mood = p.mood || (lit ? 'happy' : this.moods.get(p.sq) || 'idle');
    const spr = this.sprite(p.side, p.type, blink, mood, look, lit ? 1 : 0);
    const W = spr.width / this.dpr;
    const up = s * 0.4;
    const big = selected ? 1.06 : 1;
    const dx = p.tremble ? Math.sin(this.clock * 0.07 + p.phase * 7) * s * 0.04 * p.tremble : 0;
    if (p.trail) {
      const n = p.trail.length;
      for (let i = 0; i < n; i++) {
        const q = p.trail[i], qc = this.center(q.fx, q.fr);
        g.save();
        g.globalAlpha = (0.05 + 0.2 * ((i + 1) / n)) * p.alpha;
        g.translate(qc.x, qc.y + up - q.lift * s);
        g.scale(p.scale * 0.96, p.scale * 0.96);
        g.drawImage(spr, -W / 2, -up - W / 2, W, W);
        g.restore();
      }
    }
    g.save();
    if (p.alpha < 1) g.globalAlpha = p.alpha;
    g.translate(c.x + dx, c.y + up - bob - p.lift * s);
    if (p.rot) g.rotate(p.rot);
    g.scale(sx * p.sx * p.scale * big, sy * p.sy * p.scale * big);
    g.drawImage(spr, -W / 2, -up - W / 2, W, W);
    if (p.flash > 0) {
      g.globalAlpha = p.flash * p.alpha;
      g.drawImage(this.whiteSprite(p.side, p.type), -W / 2, -up - W / 2, W, W);
    }
    g.restore();
  }

  drawArrow(g, h, tNow) {
    const a = this.sqCenter(h.from), b = this.sqCenter(h.to);
    const age = (tNow - h.t0) / 1000;
    const alpha = Math.min(1, age * 4) * (age > 3.4 ? Math.max(0, (4 - age) / 0.6) : 1);
    const s = this.sq;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const pulse = 1 + 0.06 * Math.sin(age * 8);
    g.save();
    g.globalAlpha = alpha * 0.92;
    g.translate(a.x, a.y);
    g.rotate(ang);
    const w = s * 0.17 * pulse, head = s * 0.42 * pulse;
    const path = () => {
      g.beginPath();
      g.moveTo(s * 0.1, -w / 2);
      g.lineTo(len - head, -w / 2);
      g.lineTo(len - head, -head * 0.62);
      g.lineTo(len, 0);
      g.lineTo(len - head, head * 0.62);
      g.lineTo(len - head, w / 2);
      g.lineTo(s * 0.1, w / 2);
      g.closePath();
    };
    path();
    g.lineJoin = 'round';
    g.lineWidth = s * 0.1;
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = '#ffe066';
    g.fill();
    g.restore();
  }
}
