// Space background, the title art, piece portraits and the small move diagrams for the guide.
import { drawPiece, INK } from './pieces.js';
import { TAU, rng } from './util.js';

const dprOf = () => Math.min(2, window.devicePixelRatio || 1);

// Size a canvas to its CSS box and return a context in CSS pixels.
export function fit(canvas) {
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
  const d = dprOf();
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  const g = canvas.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

export function drawBackground(canvas) {
  const w = window.innerWidth, h = window.innerHeight, d = dprOf();
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  const g = canvas.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1d1142');
  bg.addColorStop(1, '#0d0820');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const neb = (x, y, r, c) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, c);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  };
  const m = Math.max(w, h);
  neb(w * 0.15, h * 0.2, m * 0.45, 'rgba(95,243,255,0.13)');
  neb(w * 0.88, h * 0.78, m * 0.5, 'rgba(156,240,74,0.11)');
  neb(w * 0.7, h * 0.15, m * 0.4, 'rgba(160,80,240,0.2)');
  neb(w * 0.3, h * 0.95, m * 0.4, 'rgba(255,95,162,0.1)');
  const r = rng(42);
  const n = Math.round((w * h) / 2600);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, s = r() ** 3 * 1.8 + 0.4;
    g.fillStyle = `rgba(255,255,255,${0.35 + r() * 0.6})`;
    g.beginPath();
    g.arc(x, y, s, 0, TAU);
    g.fill();
    if (s > 1.7) {
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x - s * 3, y); g.lineTo(x + s * 3, y);
      g.moveTo(x, y - s * 3); g.lineTo(x, y + s * 3);
      g.stroke();
    }
  }
  // A ringed planet low on the left and a small moon high on the right.
  const pr = Math.min(w, h) * 0.2;
  planet(g, -pr * 0.15, h - pr * 0.55, pr, '#ff8fb8', '#a33d7a', true);
  planet(g, w - pr * 0.35, pr * 0.45, pr * 0.32, '#b7f27a', '#4c8a26', false);
}

function planet(g, x, y, r, c1, c2, ring) {
  const drawRing = (front) => {
    g.save();
    g.translate(x, y);
    g.rotate(-0.35);
    g.beginPath();
    if (front) g.ellipse(0, 0, r * 1.75, r * 0.42, 0, 0, Math.PI);
    else g.ellipse(0, 0, r * 1.75, r * 0.42, 0, Math.PI, TAU);
    g.lineWidth = r * 0.16;
    g.strokeStyle = 'rgba(255,224,102,0.55)';
    g.stroke();
    g.restore();
  };
  if (ring) drawRing(false);
  const gr = g.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
  gr.addColorStop(0, c1);
  gr.addColorStop(1, c2);
  g.globalAlpha = 0.75;
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.ellipse(x + r * (i * 0.3 - 0.2), y + r * (0.2 * i - 0.3), r * 0.5, r * 0.08, -0.3, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  if (ring) drawRing(true);
}

// One piece drawn to fill a canvas box. size is the square size relative to the box height.
export function pieceArt(canvas, side, type, pose = {}, scale = 1) {
  const { g, w, h } = fit(canvas);
  const s = Math.min(w, h * 1.05) * scale;
  drawPiece(g, side, type, w / 2, h / 2 + s * 0.02, s, pose);
}

export function heroFrame(canvas, t) {
  const { g, w, h } = fit(canvas);
  const s = Math.min(h * 1.05, w * 0.42);
  const bobR = Math.sin(t * 2.2) * s * 0.03;
  const sq = 1 + Math.sin(t * 3) * 0.03;
  const blink = (k) => (t + k) % 4.2 < 0.13 ? 1 : 0;
  const ground = h * 0.95;
  for (const [x, rx] of [[w * 0.27, s * 0.3], [w * 0.73, s * 0.3]]) {
    g.fillStyle = 'rgba(5,0,20,0.4)';
    g.beginPath();
    g.ellipse(x, ground - s * 0.02, rx, s * 0.07, 0, 0, TAU);
    g.fill();
  }
  // Small pawns behind the kings.
  drawPiece(g, 'w', 'p', w * 0.08, ground - s * 0.25 + Math.sin(t * 2.6 + 1) * s * 0.02, s * 0.5, { blink: blink(1.3), look: 1 });
  drawPiece(g, 'b', 'p', w * 0.92, ground - s * 0.25, s * 0.5, { blink: blink(2.1), look: -1 });
  drawPiece(g, 'w', 'k', w * 0.27, ground - s * 0.42 - bobR, s, { blink: blink(0), look: 1, mood: 'happy' });
  g.save();
  g.translate(w * 0.73, ground - s * 0.02);
  g.scale(1 / sq, sq);
  g.translate(-w * 0.73, -(ground - s * 0.02));
  drawPiece(g, 'b', 'k', w * 0.73, ground - s * 0.42, s, { blink: blink(2.6), look: -1, mood: 'happy' });
  g.restore();
  // Crackling bolt between them.
  const cx = w * 0.5, cy = h * 0.5;
  const flick = Math.floor(t * 12);
  const r = rng(flick + 7);
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const pts = [];
  for (let i = 0; i <= 6; i++) pts.push([cx + (r() - 0.5) * s * 0.18, cy - s * 0.42 + (i / 6) * s * 0.84]);
  for (const [lw, col] of [[s * 0.075, INK], [s * 0.04, '#ffe066'], [s * 0.015, '#ffffff']]) {
    g.lineWidth = lw;
    g.strokeStyle = col;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
  g.restore();
}

// A 5 by 5 board with the piece in the middle and dots where it can go.
export function moveDiagram(canvas, type) {
  const { g, w } = fit(canvas);
  const n = 5, s = w / n;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    g.fillStyle = (r + c) % 2 ? '#5a5f9e' : '#b9c3ec';
    g.fillRect(c * s, r * s, s, s);
  }
  const pc = type === 'p' ? [2, 3] : [2, 2];
  const dots = [];
  const ray = (dx, dy) => { for (let k = 1; k < 5; k++) { const x = pc[0] + dx * k, y = pc[1] + dy * k; if (x < 0 || y < 0 || x >= n || y >= n) break; dots.push([x, y]); } };
  if (type === 'p') { dots.push([2, 2], [2, 1]); }
  if (type === 'n') for (const [dx, dy] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) dots.push([pc[0] + dx, pc[1] + dy]);
  if (type === 'b' || type === 'q') for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) ray(dx, dy);
  if (type === 'r' || type === 'q') for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ray(dx, dy);
  if (type === 'k') for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) dots.push([pc[0] + dx, pc[1] + dy]);
  for (const [x, y] of dots) {
    g.beginPath();
    g.arc((x + 0.5) * s, (y + 0.5) * s, s * 0.17, 0, TAU);
    g.fillStyle = '#5ff3ff';
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = INK;
    g.stroke();
  }
  if (type === 'p') {
    for (const x of [1, 3]) {
      g.save();
      g.translate((x + 0.5) * s, 2.5 * s);
      g.strokeStyle = '#ff5a4a';
      g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, s * 0.3, 0, TAU); g.stroke();
      g.restore();
    }
  }
  drawPiece(g, 'w', type, (pc[0] + 0.5) * s, (pc[1] + 0.5) * s, s);
}
