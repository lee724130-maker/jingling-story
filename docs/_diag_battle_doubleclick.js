/* 诊断：技能施放动画/敌方回合期间，技能按钮是否仍可重复点击导致重复扣 PP / 敌方多动。
 * 运行：node docs/_diag_battle_doubleclick.js
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(250); await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(400);
  await page.fill('.login-input', '连点诊断' + Date.now());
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
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 50; g.save.team[0].hp = g.save.team[0].maxHp;
    g.startBattle(3, 5);
  });
  await sleep(800);
  const before = await page.evaluate(() => {
    const b = window.__game.state.battle;
    return { pp: [...b.ally.pp], hp: b.ally.hp, enemyHp: b.enemy.hp, rounds: window.__game.rounds, locked: b.locked, disabled: [...document.querySelectorAll('.skill-btn')].map(x => x.disabled) };
  });
  // 50ms 内连点同一技能两次，远短于技能动画 384+420ms
  await page.evaluate(() => {
    const b = document.querySelectorAll('.skill-btn')[0];
    b.click(); setTimeout(() => b.click(), 50);
  });
  await sleep(90);
  const during = await page.evaluate(() => {
    const b = window.__game.state.battle;
    return { pp: [...b.ally.pp], locked: b.locked, fx: !!b.skillFx, disabled: [...document.querySelectorAll('.skill-btn')].map(x => x.disabled) };
  });
  await sleep(1500);
  const after = await page.evaluate(() => {
    const b = window.__game.state.battle;
    return { pp: [...b.ally.pp], hp: b.ally.hp, enemyHp: b.enemy.hp, locked: b.locked, msg: b.msg, mode: b.mode };
  });
  console.log(JSON.stringify({ before, during, after }, null, 2));
  const lost = before.pp[0] - during.pp[0];
  console.log(lost >= 2 ? 'BUG_CONFIRMED 技能按钮连点重复扣 PP=' + lost : 'NO_BUG PP 扣减=' + lost);
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
