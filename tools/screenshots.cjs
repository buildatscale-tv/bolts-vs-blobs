// Takes the README screenshots from the running game.
// Usage: NODE_PATH=<dir with playwright> node tools/screenshots.cjs  (server must run on :5190)
const { chromium } = require('playwright');
const path = require('path');

const out = (name) => path.join(__dirname, '..', 'docs', 'screenshots', name);
const URL = 'http://localhost:5190/';
const LINE = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d4', 'e5d4', 'e1g1', 'f6e4', 'f1e1', 'd7d5', 'c4d5', 'd8d5', 'b1c3', 'd5a5'];

async function open(browser, viewport, scale = 2) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: scale });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  return page;
}

const shot = (page, name) => page.screenshot({ path: out(name), type: 'jpeg', quality: 88 });
const start = (page, opts) => page.evaluate((o) => window.__bvb.startGame(o), opts);
const selectSq = (page, sq) => page.evaluate((sq) => { const b = window.__bvb.board; b.select(sq, b.hooks.pick(sq)); }, sq);
const fire = (page, uci) => page.evaluate((u) => { window.__bvb.playMove(u); }, uci);

(async () => {
  const browser = await chromium.launch();
  const view = { width: 960, height: 600 };

  let p = await open(browser, view);
  await p.waitForTimeout(600);
  await shot(p, 'menu.jpg');

  await p.click('[data-act="ai"]', { force: true });
  await p.click('.team[data-team="w"]', { force: true });
  await p.click('.level[data-level="3"]', { force: true });
  await p.waitForTimeout(300);
  await shot(p, 'setup.jpg');

  await start(p, { mode: 'ai', human: 'w', level: 3, moves: LINE });
  await p.waitForTimeout(700);
  await selectSq(p, 0x04); // the robot rook on e1 can take on e4
  await p.waitForTimeout(400);
  await shot(p, 'gameplay.jpg');

  await p.evaluate(() => window.__bvb.board.deselect());
  await fire(p, 'c3e4');
  await p.waitForTimeout(260);
  await shot(p, 'lockon.jpg');
  await p.waitForTimeout(330);
  await shot(p, 'laser.jpg');
  await p.close();

  // An alien takes a robot: the goo shot and the explosion.
  p = await open(browser, view);
  await start(p, { mode: '2p', moves: ['e2e4', 'd7d5', 'g1f3'] });
  await p.evaluate(() => { window.__bvb.store.settings.flip = false; window.__bvb.board.setOrientation('w'); });
  await p.waitForTimeout(500);
  await fire(p, 'd5e4');
  await p.waitForTimeout(700);
  await shot(p, 'goo.jpg');
  await p.waitForTimeout(420);
  await shot(p, 'boom.jpg');
  await p.close();

  // Promotion picker.
  p = await open(browser, view);
  await p.evaluate(() => { window.__bvb.store.settings.flip = false; });
  await start(p, { mode: '2p', moves: ['e2e4', 'd7d5', 'e4d5', 'c7c6', 'd5c6', 'g8f6', 'c6b7', 'b8c6'] });
  await p.waitForTimeout(500);
  await p.evaluate(() => { window.__bvb.board.hooks.drop(0x61, 0x70, false); });
  await p.waitForTimeout(500);
  await shot(p, 'promo.jpg');
  await p.close();

  // Checkmate and the win card.
  p = await open(browser, view);
  await start(p, { mode: 'ai', human: 'w', level: 1, moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'] });
  await p.waitForTimeout(600);
  await fire(p, 'h5f7');
  await p.waitForFunction(() => window.__bvb.game.over);
  await p.waitForTimeout(420);
  await shot(p, 'checkmate.jpg');
  await p.waitForTimeout(1900);
  await shot(p, 'win.jpg');
  await p.close();

  // 2 players: the board turns for the aliens.
  p = await open(browser, view);
  await p.evaluate(() => { window.__bvb.store.settings.flip = true; });
  await start(p, { mode: '2p', moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3'] });
  await p.waitForTimeout(700);
  await p.evaluate(() => { const b = window.__bvb.board; b.select(0x55, b.hooks.pick(0x55)); });
  await p.waitForTimeout(400);
  await shot(p, 'twoplayer.jpg');
  await p.close();

  // Piece guide.
  p = await open(browser, { width: 960, height: 900 });
  await p.click('[data-act="guide"]', { force: true });
  await p.waitForTimeout(500);
  await shot(p, 'guide.jpg');
  await p.close();

  // Phone, portrait.
  p = await open(browser, { width: 390, height: 844 }, 3);
  await start(p, { mode: 'ai', human: 'b', level: 2, moves: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'b1c3', 'f8b4', 'd1c2', 'b8c6', 'g1f3', 'b4c3', 'b2c3'] });
  await p.waitForTimeout(800);
  await p.evaluate(() => { const b = window.__bvb.board; b.select(0x52, b.hooks.pick(0x52)); });
  await p.waitForTimeout(400);
  await shot(p, 'phone.jpg');
  await p.close();

  await browser.close();
  console.log('screenshots done');
})();
