/* 主线剧情视觉验收：截图剧情面板（章节列表）+ 对话播放态 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = require('path').join(__dirname, '..', 'web', 'public', 'art');

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 950 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '视觉剧情' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const en = await page.$$('.bigbtn.primary'); if (en.length) await en[en.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 14; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
  await sleep(200);
  await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }

  // 打开主线剧情面板
  const spot = await page.$('.scene-spot[title^="主线"]');
  if (spot) await spot.click();
  else { await page.click('.menu-toggle'); await sleep(250); const its = await page.$$('.pause-entry');
    for (const it of its) { const t = await it.textContent(); if (t && t.includes('主线')) { await it.click(); break; } } }
  await sleep(500);
  const panel = await page.$('.story-panel');
  if (panel) await panel.screenshot({ path: require('path').join(OUT, '_verify_story_list.png') });
  console.log('剧情面板截图已保存');

  // 点阅读首章，截对话播放态
  await page.evaluate(() => { const b = document.querySelector('.story-card.ready .quest-claim'); if (b) b.click(); });
  await sleep(400);
  const dlg = await page.$('.dialog');
  if (dlg) await dlg.screenshot({ path: require('path').join(OUT, '_verify_story_dialog.png') });
  console.log('剧情对话截图已保存');
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
