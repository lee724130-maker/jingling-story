/* 验证多物种透明底精灵在战斗场景的展示：妖精/岩石/炎凤/水系各截一张。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SPECIES = [
  { id: 21, name: 'flower_goddess' }, // 妖精族 花神
  { id: 30, name: 'thunder_king' },   // 岩石 霆岳王
  { id: 33, name: 'flame_emperor' },  // 炎凤 焚天炎帝
  { id: 4,  name: 'water_turtle' }    // 水系 潮涛兽
];

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // 进入战斗（复用简化流程）
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '多物种' + Date.now());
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

  for (const sp of SPECIES) {
    await page.evaluate((id) => {
      const g = window.__game;
      g.startBattle(id, 50);
      const b = g.state.battle;
      b.enemy.hp = 3000; b.enemy.maxHp = 3000; b.ally.hp = 3000; b.ally.maxHp = 3000; b.locked = false;
    }, sp.id);
    await sleep(400);
    await page.screenshot({ path: `docs/_battle_sp_${sp.name}.png` });
    console.log('SHOT', sp.name, sp.id);
  }
  console.log('ERRORS', errors.length, errors.slice(0,3).join(' | '));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
