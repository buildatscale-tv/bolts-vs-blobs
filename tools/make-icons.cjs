// Renders the app icons with the game's own piece art.
// Usage: NODE_PATH=<dir with playwright> node tools/make-icons.cjs  (server must run on :5190)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = path.join(__dirname, '..', 'public', 'icons');
const sizes = [
  ['icon-512.png', 512, false],
  ['icon-192.png', 192, false],
  ['apple-touch-icon.png', 180, false],
  ['icon-maskable-512.png', 512, true],
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('http://localhost:5190/', { waitUntil: 'networkidle' });
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, size, maskable] of sizes) {
    const data = await page.evaluate(async ({ size, maskable }) => {
      const { drawPiece, INK } = await import('/js/pieces.js');
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const k = maskable ? 0.78 : 1;
      const S = size * k, o = (size - S) / 2;
      // Robot half (top left) and alien half (bottom right), split on a diagonal.
      const a = g.createLinearGradient(0, 0, size, size);
      a.addColorStop(0, '#3b6fd8');
      a.addColorStop(1, '#1d2f7a');
      g.fillStyle = a;
      g.fillRect(0, 0, size, size);
      g.beginPath();
      g.moveTo(size * 0.62, 0);
      g.lineTo(size, 0);
      g.lineTo(size, size);
      g.lineTo(size * 0.38, size);
      g.closePath();
      const b = g.createLinearGradient(size, 0, 0, size);
      b.addColorStop(0, '#7a3fd0');
      b.addColorStop(1, '#3b1a7a');
      g.fillStyle = b;
      g.fill();
      for (let i = 0; i < 30; i++) {
        const x = ((i * 97) % 100) / 100 * size, y = ((i * 61) % 100) / 100 * size;
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.beginPath();
        g.arc(x, y, size * (0.004 + (i % 3) * 0.002), 0, Math.PI * 2);
        g.fill();
      }
      // Lightning down the split.
      const pts = [[0.66, -0.02], [0.52, 0.34], [0.6, 0.38], [0.44, 0.7], [0.52, 0.73], [0.34, 1.02]];
      for (const [lw, col] of [[0.07, INK], [0.04, '#ffe066']]) {
        g.lineWidth = size * lw;
        g.strokeStyle = col;
        g.lineJoin = 'round';
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x * size, y * size) : g.moveTo(x * size, y * size)));
        g.stroke();
      }
      drawPiece(g, 'w', 'k', o + S * 0.3, o + S * 0.47, S * 0.62, { mood: 'happy', look: 1 });
      drawPiece(g, 'b', 'k', o + S * 0.71, o + S * 0.55, S * 0.62, { mood: 'happy', look: -1 });
      return c.toDataURL('image/png').split(',')[1];
    }, { size, maskable });
    fs.writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'));
    console.log('wrote', name);
  }
  await browser.close();
})();
