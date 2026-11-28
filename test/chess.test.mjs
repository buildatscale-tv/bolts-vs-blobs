// Rules tests: perft move counts on standard positions, special moves, game end, FEN, SAN.
import assert from 'node:assert/strict';
import { Chess, START_FEN, sqParse } from '../public/js/chess.js';

let passed = 0;
function test(name, fn) {
  const t0 = performance.now();
  fn();
  passed++;
  console.log(`ok  ${name} (${Math.round(performance.now() - t0)} ms)`);
}

// Known counts from the chess programming wiki perft pages.
const PERFT = [
  { name: 'start', fen: START_FEN, counts: [20, 400, 8902, 197281, 4865609] },
  { name: 'kiwipete', fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', counts: [48, 2039, 97862, 4085603] },
  { name: 'position 3', fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', counts: [14, 191, 2812, 43238, 674624] },
  { name: 'position 4', fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', counts: [6, 264, 9467, 422333] },
  { name: 'position 4 mirrored', fen: 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', counts: [6, 264, 9467] },
  { name: 'position 5', fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', counts: [44, 1486, 62379, 2103487] },
  { name: 'position 6', fen: 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', counts: [46, 2079, 89890, 3894594] },
];

for (const p of PERFT) {
  test(`perft ${p.name}`, () => {
    const c = new Chess(p.fen);
    p.counts.forEach((want, i) => assert.equal(c.perft(i + 1), want, `${p.name} depth ${i + 1}`));
    assert.equal(c.fen(), new Chess(p.fen).fen(), 'board restored after perft');
  });
}

test('hash matches a fresh hash after many moves', () => {
  const c = new Chess('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  let seed = 7;
  for (let i = 0; i < 300; i++) {
    const legal = c.moves();
    if (!legal.length) break;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    c.make(legal[seed % legal.length]);
    const lo = c.lo, hi = c.hi;
    c.computeHash();
    assert.equal(c.lo, lo);
    assert.equal(c.hi, hi);
  }
});

test('FEN round trip', () => {
  for (const p of PERFT) assert.equal(new Chess(p.fen).fen(), p.fen);
});

test('SAN for normal moves, captures, castling, promotion and check', () => {
  const c = new Chess();
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O']) {
    const m = c.fromSan(san);
    assert.ok(m, 'found ' + san);
    assert.equal(c.move(m).san, san);
  }
  const p = new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  assert.equal(p.move(p.fromUci('a7a8q')).san, 'a8=Q');
  const k = new Chess('7k/8/8/8/8/8/8/K5R1 w - - 0 1');
  assert.equal(k.san(k.fromUci('g1h1')), 'Rh1+');
});

test('SAN disambiguation by file, rank and both', () => {
  const c = new Chess('1k6/8/8/8/8/8/4K3/R6R w - - 0 1');
  assert.equal(c.san(c.fromUci('a1d1')), 'Rad1');
  const r = new Chess('7k/8/8/R7/8/8/8/R3K3 w - - 0 1');
  assert.equal(r.san(r.fromUci('a1a3')), 'R1a3');
  const q = new Chess('k7/8/8/8/8/2Q1Q3/8/2Q1K3 w - - 0 1');
  assert.equal(q.san(q.fromUci('c3d2')), 'Qc3d2');
});

test('en passant capture and its undo', () => {
  const c = new Chess();
  for (const u of ['e2e4', 'a7a6', 'e4e5', 'd7d5']) c.move(c.fromUci(u));
  const ep = c.fromUci('e5d6');
  assert.ok(ep, 'en passant is legal');
  const info = c.move(ep);
  assert.equal(info.ep, true);
  assert.equal(info.captured, 'p');
  assert.equal(c.pieceAt(sqParse('d5')), null);
  c.undo();
  assert.deepEqual(c.pieceAt(sqParse('d5')), { side: 'b', type: 'p' });
});

test('en passant is not legal when it exposes the king', () => {
  const c = new Chess('8/8/8/KPp4r/8/8/8/7k w - c6 0 1');
  assert.equal(c.fromUci('b5c6'), 0);
});

test('castling rules: through check, out of check, after rook moves', () => {
  const through = new Chess('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1');
  assert.equal(through.fromUci('e1g1'), 0, 'f1 is attacked');
  assert.ok(through.fromUci('e1c1'), 'queen side is fine');
  const inCheck = new Chess('r3k2r/8/8/8/8/8/4r3/R3K2R w KQkq - 0 1');
  assert.equal(inCheck.fromUci('e1g1'), 0);
  assert.equal(inCheck.fromUci('e1c1'), 0);
  const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  c.move(c.fromUci('h1h2'));
  c.move(c.fromUci('a8a7'));
  c.move(c.fromUci('h2h1'));
  c.move(c.fromUci('a7a8'));
  assert.equal(c.fromUci('e1g1'), 0, 'rook moved, no king side castling');
  assert.ok(c.fromUci('e1c1'));
  assert.equal(c.fen().split(' ')[2], 'Qk');
});

test('castle move info names the rook squares', () => {
  const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const d = c.describe(c.fromUci('e1c1'));
  assert.deepEqual(d.castle, { from: sqParse('a1'), to: sqParse('d1') });
});

test('checkmate and stalemate', () => {
  const mate = new Chess();
  for (const u of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) mate.move(mate.fromUci(u));
  assert.deepEqual(mate.status(), { reason: 'checkmate', winner: 'b' });
  assert.equal(mate.log.at(-1).san, 'Qh4#');
  const stale = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.deepEqual(stale.status(), { reason: 'stalemate', winner: null });
});

test('draws: repetition, fifty moves, not enough material', () => {
  const c = new Chess();
  for (let i = 0; i < 2; i++) for (const u of ['g1f3', 'g8f6', 'f3g1', 'f6g8']) c.move(c.fromUci(u));
  assert.equal(c.repetitions(), 3);
  assert.deepEqual(c.status(), { reason: 'repetition', winner: null });
  const fifty = new Chess('7k/8/8/8/8/8/R7/K7 w - - 99 80');
  fifty.move(fifty.fromUci('a2b2'));
  assert.deepEqual(fifty.status(), { reason: 'fifty', winner: null });
  for (const fen of ['7k/8/8/8/8/8/8/K7 w - - 0 1', '7k/8/8/8/8/8/8/KN6 w - - 0 1', '7k/8/8/8/8/8/8/KB6 w - - 0 1', '6bk/8/8/8/8/8/8/KB6 w - - 0 1']) {
    assert.deepEqual(new Chess(fen).status(), { reason: 'material', winner: null }, fen);
  }
  for (const fen of ['7k/8/8/8/8/8/8/KP6 w - - 0 1', '7k/8/8/8/8/8/8/KNN5 w - - 0 1', '5b1k/8/8/8/8/8/8/KB6 w - - 0 1']) {
    assert.equal(new Chess(fen).status(), null, fen);
  }
});

test('undo restores the game exactly', () => {
  const c = new Chess();
  const before = c.fen();
  for (const u of ['e2e4', 'd7d5', 'e4d5', 'g8f6', 'f1b5', 'c7c6', 'd5c6', 'd8d2', 'b1d2']) c.move(c.fromUci(u));
  while (c.undo());
  assert.equal(c.fen(), before);
  assert.equal(c.ply, 0);
});

test('promotion gives four choices', () => {
  const c = new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  const promos = c.movesFrom(sqParse('a7')).map((m) => c.uci(m)).sort();
  assert.deepEqual(promos, ['a7a8b', 'a7a8n', 'a7a8q', 'a7a8r']);
});

console.log(`\n${passed} chess tests passed`);
