/* 生成高分辨率分张审计图：每张 12 只精灵，格子 260px，便于肉眼检查白边/底部云雾。
 * 运行：node docs/_spirit_alpha_zoom.js（需 5180 在跑） */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');
const fs = require('fs');
const { chromium } = require('../tools/playwright-core');

function loadGamedata() {
  const r = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'shared', 'gamedata.ts')], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent' });
  const m = new Module('gd_bundle', module);
  m.filename = path.join(__dirname, '_gd_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(r.outputFiles[0].text, m.filename);
  return m.exports;
}

function cellStyle(gd, id) {
  const [col, row, sheet = 0] = gd.SPIRIT_CELL[id];
  const { cols, rows } = gd.SPIRIT_LAYOUT[sheet];
  const px = cols > 1 ? (col / (cols - 1) * 100).toFixed(4) : '0';
  const py = rows > 1 ? (row / (rows - 1) * 100).toFixed(4) : '0';
  const file = gd.SPIRIT_SHEETS[sheet].split('/').pop();
  return `background-image:url('/art/${file}');background-size:${cols * 100}% ${rows * 100}%;background-position:${px}% ${py}%`;
}

(async () => {
  const gd = loadGamedata();
  const ids = Object.keys(gd.MONSTERS).map(Number);
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
  await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });

  for (let part = 0; part < Math.ceil(ids.length / 12); part++) {
    const chunk = ids.slice(part * 12, part * 12 + 12);
    const html = `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;background:#14141c;font:14px sans-serif;color:#eee;padding:14px}
      .g{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
      .c{display:flex;flex-direction:column;align-items:center;background:repeating-conic-gradient(#26263a 0% 25%,#33334a 0% 50%) 0 0/20px 20px;outline:1px solid #555}
      .art{width:260px;height:260px;background-repeat:no-repeat;background-color:transparent}
      .lbl{background:#14141c;padding:2px 8px;color:#ffcc66;font-weight:bold}
      .nm{background:#14141c;padding:0 8px;color:#ddd}
    </style><div class="g">${chunk.map(id => `<div class="c"><div class="art" style="${cellStyle(gd, id)}"></div><div class="lbl">#${id}</div><div class="nm">${gd.MONSTERS[id].name}</div></div>`).join('')}</div>`;
    await page.setContent(html, { waitUntil: 'load' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(__dirname, `_spirit_zoom_${part + 1}.png`), fullPage: true });
  }
  await browser.close();
  console.log('ZOOM SAVED docs/_spirit_zoom_1..4.png');
})().catch(e => { console.error(e); process.exit(1); });
