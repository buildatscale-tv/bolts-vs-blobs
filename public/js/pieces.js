// Chess pieces for Bolts vs Blobs: chrome Robots ('w') and slime Aliens ('b').
// All art is in square units: (0, 0) is the square center and 1 is the square side.

export const INK = '#1b1030';

const TAU = Math.PI * 2;
const CYAN = '#5ff3ff';
const LENS = '#0d1833';
const GUM = '#2a0b33';
const RGB = { cyan: '95,243,255', amber: '255,180,58', lime: '156,240,74' };
const BULB = {
  amber: ['#fff7d9', '#ffb43a', '#d9700f'],
  cyan: ['#f0ffff', '#5ff3ff', '#139fc4'],
  lime: ['#f6ffd0', '#9cf04a', '#4c9a1c'],
};
// Stops across a metal part: dim left edge, bright highlight, darker reflection band, rim light.
const CHROME_AT = [0, 0.14, 0.27, 0.42, 0.62, 0.8, 0.93, 1];
const CHROME = [
  ['#aab9d0', '#eef3fb', '#ffffff', '#e2e9f4', '#bfcadc', '#97a8c3', '#adbbd1', '#cfd9e8'],
  ['#7f90ae', '#c3cee0', '#dfe6f1', '#b9c5d9', '#97a7c2', '#71829f', '#8494b1', '#a3b1c8'],
];
const SLIME = [
  ['#c49af9', '#8a4fd8', '#4b2391'],
  ['#a273e8', '#6b36bd', '#3a1878'],
  ['#7d4bcc', '#4a2290', '#260d55'],
];
const LID_BOT = '#c9d3e4';
const LID_GOO = '#7a42cc';

// side: 'w' Robots or 'b' Aliens. type: p n b r q k. (cx, cy): square center. size: square side in px.
// pose: { blink 0..1, look -1..1, mood 'idle' | 'happy' | 'scared', glow 0..1 }.
// Squares under 56 px skip fine details (rivets, seams, lashes) so small pieces stay clean.
export function drawPiece(ctx, side, type, cx, cy, size, pose = {}) {
  const art = (side === 'b' ? ALIEN : ROBOT)[type];
  if (!art || !(size > 0)) return;
  const P = {
    W: Math.max(1.4, size * 0.034) / size,
    small: size < 56,
    blink: clamp(+pose.blink || 0, 0, 1),
    look: clamp(+pose.look || 0, -1, 1),
    mood: pose.mood === 'happy' || pose.mood === 'scared' ? pose.mood : 'idle',
    glow: clamp(+pose.glow || 0, 0, 1),
  };
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size, size);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  art(ctx, P);
  ctx.restore();
}

// ---------- Shapes ----------
function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
function circ(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}
function ell(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// A polygon with rounded corners. A point may carry its own radius as a third value.
function poly(ctx, pts, r = 0) {
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    ctx.arcTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, p[2] ?? r);
  }
  ctx.closePath();
}
// A soft closed curve that uses the points as control points.
function smooth(ctx, pts) {
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}
// A closed tube outline along pts, half width w0 at the start to w1 at the round tip.
function taper(ctx, pts, w0, w1) {
  const n = pts.length, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const w = w0 + (w1 - w0) * (i / (n - 1));
    L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]);
    R.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  ctx.beginPath();
  ctx.moveTo(R[0][0], R[0][1]);
  ctx.lineTo(L[0][0], L[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(L[i][0], L[i][1]);
  const e = pts[n - 1];
  const a = Math.atan2(L[n - 1][1] - e[1], L[n - 1][0] - e[0]);
  ctx.arc(e[0], e[1], w1, a, a - Math.PI, true);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
}
// Points along a curling line: starts at angle a0 and turns by `turn` in all. s = -1 mirrors it.
function curlPts(x, y, s, len, a0, turn, n = 9) {
  const pts = [[x, y]];
  let a = a0;
  for (let i = 1; i <= n; i++) {
    a += (turn * 2 * i) / (n * (n + 1));
    x += s * Math.cos(a) * (len / n);
    y += Math.sin(a) * (len / n);
    pts.push([x, y]);
  }
  return pts;
}

// ---------- Paint ----------
function line(ctx, P, k = 0.6, color = INK) {
  ctx.lineWidth = P.W * k;
  ctx.strokeStyle = color;
  ctx.stroke();
}
function dot(ctx, x, y, r, fill) {
  circ(ctx, x, y, r);
  ctx.fillStyle = fill;
  ctx.fill();
}
function shine(ctx, x, y, rx, ry, rot = -0.6, a = 0.8) {
  ell(ctx, x, y, rx, ry, rot);
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  ctx.fill();
}
// A soft round glow. screen: brighten what is under it instead of tinting it.
function halo(ctx, x, y, r, rgb, a, screen = false) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.45, `rgba(${rgb},${a * 0.45})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  circ(ctx, x, y, r);
  ctx.fillStyle = g;
  const op = ctx.globalCompositeOperation;
  if (screen) ctx.globalCompositeOperation = 'screen';
  ctx.fill();
  ctx.globalCompositeOperation = op;
}
// Soft light from the upper left and shade at the lower right, over the current path.
function shade(ctx, x, y, r, k = 1) {
  const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.05, x, y, r * 1.25);
  g.addColorStop(0, `rgba(255,255,255,${0.42 * k})`);
  g.addColorStop(0.35, 'rgba(255,255,255,0.05)');
  g.addColorStop(0.7, 'rgba(27,16,48,0)');
  g.addColorStop(1, `rgba(27,16,48,${0.36 * k})`);
  ctx.fillStyle = g;
  ctx.fill();
}
// Polished metal: bright bands across from x0 to x1, then the soft light.
function chrome(ctx, x0, x1, cy, r, tone = 0) {
  const c = CHROME[tone];
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  for (let i = 0; i < c.length; i++) g.addColorStop(CHROME_AT[i], c[i]);
  ctx.fillStyle = g;
  ctx.fill();
  shade(ctx, (x0 + x1) / 2, cy, r, 0.8);
}
function chromeBall(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.04, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.3, '#eaf0f9');
  g.addColorStop(0.72, '#bcc8db');
  g.addColorStop(1, '#8394b3');
  ctx.fillStyle = g;
  ctx.fill();
}
function slime(ctx, x, y, r, tone = 0) {
  const c = SLIME[tone];
  const g = ctx.createRadialGradient(x - r * 0.38, y - r * 0.45, r * 0.04, x, y, r * 1.2);
  g.addColorStop(0, c[0]);
  g.addColorStop(0.45, c[1]);
  g.addColorStop(1, c[2]);
  ctx.fillStyle = g;
  ctx.fill();
}
function glowFill(ctx, x, y, r, col) {
  const c = BULB[col];
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.05, x, y, r * 1.1);
  g.addColorStop(0, c[0]);
  g.addColorStop(0.45, c[1]);
  g.addColorStop(1, c[2]);
  ctx.fillStyle = g;
  ctx.fill();
}

// Parts share one outline: every part is stroked thick in ink first, then all are painted on top.
// A part with th > 0 is a line of that width.
function build(ctx, P, parts) {
  ctx.strokeStyle = INK;
  for (const p of parts) {
    p.path();
    ctx.lineWidth = (p.th || 0) + P.W * 1.7;
    ctx.stroke();
  }
  for (const p of parts) {
    p.path();
    p.paint();
  }
}

// A glowing light. tip: it sits on the outline, so it gets the thick outer ink.
function bulb(ctx, P, x, y, r, col = 'amber', tip = false) {
  halo(ctx, x, y, r * (2.3 + P.glow * 1.6), RGB[col], 0.32 + P.glow * 0.45);
  circ(ctx, x, y, r);
  if (tip) line(ctx, P, 1.7);
  glowFill(ctx, x, y, r, col);
  if (tip || !P.small) line(ctx, P, 0.55);
  dot(ctx, x - r * 0.32, y - r * 0.36, r * 0.32, 'rgba(255,255,255,0.9)');
}
function rivet(ctx, P, x, y, r = 0.011) {
  if (P.small) return;
  dot(ctx, x, y, r, '#7d8eac');
  dot(ctx, x - r * 0.3, y - r * 0.35, r * 0.5, '#ffffff');
}
function spot(ctx, x, y, r) {
  dot(ctx, x, y, r, '#9cf04a');
  dot(ctx, x - r * 0.3, y - r * 0.35, r * 0.38, 'rgba(240,255,200,0.9)');
}

// ---------- Eyes and mouths ----------
// Lids close from the top for a blink; a cheek lid pushes up from below when happy.
function lids(ctx, P, x, y, R, color) {
  const b = P.blink, happy = P.mood === 'happy';
  if (b < 0.04 && !happy) return;
  ctx.save();
  circ(ctx, x, y, R);
  ctx.clip();
  ctx.fillStyle = color;
  if (b >= 0.92) {
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
    ctx.beginPath();
    ctx.moveTo(x - R * 0.78, y - R * 0.05);
    ctx.quadraticCurveTo(x, y + R * 0.5, x + R * 0.78, y - R * 0.05);
    line(ctx, P, 0.75);
    ctx.restore();
    return;
  }
  if (b >= 0.04) {
    const ly = y - R * 1.15 + R * 2.2 * b;
    ctx.beginPath();
    ctx.moveTo(x - R * 1.2, y - R * 1.3);
    ctx.lineTo(x + R * 1.2, y - R * 1.3);
    ctx.lineTo(x + R * 1.2, ly - R * 0.25);
    ctx.quadraticCurveTo(x, ly + R * 0.3, x - R * 1.2, ly - R * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + R * 1.2, ly - R * 0.25);
    ctx.quadraticCurveTo(x, ly + R * 0.3, x - R * 1.2, ly - R * 0.25);
    line(ctx, P, 0.6);
  }
  if (happy) {
    ctx.beginPath();
    ctx.moveTo(x - R * 1.2, y + R * 1.3);
    ctx.lineTo(x - R * 1.2, y + R * 0.62);
    ctx.quadraticCurveTo(x, y - R * 0.2, x + R * 1.2, y + R * 0.62);
    ctx.lineTo(x + R * 1.2, y + R * 1.3);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - R * 1.2, y + R * 0.62);
    ctx.quadraticCurveTo(x, y - R * 0.2, x + R * 1.2, y + R * 0.62);
    line(ctx, P, 0.6);
  }
  ctx.restore();
}

// A round camera eye: chrome bezel, dark lens, glowing cyan iris.
function lensEye(ctx, P, x, y, r, bezel = 1.28) {
  const scared = P.mood === 'scared';
  const R = scared ? r * 1.12 : r;
  halo(ctx, x, y, R * (1.9 + P.glow * 1.1), RGB.cyan, 0.28 + P.glow * 0.5);
  if (bezel) {
    circ(ctx, x, y, R * bezel);
    chromeBall(ctx, x, y, R * bezel);
    line(ctx, P, 0.6);
  }
  circ(ctx, x, y, R);
  const g = ctx.createRadialGradient(x, y - R * 0.3, R * 0.1, x, y, R);
  g.addColorStop(0, '#24406f');
  g.addColorStop(1, '#0a1430');
  ctx.fillStyle = g;
  ctx.fill();
  const px = x + P.look * R * 0.3, py = y + R * 0.05;
  const ir = scared ? R * 0.42 : R * 0.66;
  const gi = ctx.createRadialGradient(px, py, 0, px, py, ir);
  gi.addColorStop(0, '#f4ffff');
  gi.addColorStop(0.3, CYAN);
  gi.addColorStop(0.75, '#1fb3d6');
  gi.addColorStop(1, 'rgba(31,179,214,0)');
  circ(ctx, px, py, ir);
  ctx.fillStyle = gi;
  ctx.fill();
  dot(ctx, px, py, ir * (scared ? 0.32 : 0.28), '#0a1430');
  dot(ctx, x - R * 0.4, y - R * 0.42, R * 0.2, 'rgba(255,255,255,0.95)');
  if (!P.small) dot(ctx, x + R * 0.36, y + R * 0.34, R * 0.08, 'rgba(255,255,255,0.8)');
  lids(ctx, P, x, y, R, LID_BOT);
  circ(ctx, x, y, R);
  line(ctx, P, 0.6);
}

// A dark visor band with two LED eyes.
function visor(ctx, P, x, y, hw, hh, sp, er) {
  rr(ctx, x - hw, y - hh, hw * 2, hh * 2, hh * 0.95);
  const g = ctx.createLinearGradient(0, y - hh, 0, y + hh);
  g.addColorStop(0, '#2b4a7c');
  g.addColorStop(0.5, '#122347');
  g.addColorStop(1, '#0a1430');
  ctx.fillStyle = g;
  ctx.fill();
  line(ctx, P, 0.7);
  const lx = P.look * hw * 0.16;
  for (const s of [-1, 1]) {
    halo(ctx, x + s * sp + lx, y, er * (2.4 + P.glow * 1.4), RGB.cyan, 0.3 + P.glow * 0.45);
    ledEye(ctx, P, x + s * sp + lx, y, er);
  }
  // Glass glint.
  ctx.beginPath();
  ctx.moveTo(x - hw + hh * 0.7, y - hh * 0.55);
  ctx.lineTo(x - hw * 0.35, y - hh * 0.55);
  ctx.lineWidth = hh * 0.22;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.stroke();
}
function ledEye(ctx, P, x, y, r) {
  ctx.strokeStyle = CYAN;
  ctx.fillStyle = CYAN;
  if (P.blink >= 0.85) {
    ctx.beginPath();
    ctx.moveTo(x - r * 0.75, y + r * 0.1);
    ctx.lineTo(x + r * 0.75, y + r * 0.1);
    ctx.lineWidth = r * 0.5;
    ctx.stroke();
  } else if (P.mood === 'happy') {
    ctx.beginPath();
    ctx.arc(x, y + r * 0.6, r * 0.85, Math.PI * 1.1, Math.PI * 1.9);
    ctx.lineWidth = r * 0.6;
    ctx.stroke();
    ctx.lineWidth = r * 0.2;
    ctx.strokeStyle = '#eaffff';
    ctx.stroke();
  } else if (P.mood === 'scared') {
    circ(ctx, x, y, r * 0.95);
    ctx.lineWidth = r * 0.42;
    ctx.stroke();
    dot(ctx, x, y, r * 0.24, '#eaffff');
  } else {
    const h = r * Math.max(0.2, 1 - P.blink);
    rr(ctx, x - r * 0.62, y - h, r * 1.24, h * 2, r * 0.62);
    ctx.fill();
    rr(ctx, x - r * 0.3, y - h * 0.7, r * 0.6, h * 1.2, r * 0.3);
    ctx.fillStyle = '#eaffff';
    ctx.fill();
  }
}

// A slimy alien eye: pale eyeball, lime iris, round pupil.
function gooEye(ctx, P, x, y, r, lid = LID_GOO) {
  const scared = P.mood === 'scared';
  const R = scared ? r * 1.12 : r;
  circ(ctx, x, y, R);
  const g = ctx.createRadialGradient(x - R * 0.3, y - R * 0.35, R * 0.1, x, y, R);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.7, '#f3fbe4');
  g.addColorStop(1, '#c9dcae');
  ctx.fillStyle = g;
  ctx.fill();
  const px = x + P.look * R * 0.34, py = y + R * 0.08;
  const ir = scared ? R * 0.36 : R * 0.6;
  circ(ctx, px, py, ir);
  const gi = ctx.createRadialGradient(px - ir * 0.3, py - ir * 0.3, ir * 0.1, px, py, ir);
  gi.addColorStop(0, '#e9ffb0');
  gi.addColorStop(0.55, '#9cf04a');
  gi.addColorStop(1, '#4f9e1f');
  ctx.fillStyle = gi;
  ctx.fill();
  if (P.glow > 0) halo(ctx, px, py, ir * 1.5, '230,255,160', P.glow * 0.7, true);
  dot(ctx, px, py, ir * (scared ? 0.5 : 0.52), INK);
  dot(ctx, px - ir * 0.36, py - ir * 0.4, ir * 0.3, '#ffffff');
  lids(ctx, P, x, y, R, lid);
  circ(ctx, x, y, R);
  line(ctx, P, 0.6);
  // Selected: a neon ring around the eye.
  if (P.glow > 0) {
    circ(ctx, x, y, R + P.W * 0.75);
    ctx.lineWidth = P.W * (0.35 + P.glow * 0.45);
    ctx.strokeStyle = `rgba(196,255,120,${0.45 + P.glow * 0.55})`;
    ctx.stroke();
  }
}

// A cyan LED mouth in a dark slot.
function botMouth(ctx, P, x, y, w) {
  const m = P.mood;
  const h = m === 'happy' ? w * 0.8 : w * 0.52;
  rr(ctx, x - w, y - h / 2, w * 2, h, h / 2);
  ctx.fillStyle = LENS;
  ctx.fill();
  line(ctx, P, 0.5);
  ctx.beginPath();
  if (m === 'happy') {
    ctx.moveTo(x - w * 0.68, y - h * 0.12);
    ctx.quadraticCurveTo(x, y + h * 0.62, x + w * 0.68, y - h * 0.12);
  } else if (m === 'scared') {
    for (let i = 0; i <= 4; i++) ctx.lineTo(x - w * 0.64 + i * w * 0.32, y + (i % 2 ? -1 : 1) * h * 0.14);
  } else {
    ctx.moveTo(x - w * 0.6, y - h * 0.05);
    ctx.quadraticCurveTo(x, y + h * 0.3, x + w * 0.6, y - h * 0.05);
  }
  ctx.lineWidth = h * 0.3;
  ctx.strokeStyle = CYAN;
  ctx.stroke();
}

function gooMouth(ctx, P, x, y, w) {
  const m = P.mood;
  if (m === 'happy') {
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(x - w, y - w * 0.15);
      ctx.quadraticCurveTo(x, y + w * 1.3, x + w, y - w * 0.15);
      ctx.closePath();
    };
    path();
    ctx.fillStyle = GUM;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ell(ctx, x, y + w * 0.62, w * 0.5, w * 0.3);
    ctx.fillStyle = '#ff7fae';
    ctx.fill();
    ctx.restore();
    path();
    line(ctx, P, 0.6);
  } else if (m === 'scared') {
    ell(ctx, x, y + w * 0.12, w * 0.3, w * 0.4);
    ctx.fillStyle = GUM;
    ctx.fill();
    line(ctx, P, 0.6);
  } else {
    ctx.beginPath();
    ctx.moveTo(x - w * 0.72, y);
    ctx.quadraticCurveTo(x, y + w * 0.55, x + w * 0.72, y);
    line(ctx, P, 0.7);
  }
}

// ---------- Bases ----------
const DISC_Y = 0.312;

// The robots' hover disc, with rim lights and a glowing emitter.
function hoverBase(ctx, P, rx) {
  const y0 = DISC_Y, ry = 0.036, t = 0.026;
  build(ctx, P, [
    {
      path: () => {
        ctx.beginPath();
        ctx.ellipse(0, y0, rx, ry, 0, Math.PI, 0);
        ctx.lineTo(rx, y0 + t);
        ctx.ellipse(0, y0 + t, rx, ry, 0, 0, Math.PI);
        ctx.closePath();
      },
      paint: () => {
        chrome(ctx, -rx, rx, y0, rx, 1);
        line(ctx, P, 0.55);
      },
    },
  ]);
  ell(ctx, 0, y0, rx, ry);
  const g = ctx.createLinearGradient(-rx, 0, rx, 0);
  g.addColorStop(0, '#c3cee0');
  g.addColorStop(0.3, '#f4f8ff');
  g.addColorStop(1, '#a9b7cd');
  ctx.fillStyle = g;
  ctx.fill();
  line(ctx, P, 0.5);
  ell(ctx, 0, y0, rx * 0.5, ry * 0.52);
  const ge = ctx.createRadialGradient(0, y0, 0, 0, y0, rx * 0.5);
  ge.addColorStop(0, '#f0ffff');
  ge.addColorStop(0.5, CYAN);
  ge.addColorStop(1, '#1d9fc4');
  ctx.fillStyle = ge;
  ctx.fill();
  line(ctx, P, 0.4);
  for (const k of [-0.62, 0, 0.62]) {
    const lx = k * rx, ly = y0 + t * 0.5 + ry * Math.sqrt(1 - k * k);
    dot(ctx, lx, ly, 0.012, '#ffb43a');
    if (!P.small) dot(ctx, lx - 0.004, ly - 0.004, 0.005, '#fff3c8');
  }
}

// The cyan beam between a robot body (bottom at y) and its disc.
function jet(ctx, P, y, hw) {
  const a = 0.6 + P.glow * 0.35;
  const g = ctx.createLinearGradient(0, y, 0, DISC_Y);
  g.addColorStop(0, `rgba(190,252,255,${a})`);
  g.addColorStop(1, `rgba(95,243,255,${a * 0.3})`);
  ctx.beginPath();
  ctx.moveTo(-hw, y);
  ctx.lineTo(hw, y);
  ctx.lineTo(hw * 1.4, DISC_Y);
  ctx.lineTo(-hw * 1.4, DISC_Y);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-hw * 0.4, y);
  ctx.lineTo(hw * 0.4, y);
  ctx.lineTo(hw * 0.55, DISC_Y);
  ctx.lineTo(-hw * 0.55, DISC_Y);
  ctx.closePath();
  ctx.fillStyle = `rgba(235,255,255,${a * 0.8})`;
  ctx.fill();
}

// The aliens' slime puddle, as a part so the body can melt into it.
function puddle(ctx, P, rx) {
  const y = 0.322, ry = 0.05;
  const pts = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    const w = 1 + 0.05 * Math.sin(a * 3 + 1.3) + 0.04 * Math.sin(a * 5 + 0.4);
    pts.push([Math.cos(a) * rx * w, y + Math.sin(a) * ry * (1 + 0.12 * Math.sin(a * 4))]);
  }
  return {
    path: () => smooth(ctx, pts),
    paint: () => {
      slime(ctx, -rx * 0.2, y - ry, rx, 1);
      ell(ctx, -rx * 0.35, y - ry * 0.25, rx * 0.35, ry * 0.28, -0.05);
      ctx.fillStyle = 'rgba(214,190,255,0.35)';
      ctx.fill();
      dot(ctx, rx * 0.62, y + ry * 0.15, 0.014, '#9cf04a');
      dot(ctx, -rx * 0.7, y + ry * 0.3, 0.01, '#9cf04a');
      if (!P.small) {
        dot(ctx, rx * 0.62 - 0.004, y + ry * 0.15 - 0.005, 0.005, '#f4ffd0');
        dot(ctx, rx * 0.42, y + ry * 0.45, 0.007, '#c4f58a');
      }
    },
  };
}

// Both queens share the crown: five tips with an orb on each.
const CROWN_TIPS = [[-0.215, -0.298], [-0.11, -0.336], [0, -0.352], [0.11, -0.336], [0.215, -0.298]];
const CROWN_VALLEYS = [[-0.158, -0.243], [-0.055, -0.256], [0.055, -0.256], [0.158, -0.243]];
function crownPts() {
  const pts = [[-0.185, -0.2]];
  CROWN_TIPS.forEach((t, i) => {
    pts.push([t[0], t[1], 0.005]);
    if (CROWN_VALLEYS[i]) pts.push([...CROWN_VALLEYS[i], 0.012]);
  });
  pts.push([0.185, -0.2]);
  return pts;
}

// Both kings share the cross: bar half width a, arms to x = ±b, arm band from y0 to y1.
function crossPts(bottom) {
  const a = 0.042, b = 0.122, top = -0.424, y0 = -0.372, y1 = -0.31;
  return [
    [-a, bottom], [-a, y1], [-b, y1], [-b, y0], [-a, y0], [-a, top],
    [a, top], [a, y0], [b, y0], [b, y1], [a, y1], [a, bottom],
  ];
}

// A hanging drip from (x, y), len long.
function drip(ctx, x, y, len, r) {
  const by = y + len - r;
  ctx.beginPath();
  ctx.moveTo(x - r * 1.1, y);
  ctx.bezierCurveTo(x - r * 0.45, y + len * 0.3, x - r, by - r * 0.6, x - r, by);
  ctx.arc(x, by, r, Math.PI, 0, true);
  ctx.bezierCurveTo(x + r, by - r * 0.6, x + r * 0.45, y + len * 0.3, x + r * 1.1, y);
  ctx.closePath();
}

// ---------- Robots ----------
const ROBOT = {
  // A round hover drone with one big eye and a tiny antenna.
  p(ctx, P) {
    const cy = 0.05, R = 0.148;
    hoverBase(ctx, P, 0.17);
    jet(ctx, P, 0.235, 0.04);
    build(ctx, P, [
      { path: () => rr(ctx, -0.188, cy - 0.032, 0.376, 0.064, 0.03), paint: () => (chrome(ctx, -0.188, 0.188, cy, 0.2, 1), line(ctx, P)) },
      { path: () => poly(ctx, [[-0.066, 0.16], [0.066, 0.16], [0.046, 0.238], [-0.046, 0.238]], 0.014), paint: () => (chrome(ctx, -0.066, 0.066, 0.2, 0.08, 1), line(ctx, P)) },
      {
        th: 0.024,
        path: () => {
          ctx.beginPath();
          ctx.moveTo(0.012, cy - R + 0.02);
          ctx.lineTo(0.04, cy - R - 0.042);
        },
        paint: () => {
          ctx.lineWidth = 0.024;
          ctx.strokeStyle = '#aebbd0';
          ctx.stroke();
        },
      },
      { path: () => circ(ctx, 0, cy, R), paint: () => (chromeBall(ctx, 0, cy, R), line(ctx, P)) },
    ]);
    bulb(ctx, P, 0.042, cy - R - 0.05, 0.025, 'amber', true);
    for (const s of [-1, 1]) {
      rr(ctx, s * 0.188 - (s > 0 ? 0.02 : 0), cy - 0.022, 0.02, 0.044, 0.01);
      ctx.fillStyle = '#ffb43a';
      ctx.fill();
      line(ctx, P, 0.4);
    }
    ctx.beginPath();
    ctx.ellipse(0, cy + 0.02, R * 0.96, R * 0.55, 0, Math.PI * 0.12, Math.PI * 0.88);
    line(ctx, P, 0.45, 'rgba(27,16,48,0.55)');
    shine(ctx, -0.085, cy - 0.095, 0.034, 0.018, -0.7, 0.9);
    lensEye(ctx, P, 0, cy - 0.01, P.small ? 0.064 : 0.068, P.small ? 1.2 : 1.26);
    if (P.mood !== 'idle') botMouth(ctx, P, 0, cy + 0.112, 0.036);
    rivet(ctx, P, -0.12, cy + 0.07);
    rivet(ctx, P, 0.12, cy + 0.07);
  },

  // A boxy tank tower: battlement top, visor slit, tread pods.
  r(ctx, P) {
    hoverBase(ctx, P, 0.25);
    jet(ctx, P, 0.255, 0.11);
    const crown = [
      [-0.225, -0.15], [-0.225, -0.305], [-0.125, -0.305], [-0.125, -0.228, 0.006], [-0.05, -0.228, 0.006], [-0.05, -0.305],
      [0.05, -0.305], [0.05, -0.228, 0.006], [0.125, -0.228, 0.006], [0.125, -0.305], [0.225, -0.305], [0.225, -0.15],
    ];
    const pod = (s) => () => rr(ctx, s < 0 ? -0.248 : 0.173, 0.085, 0.075, 0.165, 0.035);
    build(ctx, P, [
      { path: pod(-1), paint: () => (chrome(ctx, -0.25, -0.17, 0.15, 0.1, 1), line(ctx, P)) },
      { path: pod(1), paint: () => (chrome(ctx, 0.17, 0.25, 0.15, 0.1, 1), line(ctx, P)) },
      { path: () => poly(ctx, [[-0.18, -0.14], [0.18, -0.14], [0.2, 0.255], [-0.2, 0.255]], 0.035), paint: () => (chrome(ctx, -0.2, 0.2, 0.0, 0.26), line(ctx, P)) },
      { path: () => poly(ctx, crown, 0.014), paint: () => (chrome(ctx, -0.225, 0.225, -0.25, 0.2), line(ctx, P)) },
      { path: () => rr(ctx, -0.24, -0.172, 0.48, 0.05, 0.022), paint: () => (chrome(ctx, -0.24, 0.24, -0.16, 0.2, 1), line(ctx, P)) },
    ]);
    if (!P.small) {
      ctx.beginPath();
      for (const s of [-1, 1]) for (const y of [0.125, 0.16, 0.195, 0.23]) {
        ctx.moveTo(s * 0.244, y);
        ctx.lineTo(s * 0.205, y);
      }
      line(ctx, P, 0.45);
      ctx.beginPath();
      for (const s of [-1, 1]) {
        ctx.moveTo(s * 0.135, 0.085);
        ctx.lineTo(s * 0.145, 0.235);
      }
      line(ctx, P, 0.45, 'rgba(27,16,48,0.5)');
    }
    bulb(ctx, P, 0, -0.266, 0.02);
    visor(ctx, P, 0, -0.065, 0.152, 0.05, 0.068, 0.028);
    botMouth(ctx, P, 0, 0.035, 0.05);
    for (const x of [-0.07, 0, 0.07]) bulb(ctx, P, x, 0.15, 0.019);
    shine(ctx, -0.16, -0.1, 0.012, 0.03, 0, 0.7);
    rivet(ctx, P, -0.16, 0.225);
    rivet(ctx, P, 0.16, 0.225);
    rivet(ctx, P, -0.19, -0.147);
    rivet(ctx, P, 0.19, -0.147);
    rivet(ctx, P, 0, -0.147);
  },

  // A mech horse head facing left: plates, fin mane, glowing eye.
  n(ctx, P) {
    hoverBase(ctx, P, 0.24);
    jet(ctx, P, 0.262, 0.1);
    const fins = [
      [[0.07, -0.25], [0.125, -0.17], [0.2, -0.26]],
      [[0.115, -0.16], [0.16, -0.065], [0.24, -0.13]],
      [[0.145, -0.055], [0.18, 0.045], [0.262, -0.005]],
      [[0.165, 0.04], [0.19, 0.15], [0.27, 0.11]],
    ];
    const parts = fins.map((f) => ({
      path: () => poly(ctx, f, 0.012),
      paint: () => (chrome(ctx, 0.07, 0.27, -0.05, 0.2, 1), line(ctx, P)),
    }));
    parts.push(
      { path: () => poly(ctx, [[-0.005, -0.245], [0.04, -0.34], [0.09, -0.235]], 0.012), paint: () => (chrome(ctx, -0.01, 0.09, -0.29, 0.06, 1), line(ctx, P)) },
      {
        path: () => poly(ctx, [[-0.17, 0.262], [0.19, 0.262], [0.18, 0.1], [0.145, -0.04], [0.085, -0.14], [-0.04, -0.07], [-0.1, 0.04], [-0.16, 0.15]], 0.035),
        paint: () => (chrome(ctx, -0.17, 0.19, 0.06, 0.24), line(ctx, P)),
      },
      {
        path: () => poly(ctx, [[0.105, -0.12], [0.115, -0.2], [0.065, -0.268], [-0.04, -0.272], [-0.15, -0.2], [-0.12, -0.08], [-0.02, -0.045]], 0.04),
        paint: () => (chrome(ctx, -0.15, 0.115, -0.17, 0.15), line(ctx, P)),
      },
      {
        path: () => poly(ctx, [[-0.29, -0.172], [-0.11, -0.218], [-0.08, -0.07], [-0.272, -0.052]], 0.045),
        paint: () => (chrome(ctx, -0.29, -0.08, -0.14, 0.12), line(ctx, P)),
      },
      { path: () => rr(ctx, -0.2, 0.21, 0.41, 0.052, 0.024), paint: () => (chrome(ctx, -0.2, 0.21, 0.23, 0.2, 1), line(ctx, P)) },
    );
    build(ctx, P, parts);
    // Cable lights in the mane fins.
    for (const f of fins) {
      const bx = (f[0][0] + f[1][0]) / 2, by = (f[0][1] + f[1][1]) / 2;
      ctx.beginPath();
      ctx.moveTo(bx + 0.01, by);
      ctx.lineTo(f[2][0] - (f[2][0] - bx) * 0.3, f[2][1] - (f[2][1] - by) * 0.3);
      ctx.lineWidth = 0.014;
      ctx.strokeStyle = CYAN;
      ctx.stroke();
    }
    if (!P.small) {
      ctx.beginPath();
      ctx.moveTo(-0.06, 0.03);
      ctx.quadraticCurveTo(0.05, 0.0, 0.13, 0.03);
      ctx.moveTo(-0.12, 0.13);
      ctx.quadraticCurveTo(0.02, 0.1, 0.165, 0.13);
      line(ctx, P, 0.45, 'rgba(27,16,48,0.5)');
      ctx.beginPath();
      ctx.moveTo(0.02, -0.26);
      ctx.lineTo(0.04, -0.31);
      line(ctx, P, 0.45, 'rgba(27,16,48,0.5)');
    }
    // Nostril and mouth seam.
    ell(ctx, -0.255, -0.14, 0.012, 0.018, -0.2);
    ctx.fillStyle = LENS;
    ctx.fill();
    ctx.beginPath();
    if (P.mood === 'happy') {
      ctx.moveTo(-0.27, -0.09);
      ctx.quadraticCurveTo(-0.2, -0.06, -0.14, -0.1);
    } else if (P.mood === 'scared') {
      ctx.moveTo(-0.27, -0.08);
      ctx.lineTo(-0.2, -0.078);
    } else {
      ctx.moveTo(-0.272, -0.085);
      ctx.lineTo(-0.16, -0.082);
    }
    line(ctx, P, 0.6);
    if (P.mood === 'scared') {
      ell(ctx, -0.235, -0.07, 0.022, 0.016);
      ctx.fillStyle = LENS;
      ctx.fill();
      line(ctx, P, 0.5);
    }
    bulb(ctx, P, 0.035, -0.105, 0.019);
    bulb(ctx, P, -0.08, 0.17, 0.02);
    shine(ctx, -0.07, -0.245, 0.03, 0.012, -0.35, 0.8);
    lensEye(ctx, P, -0.045, -0.178, 0.036);
  },

  // A slim bot with a pointed dome, a notch and a light on the tip.
  b(ctx, P) {
    hoverBase(ctx, P, 0.2);
    jet(ctx, P, 0.255, 0.075);
    const dome = () => {
      ctx.beginPath();
      ctx.moveTo(-0.122, 0.0);
      ctx.bezierCurveTo(-0.16, -0.12, -0.09, -0.24, 0, -0.318);
      ctx.quadraticCurveTo(0.08, -0.25, 0.113, -0.172);
      ctx.lineTo(-0.02, -0.196);
      ctx.lineTo(0.127, -0.1);
      ctx.bezierCurveTo(0.145, -0.06, 0.14, -0.03, 0.122, 0.0);
      ctx.closePath();
    };
    build(ctx, P, [
      {
        path: () => {
          ctx.beginPath();
          ctx.moveTo(-0.15, 0.258);
          ctx.quadraticCurveTo(-0.07, 0.2, -0.078, 0.03);
          ctx.lineTo(0.078, 0.03);
          ctx.quadraticCurveTo(0.07, 0.2, 0.15, 0.258);
          ctx.closePath();
        },
        paint: () => (chrome(ctx, -0.15, 0.15, 0.15, 0.16), line(ctx, P)),
      },
      { path: () => rr(ctx, -0.142, -0.018, 0.284, 0.06, 0.03), paint: () => (chrome(ctx, -0.142, 0.142, 0.01, 0.15, 1), line(ctx, P)) },
      { path: dome, paint: () => (chrome(ctx, -0.15, 0.15, -0.14, 0.2), line(ctx, P)) },
    ]);
    bulb(ctx, P, 0, -0.338, 0.03, 'amber', true);
    // Glow in the notch.
    ctx.beginPath();
    ctx.moveTo(-0.005, -0.192);
    ctx.lineTo(0.1, -0.165);
    ctx.lineWidth = 0.008;
    ctx.strokeStyle = CYAN;
    ctx.stroke();
    visor(ctx, P, 0, -0.065, 0.094, 0.034, 0.043, 0.02);
    bulb(ctx, P, 0, 0.125, 0.021);
    if (!P.small) {
      ctx.beginPath();
      ctx.moveTo(-0.05, 0.05);
      ctx.quadraticCurveTo(-0.05, 0.2, -0.1, 0.245);
      ctx.moveTo(0.05, 0.05);
      ctx.quadraticCurveTo(0.05, 0.2, 0.1, 0.245);
      line(ctx, P, 0.45, 'rgba(27,16,48,0.45)');
      for (const x of [-0.1, -0.05, 0.05, 0.1]) rivet(ctx, P, x, 0.012);
    }
    if (P.mood !== 'idle') botMouth(ctx, P, 0, -0.012, 0.03);
    shine(ctx, -0.07, -0.17, 0.014, 0.05, 0.35, 0.75);
  },

  // Tall, with an antenna crown of five glowing tips.
  q(ctx, P) {
    hoverBase(ctx, P, 0.235);
    jet(ctx, P, 0.255, 0.11);
    const parts = [
      {
        path: () => poly(ctx, crownPts(), 0.01),
        paint: () => {
          chrome(ctx, -0.22, 0.22, -0.27, 0.2, P.small ? 0 : 1);
          line(ctx, P);
          if (P.small) return;
          ctx.beginPath();
          for (const [tx, ty] of CROWN_TIPS) {
            ctx.moveTo(tx * 0.55, -0.215);
            ctx.lineTo(tx * 0.96, ty + 0.03);
          }
          line(ctx, P, 0.5, 'rgba(27,16,48,0.6)');
        },
      },
    ];
    parts.push(
      {
        path: () => {
          ctx.beginPath();
          ctx.moveTo(-0.08, 0.02);
          ctx.quadraticCurveTo(-0.09, 0.17, -0.2, 0.258);
          ctx.lineTo(0.2, 0.258);
          ctx.quadraticCurveTo(0.09, 0.17, 0.08, 0.02);
          ctx.closePath();
        },
        paint: () => (chrome(ctx, -0.2, 0.2, 0.15, 0.2), line(ctx, P)),
      },
      { path: () => rr(ctx, -0.112, -0.03, 0.224, 0.055, 0.027), paint: () => (chrome(ctx, -0.112, 0.112, 0.0, 0.12, 1), line(ctx, P)) },
      {
        path: () => {
          ctx.beginPath();
          ctx.moveTo(-0.172, -0.21);
          ctx.bezierCurveTo(-0.178, -0.1, -0.12, -0.022, 0, -0.022);
          ctx.bezierCurveTo(0.12, -0.022, 0.178, -0.1, 0.172, -0.21);
          ctx.closePath();
        },
        paint: () => (chrome(ctx, -0.178, 0.178, -0.12, 0.17), line(ctx, P)),
      },
      { path: () => rr(ctx, -0.188, -0.238, 0.376, 0.05, 0.022), paint: () => (chrome(ctx, -0.188, 0.188, -0.22, 0.2, 1), line(ctx, P)) },
    );
    build(ctx, P, parts);
    CROWN_TIPS.forEach(([tx, ty]) => bulb(ctx, P, tx, ty, 0.034, 'cyan', true));
    bulb(ctx, P, 0, -0.213, 0.021);
    for (const s of [-1, 1]) {
      lensEye(ctx, P, s * 0.064, -0.125, 0.034, P.small ? 0 : 1.3);
      if (!P.small) {
        ctx.beginPath();
        ctx.moveTo(s * 0.098, -0.15);
        ctx.lineTo(s * 0.118, -0.165);
        ctx.moveTo(s * 0.104, -0.135);
        ctx.lineTo(s * 0.128, -0.142);
        line(ctx, P, 0.6);
      }
    }
    botMouth(ctx, P, 0, -0.06, 0.03);
    bulb(ctx, P, 0, 0.15, 0.022);
    if (!P.small) {
      ctx.beginPath();
      ctx.moveTo(-0.06, 0.04);
      ctx.quadraticCurveTo(-0.07, 0.18, -0.13, 0.25);
      ctx.moveTo(0.06, 0.04);
      ctx.quadraticCurveTo(0.07, 0.18, 0.13, 0.25);
      line(ctx, P, 0.45, 'rgba(27,16,48,0.45)');
    }
    shine(ctx, -0.12, -0.17, 0.012, 0.03, 0.4, 0.75);
  },

  // The boss bot: chunky shoulders, big visor, cross beacon on top.
  k(ctx, P) {
    hoverBase(ctx, P, 0.27);
    jet(ctx, P, 0.255, 0.13);
    halo(ctx, 0, -0.355, 0.15 + P.glow * 0.08, RGB.amber, 0.35 + P.glow * 0.4);
    build(ctx, P, [
      { path: () => poly(ctx, crossPts(-0.27), 0.014), paint: () => (glowFill(ctx, 0, -0.35, 0.11, 'amber'), line(ctx, P)) },
      { path: () => rr(ctx, -0.062, -0.284, 0.124, 0.03, 0.012), paint: () => (chrome(ctx, -0.062, 0.062, -0.27, 0.06, 1), line(ctx, P)) },
      { path: () => poly(ctx, [[-0.16, -0.05], [0.16, -0.05], [0.2, 0.255], [-0.2, 0.255]], 0.045), paint: () => (chrome(ctx, -0.2, 0.2, 0.08, 0.24), line(ctx, P)) },
      { path: () => circ(ctx, -0.2, -0.01, 0.078), paint: () => (chromeBall(ctx, -0.2, -0.01, 0.078), line(ctx, P)) },
      { path: () => circ(ctx, 0.2, -0.01, 0.078), paint: () => (chromeBall(ctx, 0.2, -0.01, 0.078), line(ctx, P)) },
      { path: () => rr(ctx, -0.165, -0.262, 0.33, 0.222, 0.055), paint: () => (chrome(ctx, -0.165, 0.165, -0.16, 0.2), line(ctx, P)) },
    ]);
    if (!P.small) {
      ctx.beginPath();
      ctx.moveTo(-0.022, -0.412);
      ctx.lineTo(-0.022, -0.39);
      ctx.moveTo(-0.09, -0.35);
      ctx.lineTo(-0.06, -0.35);
      line(ctx, P, 0.6, 'rgba(255,255,255,0.75)');
    }
    visor(ctx, P, 0, -0.163, 0.135, 0.054, 0.064, 0.032);
    botMouth(ctx, P, 0, -0.08, 0.05);
    for (const s of [-1, 1]) {
      rr(ctx, s * 0.165 - (s > 0 ? 0 : 0.026), -0.192, 0.026, 0.06, 0.012);
      chrome(ctx, s * 0.165 - 0.03, s * 0.165 + 0.03, -0.165, 0.04, 1);
      line(ctx, P, 0.55);
      bulb(ctx, P, s * 0.2, -0.01, 0.022);
    }
    rr(ctx, -0.1, 0.03, 0.2, 0.12, 0.03);
    chrome(ctx, -0.1, 0.1, 0.09, 0.1, 1);
    line(ctx, P, 0.55);
    for (const x of [-0.05, 0, 0.05]) bulb(ctx, P, x, 0.09, 0.02);
    if (!P.small) {
      ctx.beginPath();
      ctx.moveTo(-0.175, 0.2);
      ctx.lineTo(0.175, 0.2);
      line(ctx, P, 0.45, 'rgba(27,16,48,0.5)');
      for (const x of [-0.14, 0.14]) rivet(ctx, P, x, 0.23);
      for (const x of [-0.13, 0.13]) rivet(ctx, P, x, -0.232);
    }
    shine(ctx, -0.13, -0.215, 0.012, 0.03, 0.2, 0.8);
  },
};

// ---------- Aliens ----------
const ALIEN = {
  // A small blob with two eyes on top.
  p(ctx, P) {
    const eyes = [[-0.066, -0.074, 0.056], [0.07, -0.084, 0.054]];
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(-0.185, 0.322);
      ctx.bezierCurveTo(-0.15, 0.22, -0.172, 0.09, -0.132, -0.005);
      ctx.bezierCurveTo(-0.09, -0.085, 0.09, -0.085, 0.132, -0.005);
      ctx.bezierCurveTo(0.172, 0.09, 0.15, 0.22, 0.185, 0.322);
      ctx.closePath();
    };
    build(ctx, P, [
      puddle(ctx, P, 0.21),
      ...eyes.map(([x, y, r]) => ({ path: () => circ(ctx, x, y, r + 0.016), paint: () => slime(ctx, x, y, r + 0.02) })),
      { path: body, paint: () => slime(ctx, 0, 0.1, 0.2) },
    ]);
    spot(ctx, -0.115, 0.17, 0.024);
    spot(ctx, 0.12, 0.09, 0.017);
    spot(ctx, 0.07, 0.24, 0.02);
    shine(ctx, -0.085, 0.012, 0.028, 0.016, -0.9, 0.75);
    eyes.forEach(([x, y, r]) => gooEye(ctx, P, x, y, r));
    gooMouth(ctx, P, 0, 0.088, 0.048);
  },

  // A bumpy slime hive tower with an eye in its window.
  r(ctx, P) {
    const tower = [];
    for (let i = 0; i <= 7; i++) {
      const y = -0.13 + (i / 7) * 0.46;
      tower.push([-(0.168 + (y + 0.13) * 0.08 + 0.013 * Math.sin(y * 40 + 0.3)), y]);
    }
    for (let i = 7; i >= 0; i--) {
      const y = -0.13 + (i / 7) * 0.46;
      tower.push([0.168 + (y + 0.13) * 0.08 + 0.013 * Math.sin(y * 40 + 1.9), y]);
    }
    const lip = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      lip.push([Math.cos(a) * 0.238 * (1 + 0.035 * Math.sin(a * 4)), -0.132 + Math.sin(a) * 0.05]);
    }
    const merlon = (x) => () => rr(ctx, x, -0.302, 0.1, 0.2, 0.05);
    build(ctx, P, [
      puddle(ctx, P, 0.255),
      { path: () => smooth(ctx, tower), paint: () => slime(ctx, -0.02, 0.06, 0.26, 1) },
      { path: merlon(-0.225), paint: () => slime(ctx, -0.175, -0.25, 0.08) },
      { path: merlon(-0.05), paint: () => slime(ctx, 0, -0.25, 0.08) },
      { path: merlon(0.125), paint: () => slime(ctx, 0.175, -0.25, 0.08) },
      { path: () => smooth(ctx, lip), paint: () => (slime(ctx, 0, -0.14, 0.24), line(ctx, P, 0.6)) },
    ]);
    for (const [x, len, r] of [[-0.135, 0.11, 0.025], [0.15, 0.085, 0.021]]) {
      drip(ctx, x, -0.1, len, r);
      slime(ctx, x - r, -0.1, len + r, 0);
      line(ctx, P, 0.5);
      dot(ctx, x - r * 0.35, -0.1 + len - r * 1.3, r * 0.3, 'rgba(255,255,255,0.8)');
    }
    if (!P.small) {
      for (const [x, y] of [[-0.125, 0.02], [0.125, 0.0], [-0.11, 0.24], [0.135, 0.2], [0.115, 0.1]]) {
        ell(ctx, x, y, 0.022, 0.016);
        ctx.fillStyle = '#34156c';
        ctx.fill();
        ell(ctx, x + 0.004, y + 0.005, 0.014, 0.008);
        ctx.fillStyle = 'rgba(180,140,255,0.5)';
        ctx.fill();
      }
    }
    spot(ctx, -0.13, 0.14, 0.02);
    spot(ctx, 0.1, 0.27, 0.016);
    spot(ctx, -0.17, -0.25, 0.014);
    // Window with the eye.
    const arch = (k) => {
      ctx.beginPath();
      ctx.moveTo(-0.072 - k, 0.135);
      ctx.lineTo(-0.072 - k, 0.03);
      ctx.arc(0, 0.03, 0.072 + k, Math.PI, 0);
      ctx.lineTo(0.072 + k, 0.135);
      ctx.closePath();
    };
    arch(0.022);
    slime(ctx, 0, 0.0, 0.12);
    line(ctx, P, 0.6);
    arch(0);
    const g = ctx.createRadialGradient(0, 0.05, 0.01, 0, 0.05, 0.1);
    g.addColorStop(0, '#3d1777');
    g.addColorStop(1, '#170631');
    ctx.fillStyle = g;
    ctx.fill();
    line(ctx, P, 0.6);
    gooEye(ctx, P, 0, 0.055, 0.05);
    gooMouth(ctx, P, 0, 0.2, 0.05);
    shine(ctx, -0.12, -0.17, 0.03, 0.012, -0.2, 0.7);
  },

  // A space sea-horse dragon facing left, with a fin mane.
  n(ctx, P) {
    const peaks = [[0.1, -0.31], [0.205, -0.215], [0.258, -0.1], [0.278, 0.03], [0.258, 0.15], [0.205, 0.24]];
    const vals = [[0.14, -0.235], [0.2, -0.13], [0.225, -0.025], [0.225, 0.085], [0.195, 0.175]];
    const fin = () => {
      ctx.beginPath();
      ctx.moveTo(0.04, -0.22);
      ctx.lineTo(peaks[0][0], peaks[0][1]);
      for (let i = 1; i < peaks.length; i++) ctx.quadraticCurveTo(vals[i - 1][0], vals[i - 1][1], peaks[i][0], peaks[i][1]);
      ctx.lineTo(0.15, 0.27);
      ctx.lineTo(0.12, 0.0);
      ctx.closePath();
    };
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(-0.165, 0.31);
      ctx.bezierCurveTo(-0.235, 0.2, -0.19, 0.07, -0.1, 0.0);
      ctx.bezierCurveTo(-0.06, -0.035, -0.03, -0.08, -0.02, -0.12);
      ctx.lineTo(0.1, -0.2);
      ctx.bezierCurveTo(0.165, -0.08, 0.2, 0.1, 0.18, 0.31);
      ctx.closePath();
    };
    const snout = [[-0.03, -0.172], [-0.1, -0.155], [-0.17, -0.137], [-0.235, -0.12]];
    const stalk = [[-0.01, -0.24], [-0.03, -0.28], [-0.05, -0.305]];
    build(ctx, P, [
      puddle(ctx, P, 0.24),
      {
        path: fin,
        paint: () => {
          glowFill(ctx, 0.16, -0.05, 0.26, 'lime');
          ctx.beginPath();
          for (const [x, y] of peaks) {
            ctx.moveTo(0.11, y * 0.55 + 0.01);
            ctx.lineTo(x - 0.018, y + (y < 0 ? 0.02 : -0.01));
          }
          line(ctx, P, 0.45, '#4c9a1c');
        },
      },
      { th: 0.022, path: () => (ctx.beginPath(), ctx.moveTo(...stalk[0]), ctx.quadraticCurveTo(...stalk[1], ...stalk[2])), paint: () => ((ctx.lineWidth = 0.022), (ctx.strokeStyle = '#8a4fd8'), ctx.stroke()) },
      { path: body, paint: () => slime(ctx, -0.02, 0.05, 0.25) },
      { path: () => taper(ctx, snout, 0.044, 0.03), paint: () => slime(ctx, -0.15, -0.17, 0.12) },
      { path: () => ell(ctx, -0.24, -0.118, 0.026, 0.042, -0.25), paint: () => (slime(ctx, -0.245, -0.13, 0.05), line(ctx, P, 0.55)) },
      { path: () => ell(ctx, 0.025, -0.185, 0.112, 0.094, -0.25), paint: () => slime(ctx, 0.0, -0.2, 0.12) },
    ]);
    // Belly rings.
    ctx.save();
    body();
    ctx.clip();
    ell(ctx, -0.17, 0.15, 0.075, 0.17, -0.25);
    ctx.fillStyle = 'rgba(205,170,255,0.45)';
    ctx.fill();
    ctx.beginPath();
    for (const y of [0.03, 0.09, 0.15, 0.21, 0.27]) {
      ctx.moveTo(-0.24, y + 0.02);
      ctx.quadraticCurveTo(-0.17, y + 0.035, -0.1, y - 0.01);
    }
    line(ctx, P, 0.45, 'rgba(27,16,48,0.45)');
    ctx.restore();
    spot(ctx, 0.07, 0.04, 0.022);
    spot(ctx, 0.11, 0.17, 0.018);
    spot(ctx, 0.04, 0.25, 0.015);
    spot(ctx, 0.1, -0.21, 0.014);
    // Tube mouth.
    ell(ctx, -0.246, -0.116, 0.01, P.mood === 'scared' ? 0.026 : 0.019, -0.25);
    ctx.fillStyle = GUM;
    ctx.fill();
    if (P.mood === 'happy') {
      ctx.beginPath();
      ctx.moveTo(-0.215, -0.085);
      ctx.quadraticCurveTo(-0.17, -0.07, -0.135, -0.1);
      line(ctx, P, 0.6);
    }
    shine(ctx, -0.02, -0.25, 0.03, 0.013, -0.3, 0.75);
    gooEye(ctx, P, -0.053, -0.312, 0.026);
    gooEye(ctx, P, 0.035, -0.19, 0.052);
  },

  // A tall squid seer: pointed head with a slit, a third eye, tentacles at the base.
  b(ctx, P) {
    const mantle = () => {
      ctx.beginPath();
      ctx.moveTo(-0.13, 0.165);
      ctx.bezierCurveTo(-0.17, 0.02, -0.11, -0.2, 0, -0.31);
      ctx.quadraticCurveTo(0.08, -0.24, 0.113, -0.165);
      ctx.lineTo(-0.02, -0.19);
      ctx.lineTo(0.128, -0.095);
      ctx.bezierCurveTo(0.148, -0.03, 0.165, 0.06, 0.13, 0.165);
      ctx.quadraticCurveTo(0, 0.2, -0.13, 0.165);
      ctx.closePath();
    };
    const tents = [
      curlPts(-0.1, 0.15, 1, 0.2, Math.PI * 0.62, 2.2),
      curlPts(0.1, 0.15, -1, 0.2, Math.PI * 0.62, 2.2),
      curlPts(-0.045, 0.16, 1, 0.19, Math.PI * 0.55, -2.0),
      curlPts(0.045, 0.16, -1, 0.19, Math.PI * 0.55, -2.0),
    ];
    build(ctx, P, [
      puddle(ctx, P, 0.23),
      ...tents.map((pts) => ({ path: () => taper(ctx, pts, 0.036, 0.012), paint: () => slime(ctx, 0, 0.2, 0.2, 1) })),
      { path: mantle, paint: () => slime(ctx, 0, -0.05, 0.25) },
    ]);
    if (!P.small) {
      for (const pts of tents) for (let i = 3; i < pts.length - 1; i += 2) dot(ctx, pts[i][0], pts[i][1], 0.008, 'rgba(225,205,255,0.8)');
    }
    bulb(ctx, P, 0, -0.33, 0.03, 'lime', true);
    // Glow in the slit.
    ctx.beginPath();
    ctx.moveTo(-0.005, -0.186);
    ctx.lineTo(0.1, -0.16);
    ctx.lineWidth = 0.008;
    ctx.strokeStyle = '#9cf04a';
    ctx.stroke();
    spot(ctx, -0.07, -0.16, 0.02);
    spot(ctx, -0.105, -0.05, 0.015);
    spot(ctx, 0.1, -0.04, 0.016);
    shine(ctx, -0.06, -0.22, 0.012, 0.04, 0.45, 0.75);
    gooEye(ctx, P, 0, -0.05, 0.03);
    gooEye(ctx, P, -0.06, 0.055, 0.046);
    gooEye(ctx, P, 0.06, 0.055, 0.046);
    gooMouth(ctx, P, 0, 0.13, 0.03);
  },

  // Tall, with a crown of fins that end in glowing orbs.
  q(ctx, P) {
    // A fan of fins: scalloped between the tips.
    const fan = () => {
      ctx.beginPath();
      ctx.moveTo(-0.13, -0.15);
      ctx.quadraticCurveTo(-0.17, -0.2, CROWN_TIPS[0][0], CROWN_TIPS[0][1]);
      for (let i = 1; i < 5; i++) {
        const [vx, vy] = CROWN_VALLEYS[i - 1];
        ctx.quadraticCurveTo(vx, vy + 0.035, CROWN_TIPS[i][0], CROWN_TIPS[i][1]);
      }
      ctx.quadraticCurveTo(0.17, -0.2, 0.13, -0.15);
      ctx.closePath();
    };
    const gown = () => {
      ctx.beginPath();
      ctx.moveTo(-0.075, -0.02);
      ctx.quadraticCurveTo(-0.095, 0.15, -0.21, 0.29);
      ctx.quadraticCurveTo(-0.16, 0.33, -0.105, 0.3);
      ctx.quadraticCurveTo(-0.05, 0.335, 0, 0.302);
      ctx.quadraticCurveTo(0.05, 0.335, 0.105, 0.3);
      ctx.quadraticCurveTo(0.16, 0.33, 0.21, 0.29);
      ctx.quadraticCurveTo(0.095, 0.15, 0.075, -0.02);
      ctx.closePath();
    };
    const ruff = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      ruff.push([Math.cos(a) * 0.125 * (i % 2 ? 0.86 : 1.06), -0.01 + Math.sin(a) * 0.036 * (i % 2 ? 0.8 : 1.15)]);
    }
    build(ctx, P, [
      puddle(ctx, P, 0.25),
      {
        path: fan,
        paint: () => {
          slime(ctx, 0, -0.26, 0.2, P.small ? 0 : 1);
          if (P.small) return;
          ctx.beginPath();
          for (const [tx, ty] of CROWN_TIPS) {
            ctx.moveTo(tx * 0.4, -0.19);
            ctx.lineTo(tx * 0.96, ty + 0.03);
          }
          line(ctx, P, 0.7, '#9cf04a');
        },
      },
      { path: gown, paint: () => slime(ctx, 0, 0.1, 0.24) },
      { path: () => smooth(ctx, ruff), paint: () => (glowFill(ctx, 0, -0.02, 0.13, 'lime'), line(ctx, P, 0.55)) },
      { path: () => ell(ctx, 0, -0.125, 0.15, 0.106), paint: () => slime(ctx, 0, -0.13, 0.16) },
    ]);
    CROWN_TIPS.forEach(([tx, ty]) => bulb(ctx, P, tx, ty, 0.034, 'lime', true));
    spot(ctx, -0.1, 0.17, 0.02);
    spot(ctx, 0.07, 0.22, 0.018);
    spot(ctx, 0.04, 0.09, 0.014);
    spot(ctx, -0.11, -0.19, 0.012);
    shine(ctx, -0.075, -0.19, 0.03, 0.013, -0.35, 0.75);
    gooEye(ctx, P, -0.085, -0.12, 0.033);
    gooEye(ctx, P, 0.085, -0.12, 0.033);
    gooEye(ctx, P, 0, -0.145, 0.043);
    if (!P.small) {
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 0.112, -0.142);
        ctx.lineTo(s * 0.13, -0.155);
        ctx.moveTo(s * 0.117, -0.128);
        ctx.lineTo(s * 0.138, -0.132);
        line(ctx, P, 0.6);
      }
    }
    gooMouth(ctx, P, 0, -0.07, 0.035);
  },

  // The emperor: big head, cross-shaped crest, small cape.
  k(ctx, P) {
    halo(ctx, 0, -0.355, 0.15 + P.glow * 0.08, RGB.lime, 0.32 + P.glow * 0.4);
    const cape = () => {
      ctx.beginPath();
      ctx.moveTo(-0.12, -0.06);
      ctx.bezierCurveTo(-0.2, 0.04, -0.255, 0.18, -0.27, 0.3);
      ctx.quadraticCurveTo(-0.22, 0.33, -0.18, 0.305);
      ctx.lineTo(0.18, 0.305);
      ctx.quadraticCurveTo(0.22, 0.33, 0.27, 0.3);
      ctx.bezierCurveTo(0.255, 0.18, 0.2, 0.04, 0.12, -0.06);
      ctx.closePath();
    };
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(-0.105, -0.06);
      ctx.quadraticCurveTo(-0.125, 0.15, -0.175, 0.31);
      ctx.lineTo(0.175, 0.31);
      ctx.quadraticCurveTo(0.125, 0.15, 0.105, -0.06);
      ctx.closePath();
    };
    const lapel = (s) => () => poly(ctx, [[s * 0.07, -0.05], [s * 0.215, -0.135], [s * 0.18, 0.01]], 0.015);
    build(ctx, P, [
      puddle(ctx, P, 0.275),
      { path: () => poly(ctx, crossPts(-0.25), 0.02), paint: () => (glowFill(ctx, 0, -0.355, 0.11, 'lime'), line(ctx, P, 0.55)) },
      {
        path: cape,
        paint: () => {
          slime(ctx, 0, 0.05, 0.3, 2);
          ctx.save();
          cape();
          ctx.clip();
          ctx.lineWidth = 0.03;
          ctx.strokeStyle = '#9cf04a';
          ctx.stroke();
          ctx.restore();
          cape();
        },
      },
      { path: lapel(-1), paint: () => (slime(ctx, -0.15, -0.08, 0.1, 2), line(ctx, P, 0.55)) },
      { path: lapel(1), paint: () => (slime(ctx, 0.15, -0.08, 0.1, 2), line(ctx, P, 0.55)) },
      { path: body, paint: () => slime(ctx, 0, 0.1, 0.24) },
      { path: () => ell(ctx, 0, -0.155, 0.162, 0.12), paint: () => slime(ctx, 0, -0.155, 0.17) },
    ]);
    if (!P.small) {
      ctx.beginPath();
      ctx.moveTo(-0.02, -0.41);
      ctx.lineTo(-0.02, -0.39);
      ctx.moveTo(-0.085, -0.348);
      ctx.lineTo(-0.06, -0.348);
      line(ctx, P, 0.6, 'rgba(255,255,255,0.75)');
    }
    bulb(ctx, P, 0, 0.0, 0.026, 'lime');
    spot(ctx, -0.08, 0.15, 0.02);
    spot(ctx, 0.08, 0.24, 0.017);
    spot(ctx, 0.12, -0.225, 0.016);
    spot(ctx, -0.13, -0.115, 0.013);
    shine(ctx, -0.085, -0.235, 0.035, 0.014, -0.3, 0.75);
    gooEye(ctx, P, -0.07, -0.148, 0.047);
    gooEye(ctx, P, 0.07, -0.148, 0.047);
    gooEye(ctx, P, 0, -0.218, 0.03);
    gooMouth(ctx, P, 0, -0.078, 0.05);
  },
};
