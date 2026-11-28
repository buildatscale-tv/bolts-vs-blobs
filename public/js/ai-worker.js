// Runs the computer player off the main thread so the board keeps animating while it thinks.
import { Chess } from './chess.js';
import { search } from './ai.js';

self.onmessage = (e) => {
  const { id, fen, moves, opts } = e.data;
  const c = new Chess(fen);
  for (const u of moves) c.make(c.fromUci(u));
  const r = search(c, opts);
  self.postMessage({ id, move: r ? c.uci(r.move) : null, score: r ? r.score : 0, depth: r ? r.depth : 0, nodes: r ? r.nodes : 0, ms: r ? r.ms : 0 });
};
