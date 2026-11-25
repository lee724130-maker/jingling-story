/* 对战面板升级验收：主界面（彩色指令键 + 对话框消息框 + 场景氛围） / 技能 / 选球 / 换人 */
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
  await page.fill('.login-input', '对战面板' + Date.now());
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
    g.save.team[0].level = 12; g.save.team[0].hp = g.save.team[0].maxHp;
    g.save.bag.herb = 4;
    g.startBattle(9, 10);
  });
  await sleep(800);
  await page.screenshot({ path: 'docs/_battle_upgrade_main.png' });
  // 技能：现在 4 技能直接展示在主面板，单独截取技能条
  const skillbar = await page.$('.battle-skillbar');
  if (skillbar) await skillbar.screenshot({ path: 'docs/_battle_upgrade_skills.png' });
  // 选球：右侧竖栏 → 独立选球弹窗
  await page.evaluate(() => { const b = document.querySelector('.rail-ball'); if (b) b.click(); });
  await sleep(350);
  await page.screenshot({ path: 'docs/_battle_upgrade_balls.png' });
  console.log('截图完成: battle_upgrade main / skills / balls');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
