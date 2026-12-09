/* 分析图集每格「内部白色块」：近白且不透明像素的连通区域，按面积/位置列出。
 * 目的：区分应抠掉的白底（大面积纯白、位于下半部）与精灵本体白（小面积/有层次）。 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const esbuild = require('esbuild');
const Module = require('module');

function loadGamedata() {
  const r = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'shared', 'gamedata.ts')], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent' });
  const m = new Module('gd', module);
  m.filename = path.join(__dirname, '_gd.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(r.outputFiles[0].text, m.filename);
  return m.exports;
}

function analyze(png, x0, y0, cw, ch) {
  const { width: W, data } = png;
  const N = cw * ch;
  const isWhite = new Uint8Array(N);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = ((y0 + y) * W + (x0 + x)) * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a > 128 && Math.min(r, g, b) > 246 && Math.max(r, g, b) - Math.min(r, g, b) < 10) isWhite[y * cw + x] = 1;
  }
  const seen = new Uint8Array(N);
  const regions = [];
  for (let s = 0; s < N; s++) {
    if (!isWhite[s] || seen[s]) continue;
    const stack = [s]; seen[s] = 1;
    let count = 0, minX = cw, maxX = 0, minY = ch, maxY = 0, sumY = 0;
    while (stack.length) {
      const i = stack.pop(); const x = i % cw, y = (i / cw) | 0;
      count++; sumY += y;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (const j of [x > 0 ? i - 1 : -1, x < cw - 1 ? i + 1 : -1, y > 0 ? i - cw : -1, y < ch - 1 ? i + cw : -1]) {
        if (j >= 0 && isWhite[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    const touchesEdge = minX === 0 || maxX === cw - 1 || minY === 0 || maxY === ch - 1;
    if (!touchesEdge && count >= 300) regions.push({ count, box: `${minX},${minY}-${maxX},${maxY}`, cy: Math.round(sumY / count / ch * 100) });
  }
  regions.sort((a, b) => b.count - a.count);
  return regions.slice(0, 4);
}

const gd = loadGamedata();
const art = path.join(__dirname, '..', 'web', 'public', 'art');
const cache = {};
for (const id of Object.keys(gd.MONSTERS).map(Number)) {
  const [col, row, sheet = 0] = gd.SPIRIT_CELL[id];
  const file = gd.SPIRIT_SHEETS[sheet].split('/').pop();
  if (!cache[file]) cache[file] = PNG.sync.read(fs.readFileSync(path.join(art, file)));
  const png = cache[file];
  const { cols, rows } = gd.SPIRIT_LAYOUT[sheet];
  const cw = Math.floor(png.width / cols), ch = Math.floor(png.height / rows);
  const regions = analyze(png, col * cw, row * ch, cw, ch);
  if (regions.length) console.log(String(id).padStart(2), gd.MONSTERS[id].name.padEnd(6), JSON.stringify(regions));
}
