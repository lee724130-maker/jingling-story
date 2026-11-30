/* 队伍管理视觉验收：截图队伍面板（含仓库+操作按钮）、精灵详情、背包活力草选精灵态 */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = path.join(__dirname, '..', 'web', 'public', 'art');

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 950 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '视觉队伍' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const en = await page.$$('.bigbtn.primary'); if (en.length) await en[en.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 14; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
  await sleep(200);
  await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }

  // 注入仓库精灵 + 背包道具
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const getR = await fetch('/api/player/save', { headers: H }).then(r => r.json());
    const save = JSON.parse(JSON.stringify(getR.data.data));
    const mk = (id, species, lv, ratio) => ({ id, species, level: lv, exp: 0, iv: [12,9,14,7],
      skills: ['tackle','flame'], hp: Math.floor(save.team[0].maxHp * ratio), maxHp: save.team[0].maxHp,
      gender: 'male', nature: '勇敢' });
    save.storage = [mk('VIS_A', 2, 9, 0.6), mk('VIS_B', 13, 22, 1)];
    save.bag.herb = 3; save.bag.ball = 5;
    save.team[0].hp = Math.floor(save.team[0].maxHp * 0.5);
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version: getR.data.version, data: save }) });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1600);

  const openPanel = async (key) => {
    await page.click('.menu-toggle'); await sleep(300);
    await page.click('.pause-entry[data-menu="' + key + '"]'); await sleep(450);
  };

  // 队伍面板
  await openPanel('team');
  let panel = await page.$('.panel-box');
  if (panel) { await panel.screenshot({ path: path.join(OUT, '_verify_team_manage.png') }); console.log('saved _verify_team_manage.png'); }
  // 精灵详情
  const detailBtn = await page.$('.mon-card-ops button');
  if (detailBtn) { await detailBtn.click(); await sleep(350); panel = await page.$('.panel-box');
    if (panel) { await panel.screenshot({ path: path.join(OUT, '_verify_team_detail.png') }); console.log('saved _verify_team_detail.png'); } }
  // 关闭 → 背包 → 点使用 → 选精灵态
  await page.click('.panel-head .iconbtn'); await sleep(250);
  await openPanel('bag');
  // 旧写法会点到库存为 0 的 herb_small（按钮 disabled）；改为取第一个可用道具
  const useBtn = await page.$('.bag-use:not(:disabled)');
  if (useBtn) { await useBtn.click(); await sleep(350); panel = await page.$('.panel-box');
    if (panel) { await panel.screenshot({ path: path.join(OUT, '_verify_bag_herb.png') }); console.log('saved _verify_bag_herb.png'); } }

  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
