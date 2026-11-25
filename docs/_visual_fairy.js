/* 妖精族三形态图集裁切验收：按 3×3 裁切 spirits_fairy.png，模拟游戏内头像裁切效果
 * 每列一条进化链，从上到下 一形态/二形态/三形态 */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
const OUT = path.join(__dirname, '..', 'web', 'public', 'art');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 660, height: 460 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });

  // 用项目同款裁切思路：background-size 300% 300% + background-position 百分比定位（3×3）
  const names = [
    ['花苞仙','月露灵','星砂童'],
    ['花冠仙','月华灵','星辉仙'],
    ['花神','月神','星神']
  ];
  const cells = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const px = c * 50, py = r * 50; // 3列/3行 → 0/50/100%
    cells.push(`<div style="text-align:center"><div style="width:120px;height:120px;border-radius:10px;background-color:#203047;background-image:url('/art/spirits_fairy.png');background-size:300% 300%;background-position:${px}% ${py}%;background-repeat:no-repeat"></div>
      <div style="color:#dfe8f2;font:12px sans-serif;margin-top:3px">${names[r][c]} <span style="color:#7aa">[${c},${r}]</span></div></div>`);
  }
  const html = `<div style="background:#0c161f;padding:12px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-family:sans-serif">${cells.join('')}</div>`;
  await page.setContent(`<html><head><base href="http://localhost:5180/?autostart=1"></head><body style="margin:0">${html}</body></html>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, '_verify_fairy_cells.png') });
  console.log('saved _verify_fairy_cells.png (3x3 九格)');
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
