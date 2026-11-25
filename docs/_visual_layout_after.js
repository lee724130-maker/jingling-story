/* 布局改造后：抓取主面板 / 副本选择 / 战斗三张截图，供改造前后对比 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = '布局焕新' + Date.now();
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  const starter = await page.$('.starter-box');
  if (starter) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(400);
  await page.screenshot({ path: 'docs/_layout_after_home.png' });

  // 进副本选择
  await page.evaluate(() => { const b = [...document.querySelectorAll('.scene-spot')].find(x => x.textContent.includes('探索')); if (b) b.click(); });
  await sleep(600);
  await page.screenshot({ path: 'docs/_layout_after_dungeon.png' });

  // 进副本 → 点探索直到遇敌 → 战斗
  const dsCard = await page.$('.ds-card:not(.locked)');
  if (dsCard) { await dsCard.click(); await sleep(600); }
  for (let i = 0; i < 20; i++) {
    if (await page.$('.battle-actions')) break;
    const clicked = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '探索' || x.textContent.includes('探索'));
      if (b) { b.click(); return true; } return false;
    });
    if (!clicked) break;
    await sleep(500);
  }
  await sleep(600);
  if (await page.$('.battle-actions')) await page.screenshot({ path: 'docs/_layout_after_battle.png' });
  console.log('截图完成: home / dungeon / battle(若有)');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
