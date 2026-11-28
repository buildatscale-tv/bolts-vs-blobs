// Chess rules: board, legal moves, check, mate, draws, FEN, SAN and UCI.
// No DOM, so the tests and the computer player (web worker) use the same code.
// The board is 0x88: square = rank * 16 + file, a1 = 0, h8 = 0x77.

export const WHITE = 0, BLACK = 8;
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const F_CAPTURE = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8;

export const moveFrom = (m) => m & 127;
export const moveTo = (m) => (m >> 7) & 127;
export const movePromo = (m) => (m >> 14) & 7;
export const moveFlags = (m) => (m >> 17) & 15;
const encode = (from, to, promo, flags) => from | (to << 7) | (promo << 14) | (flags << 17);

export const TYPE_CHARS = '.pnbrqk';
export const sqName = (sq) => 'abcdefgh'[sq & 7] + ((sq >> 4) + 1);
export const sqParse = (s) => (s.charCodeAt(0) - 97) + (s.charCodeAt(1) - 49) * 16;
export const onBoard = (sq) => sq >= 0 && !(sq & 0x88);
export const isLightSquare = (sq) => (((sq >> 4) + (sq & 7)) & 1) === 1;

export const KNIGHT_D = [31, 33, 14, 18, -31, -33, -14, -18];
export const KING_D = [1, -1, 16, -16, 15, 17, -15, -17];
export const ROOK_D = [1, -1, 16, -16];
export const BISHOP_D = [15, 17, -15, -17];

const MAX_PLY = 4096;
const GEN_SIZE = 256;

// Castling rights: 1 = white king side, 2 = white queen side, 4 = black king side, 8 = black queen side.
const castleMask = new Uint8Array(128).fill(15);
castleMask[0x04] = 15 & ~3;
castleMask[0x07] = 15 & ~1;
castleMask[0x00] = 15 & ~2;
castleMask[0x74] = 15 & ~12;
castleMask[0x77] = 15 & ~4;
castleMask[0x70] = 15 & ~8;

// Zobrist keys, two 32-bit halves, from a fixed seed so hashes are the same everywhere.
let seed = 0x2545f491;
function rnd() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed >>> 0;
}
const ZP_LO = new Uint32Array(16 * 128), ZP_HI = new Uint32Array(16 * 128);
for (let i = 0; i < ZP_LO.length; i++) { ZP_LO[i] = rnd(); ZP_HI[i] = rnd(); }
const ZC_LO = new Uint32Array(16), ZC_HI = new Uint32Array(16);
for (let i = 0; i < 16; i++) { ZC_LO[i] = rnd(); ZC_HI[i] = rnd(); }
const ZE_LO = new Uint32Array(8), ZE_HI = new Uint32Array(8);
for (let i = 0; i < 8; i++) { ZE_LO[i] = rnd(); ZE_HI[i] = rnd(); }
const ZS_LO = rnd(), ZS_HI = rnd();

export class Chess {
  constructor(fen = START_FEN) {
    this.board = new Int8Array(128);
    this.kings = [0, 0];
    this.uMove = new Int32Array(MAX_PLY);
    this.uCap = new Int8Array(MAX_PLY);
    this.uCastle = new Uint8Array(MAX_PLY);
    this.uEp = new Int16Array(MAX_PLY);
    this.uHalf = new Int16Array(MAX_PLY);
    this.uLo = new Uint32Array(MAX_PLY);
    this.uHi = new Uint32Array(MAX_PLY);
    this.histLo = new Uint32Array(MAX_PLY + 1);
    this.histHi = new Uint32Array(MAX_PLY + 1);
    this.buf = new Int32Array(GEN_SIZE * 4);
    this.load(fen);
  }

  load(fen) {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) throw new Error('Bad FEN: ' + fen);
    this.board.fill(0);
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('Bad FEN board: ' + fen);
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const t = TYPE_CHARS.indexOf(ch.toLowerCase());
        if (t < 1 || f > 7) throw new Error('Bad FEN piece: ' + fen);
        const sq = (7 - r) * 16 + f;
        const p = (ch === ch.toLowerCase() ? BLACK : WHITE) | t;
        this.board[sq] = p;
        if (t === KING) this.kings[p >> 3 ? 1 : 0] = sq;
        f++;
      }
    }
    this.side = parts[1] === 'b' ? BLACK : WHITE;
    this.castling = 0;
    if (parts[2].includes('K')) this.castling |= 1;
    if (parts[2].includes('Q')) this.castling |= 2;
    if (parts[2].includes('k')) this.castling |= 4;
    if (parts[2].includes('q')) this.castling |= 8;
    this.ep = parts[3] && parts[3] !== '-' ? sqParse(parts[3]) : -1;
    this.half = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
    this.full = parts[5] ? parseInt(parts[5], 10) || 1 : 1;
    this.ply = 0;
    this.log = [];
    this.startFen = fen;
    this.computeHash();
    this.histLo[0] = this.lo;
    this.histHi[0] = this.hi;
  }

  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 16 + f];
        if (!p) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        const ch = TYPE_CHARS[p & 7];
        s += p & BLACK ? ch : ch.toUpperCase();
      }
      if (empty) s += empty;
      if (r) s += '/';
    }
    let c = '';
    if (this.castling & 1) c += 'K';
    if (this.castling & 2) c += 'Q';
    if (this.castling & 4) c += 'k';
    if (this.castling & 8) c += 'q';
    return `${s} ${this.side === WHITE ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
  }

  // An en passant square counts in the hash only when a pawn of the side to move could take on it.
  epCan(ep, side) {
    const b = this.board;
    if (side === WHITE) {
      return (!((ep - 15) & 0x88) && b[ep - 15] === (WHITE | PAWN)) || (!((ep - 17) & 0x88) && b[ep - 17] === (WHITE | PAWN));
    }
    return (!((ep + 15) & 0x88) && b[ep + 15] === (BLACK | PAWN)) || (!((ep + 17) & 0x88) && b[ep + 17] === (BLACK | PAWN));
  }

  computeHash() {
    let lo = 0, hi = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) continue;
      const p = this.board[sq];
      if (p) { lo ^= ZP_LO[p * 128 + sq]; hi ^= ZP_HI[p * 128 + sq]; }
    }
    lo ^= ZC_LO[this.castling];
    hi ^= ZC_HI[this.castling];
    if (this.ep >= 0 && this.epCan(this.ep, this.side)) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    if (this.side === BLACK) { lo ^= ZS_LO; hi ^= ZS_HI; }
    this.lo = lo >>> 0;
    this.hi = hi >>> 0;
  }

  attacked(sq, by) {
    const b = this.board;
    let s;
    if (by === WHITE) {
      s = sq - 15; if (!(s & 0x88) && b[s] === (WHITE | PAWN)) return true;
      s = sq - 17; if (!(s & 0x88) && b[s] === (WHITE | PAWN)) return true;
    } else {
      s = sq + 15; if (!(s & 0x88) && b[s] === (BLACK | PAWN)) return true;
      s = sq + 17; if (!(s & 0x88) && b[s] === (BLACK | PAWN)) return true;
    }
    const kn = by | KNIGHT, kg = by | KING, rk = by | ROOK, bs = by | BISHOP, qn = by | QUEEN;
    for (let i = 0; i < 8; i++) {
      s = sq + KNIGHT_D[i];
      if (!(s & 0x88) && b[s] === kn) return true;
      s = sq + KING_D[i];
      if (!(s & 0x88) && b[s] === kg) return true;
    }
    for (let i = 0; i < 4; i++) {
      let d = ROOK_D[i];
      s = sq + d;
      while (!(s & 0x88)) {
        const q = b[s];
        if (q) { if (q === rk || q === qn) return true; break; }
        s += d;
      }
      d = BISHOP_D[i];
      s = sq + d;
      while (!(s & 0x88)) {
        const q = b[s];
        if (q) { if (q === bs || q === qn) return true; break; }
        s += d;
      }
    }
    return false;
  }

  inCheck(side = this.side) {
    return this.attacked(this.kings[side >> 3], side ^ BLACK);
  }

  // Pseudo-legal moves into buf from index n. Returns the new end index.
  // caps = true gives captures and queen promotions only (for the quiescence search).
  gen(buf, n, caps = false) {
    const b = this.board, us = this.side, them = us ^ BLACK;
    const fwd = us === WHITE ? 16 : -16;
    const startRank = us === WHITE ? 1 : 6, lastRank = us === WHITE ? 7 : 0;
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (!p || (p & BLACK) !== us) continue;
      const t = p & 7;
      if (t === PAWN) {
        const to = sq + fwd;
        if (!(to & 0x88) && !b[to]) {
          if (to >> 4 === lastRank) {
            buf[n++] = encode(sq, to, QUEEN, 0);
            if (!caps) {
              buf[n++] = encode(sq, to, ROOK, 0);
              buf[n++] = encode(sq, to, BISHOP, 0);
              buf[n++] = encode(sq, to, KNIGHT, 0);
            }
          } else if (!caps) {
            buf[n++] = encode(sq, to, 0, 0);
            if (sq >> 4 === startRank && !b[to + fwd]) buf[n++] = encode(sq, to + fwd, 0, F_DOUBLE);
          }
        }
        for (let k = -1; k <= 1; k += 2) {
          const c = sq + fwd + k;
          if (c & 0x88) continue;
          const q = b[c];
          if (q && (q & BLACK) === them) {
            if (c >> 4 === lastRank) {
              buf[n++] = encode(sq, c, QUEEN, F_CAPTURE);
              if (!caps) {
                buf[n++] = encode(sq, c, ROOK, F_CAPTURE);
                buf[n++] = encode(sq, c, BISHOP, F_CAPTURE);
                buf[n++] = encode(sq, c, KNIGHT, F_CAPTURE);
              }
            } else buf[n++] = encode(sq, c, 0, F_CAPTURE);
          } else if (c === this.ep && !q) buf[n++] = encode(sq, c, 0, F_CAPTURE | F_EP);
        }
      } else if (t === KNIGHT || t === KING) {
        const D = t === KNIGHT ? KNIGHT_D : KING_D;
        for (let i = 0; i < 8; i++) {
          const to = sq + D[i];
          if (to & 0x88) continue;
          const q = b[to];
          if (!q) { if (!caps) buf[n++] = encode(sq, to, 0, 0); }
          else if ((q & BLACK) === them) buf[n++] = encode(sq, to, 0, F_CAPTURE);
        }
        if (t === KING && !caps && this.castling) n = this.genCastles(buf, n);
      } else {
        const D = t === BISHOP ? BISHOP_D : t === ROOK ? ROOK_D : KING_D;
        for (let i = 0; i < D.length; i++) {
          const d = D[i];
          let to = sq + d;
          while (!(to & 0x88)) {
            const q = b[to];
            if (!q) { if (!caps) buf[n++] = encode(sq, to, 0, 0); }
            else { if ((q & BLACK) === them) buf[n++] = encode(sq, to, 0, F_CAPTURE); break; }
            to += d;
          }
        }
      }
    }
    return n;
  }

  genCastles(buf, n) {
    const b = this.board, us = this.side, them = us ^ BLACK;
    const base = us === WHITE ? 0 : 0x70;
    const ks = us === WHITE ? 1 : 4, qs = us === WHITE ? 2 : 8;
    if (b[base + 4] !== (us | KING)) return n;
    if ((this.castling & ks) && !b[base + 5] && !b[base + 6] && b[base + 7] === (us | ROOK) &&
        !this.attacked(base + 4, them) && !this.attacked(base + 5, them) && !this.attacked(base + 6, them)) {
      buf[n++] = encode(base + 4, base + 6, 0, F_CASTLE);
    }
    if ((this.castling & qs) && !b[base + 3] && !b[base + 2] && !b[base + 1] && b[base] === (us | ROOK) &&
        !this.attacked(base + 4, them) && !this.attacked(base + 3, them) && !this.attacked(base + 2, them)) {
      buf[n++] = encode(base + 4, base + 2, 0, F_CASTLE);
    }
    return n;
  }

  make(m) {
    const b = this.board, us = this.side, them = us ^ BLACK;
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flags = (m >> 17) & 15;
    const p = b[from];
    const capSq = flags & F_EP ? (us === WHITE ? to - 16 : to + 16) : to;
    const cap = b[capSq];
    const i = this.ply;
    this.uMove[i] = m;
    this.uCap[i] = cap;
    this.uCastle[i] = this.castling;
    this.uEp[i] = this.ep;
    this.uHalf[i] = this.half;
    this.uLo[i] = this.lo;
    this.uHi[i] = this.hi;

    let lo = this.lo, hi = this.hi;
    if (this.ep >= 0 && this.epCan(this.ep, us)) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    lo ^= ZP_LO[p * 128 + from]; hi ^= ZP_HI[p * 128 + from];
    b[from] = 0;
    if (cap) {
      lo ^= ZP_LO[cap * 128 + capSq]; hi ^= ZP_HI[cap * 128 + capSq];
      b[capSq] = 0;
    }
    const np = promo ? us | promo : p;
    b[to] = np;
    lo ^= ZP_LO[np * 128 + to]; hi ^= ZP_HI[np * 128 + to];
    if (flags & F_CASTLE) {
      const rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
      const r = b[rf];
      b[rf] = 0;
      b[rt] = r;
      lo ^= ZP_LO[r * 128 + rf] ^ ZP_LO[r * 128 + rt];
      hi ^= ZP_HI[r * 128 + rf] ^ ZP_HI[r * 128 + rt];
    }
    if ((p & 7) === KING) this.kings[us >> 3] = to;
    this.castling &= castleMask[from] & castleMask[to];
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    this.ep = flags & F_DOUBLE ? (from + to) >> 1 : -1;
    this.half = (p & 7) === PAWN || cap ? 0 : this.half + 1;
    if (us === BLACK) this.full++;
    this.side = them;
    lo ^= ZS_LO; hi ^= ZS_HI;
    if (this.ep >= 0 && this.epCan(this.ep, them)) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    this.lo = lo >>> 0;
    this.hi = hi >>> 0;
    this.ply = i + 1;
    this.histLo[this.ply] = this.lo;
    this.histHi[this.ply] = this.hi;
  }

  unmake() {
    const i = --this.ply;
    const b = this.board;
    const m = this.uMove[i];
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flags = (m >> 17) & 15;
    const us = this.side ^ BLACK;
    const p = b[to];
    const orig = promo ? us | PAWN : p;
    b[from] = orig;
    b[to] = 0;
    const cap = this.uCap[i];
    if (cap) b[flags & F_EP ? (us === WHITE ? to - 16 : to + 16) : to] = cap;
    if (flags & F_CASTLE) {
      const rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
      b[rf] = b[rt];
      b[rt] = 0;
    }
    if ((orig & 7) === KING) this.kings[us >> 3] = from;
    this.castling = this.uCastle[i];
    this.ep = this.uEp[i];
    this.half = this.uHalf[i];
    this.lo = this.uLo[i];
    this.hi = this.uHi[i];
    this.side = us;
    if (us === BLACK) this.full--;
  }

  // Pass the turn without a move (used by the search). The undo entry keeps move 0.
  makeNull() {
    const i = this.ply;
    this.uMove[i] = 0;
    this.uCap[i] = 0;
    this.uCastle[i] = this.castling;
    this.uEp[i] = this.ep;
    this.uHalf[i] = this.half;
    this.uLo[i] = this.lo;
    this.uHi[i] = this.hi;
    let lo = this.lo, hi = this.hi;
    if (this.ep >= 0 && this.epCan(this.ep, this.side)) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    this.ep = -1;
    this.half++;
    this.side ^= BLACK;
    lo ^= ZS_LO; hi ^= ZS_HI;
    this.lo = lo >>> 0;
    this.hi = hi >>> 0;
    this.ply = i + 1;
    this.histLo[this.ply] = this.lo;
    this.histHi[this.ply] = this.hi;
  }

  unmakeNull() {
    const i = --this.ply;
    this.castling = this.uCastle[i];
    this.ep = this.uEp[i];
    this.half = this.uHalf[i];
    this.lo = this.uLo[i];
    this.hi = this.uHi[i];
    this.side ^= BLACK;
  }

  moves() {
    const buf = this.buf;
    const n = this.gen(buf, 0, false);
    const us = this.side;
    const out = [];
    for (let i = 0; i < n; i++) {
      const m = buf[i];
      this.make(m);
      if (!this.attacked(this.kings[us >> 3], this.side)) out.push(m);
      this.unmake();
    }
    return out;
  }

  movesFrom(sq) {
    return this.moves().filter((m) => moveFrom(m) === sq);
  }

  // How many times the current position has been on the board (since the last capture or pawn move).
  repetitions() {
    let count = 1;
    const lo = this.lo, hi = this.hi;
    const stop = Math.max(0, this.ply - this.half);
    for (let i = this.ply - 2; i >= stop; i -= 2) {
      if (this.histLo[i] === lo && this.histHi[i] === hi) count++;
    }
    return count;
  }

  insufficient() {
    const b = this.board;
    let knights = 0;
    const bishops = [0, 0];
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const t = b[sq] & 7;
      if (!t || t === KING) continue;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      if (t === KNIGHT) knights++;
      else bishops[((sq >> 4) + (sq & 7)) & 1]++;
    }
    const nb = bishops[0] + bishops[1];
    if (!knights && !nb) return true;
    if (knights === 1 && !nb) return true;
    if (!knights && (!bishops[0] || !bishops[1])) return true;
    return false;
  }

  // null while the game goes on, else { reason, winner } with winner 'w', 'b' or null for a draw.
  status() {
    const legal = this.moves();
    if (!legal.length) {
      if (this.inCheck()) return { reason: 'checkmate', winner: this.side === WHITE ? 'b' : 'w' };
      return { reason: 'stalemate', winner: null };
    }
    if (this.insufficient()) return { reason: 'material', winner: null };
    if (this.half >= 100) return { reason: 'fifty', winner: null };
    if (this.repetitions() >= 3) return { reason: 'repetition', winner: null };
    return null;
  }

  san(m, legal = null) {
    const b = this.board;
    const from = moveFrom(m), to = moveTo(m), promo = movePromo(m), flags = moveFlags(m);
    const p = b[from], t = p & 7;
    let s;
    if (flags & F_CASTLE) s = to > from ? 'O-O' : 'O-O-O';
    else if (t === PAWN) {
      s = flags & F_CAPTURE ? 'abcdefgh'[from & 7] + 'x' + sqName(to) : sqName(to);
      if (promo) s += '=' + 'NBRQ'[promo - KNIGHT];
    } else {
      s = ' PNBRQK'[t];
      let other = false, sameFile = false, sameRank = false;
      for (const o of legal || this.moves()) {
        const of = moveFrom(o);
        if (o === m || moveTo(o) !== to || of === from || b[of] !== p) continue;
        other = true;
        if ((of & 7) === (from & 7)) sameFile = true;
        if (of >> 4 === from >> 4) sameRank = true;
      }
      if (other) {
        if (!sameFile) s += 'abcdefgh'[from & 7];
        else if (!sameRank) s += (from >> 4) + 1;
        else s += sqName(from);
      }
      if (flags & F_CAPTURE) s += 'x';
      s += sqName(to);
    }
    this.make(m);
    if (this.inCheck()) s += this.moves().length ? '+' : '#';
    this.unmake();
    return s;
  }

  uci(m) {
    const promo = movePromo(m);
    return sqName(moveFrom(m)) + sqName(moveTo(m)) + (promo ? TYPE_CHARS[promo] : '');
  }

  fromUci(u) {
    const from = sqParse(u.slice(0, 2)), to = sqParse(u.slice(2, 4));
    const promo = u.length > 4 ? TYPE_CHARS.indexOf(u[4]) : 0;
    return this.moves().find((m) => moveFrom(m) === from && moveTo(m) === to && movePromo(m) === promo) || 0;
  }

  fromSan(san) {
    const clean = (s) => s.replace(/[+#!?]/g, '');
    const want = clean(san);
    const legal = this.moves();
    return legal.find((m) => clean(this.san(m, legal)) === want) || 0;
  }

  pieceAt(sq) {
    const p = this.board[sq];
    if (!p) return null;
    return { side: p & BLACK ? 'b' : 'w', type: TYPE_CHARS[p & 7] };
  }

  get turn() {
    return this.side === WHITE ? 'w' : 'b';
  }

  // What a move does, for animation and sound.
  describe(m) {
    const from = moveFrom(m), to = moveTo(m), flags = moveFlags(m), promo = movePromo(m);
    const p = this.board[from];
    const capSq = flags & F_EP ? (p & BLACK ? to + 16 : to - 16) : to;
    const cap = flags & F_CAPTURE ? this.board[capSq] : 0;
    const d = {
      from, to,
      side: p & BLACK ? 'b' : 'w',
      type: TYPE_CHARS[p & 7],
      captured: cap ? TYPE_CHARS[cap & 7] : null,
      capSq: cap ? capSq : -1,
      promo: promo ? TYPE_CHARS[promo] : null,
      castle: null,
      ep: !!(flags & F_EP),
    };
    if (flags & F_CASTLE) d.castle = to > from ? { from: from + 3, to: from + 1 } : { from: from - 4, to: from - 1 };
    return d;
  }

  // Play a legal move and keep it in the game log.
  move(m) {
    const legal = this.moves();
    if (!legal.includes(m)) throw new Error('Illegal move');
    const entry = { move: m, san: this.san(m, legal), uci: this.uci(m), ...this.describe(m) };
    this.make(m);
    entry.check = this.inCheck();
    this.log.push(entry);
    return entry;
  }

  undo() {
    if (!this.log.length) return null;
    this.unmake();
    return this.log.pop();
  }

  perft(depth) {
    if (depth === 0) return 1;
    const buf = new Int32Array(GEN_SIZE);
    const n = this.gen(buf, 0, false);
    const us = this.side;
    let count = 0;
    for (let i = 0; i < n; i++) {
      this.make(buf[i]);
      if (!this.attacked(this.kings[us >> 3], this.side)) count += depth === 1 ? 1 : this.perft(depth - 1);
      this.unmake();
    }
    return count;
  }
}
