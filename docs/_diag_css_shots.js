/* 诊断截图：战斗消息框 / 手机主页 / 手机横屏队伍面板 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(250); await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(400);
  await page.fill('.login-input', '布局截图' + Date.now());
  await page.evaluate(() => document.querySelector('.bigbtn.primary')?.click()); await sleep(320);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); bs[bs.length - 1].click(); });
  await sleep(1000);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(120); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => document.querySelector('.starter-card')?.click()); await sleep(180);
    await page.evaluate(() => document.querySelector('.starter-confirm')?.click());
  }
  await sleep(650);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);

  await page.evaluate(() => window.__game.startBattle(3, 5));
  await sleep(800);
  const box = await page.$('.battle-msgbox');
  if (box) await box.screenshot({ path: 'docs/_diag_msgbox.png' });
  await page.screenshot({ path: 'docs/_diag_battle_1366.png' });
  console.log('msgbox', await page.evaluate(() => {
    const e = document.querySelector('.battle-msgbox'); const cs = getComputedStyle(e);
    return { clientH: e.clientHeight, scrollH: e.scrollHeight, ov: cs.overflowY, text: e.textContent.slice(0, 80) };
  }));

  await page.evaluate(() => { window.__game.state.scene = 'world'; });
  await page.setViewportSize({ width: 320, height: 640 }); await sleep(500);
  await page.screenshot({ path: 'docs/_diag_home_320.png' });

  await page.setViewportSize({ width: 844, height: 390 }); await sleep(400);
  await page.evaluate(() => document.querySelector('.menu-toggle')?.click()); await sleep(200);
  await page.click('.pause-entry[data-menu="team"]'); await sleep(450);
  await page.screenshot({ path: 'docs/_diag_team_landscape.png' });
  console.log('teamBody', await page.evaluate(() => {
    const e = document.querySelector('.team-manage'); const cs = getComputedStyle(e);
    const body = document.querySelector('.panel-body');
    return { teamH: e.scrollHeight, teamClient: e.clientHeight, teamOv: cs.overflowY, bodyH: body.scrollHeight, bodyClient: body.clientHeight, bodyOv: getComputedStyle(body).overflowY };
  }));
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
