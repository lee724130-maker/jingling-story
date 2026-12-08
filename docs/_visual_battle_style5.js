/* 视觉收尾验收：战斗页新背景 + 新精灵图集合成截图。依赖 5180 + 3001。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function enterBattle(page) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '视觉5战斗' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(350);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1100);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].skills = ['tackle', 'surge', 'heal', 'bubble'];
    g.save.team[0].pp = [40, 40, 40, 40];
    g.startBattle(2, 50);
    const b = g.state.battle;
    b.enemy.hp = 3000; b.enemy.maxHp = 3000;
    b.ally.hp = 3000; b.ally.maxHp = 3000;
    b.locked = false;
  });
  await sleep(600);
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await enterBattle(page);
  const info = await page.evaluate(() => {
    const bg = document.querySelector('.battle-bg');
    const arts = [...document.querySelectorAll('.fighter-art')];
    return {
      bgImage: bg ? getComputedStyle(bg).backgroundImage : 'none',
      artCount: arts.length,
      artSrcs: arts.map(a => (a.getAttribute('src') || '').split('/').pop()),
      artsVisible: arts.every(a => { const r = a.getBoundingClientRect(); return r.width > 40 && r.height > 40; })
    };
  });
  console.log('INFO', JSON.stringify(info));
  console.log('ERRORS', errors.length, errors.slice(0, 3).join(' | '));
  await page.screenshot({ path: 'docs/_battle_style5.png' });
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
