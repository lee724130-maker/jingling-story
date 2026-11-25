/* 换精灵功能验收截图：主菜单5键 + 换精灵面板 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '换人截图' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(140); }
  const starter = await page.$('.starter-box');
  if (starter) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 30; g.save.team[0].hp = g.save.team[0].maxHp;
    const mk = (species, hp) => ({ id: 'shot_' + species, species, race: 'beast', level: 22, exp: 0, iv: [6,6,6,6], skills:['tackle'], hp, maxHp: 60, gender:'female', nature:'平静' });
    g.save.team[1] = mk(1, 60); g.save.team[2] = mk(2, 0);
    g.startBattle(3, 5);
  });
  await sleep(700);
  await page.screenshot({ path: 'docs/_switch_main.png' });
  await page.evaluate(() => { const b = [...document.querySelectorAll('.actbtn')].find(x => x.textContent.includes('换精灵')); if (b) b.click(); });
  await sleep(400);
  await page.screenshot({ path: 'docs/_switch_panel.png' });
  console.log('截图完成: _switch_main / _switch_panel');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
