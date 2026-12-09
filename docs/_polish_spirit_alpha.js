/* 二次精修：清理图集里「被精灵身体包围而与边缘不连通」的内部白底块。
 * 背景：初次抠图用边缘 flood-fill，腿间/脚下/龟壳缝隙的白底因不贴边被保留。
 * 策略：在图集每个格子里，对「不透明近纯白」像素做连通区域检测，
 *       若区域面积 >= 300 且不与格子边缘连通，则判为背景白 → alpha 置 0 + 边缘羽化。
 * 保护：本体白（白毛/白纱裙/光环）因带色彩或描边，不满足近纯白阈值，不会被误清。
 * 运行：node docs/_polish_spirit_alpha.js  （可重复执行，幂等：清理后无残留白块时不再改动） */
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
const MIN_AREA = 300;

/** 纯白且不够透明 → 候选背景 */
function isWhite(data, o) {
  const r = data[o], g = data[o + 1], b = data[o + 2], a = data[o + 3];
  return a > 128 && Math.min(r, g, b) > 246 && Math.max(r, g, b) - Math.min(r, g, b) < 10;
}

/** 对一个格子的像素做内部白块清理 + 羽化。返回清理像素数。 */
function polishCell(data, W, x0, y0, cw, ch) {
  const N = cw * ch;
  const white = new Uint8Array(N);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const o = ((y0 + y) * W + (x0 + x)) * 4;
    if (isWhite(data, o)) white[y * cw + x] = 1;
  }
  const seen = new Uint8Array(N);
  const toClear = [];
  for (let s = 0; s < N; s++) {
    if (!white[s] || seen[s]) continue;
    const stack = [s]; seen[s] = 1;
    const region = [];
    let minX = cw, maxX = 0, minY = ch, maxY = 0;
    while (stack.length) {
      const i = stack.pop(), x = i % cw, y = (i / cw) | 0;
      region.push(i);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      const nb = [x > 0 ? i - 1 : -1, x < cw - 1 ? i + 1 : -1, y > 0 ? i - cw : -1, y < ch - 1 ? i + cw : -1];
      for (const j of nb) if (j >= 0 && white[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    // 与格子边缘连通 = 外部白底（已被初次抠图处理），跳过；小区域 = 本体高光，跳过
    if (minX === 0 || maxX === cw - 1 || minY === 0 || maxY === ch - 1) continue;
    if (region.length < MIN_AREA) continue;
    toClear.push(...region);
  }
  if (!toClear.length) return 0;

  // alpha 置 0
  const cleared = new Uint8Array(N);
  for (const i of toClear) {
    const x = i % cw, y = (i / cw) | 0;
    cleared[i] = 1;
    data[((y0 + y) * W + (x0 + x)) * 4 + 3] = 0;
  }
  // 边缘羽化：与清理区相邻、未清理的浅色像素按亮度降 alpha，消除白描边
  const fade = new Uint8Array(N);
  for (const i of toClear) {
    const x = i % cw, y = (i / cw) | 0;
    const nb = [x > 0 ? i - 1 : -1, x < cw - 1 ? i + 1 : -1, y > 0 ? i - cw : -1, y < ch - 1 ? i + cw : -1];
    for (const j of nb) if (j >= 0 && !cleared[j]) fade[j] = 1;
  }
  for (let i = 0; i < N; i++) {
    if (!fade[i] || cleared[i]) continue;
    const x = i % cw, y = (i / cw) | 0;
    const o = ((y0 + y) * W + (x0 + x)) * 4;
    const l = Math.min(data[o], data[o + 1], data[o + 2]);
    const neutral = Math.max(data[o], data[o + 1], data[o + 2]) - l < 20;
    if (l > 205 && neutral && data[o + 3] > 0) {
      data[o + 3] = Math.round(data[o + 3] * Math.max(0, (255 - l) / 50));
    }
  }
  return toClear.length;
}

module.exports = { polishCell, SHEETS };

if (require.main === module) {
  let totalCleared = 0;
  for (const [file, cols, rows] of SHEETS) {
    const fp = path.join(ART, file);
    const png = PNG.sync.read(fs.readFileSync(fp));
    const cw = Math.floor(png.width / cols), ch = Math.floor(png.height / rows);
    let n = 0;
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      n += polishCell(png.data, png.width, col * cw, row * ch, cw, ch);
    }
    if (n > 0) fs.writeFileSync(fp, PNG.sync.write(png));
    console.log(file, 'cleared', n, 'px', n > 0 ? '(written)' : '(no change)');
    totalCleared += n;
  }
  console.log('TOTAL CLEARED', totalCleared);
}
