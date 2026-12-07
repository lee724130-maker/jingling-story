/* 包2 视觉验收：精灵蛋稀有度星级 / 暖石加速 UI / 竞技场赛季周榜
 * 生成截图：docs/_pkg2_egg_warm.png、docs/_pkg2_arena_season.png
 * 运行：node docs/_visual_package2.js （需 5180 + 3001）
 */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'networkidle' });
  await sleep(600);
  await page.fill('.login-input', '包2视觉' + Date.now());
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(300);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.bigbtn.primary')]; if (b.length) b[b.length - 1].click(); });
  await sleep(1200);
  for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => document.querySelector('.starter-card')?.click());
    await sleep(180);
    await page.evaluate(() => document.querySelector('.starter-confirm')?.click());
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { if (!(await page.$('.dialog-box'))) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(800);

  // 注入四种蛋 + 暖石
  await page.evaluate(() => {
    const g = window.__game;
    g.save.eggs = [
      { uid: 'v_leaf', egg: 'leaf_egg', steps: 3, need: 8 },
      { uid: 'v_flame', egg: 'flame_egg', steps: 10, need: 10 },
      { uid: 'v_tide', egg: 'tide_egg', steps: 6, need: 10 },
      { uid: 'v_mystic', egg: 'mystic_egg', steps: 2, need: 14 }
    ];
    g.save.bag.warm_stone = 4;
    g.onSaveDirty();
  });
  await sleep(900);
  await page.click('.menu-toggle'); await sleep(300);
  await page.click('[data-menu="egg"]'); await sleep(400);
  await page.screenshot({ path: path.resolve(__dirname, '_pkg2_egg_warm.png') });
  console.log('截图已生成: docs/_pkg2_egg_warm.png');

  // 竞技场赛季页
  await page.evaluate(() => {
    const g = window.__game;
    const d = new Date(), day = d.getDay(), diff = (day === 0 ? -6 : 1 - day);
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
    const week = `${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,'0')}-${String(m.getDate()).padStart(2,'0')}`;
    g.save.arena = { ...(g.save.arena || {}), points: 180, wins: 9, losses: 2,
      season: { week, points: 180, wins: 9, claimed: ['season_60'] } };
    g.onSaveDirty();
  });
  await sleep(900);
  await page.click('.iconbtn'); await sleep(300);
  await page.click('.menu-toggle'); await sleep(300);
  await page.click('[data-menu="arena"]'); await sleep(400);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.arena-tabs button')].find(e => /赛季/.test(e.textContent || '')); if (b) b.click(); });
  await sleep(350);
  await page.screenshot({ path: path.resolve(__dirname, '_pkg2_arena_season.png') });
  console.log('截图已生成: docs/_pkg2_arena_season.png');
  console.log('运行时错误:', errors.length);

  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
