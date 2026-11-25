/* 宽屏大窗口视觉验收：1440×1000 视口，检查放大后的主面板/副本/战斗/弹窗
 * 运行：node docs/_visual_large.js （需 5180 + 3001）
 * 截图：docs/_large_{home,dungeon,battle,items}.png */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = 'LargeWin' + Date.now();
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(400);

  // 主面板
  await page.screenshot({ path: 'docs/_large_home.png' });
  const dims = await page.evaluate(() => {
    const app = document.querySelector('#app').getBoundingClientRect();
    const frame = document.querySelector('.frame').getBoundingClientRect();
    return { appW: Math.round(app.width), frameW: Math.round(frame.width), frameH: Math.round(frame.height),
      centered: Math.abs((app.left + app.right) / 2 - innerWidth / 2) < 2 };
  });
  console.log('主面板尺寸:', JSON.stringify(dims));

  // 副本选择
  await page.evaluate(() => window.__game.setStage && window.__game.setStage('dungeons'));
  await sleep(600);
  if (!(await page.$('.dungeon-select'))) {
    await page.click('.scene-spot'); await sleep(600);
  }
  await page.screenshot({ path: 'docs/_large_dungeon.png' });

  // 回主面板开战斗
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1400);
  await page.evaluate(() => window.__game.startBattle(5, 5));
  await sleep(1700);
  await page.screenshot({ path: 'docs/_large_battle.png' });
  const bdims = await page.evaluate(() => {
    const f = document.querySelector('.frame').getBoundingClientRect();
    return { frameW: Math.round(f.width), frameH: Math.round(f.height) };
  });
  console.log('战斗画框尺寸:', JSON.stringify(bdims));

  // 道具弹窗
  await page.click('.rail-item'); await sleep(400);
  await page.screenshot({ path: 'docs/_large_items.png' });

  console.log('截图完成: large_{home,dungeon,battle,items}');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
