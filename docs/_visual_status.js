/* 异常状态视觉验收：状态徽章 + 技能倍率提示 + 道具解除分组
 * 运行：node docs/_visual_status.js （需 5180 + 3001）
 * 截图：docs/_status_{battle,items,detail}.png */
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
  const user = 'StatusVis' + Date.now();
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

  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.progress.flags = [...new Set([...(save.progress.flags || []), 'balance:pp_v2'])];
    save.team[0].level = 30; save.team[0].species = 1; save.team[0].race = 'beast';
    save.team[0].skills = ['tackle', 'ember', 'blaze', 'heal'];
    save.team[0].pp = [45, 25, 10, 10];
    save.team[0].status = 'poison'; save.team[0].statusTurns = 2;
    ['cure_poison','cure_paralysis','cure_sleep','ball','herb_small'].forEach(id => save.bag[id] = 3);
    await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version: r.data.version, data: save })
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);

  // 战斗截图：我方带中毒徽章 + 火系技能对木系显示拔群
  await page.evaluate(() => window.__game.startBattle(5, 5));
  await sleep(1800);
  await page.screenshot({ path: 'docs/_status_battle.png' });

  // 道具弹窗：状态解除分组
  await page.click('.rail-item'); await sleep(450);
  await page.screenshot({ path: 'docs/_status_items.png' });
  if (await page.$('.item-dialog .switch-close')) await page.click('.item-dialog .switch-close');
  await sleep(250);

  console.log('截图完成: status_battle / status_items');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
