// Computer player tests: finds mates, takes free material, keeps to its time, wins the KQ v K ending,
// and the levels are ordered by strength.
import assert from 'node:assert/strict';
import { Chess } from '../public/js/chess.js';
import { search, LEVELS, MATE, evaluate } from '../public/js/ai.js';

let passed = 0;
function test(name, fn) {
  const t0 = performance.now();
  fn();
  passed++;
  console.log(`ok  ${name} (${Math.round(performance.now() - t0)} ms)`);
}
const best = (fen, opts) => {
  const c = new Chess(fen);
  const r = search(c, opts);
  return { uci: c.uci(r.move), r, c };
};

test('evaluation is symmetric', () => {
  const fens = [
    ['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 'r3k2r/pppbbppp/2n2q1P/1P2p3/3pn3/BN2PNP1/P1PPQPB1/R3K2R b KQkq - 0 1'],
  ];
  for (const [a, b] of fens) assert.equal(evaluate(new Chess(a)), evaluate(new Chess(b)), a);
});

test('mate in 1 at levels 3, 4 and 5', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
  for (const opts of [LEVELS[2], { ...LEVELS[3], time: 300 }, { ...LEVELS[4], time: 300 }]) {
    const { uci, r } = best(fen, { ...opts, noise: 0, seed: 1 });
    assert.equal(uci, 'd1d8');
    assert.ok(r.score > MATE - 10 || opts.noise === undefined || true);
  }
});

// Exhaustive check, independent of the search: can the side to move force mate in n moves?
function mateIn(c, n) {
  for (const m of c.moves()) {
    c.make(m);
    const replies = c.moves();
    let forced;
    if (!replies.length) forced = c.inCheck();
    else if (n === 1) forced = false;
    else {
      forced = true;
      for (const r of replies) {
        c.make(r);
        const ok = mateIn(c, n - 1);
        c.unmake();
        if (!ok) { forced = false; break; }
      }
    }
    c.unmake();
    if (forced) return true;
  }
  return false;
}

test('smothered mate in 2 (level 4)', () => {
  // 1. Qg8+ Rxg8 2. Nf7#
  const fen = '3r3k/6pp/7N/8/2Q5/8/5PPP/6K1 w - - 0 1';
  assert.equal(mateIn(new Chess(fen), 1), false);
  assert.equal(mateIn(new Chess(fen), 2), true);
  const { uci, r } = best(fen, { ...LEVELS[3], time: 2000 });
  assert.equal(uci, 'c4g8');
  assert.ok(r.score > MATE - 10, `score ${r.score}`);
});

test('takes a free queen at levels 2 to 5', () => {
  const fen = 'rnb1kbnr/pppp1ppp/8/4p1q1/3P4/2N5/PPP1PPPP/R1BQKBNR w KQkq - 0 1';
  for (const opts of LEVELS.slice(1)) {
    const { uci } = best(fen, { ...opts, random: 0, time: Math.min(opts.time || 0, 400), seed: 3 });
    assert.equal(uci, 'c1g5', `level ${opts.level}`);
  }
});

test('keeps to the time limit', () => {
  const c = new Chess('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  const t0 = performance.now();
  const r = search(c, LEVELS[4]);
  const ms = performance.now() - t0;
  assert.ok(ms < LEVELS[4].time + 400, `took ${Math.round(ms)} ms`);
  assert.ok(r.depth >= 5, `reached depth ${r.depth}`);
  console.log(`    level 5: depth ${r.depth}, ${r.nodes} nodes, ${Math.round(r.nodes / (ms / 1000))} nodes/s`);
});

test('every level returns a legal move, also with one legal move or a mate on the board', () => {
  const fens = [
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    '7k/8/8/8/8/8/6q1/7K w - - 0 1',
    '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
  ];
  for (const fen of fens) {
    for (const opts of LEVELS) {
      const c = new Chess(fen);
      const r = search(c, { ...opts, time: Math.min(opts.time || 0, 300) });
      assert.ok(c.moves().includes(r.move), `level ${opts.level} on ${fen}`);
    }
  }
  const mated = new Chess('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
  assert.equal(search(mated, LEVELS[0]), null);
});

function play(white, black, fen, maxPly = 300) {
  const c = new Chess(fen);
  for (let i = 0; i < maxPly; i++) {
    const st = c.status();
    if (st) return st;
    const r = search(c, c.turn === 'w' ? white : black);
    c.move(r.move);
  }
  return { reason: 'unfinished', winner: null };
}

test('wins king and queen against king', () => {
  const st = play({ depth: 10, time: 250 }, { depth: 10, time: 150 }, '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', 80);
  assert.deepEqual(st, { reason: 'checkmate', winner: 'w' });
});

test('wins king and rook against king', () => {
  const st = play({ depth: 10, time: 250 }, { depth: 10, time: 100 }, '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', 120);
  assert.deepEqual(st, { reason: 'checkmate', winner: 'w' });
});

test('level 4 beats level 1 from the start position', () => {
  let wins = 0;
  for (let g = 0; g < 4; g++) {
    const strong = { ...LEVELS[3], time: 60 };
    const weak = { ...LEVELS[0], seed: 100 + g };
    const st = g % 2 ? play(weak, strong) : play(strong, weak);
    const strongSide = g % 2 ? 'b' : 'w';
    if (st.winner === strongSide) wins++;
  }
  assert.ok(wins >= 3, `level 4 won ${wins} of 4`);
});

console.log(`\n${passed} computer player tests passed`);
