// Game flow: screens, the vs computer and 2 player modes, moves, undo, hints, game end and saving.
import { Chess, moveTo, movePromo, moveFlags, F_CAPTURE, TYPE_CHARS, BLACK } from './chess.js';
import { search, LEVELS, HINT } from './ai.js';
import { Board } from './board.js';
import { play, unlock, setSound, setMusic, setMusicScene } from './audio.js';
import { store, save, recordWin, hasBeaten } from './store.js';
import { drawBackground, pieceArt, heroFrame, moveDiagram } from './scene.js';
import { drawPiece } from './pieces.js';
import { $, $$, wait } from './util.js';

export const NAMES = {
  w: { p: 'Drone', n: 'Mech Horse', b: 'Zapper', r: 'Tank', q: 'Robo Queen', k: 'Boss Bot' },
  b: { p: 'Blob', n: 'Sea Dragon', b: 'Squid Seer', r: 'Hive Tower', q: 'Alien Queen', k: 'Emperor' },
};
const TEAM = { w: 'Robots', b: 'Aliens' };
const LEVEL_INFO = [
  { piece: 'p', label: 'Super easy', w: 'Beep', b: 'Blip' },
  { piece: 'n', label: 'Easy', w: 'Clank', b: 'Glorp' },
  { piece: 'b', label: 'Medium', w: 'Gizmo', b: 'Squidge' },
  { piece: 'q', label: 'Hard', w: 'Nova Prime', b: 'Queen Zyx' },
  { piece: 'k', label: 'Boss', w: 'Mega Boss', b: 'Emperor Zorg' },
];
const GUIDE = [
  ['p', 'Moves 1 square forward, or 2 on its first move. It takes 1 square forward on a diagonal. At the far side it becomes a stronger piece.'],
  ['n', 'Jumps in an L shape: 2 squares one way, then 1 to the side. It is the only piece that can jump over others.'],
  ['b', 'Moves on diagonals as far as it likes. It stays on squares of one color all game.'],
  ['r', 'Moves in straight lines: forward, back, left and right, as far as it likes.'],
  ['q', 'The strongest piece. It moves like a rook and a bishop together.'],
  ['k', 'Moves 1 square in any direction. Keep it safe: if it is trapped, you lose.'],
];
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const game = {
  chess: new Chess(),
  mode: 'ai',
  human: 'w',
  level: 2,
  over: null,
  busy: false,
  thinking: false,
  token: 0,
};
let pick = { mode: 'ai', team: 'w', level: 2 };
let screen = 'menu';

// ---------- Computer player in a worker ----------
const engine = {
  worker: null,
  id: 0,
  pending: new Map(),
  init() {
    try {
      this.worker = new Worker(new URL('./ai-worker.js?v=1', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this.done(e.data);
      this.worker.onerror = () => {
        this.worker = null;
        for (const [id, job] of this.pending) this.local(id, job);
      };
    } catch {
      this.worker = null;
    }
  },
  think(chess, opts) {
    const id = ++this.id;
    const job = { fen: chess.startFen, moves: chess.log.map((e) => e.uci), opts };
    return new Promise((resolve) => {
      job.resolve = resolve;
      this.pending.set(id, job);
      if (this.worker) this.worker.postMessage({ id, fen: job.fen, moves: job.moves, opts });
      else this.local(id, job);
    });
  },
  local(id, job) {
    setTimeout(() => {
      const c = new Chess(job.fen);
      for (const u of job.moves) c.make(c.fromUci(u));
      const r = search(c, { ...job.opts, time: Math.min(job.opts.time || 600, 1200) });
      this.done({ id, move: r ? c.uci(r.move) : null });
    }, 30);
  },
  done(d) {
    const job = this.pending.get(d.id);
    if (!job) return;
    this.pending.delete(d.id);
    job.resolve(d);
  },
};

// ---------- Board ----------
const board = new Board($('#board'), {
  unlock,
  sound: (name, ...a) => play(name, ...a),
  pick(sq) {
    const c = game.chess;
    if (game.busy || game.over || aiTurn() || screen !== 'game') return null;
    const pc = c.pieceAt(sq);
    if (!pc || pc.side !== c.turn) return null;
    const seen = new Map();
    for (const m of c.movesFrom(sq)) seen.set(moveTo(m), { to: moveTo(m), capture: !!(moveFlags(m) & F_CAPTURE) });
    return [...seen.values()];
  },
  drop: (from, to, dragged) => userMove(from, to, dragged),
  tapOther(sq, hadSelection) {
    const c = game.chess;
    const pc = c.pieceAt(sq);
    if (game.over || game.busy) return;
    if (pc && pc.side !== c.turn && !aiTurn()) play('nope');
    else if (hadSelection) play('tap');
  },
});

const aiTurn = () => game.mode === 'ai' && !game.over && game.chess.turn !== game.human;

async function userMove(from, to, dragged) {
  const c = game.chess;
  const cands = c.movesFrom(from).filter((m) => moveTo(m) === to);
  if (!cands.length) { board.setPosition(c); return; }
  let m = cands[0];
  if (cands.length > 1) {
    game.busy = true;
    const type = await askPromotion(c.turn);
    game.busy = false;
    if (!type) { board.setPosition(c); return; }
    m = cands.find((x) => TYPE_CHARS[movePromo(x)] === type) || cands[0];
  }
  await playMove(m, { dragged });
}

async function playMove(m, opts = {}) {
  const c = game.chess;
  const token = game.token;
  game.busy = true;
  const d = c.describe(m);
  const entry = c.move(m);
  game.anim = entry;
  saveGame();
  board.setCheck(-1);
  board.setMoods(new Map());
  renderHud();
  await board.animateMove(d, opts);
  if (token !== game.token) return;
  game.anim = null;
  await afterMove(entry);
  game.busy = false;
  renderHud();
}

function kingSq(c, side) {
  return c.kings[side === 'w' ? 0 : 1];
}

function refreshMarks() {
  const c = game.chess;
  board.turn = c.turn;
  board.setCheck(c.inCheck() ? kingSq(c, c.turn) : -1);
  const moods = new Map();
  const us = c.side, them = us ^ BLACK;
  for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = c.board[sq];
    if (p && (p & BLACK) === us && c.attacked(sq, them)) moods.set(sq, 'scared');
  }
  board.setMoods(moods);
}

async function afterMove(entry) {
  const c = game.chess;
  const st = c.status();
  refreshMarks();
  renderHud();
  if (st) return endGame(st);
  if (entry.check) {
    board.popText('CHECK!');
    play('check');
  }
  if (game.mode === '2p' && store.settings.flip) {
    await wait(entry.check ? 650 : 250);
    await board.flipTo(c.turn);
    renderHud();
  }
  if (aiTurn()) computerMove();
}

async function computerMove() {
  const c = game.chess;
  const token = game.token, ply = c.ply;
  game.thinking = true;
  renderHud();
  const t0 = performance.now();
  const opts = { ...LEVELS[game.level - 1], seed: (Math.random() * 1e9) | 0 };
  const r = await engine.think(c, opts);
  const minWait = 400 + Math.random() * 350;
  const spent = performance.now() - t0;
  if (spent < minWait) await wait(minWait - spent);
  if (token !== game.token || c.ply !== ply || game.over) return;
  game.thinking = false;
  const m = r?.move ? c.fromUci(r.move) : 0;
  if (!m) { renderHud(); return; }
  await playMove(m, { ai: true });
}

function endGame(st) {
  const c = game.chess;
  game.over = st;
  game.thinking = false;
  store.game = null;
  save();
  if (st.reason === 'checkmate') {
    board.setCheck(kingSq(c, c.turn));
    board.popText('CHECKMATE!', '#ffe066');
  }
  board.celebrate(st.winner);
  const humanWon = game.mode === 'ai' ? st.winner === game.human : !!st.winner;
  if (game.mode === 'ai' && st.winner === game.human) recordWin(game.level, game.human);
  if (!st.winner) play('draw');
  else if (humanWon) play('win');
  else play('lose');
  renderHud();
  const token = game.token;
  setTimeout(() => { if (game.token === token && game.over) showOver(); }, st.reason === 'resign' ? 300 : 1700);
}

// ---------- Starting, undo, hint ----------
function startGame({ mode, human = 'w', level = 2, moves = [] }) {
  game.token++;
  const c = (game.chess = new Chess());
  for (const u of moves) {
    const m = c.fromUci(u);
    if (!m) break;
    c.move(m);
  }
  Object.assign(game, { mode, human, level, over: null, busy: false, thinking: false, anim: null });
  board.calm();
  board.hint = null;
  board.decals.length = 0;
  board.parts.length = 0;
  board.setOrientation(mode === 'ai' ? human : store.settings.flip ? c.turn : 'w');
  board.setPosition(c);
  const last = c.log.at(-1);
  board.setLast(last ? { from: last.from, to: last.to } : null);
  showScreen('game');
  refreshMarks();
  if (!moves.length) {
    board.intro();
    play('start');
  }
  saveGame();
  renderHud();
  const st = c.status();
  if (st) { endGame(st); return; }
  if (aiTurn()) setTimeout(() => { if (aiTurn() && !game.thinking) computerMove(); }, moves.length ? 400 : 1300);
}

function undo() {
  const c = game.chess;
  if (game.busy || !c.log.length) return;
  play('tap');
  game.token++;
  game.thinking = false;
  hideOverlay('over');
  if (game.mode === 'ai') {
    while (c.log.length) {
      c.undo();
      if (c.turn === game.human) break;
    }
  } else c.undo();
  game.over = null;
  board.calm();
  board.hint = null;
  board.setPosition(c);
  const last = c.log.at(-1);
  board.setLast(last ? { from: last.from, to: last.to } : null);
  refreshMarks();
  if (game.mode === '2p' && store.settings.flip) board.setOrientation(c.turn);
  saveGame();
  renderHud();
  if (aiTurn()) computerMove();
}

async function hint() {
  const c = game.chess;
  if (game.busy || game.over || aiTurn()) return;
  const btn = $('[data-act="hint"]');
  btn.classList.add('busy');
  btn.disabled = true;
  const token = game.token, ply = c.ply;
  const r = await engine.think(c, HINT);
  btn.classList.remove('busy');
  btn.disabled = false;
  if (token !== game.token || c.ply !== ply || !r?.move) return;
  const m = c.fromUci(r.move);
  if (!m) return;
  board.showHint(m & 127, moveTo(m));
  play('hint');
}

function saveGame() {
  if (game.over) return;
  store.game = { mode: game.mode, human: game.human, level: game.level, moves: game.chess.log.map((e) => e.uci) };
  save();
}

// ---------- HUD ----------
function sideName(side) {
  if (game.mode === 'ai') return side === game.human ? 'You' : LEVEL_INFO[game.level - 1][side];
  return TEAM[side];
}

// While a move animates (game.anim), the HUD still shows the position before it, so a
// capture appears on the card only after the explosion.
function renderHud() {
  const c = game.chess;
  const anim = game.anim;
  const log = anim ? c.log.slice(0, -1) : c.log;
  const turn = anim ? anim.side : c.turn;
  const check = !anim && c.inCheck();
  const bottom = board.orient, top = bottom === 'w' ? 'b' : 'w';
  const captured = { w: [], b: [] };
  const gain = { w: 0, b: 0 };
  for (const e of log) {
    if (e.captured) { captured[e.side].push(e.captured); gain[e.side] += VALUE[e.captured]; }
    if (e.promo) gain[e.side] += VALUE[e.promo] - 1;
  }
  for (const [pos, side] of [['top', top], ['bottom', bottom]]) {
    const el = $(`.card[data-pos="${pos}"]`);
    if (!el._parts) {
      el.innerHTML = '<canvas class="avatar"></canvas><div class="who"><div class="name"></div><div class="status"></div></div><div class="caps"></div>';
      el._parts = { avatar: el.querySelector('.avatar'), name: el.querySelector('.name'), status: el.querySelector('.status'), caps: el.querySelector('.caps'), keys: {} };
    }
    const P = el._parts, K = P.keys;
    const set = (k, v, fn) => { if (K[k] !== v) { K[k] = v; fn(); } };
    el.dataset.side = side;
    const myTurn = !game.over && turn === side;
    el.classList.toggle('turn', myTurn);
    let status = '';
    if (game.over) {
      if (game.over.winner === side) status = 'Winner!';
      else if (!game.over.winner) status = 'Draw';
    } else if (myTurn && anim) {
      status = anim.captured ? 'Attack!' : 'Moving';
    } else if (myTurn) {
      if (game.mode === 'ai' && side !== game.human) status = game.thinking ? 'Thinking<span class="dots"><i></i><i></i><i></i></span>' : 'Thinking';
      else if (game.mode === 'ai') status = check ? 'Check! Save your king' : 'Your move';
      else status = check ? 'Check! Save your king' : `${TEAM[side]} to move`;
    }
    const sub = game.mode === 'ai' ? (side !== game.human ? `Level ${game.level} · ${LEVEL_INFO[game.level - 1].label}` : TEAM[side]) : side === 'w' ? 'Player 1' : 'Player 2';
    set('name', sideName(side), () => { P.name.textContent = sideName(side); });
    set('status', status || sub, () => { P.status.innerHTML = status || sub; });
    const mood = game.over ? (game.over.winner === side ? 'happy' : game.over.winner ? 'scared' : 'idle') : myTurn && check ? 'scared' : 'idle';
    const piece = game.mode === 'ai' && side !== game.human ? LEVEL_INFO[game.level - 1].piece : 'k';
    set('avatar', `${side}${piece}${mood}`, () => pieceArt(P.avatar, side, piece, { mood }, 1));
    const caps = captured[side].sort((a, b) => VALUE[b] - VALUE[a] || a.localeCompare(b));
    const lead = gain[side] - gain[side === 'w' ? 'b' : 'w'];
    set('caps', `${side}${caps.join('')}${lead}`, () => {
      P.caps.textContent = '';
      let prev = null;
      for (const t of caps) {
        if (prev && prev !== t) P.caps.append(Object.assign(document.createElement('span'), { className: 'gap' }));
        prev = t;
        const cv = document.createElement('canvas');
        P.caps.append(cv);
        pieceArt(cv, side === 'w' ? 'b' : 'w', t, {}, t === 'p' ? 1.55 : 1.2);
      }
      if (lead > 0) P.caps.append(Object.assign(document.createElement('span'), { className: 'plus', textContent: `+${lead}` }));
    });
  }
  renderMoves(log);
  $('[data-act="undo"]').disabled = !c.log.length || (game.busy && !game.over);
  $('[data-act="hint"]').disabled = !!game.over || aiTurn() || game.busy;
}

function renderMoves(log = game.chess.log) {
  const ol = $('.moves');
  const key = `${game.token}:${log.length}`;
  if (ol._key === key) return;
  ol._key = key;
  let html = '';
  for (let i = 0; i < log.length; i += 2) {
    const n = (i >> 1) + 1;
    const a = log[i], b = log[i + 1];
    const cls = (j) => (j === log.length - 1 ? ' last' : '');
    html += `<li><span class="n">${n}.</span><span class="m w${cls(i)}">${a.san}</span><span class="m b${cls(i + 1)}">${b ? b.san : ''}</span></li>`;
  }
  ol.innerHTML = html;
  ol.scrollTop = ol.scrollHeight;
}

// ---------- Layout ----------
function layout() {
  drawBackground($('#bg'));
  if (screen !== 'game') return;
  const g = $('#game');
  const vw = window.innerWidth, vh = window.innerHeight;
  const cs = getComputedStyle(document.documentElement);
  const safe = (v) => parseFloat(cs.getPropertyValue(v)) || 0;
  const W = vw - 16 - safe('--safe-l') - safe('--safe-r');
  const H = vh - 16 - safe('--safe-t') - safe('--safe-b');
  const wide = W / H > 1.12;
  g.classList.toggle('wide', wide);
  g.classList.toggle('tall', !wide);
  let S;
  if (wide) {
    const panel = Math.min(340, Math.max(220, W * 0.3));
    S = Math.min(H, W - panel - 14);
  } else {
    const chrome = 62 * 2 + 62 + 8 * 4;
    S = Math.min(W, H - chrome);
  }
  S = Math.max(220, Math.floor(S));
  g.style.setProperty('--board', S + 'px');
  board.resize(S);
  $$('.card').forEach((el) => { if (el._parts) el._parts.keys = {}; });
  renderHud();
}

// ---------- Screens ----------
function showScreen(name) {
  screen = name;
  $$('.screen').forEach((s) => s.classList.toggle('on', s.id === name));
  board.visible = name === 'game';
  setMusicScene(name === 'game' ? 'game' : 'menu');
  if (name === 'menu') renderMenu();
  if (name === 'game') layout();
  heroRunning = name === 'menu';
  if (heroRunning) requestAnimationFrame(heroLoop);
}

let heroRunning = false;
function heroLoop(t) {
  if (!heroRunning) return;
  heroFrame($('#hero'), t / 1000);
  requestAnimationFrame(heroLoop);
}

function renderMenu() {
  const cont = $('[data-act="continue"]');
  cont.hidden = !(store.game && store.game.moves?.length);
  if (!cont.hidden) {
    const g = store.game;
    cont.textContent = g.mode === 'ai' ? `Continue vs ${LEVEL_INFO[g.level - 1][g.human === 'w' ? 'b' : 'w']}` : 'Continue 2 player game';
  }
  $('[data-act="sound"]').classList.toggle('muted', !store.settings.sound);
}

function openSetup(mode) {
  pick.mode = mode;
  const el = $('#setup');
  el.dataset.mode = mode;
  showScreen('setup');
  renderSetup();
}

function renderSetup() {
  const el = $('#setup');
  if (pick.mode === 'ai') {
    $$('.team', el).forEach((b) => {
      b.classList.toggle('on', b.dataset.team === pick.team);
      pieceArt(b.querySelector('canvas'), b.dataset.team, 'k', { mood: b.dataset.team === pick.team ? 'happy' : 'idle' }, 1);
    });
    const opp = pick.team === 'w' ? 'b' : 'w';
    const wrap = $('.levels', el);
    wrap.innerHTML = LEVEL_INFO.map((L, i) => `<button class="level${pick.level === i + 1 ? ' on' : ''}" data-level="${i + 1}">${hasBeaten(i + 1) ? '<span class="star" title="Beaten">★</span>' : ''}<canvas></canvas><b>${L[opp]}</b><small>${L.label}</small><span class="pips">${[1, 2, 3, 4, 5].map((k) => `<i class="${k <= i + 1 ? 'on' : ''}"></i>`).join('')}</span></button>`).join('');
    $$('.level', wrap).forEach((b, i) => pieceArt(b.querySelector('canvas'), opp, LEVEL_INFO[i].piece, { mood: pick.level === i + 1 ? 'happy' : 'idle' }, 0.95));
  } else {
    const arts = $$('.versus canvas', el);
    pieceArt(arts[0], 'w', 'k', { mood: 'happy', look: 1 }, 1);
    pieceArt(arts[1], 'b', 'k', { mood: 'happy', look: -1 }, 1);
  }
  syncToggles();
}

function renderGuide() {
  const list = $('.guide-list');
  if (!list.childElementCount) {
    list.innerHTML = GUIDE.map(([t, text]) => `<div class="g-card"><div class="g-pair"><canvas data-s="w"></canvas><canvas data-s="b"></canvas></div><div><h3>${NAMES.w[t]} <span style="color:#8f86c9">&amp;</span> ${NAMES.b[t]}<small>${['Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King']['pnbrqk'.indexOf(t)]}</small></h3><p>${text}</p></div><canvas class="g-moves"></canvas></div>`).join('');
  }
  showScreen('guide');
  $$('.g-card', list).forEach((card, i) => {
    const t = GUIDE[i][0];
    const k = t === 'p' ? 1.45 : 1.15;
    pieceArt(card.querySelector('[data-s="w"]'), 'w', t, {}, k);
    pieceArt(card.querySelector('[data-s="b"]'), 'b', t, {}, k);
    const mv = card.querySelector('.g-moves');
    if (getComputedStyle(mv).display !== 'none') moveDiagram(mv, t);
  });
}

// ---------- Overlays ----------
function showOverlay(id) { $('#' + id).hidden = false; }
function hideOverlay(id) { $('#' + id).hidden = true; }

function askPromotion(side) {
  return new Promise((resolve) => {
    const el = $('#promo');
    const wrap = $('.promo-choices', el);
    wrap.innerHTML = ['q', 'r', 'b', 'n'].map((t) => `<button data-type="${t}"><canvas></canvas><span>${NAMES[side][t]}</span></button>`).join('');
    showOverlay('promo');
    $$('button', wrap).forEach((b) => pieceArt(b.querySelector('canvas'), side, b.dataset.type, { mood: 'happy' }, 1));
    const done = (v) => {
      hideOverlay('promo');
      el.onclick = null;
      resolve(v);
    };
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      play('tap');
      if (b.dataset.type) done(b.dataset.type);
      else if (b.dataset.act === 'promo-cancel') done(null);
    };
  });
}

function ask(title, text) {
  return new Promise((resolve) => {
    const el = $('#ask');
    $('.ask-title', el).textContent = title;
    $('.ask-text', el).textContent = text;
    showOverlay('ask');
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      play('tap');
      hideOverlay('ask');
      el.onclick = null;
      resolve(b.dataset.act === 'yes');
    };
  });
}

const REASON = {
  checkmate: 'by checkmate',
  resign: 'The other side gave up',
  stalemate: 'Stalemate: no legal move, but no check',
  repetition: 'The same position came 3 times',
  fifty: '50 moves with no capture and no pawn move',
  material: 'Not enough pieces left to checkmate',
};

let overAnim = 0;
function showOver() {
  const st = game.over;
  if (!st) return;
  const el = $('#over');
  let title, sub;
  if (!st.winner) { title = "It's a draw!"; sub = REASON[st.reason]; }
  else if (game.mode === 'ai') {
    const opp = LEVEL_INFO[game.level - 1][game.human === 'w' ? 'b' : 'w'];
    if (st.winner === game.human) {
      title = 'You win!';
      sub = st.reason === 'checkmate' ? `You checkmated ${opp}!` : `${opp} gave up.`;
    } else {
      title = `${opp} wins`;
      sub = st.reason === 'checkmate' ? 'Checkmate. Try again, you can do it!' : 'You gave up. Try again!';
    }
  } else {
    title = `${TEAM[st.winner]} win!`;
    sub = st.reason === 'checkmate' ? `${TEAM[st.winner]} win by checkmate` : `${TEAM[st.winner === 'w' ? 'b' : 'w']} gave up`;
  }
  $('.over-title', el).textContent = title;
  $('.over-sub', el).textContent = sub;
  showOverlay('over');
  const cv = $('.over-art', el);
  const token = ++overAnim;
  const loop = (t) => {
    if (token !== overAnim || el.hidden) return;
    drawOverArt(cv, st, t / 1000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function drawOverArt(cv, st, t) {
  const r = cv.getBoundingClientRect();
  const d = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(r.width * d);
  cv.height = Math.round(r.height * d);
  const g = cv.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  const w = r.width, h = r.height;
  const s = h * 0.95;
  const hop = (k) => Math.abs(Math.sin(t * 5 + k)) * h * 0.08;
  if (st.winner) {
    const lose = st.winner === 'w' ? 'b' : 'w';
    pieceArtAt(g, lose, 'k', w * 0.78, h * 0.6, s * 0.55, { mood: 'scared', blink: 0 });
    pieceArtAt(g, st.winner, 'k', w * 0.4, h * 0.5 - hop(0), s, { mood: 'happy' });
  } else {
    pieceArtAt(g, 'w', 'k', w * 0.3, h * 0.52 - hop(0) * 0.5, s * 0.85, { mood: 'happy', look: 1 });
    pieceArtAt(g, 'b', 'k', w * 0.7, h * 0.52 - hop(1.5) * 0.5, s * 0.85, { mood: 'happy', look: -1 });
  }
}

function pieceArtAt(g, side, type, x, y, s, pose) {
  drawPiece(g, side, type, x, y, s, pose);
}

function syncToggles() {
  $$('[data-set]').forEach((inp) => { inp.checked = !!store.settings[inp.dataset.set]; });
}

function applySettings() {
  setSound(store.settings.sound);
  setMusic(store.settings.music);
  $('[data-act="music"]').classList.toggle('muted', !store.settings.music);
  board.dots = store.settings.dots;
  board.zoom = store.settings.zoom;
  if (board.coords !== store.settings.coords) {
    board.coords = store.settings.coords;
    if (board.S) board.renderBase();
  }
  $('[data-act="sound"]').classList.toggle('muted', !store.settings.sound);
}

// ---------- Events ----------
document.addEventListener('change', (e) => {
  const inp = e.target.closest('[data-set]');
  if (!inp) return;
  store.settings[inp.dataset.set] = inp.checked;
  save();
  applySettings();
  syncToggles();
  if (inp.dataset.set === 'flip' && game.mode === '2p' && screen === 'game' && !game.busy) {
    board.flipTo(inp.checked ? game.chess.turn : 'w').then(renderHud);
  }
  play('tap');
});

document.addEventListener('click', async (e) => {
  unlock();
  const team = e.target.closest('.team');
  if (team) { pick.team = team.dataset.team; play('select', pick.team); renderSetup(); return; }
  const lvl = e.target.closest('.level');
  if (lvl) { pick.level = +lvl.dataset.level; play('tap'); renderSetup(); return; }
  const b = e.target.closest('[data-act]');
  if (!b || b.closest('#promo') || b.closest('#ask')) return;
  const act = b.dataset.act;
  switch (act) {
    case 'ai': play('tap'); openSetup('ai'); break;
    case '2p': play('tap'); openSetup('2p'); break;
    case 'continue': {
      play('tap');
      const g = store.game;
      if (g) startGame(g);
      break;
    }
    case 'guide': play('tap'); renderGuide(); break;
    case 'sound':
      store.settings.sound = !store.settings.sound;
      save();
      applySettings();
      play('tap');
      break;
    case 'music':
      store.settings.music = !store.settings.music;
      save();
      applySettings();
      play('tap');
      break;
    case 'back': play('tap'); showScreen('menu'); break;
    case 'start':
      if (pick.mode === 'ai') startGame({ mode: 'ai', human: pick.team, level: pick.level });
      else startGame({ mode: '2p' });
      break;
    case 'undo': undo(); break;
    case 'hint': hint(); break;
    case 'flip':
      if (game.busy) break;
      play('tap');
      board.flipTo(board.orient === 'w' ? 'b' : 'w').then(renderHud);
      break;
    case 'pause': play('tap'); syncToggles(); $('[data-act="resign"]').disabled = !!game.over; showOverlay('pause'); break;
    case 'resume': play('tap'); hideOverlay('pause'); break;
    case 'new':
      play('tap');
      hideOverlay('pause');
      hideOverlay('over');
      if (game.mode === 'ai') { pick.team = game.human; pick.level = game.level; }
      openSetup(game.mode);
      break;
    case 'resign': {
      hideOverlay('pause');
      if (game.over) break;
      const ok = await ask('Give up?', game.mode === 'ai' ? 'The computer wins this game.' : `${TEAM[game.chess.turn]} give up and ${TEAM[game.chess.turn === 'w' ? 'b' : 'w']} win.`);
      if (!ok || game.over) break;
      game.token++;
      endGame({ reason: 'resign', winner: game.mode === 'ai' ? (game.human === 'w' ? 'b' : 'w') : game.chess.turn === 'w' ? 'b' : 'w' });
      break;
    }
    case 'again':
      play('tap');
      hideOverlay('over');
      startGame({ mode: game.mode, human: game.human, level: game.level });
      break;
    case 'look': play('tap'); hideOverlay('over'); break;
    case 'home':
      play('tap');
      hideOverlay('pause');
      hideOverlay('over');
      game.token++;
      showScreen('menu');
      break;
  }
});

window.addEventListener('keydown', (e) => {
  if (screen !== 'game') return;
  if ((e.key === 'z' && (e.metaKey || e.ctrlKey)) || e.key === 'Backspace') { e.preventDefault(); undo(); }
  if (e.key === 'Escape') {
    if (!$('#pause').hidden) hideOverlay('pause');
    else { syncToggles(); showOverlay('pause'); }
  }
});

let resizeT = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(layout, 60);
});

// ---------- Boot ----------
engine.init();
applySettings();
drawBackground($('#bg'));
showScreen('menu');
if (document.fonts) document.fonts.ready.then(() => { if (board.S) board.renderBase(); });
if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Debug handle for tests.
window.__bvb = { game, board, store, startGame, engine, playMove: (u) => playMove(game.chess.fromUci(u)), showOver, undo };
