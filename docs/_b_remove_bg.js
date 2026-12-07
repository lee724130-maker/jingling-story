/* B方案素材去白底：边缘连通域 flood fill + 近白容差 + 边缘羽化
 * 只把「与图像边界连通」的近白像素变透明，人物包围的白色内搭/衬衫保留。
 * 依赖 pngjs（已装在根目录 node_modules）。
 * 用法：node docs/_b_remove_bg.js
 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const FILES = ['b_male.png', 'b_female.png', 'b_companion.png'];
const WHITE = 238;      // 近白阈值：R/G/B 均 >= 238 视为背景候选
const SOFT = 222;       // 羽化下界：222~238 之间按亮度渐变为半透明
const ALPHA_KEEP = 250; // 原 alpha 低于此值视为已透明

function isBg(p) {
  return p[0] >= WHITE && p[1] >= WHITE && p[2] >= WHITE;
}
function softAlpha(p) {
  const min = Math.min(p[0], p[1], p[2]);
  if (min >= WHITE) return 0;
  if (min <= SOFT) return 255;
  return Math.round(255 * (WHITE - min) / (WHITE - SOFT));
}

function process(file) {
  const src = path.join(__dirname, file);
  const png = PNG.sync.read(fs.readFileSync(src));
  const { width: w, height: h, data } = png;
  const visited = new Uint8Array(w * h);
  const queue = [];

  // 种子：四条边界上的近白像素
  const pushIfBg = (x, y) => {
    const i = y * w + x;
    if (visited[i]) return;
    const p = data.slice(i * 4, i * 4 + 4);
    if (isBg(p)) { visited[i] = 1; queue.push(i); }
  };
  for (let x = 0; x < w; x++) { pushIfBg(x, 0); pushIfBg(x, h - 1); }
  for (let y = 0; y < h; y++) { pushIfBg(0, y); pushIfBg(w - 1, y); }

  // BFS 连通扩散
  let head = 0;
  while (head < queue.length) {
    const i = queue[head++];
    const x = i % w, y = (i / w) | 0;
    const nx = [
      x > 0 ? i - 1 : -1,
      x < w - 1 ? i + 1 : -1,
      y > 0 ? i - w : -1,
      y < h - 1 ? i + w : -1
    ];
    for (const j of nx) {
      if (j < 0 || visited[j]) continue;
      const p = data.slice(j * 4, j * 4 + 4);
      if (isBg(p)) { visited[j] = 1; queue.push(j); }
    }
  }

  // 连通背景 -> 透明；边界灰白 -> 羽化半透明
  let cleared = 0;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (visited[i]) { data[o + 3] = 0; cleared++; continue; }
    if (data[o + 3] >= ALPHA_KEEP) {
      const a = softAlpha(data.slice(o, o + 4));
      if (a < 255) data[o + 3] = a;
    }
  }

  const out = path.join(__dirname, file.replace('.png', '_alpha.png'));
  fs.writeFileSync(out, PNG.sync.write(png));
  console.log(`${file}: cleared ${cleared}px (${(cleared / (w * h) * 100).toFixed(1)}%) -> ${path.basename(out)}`);
}

FILES.forEach(process);
