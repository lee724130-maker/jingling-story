/* 诊断 6 张精灵图集每个格子的透明/白底残留情况（只读，不改生产文件）
 * 运行：node docs/_diag_spirit_alpha.js
 * 指标：边缘带不透明近白像素占比（edgeWhite）、全透明像素占比（alpha0）、整格不透明近白占比（white）
 * edgeWhite 高 = 背景没抠干净；alpha0 低 = 基本没抠；white 高但 edgeWhite 低 = 精灵本体白毛（正常）。 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ART = path.join(__dirname, '..', 'web', 'public', 'art');
const SHEETS = [
  ['spirits.png', 3, 2],
  ['spirits2.png', 3, 2],
  ['spirits_fairy.png', 3, 3],
  ['spirits_dojo.png', 3, 1],
  ['spirits_flame.png', 3, 1],
  ['spirits_astral.png', 3, 4],
];

function statCell(png, x0, y0, cw, ch) {
  const { width: W, data } = png;
  let edgeWhite = 0, edgeTotal = 0, alpha0 = 0, white = 0, total = 0;
  const band = Math.max(2, Math.floor(Math.min(cw, ch) * 0.02));
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = ((y0 + y) * W + (x0 + x)) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
      const nearWhite = Math.min(r, g, b) > 215 && (Math.max(r, g, b) - Math.min(r, g, b)) < 22;
      total++;
      if (a === 0) alpha0++;
      if (a > 200 && nearWhite) white++;
      if (x < band || x >= cw - band || y < band || y >= ch - band) {
        edgeTotal++;
        if (a > 200 && nearWhite) edgeWhite++;
      }
    }
  }
  return {
    edgeWhite: +(edgeWhite / edgeTotal * 100).toFixed(1),
    alpha0: +(alpha0 / total * 100).toFixed(1),
    white: +(white / total * 100).toFixed(1)
  };
}

console.log('sheet                cell  edgeWhite%  alpha0%  white%  verdict');
for (const [file, cols, rows] of SHEETS) {
  const p = PNG.sync.read(fs.readFileSync(path.join(ART, file)));
  const cw = Math.floor(p.width / cols), ch = Math.floor(p.height / rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const s = statCell(p, col * cw, row * ch, cw, ch);
      const verdict = s.edgeWhite > 3 ? 'DIRTY_BG' : s.alpha0 < 25 ? 'LOW_ALPHA' : 'OK';
      console.log(file.padEnd(20), `${col},${row}`.padEnd(5),
        String(s.edgeWhite).padStart(9), String(s.alpha0).padStart(8), String(s.white).padStart(7), verdict);
    }
  }
}
