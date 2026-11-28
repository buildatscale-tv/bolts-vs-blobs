// The computer player: alpha-beta search with a transposition table, quiescence, null move,
// late move reductions, killer and history move order, and a tapered piece-square evaluation.
// Weak levels add noise to the root scores and sometimes play a random move.
import {
  WHITE, BLACK, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  F_CAPTURE, moveFrom, moveTo, movePromo, moveFlags,
} from './chess.js';

export const MATE = 30000;
const INF = 32000;
const MAX_PLY = 96;
const GEN = 256;

const VALUE = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];

// Piece-square tables, white's view, rank 8 first (a8..h8, then a7..h7, ...).
const PST_MG = [
  [],
  [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
];
const KING_EG = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
const PAWN_EG = [0, 0, 0, 0, 0, 0, 0, 0, 80, 80, 80, 80, 80, 80, 80, 80, 50, 50, 50, 50, 50, 50, 50, 50, 30, 30, 30, 30, 30, 30, 30, 30,
  20, 20, 20, 20, 20, 20, 20, 20, 10, 10, 10, 10, 10, 10, 10, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];

// Per piece code (color | type) and 0x88 square: [mg, eg] score from white's view.
const MG = new Int16Array(16 * 128), EG = new Int16Array(16 * 128);
for (let t = PAWN; t <= KING; t++) {
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) continue;
    const f = sq & 7, r = sq >> 4;
    const wi = (7 - r) * 8 + f, bi = r * 8 + f;
    const mgW = PST_MG[t][wi], mgB = PST_MG[t][bi];
    const egW = t === KING ? KING_EG[wi] : t === PAWN ? PAWN_EG[wi] : mgW;
    const egB = t === KING ? KING_EG[bi] : t === PAWN ? PAWN_EG[bi] : mgB;
    MG[(WHITE | t) * 128 + sq] = VALUE[t] + mgW;
    EG[(WHITE | t) * 128 + sq] = VALUE[t] + egW;
    MG[(BLACK | t) * 128 + sq] = -(VALUE[t] + mgB);
    EG[(BLACK | t) * 128 + sq] = -(VALUE[t] + egB);
  }
}

const wMax = new Int8Array(8), wMin = new Int8Array(8), bMax = new Int8Array(8), bMin = new Int8Array(8);
const wCount = new Int8Array(8), bCount = new Int8Array(8);

// Score from the side to move's view, in centipawns.
export function evaluate(c) {
  const b = c.board;
  let mg = 0, eg = 0, phase = 0;
  let wBish = 0, bBish = 0, wMat = 0, bMat = 0;
  wMax.fill(-1); bMax.fill(-1); wMin.fill(8); bMin.fill(8); wCount.fill(0); bCount.fill(0);
  for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p) continue;
    const i = p * 128 + sq;
    mg += MG[i];
    eg += EG[i];
    const t = p & 7;
    phase += PHASE[t];
    const f = sq & 7, r = sq >> 4;
    if (p & BLACK) {
      bMat += VALUE[t];
      if (t === BISHOP) bBish++;
      else if (t === PAWN) { bCount[f]++; if (r > bMax[f]) bMax[f] = r; if (r < bMin[f]) bMin[f] = r; }
    } else {
      wMat += VALUE[t];
      if (t === BISHOP) wBish++;
      else if (t === PAWN) { wCount[f]++; if (r > wMax[f]) wMax[f] = r; if (r < wMin[f]) wMin[f] = r; }
    }
  }
  if (phase > 24) phase = 24;
  let extra = 0;
  if (wBish >= 2) extra += 30;
  if (bBish >= 2) extra -= 30;
  let passEg = 0;
  for (let f = 0; f < 8; f++) {
    if (wCount[f] > 1) extra -= 12 * (wCount[f] - 1);
    if (bCount[f] > 1) extra += 12 * (bCount[f] - 1);
    if (wCount[f]) {
      const r = wMax[f];
      let passed = true;
      for (let g = f - 1; g <= f + 1 && passed; g++) if (g >= 0 && g < 8 && bCount[g] && bMax[g] > r) passed = false;
      if (passed) passEg += PASSED[r];
    }
    if (bCount[f]) {
      const r = bMin[f];
      let passed = true;
      for (let g = f - 1; g <= f + 1 && passed; g++) if (g >= 0 && g < 8 && wCount[g] && wMin[g] < r) passed = false;
      if (passed) passEg -= PASSED[7 - r];
    }
  }
  let score = ((mg + passEg * 0.5) * phase + (eg + passEg) * (24 - phase)) / 24 + extra;

  // Mop-up: the side that is well ahead drives the lone king to the edge and brings its own king close.
  const diff = wMat - bMat;
  if (phase <= 8 && Math.abs(diff) >= 300) {
    const wk = c.kings[0], bk = c.kings[1];
    const loser = diff > 0 ? bk : wk;
    const lf = loser & 7, lr = loser >> 4;
    const centre = Math.max(3 - lf, lf - 4) + Math.max(3 - lr, lr - 4);
    const near = 14 - (Math.abs((wk & 7) - (bk & 7)) + Math.abs((wk >> 4) - (bk >> 4)));
    const bonus = centre * 12 + near * 5;
    score += diff > 0 ? bonus : -bonus;
  }
  score = score | 0;
  return (c.side === WHITE ? score : -score) + 10;
}

// Transposition table, shared by all searches in this thread.
const TT_BITS = 19, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
let ttKey, ttMove, ttScore, ttDepth, ttFlag;
const EXACT = 1, LOWER = 2, UPPER = 3;
function ttInit() {
  if (ttKey) return;
  ttKey = new Uint32Array(TT_SIZE);
  ttMove = new Int32Array(TT_SIZE);
  ttScore = new Int16Array(TT_SIZE);
  ttDepth = new Int8Array(TT_SIZE);
  ttFlag = new Uint8Array(TT_SIZE);
}
export function clearTT() {
  if (!ttKey) return;
  ttKey.fill(0);
  ttFlag.fill(0);
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Searcher {
  constructor(c, opts) {
    ttInit();
    this.c = c;
    this.maxDepth = Math.min(opts.depth ?? 4, MAX_PLY - 8);
    this.time = opts.time || 0;
    this.noise = opts.noise || 0;
    this.random = opts.random || 0;
    this.rand = mulberry(opts.seed ?? (Date.now() ^ 0x5bd1e995));
    this.buf = new Int32Array(MAX_PLY * GEN);
    this.score = new Int32Array(MAX_PLY * GEN);
    this.killers = new Int32Array(MAX_PLY * 2);
    this.history = new Int32Array(16 * 128);
    this.nodes = 0;
    this.stop = false;
  }

  timeUp() {
    if (this.time && (this.nodes & 1023) === 0 && now() - this.t0 > this.time) this.stop = true;
    return this.stop;
  }

  run() {
    const c = this.c;
    this.t0 = now();
    const root = c.moves();
    if (!root.length) return null;
    if (root.length === 1) return { move: root[0], score: 0, depth: 0, nodes: 0, ms: 0 };
    if (this.random && this.rand() < this.random) {
      return { move: root[Math.floor(this.rand() * root.length)], score: 0, depth: 0, nodes: 0, ms: 0, random: true };
    }
    if (this.noise) return this.noisyRoot(root);

    let best = root[0], bestScore = 0, done = 0;
    for (let d = 1; d <= this.maxDepth; d++) {
      this.rootBest = 0;
      const s = this.negamax(d, -INF, INF, 0, true);
      if (this.stop && !this.rootBest) break;
      if (this.rootBest) { best = this.rootBest; bestScore = s; }
      if (this.stop) break;
      done = d;
      if (Math.abs(s) > MATE - 200) break;
      if (this.time && now() - this.t0 > this.time * 0.45) break;
    }
    return { move: best, score: bestScore, depth: done, nodes: this.nodes, ms: Math.round(now() - this.t0) };
  }

  // Weak levels: score every root move with a shallow full-width search, add noise, pick the best.
  noisyRoot(root) {
    const c = this.c;
    let best = root[0], bestV = -Infinity, bestS = 0;
    for (const m of root) {
      c.make(m);
      const s = -this.negamax(this.maxDepth - 1, -INF, INF, 1, true);
      c.unmake();
      const v = s + (this.rand() * 2 - 1) * this.noise;
      if (v > bestV) { bestV = v; best = m; bestS = s; }
    }
    return { move: best, score: bestS, depth: this.maxDepth, nodes: this.nodes, ms: Math.round(now() - this.t0) };
  }

  orderMoves(start, end, ttm, ply) {
    const b = this.c.board, buf = this.buf, sc = this.score;
    const k1 = this.killers[ply * 2], k2 = this.killers[ply * 2 + 1];
    for (let i = start; i < end; i++) {
      const m = buf[i];
      let s;
      if (m === ttm) s = 2000000;
      else if (moveFlags(m) & F_CAPTURE) {
        const victim = b[moveTo(m)] & 7 || PAWN;
        s = 1000000 + VALUE[victim] * 10 - VALUE[b[moveFrom(m)] & 7] / 10;
      } else if (movePromo(m) === QUEEN) s = 900000;
      else if (m === k1) s = 800000;
      else if (m === k2) s = 790000;
      else s = this.history[b[moveFrom(m)] * 128 + moveTo(m)];
      sc[i] = s;
    }
  }

  pick(i, end) {
    const buf = this.buf, sc = this.score;
    let bi = i, bs = sc[i];
    for (let j = i + 1; j < end; j++) if (sc[j] > bs) { bs = sc[j]; bi = j; }
    if (bi !== i) {
      const m = buf[i]; buf[i] = buf[bi]; buf[bi] = m;
      const s = sc[i]; sc[i] = sc[bi]; sc[bi] = s;
    }
    return buf[i];
  }

  hasPieces(side) {
    const b = this.c.board;
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (p && (p & BLACK) === side && (p & 7) !== PAWN && (p & 7) !== KING) return true;
    }
    return false;
  }

  negamax(depth, alpha, beta, ply, allowNull) {
    const c = this.c;
    if (ply > 0) {
      if (c.half >= 100 || c.repetitions() > 1 || c.insufficient()) return 0;
      // A mate found nearer the root is always better.
      const ma = -MATE + ply, mb = MATE - ply - 1;
      if (ma > alpha) { alpha = ma; if (alpha >= beta) return alpha; }
      if (mb < beta) { beta = mb; if (alpha >= beta) return beta; }
    }
    const us = c.side;
    const inCheck = c.attacked(c.kings[us >> 3], us ^ BLACK);
    if (inCheck && ply < this.maxDepth * 2 + 4) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    this.nodes++;
    if (this.timeUp()) return 0;
    if (ply >= MAX_PLY - 2) return evaluate(c);

    const idx = c.lo & TT_MASK;
    let ttm = 0;
    if (ttKey[idx] === c.hi && ttFlag[idx]) {
      ttm = ttMove[idx];
      if (ply > 0 && ttDepth[idx] >= depth) {
        let s = ttScore[idx];
        if (s > MATE - 1000) s -= ply;
        else if (s < -MATE + 1000) s += ply;
        const f = ttFlag[idx];
        if (f === EXACT || (f === LOWER && s >= beta) || (f === UPPER && s <= alpha)) return s;
      }
    }

    const pv = beta - alpha > 1;
    if (allowNull && !inCheck && !pv && depth >= 3 && Math.abs(beta) < MATE - 1000 && this.hasPieces(us) && evaluate(c) >= beta) {
      c.makeNull();
      const s = -this.negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
      c.unmakeNull();
      if (this.stop) return 0;
      if (s >= beta) return beta;
    }

    const start = ply * GEN;
    const end = c.gen(this.buf, start, false);
    this.orderMoves(start, end, ttm, ply);
    const origAlpha = alpha;
    let best = -INF, bestMove = 0, legal = 0;
    for (let i = start; i < end; i++) {
      const m = this.pick(i, end);
      c.make(m);
      if (c.attacked(c.kings[us >> 3], c.side)) { c.unmake(); continue; }
      legal++;
      const quiet = !(moveFlags(m) & F_CAPTURE) && !movePromo(m);
      let s;
      if (legal === 1) s = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let r = 0;
        if (depth >= 3 && legal > 3 && quiet && !inCheck && this.score[i] < 790000 &&
            !c.attacked(c.kings[c.side >> 3], us)) r = legal > 8 ? 2 : 1;
        s = -this.negamax(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && r) s = -this.negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && s < beta) s = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      }
      c.unmake();
      if (this.stop) return 0;
      if (s > best) {
        best = s;
        bestMove = m;
        if (ply === 0) this.rootBest = m;
        if (s > alpha) {
          alpha = s;
          if (s >= beta) {
            if (quiet) {
              if (this.killers[ply * 2] !== m) {
                this.killers[ply * 2 + 1] = this.killers[ply * 2];
                this.killers[ply * 2] = m;
              }
              const h = c.board[moveFrom(m)] * 128 + moveTo(m);
              this.history[h] = Math.min(700000, this.history[h] + depth * depth);
            }
            break;
          }
        }
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;

    let store = best;
    if (store > MATE - 1000) store += ply;
    else if (store < -MATE + 1000) store -= ply;
    ttKey[idx] = c.hi;
    ttMove[idx] = bestMove;
    ttScore[idx] = store;
    ttDepth[idx] = depth;
    ttFlag[idx] = best >= beta ? LOWER : best > origAlpha ? EXACT : UPPER;
    return best;
  }

  quiesce(alpha, beta, ply) {
    const c = this.c;
    this.nodes++;
    if (this.timeUp()) return 0;
    const stand = evaluate(c);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply >= MAX_PLY - 2) return stand;
    const start = ply * GEN;
    const end = c.gen(this.buf, start, true);
    this.orderMoves(start, end, 0, ply);
    const us = c.side, b = c.board;
    for (let i = start; i < end; i++) {
      const m = this.pick(i, end);
      const victim = b[moveTo(m)] & 7 || PAWN;
      if (!movePromo(m) && stand + VALUE[victim] + 200 < alpha) continue;
      c.make(m);
      if (c.attacked(c.kings[us >> 3], c.side)) { c.unmake(); continue; }
      const s = -this.quiesce(-beta, -alpha, ply + 1);
      c.unmake();
      if (this.stop) return 0;
      if (s > alpha) {
        alpha = s;
        if (s >= beta) return s;
      }
    }
    return alpha;
  }
}

// opts: { depth, time (ms, 0 = no limit), noise (centipawns), random (0..1), seed }
export function search(chess, opts = {}) {
  return new Searcher(chess, opts).run();
}

export const LEVELS = [
  { level: 1, depth: 1, noise: 240, random: 0.2 },
  { level: 2, depth: 2, noise: 90, random: 0.05 },
  { level: 3, depth: 3, noise: 25 },
  { level: 4, depth: 7, time: 900 },
  { level: 5, depth: 40, time: 2400 },
];

export const HINT = { depth: 8, time: 900 };
