/* ③④ 深化验收：抓取战斗技能属性色卡 / 图鉴 / 队伍 / 成就面板 */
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
  const user = '面板深化' + Date.now();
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

  const openMenu = async () => {
    await page.evaluate(() => { const b = document.querySelector('.menu-in-frame'); if (b) b.click(); });
    await sleep(400);
  };
  const clickEntry = async (label) => {
    await page.evaluate((lb) => {
      const b = [...document.querySelectorAll('.pause-entry')].find(x => x.textContent.includes(lb));
      if (b) b.click();
    }, label);
    await sleep(450);
  };
  const closePanel = async () => {
    await page.evaluate(() => { const b = document.querySelector('.panel-head .iconbtn'); if (b) b.click(); });
    await sleep(300);
  };

  // 图鉴
  await openMenu(); await clickEntry('图鉴');
  await page.screenshot({ path: 'docs/_deep_dex.png' });
  await closePanel();
  await page.keyboard.press('Escape'); await sleep(300);

  // 队伍
  await openMenu(); await clickEntry('队伍');
  await page.screenshot({ path: 'docs/_deep_team.png' });
  // 队伍详情：点第一张卡
  await page.evaluate(() => { const c = document.querySelector('.mon-card-top'); if (c) c.click(); });
  await sleep(350);
  await page.screenshot({ path: 'docs/_deep_detail.png' });
  await closePanel();
  await page.keyboard.press('Escape'); await sleep(300);

  // 成就
  await openMenu(); await clickEntry('成就');
  await page.screenshot({ path: 'docs/_deep_achievement.png' });

  // reload 回干净的主面板再走探索流程（避免暂停菜单遮挡）
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(900);

  // 战斗：进副本 → 探索到遇敌 → 打开技能菜单
  await page.evaluate(() => { const b = [...document.querySelectorAll('.scene-spot')].find(x => x.textContent.includes('探索')); if (b) b.click(); });
  await sleep(500);
  const dsCard = await page.$('.ds-card:not(.locked)');
  if (dsCard) { await dsCard.click(); await sleep(500); }
  for (let i = 0; i < 20; i++) {
    if (await page.$('.battle-actions')) break;
    const clicked = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '探索' || x.textContent.includes('探索'));
      if (b) { b.click(); return true; } return false;
    });
    if (!clicked) break;
    await sleep(450);
  }
  await sleep(500);
  if (await page.$('.battle-actions')) {
    await page.screenshot({ path: 'docs/_deep_battle_main.png' });
    const skillbar = await page.$('.battle-skillbar');
    if (skillbar) await skillbar.screenshot({ path: 'docs/_deep_battle_skills.png' });
    await page.evaluate(() => { const b = document.querySelector('.rail-ball'); if (b) b.click(); });
    await sleep(400);
    await page.screenshot({ path: 'docs/_deep_battle_balls.png' });
  }
  console.log('截图完成: dex / team / detail / achievement / battle(main|skills|balls)');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
