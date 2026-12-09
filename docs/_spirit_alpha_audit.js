/* 全精灵透明底视觉审计：把 43 只精灵按生产图集裁切后铺在深色棋盘格上截图，
 * 肉眼确认是否有白底/白边残留。运行：node docs/_spirit_alpha_audit.js（需 5180 在跑） */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');
const fs = require('fs');
const { chromium } = require('../tools/playwright-core');

function loadGamedata() {
  const r = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'shared', 'gamedata.ts')],
    bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
  });
  const m = new Module('gd_bundle', module);
  m.filename = path.join(__dirname, '_gd_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(r.outputFiles[0].text, m.filename);
  return m.exports;
}

(async () => {
  const gd = loadGamedata();
  const cells = [];
  for (const id of Object.keys(gd.MONSTERS).map(Number)) {
    const [col, row, sheet = 0] = gd.SPIRIT_CELL[id];
    const { cols, rows } = gd.SPIRIT_LAYOUT[sheet];
    const px = cols > 1 ? (col / (cols - 1) * 100).toFixed(4) : '0';
    const py = rows > 1 ? (row / (rows - 1) * 100).toFixed(4) : '0';
    cells.push(`<div class="c"><div class="art" style="background-image:url('/art/${gd.SPIRIT_SHEETS[sheet].split('/').pop()}');background-size:${cols * 100}% ${rows * 100}%;background-position:${px}% ${py}%"></div><b>${id}</b><span>${gd.MONSTERS[id].name}</span></div>`);
  }
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#14141c;font:12px sans-serif;color:#eee;padding:12px}
    .g{display:grid;grid-template-columns:repeat(7,1fr);gap:8px}
    .c{display:flex;flex-direction:column;align-items:center;gap:2px;
      background:repeating-conic-gradient(#26263a 0% 25%,#33334a 0% 50%) 0 0/18px 18px;
      outline:1px solid #444}
    .art{width:140px;height:140px;background-repeat:no-repeat;background-color:transparent}
    .c b{color:#ffcc66;background:#14141c;padding:0 4px}.c span{color:#ccc;font-size:11px;background:#14141c;padding:0 4px}
  </style><div class="g">${cells.join('')}</div>`;
  fs.writeFileSync(path.join(__dirname, '_spirit_alpha_audit.html'), html);

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1160, height: 1400 }, deviceScaleFactor: 2 });
  await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(__dirname, '_spirit_alpha_audit.png'), fullPage: true });
  await browser.close();
  console.log('AUDIT SAVED docs/_spirit_alpha_audit.png');
})().catch(e => { console.error(e); process.exit(1); });
