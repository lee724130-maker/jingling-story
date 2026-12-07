/* E2E：精灵蛋孵化工坊 UI
 * 验证：暂停菜单新增「孵化」入口（14 项）/ 面板渲染蛋卡与进度 / 未满显示培育中 /
 *       可孵化显示按钮 / 点击孵化走服务端并更新存档 / 孵出精灵进入仓库 / 零 JS 错误
 * 依赖：5180 + 3001。运行：node docs/_e2e_egg_ui.js
 */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'networkidle' });
  await sleep(600);
  await page.fill('.login-input', '蛋UI' + Date.now());
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(300);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.bigbtn.primary')]; if (b.length) b[b.length - 1].click(); });
  await sleep(1200);
  for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => document.querySelector('.starter-card')?.click());
    await sleep(180);
    await page.evaluate(() => document.querySelector('.starter-confirm')?.click());
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { if (!(await page.$('.dialog-box'))) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(800);

  // 注入两枚蛋（一枚已可孵化、一枚培育中）并落盘，随后等防抖提交完成
  const injected = await page.evaluate(() => {
    const g = window.__game;
    g.save.eggs = [
      { uid: 'egg_ui_ready', egg: 'leaf_egg', steps: 8, need: 8 },
      { uid: 'egg_ui_grow', egg: 'flame_egg', steps: 3, need: 10 }
    ];
    g.onSaveDirty();
    return { eggs: g.save.eggs.length, storage: g.save.storage.length };
  });
  check('注入两枚精灵蛋', injected.eggs === 2, injected);
  await sleep(900);

  // 暂停菜单入口
  await page.click('.menu-toggle');
  await sleep(300);
  const menuCount = await page.$$eval('.pause-entry', els => els.length);
  check('暂停菜单入口扩到 14', menuCount === 14, { menuCount });
  const eggEntry = await page.$('[data-menu="egg"]');
  check('暂停菜单有孵化入口', !!eggEntry);
  const eggLabel = await page.$eval('[data-menu="egg"]', el => el.textContent || '');
  check('入口文案提示可孵化数量', /可孵化/.test(eggLabel), eggLabel);

  // 打开面板
  await page.click('[data-menu="egg"]');
  await sleep(400);
  const cards = await page.$$eval('.egg-card', els => els.length);
  check('面板渲染 2 张蛋卡', cards === 2, { cards });
  const readyCount = await page.$$eval('.egg-card.ready', els => els.length);
  check('1 张蛋卡为可孵化态', readyCount === 1, { readyCount });
  const progress = await page.$$eval('.egg-progress', els => els.map(e => e.textContent));
  check('进度文案显示步数', progress.includes('8 / 8 步') && progress.includes('3 / 10 步'), progress);
  const hatchBtns = await page.$$('.egg-hatch');
  check('可孵化蛋有孵化按钮（培育中无按钮）', hatchBtns.length === 1, { n: hatchBtns.length });
  const waitText = await page.$$eval('.egg-wait', els => els.map(e => e.textContent));
  check('培育中的蛋显示培育中', waitText.some(t => /培育中/.test(t || '')), waitText);

  // 点击孵化
  const storageBefore = await page.evaluate(() => window.__game.save.storage.length);
  await hatchBtns[0].click();
  await sleep(1400);
  const after = await page.evaluate(() => ({
    eggs: (window.__game.save.eggs || []).length,
    storage: window.__game.save.storage.length,
    toast: document.querySelector('.toast')?.textContent || ''
  }));
  check('孵化后蛋从面板移除', after.eggs === 1, after);
  check('孵化精灵进入仓库', after.storage === storageBefore + 1, { before: storageBefore, after: after.storage });
  check('孵化成功提示', /孵化出来了/.test(after.toast), after.toast);
  const cardsAfter = await page.$$eval('.egg-card', els => els.length);
  check('面板刷新为 1 张蛋卡', cardsAfter === 1, { cardsAfter });

  // 服务端存档同步
  const serverEggs = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } });
    const j = await r.json();
    return (j?.data?.data?.eggs || []).length;
  });
  check('服务端存档蛋数同步为 1', serverEggs === 1, { serverEggs });
  check('零 JS 错误', errors.length === 0, errors);

  await page.screenshot({ path: path.resolve(__dirname, '_egg_panel.png') });
  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== EGG UI E2E ${pass}/${R.length} ===`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
