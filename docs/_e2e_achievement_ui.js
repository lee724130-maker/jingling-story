/* 成就面板 UI E2E（浏览器）
 * 验证：暂停菜单成就入口+红点 / 面板渲染 19 项 / 六类筛选 / 进度条 / 三项可领取 /
 *       点击领奖同步存档 / 领取后卡片变已领取 / 零页面错误。
 * 运行：node docs/_e2e_achievement_ui.js （需 5180 + 3001 在跑）
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 950 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = '成就UI' + Date.now() + Math.random().toString(36).slice(2, 5);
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
  await sleep(300);

  // 注入：100 步 + 5 胜 + 图鉴 seen 5，使 step_100 / win_5 / dex_rookie 三项可领
  const injected = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const getR = await fetch('/api/player/save', { headers: H }).then(r => r.json());
    const save = JSON.parse(JSON.stringify(getR.data.data));
    const version = getR.data.version;
    // 固定基线，避免复用上次领奖残留导致断言不稳定
    save.profile.steps = 100;
    save.profile.wins = 5;
    save.pokedex.seen = [1, 2, 3, 4, 5];
    save.resources.coins = 1000;
    save.bag.ball = 0;
    save.progress.flags = save.progress.flags.filter(f => !f.startsWith('achievement:'));
    const submit = await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version, data: save })
    }).then(r => r.json());
    return { ok: submit.code === 0 };
  });
  check('注入测试存档（100步/5胜/图鉴5）成功', injected.ok, injected);
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1600);

  // 打开暂停菜单，检查成就入口与红点
  await page.click('.menu-toggle'); await sleep(300);
  const menu = await page.evaluate(() => {
    const e = document.querySelector('.pause-entry[data-menu="achievement"]');
    return { exists: !!e, sub: e?.querySelector('small')?.textContent || '', hasDot: !!e?.classList.contains('hud-quest') };
  });
  check('暂停菜单有成就入口', menu.exists, menu);
  check('成就入口显示可领红点/提示', menu.hasDot && menu.sub.includes('可领'), menu);

  await page.click('.pause-entry[data-menu="achievement"]'); await sleep(500);
  const panel = await page.evaluate(() => ({
    open: !!document.querySelector('.ach-panel'),
    total: document.querySelectorAll('.ach-card').length,
    ready: document.querySelectorAll('.ach-card.ready').length,
    filters: document.querySelectorAll('.ach-filter').length,
    gold: document.querySelectorAll('.ach-badge.tier-gold').length,
    silver: document.querySelectorAll('.ach-badge.tier-silver').length,
    bronze: document.querySelectorAll('.ach-badge.tier-bronze').length,
    bars: document.querySelectorAll('.ach-bar i').length
  }));
  check('成就面板打开且渲染 19 项', panel.open && panel.total === 19, panel);
  check('六类筛选+全部共 7 个按钮', panel.filters === 7, panel);
  check('三项成就处于可领取态', panel.ready === 3, { ready: panel.ready });
  check('三阶徽章均渲染（金/银/铜）', panel.gold > 0 && panel.silver > 0 && panel.bronze > 0, panel);
  check('进度条渲染', panel.bars === 19, panel);

  // 分类筛选：点「战斗」应只剩战斗类成就
  await page.evaluate(() => { const f = [...document.querySelectorAll('.ach-filter')].find(x => x.textContent.includes('战斗')); if (f) f.click(); });
  await sleep(250);
  const battleOnly = await page.evaluate(() => document.querySelectorAll('.ach-card').length);
  check('战斗分类筛选生效', battleOnly === 3, { battleOnly });
  // 切回全部
  await page.evaluate(() => { const f = [...document.querySelectorAll('.ach-filter')].find(x => x.textContent.trim() === '全部'); if (f) f.click(); });
  await sleep(250);

  // 领取一项（step_100）
  const before = await page.evaluate(() => ({ coins: window.__game.save.resources.coins, ball: window.__game.save.bag.ball }));
  const claimed = await page.evaluate(async () => {
    const btn = [...document.querySelectorAll('.ach-card')].find(c => c.textContent.includes('走南闯北'))?.querySelector('.ach-claim');
    if (!btn) return { clicked: false };
    btn.click();
    return { clicked: true };
  });
  await sleep(600);
  const after = await page.evaluate(() => ({
    coins: window.__game.save.resources.coins,
    ball: window.__game.save.bag.ball,
    flag: window.__game.save.progress.flags.includes('achievement:step_100:claimed'),
    doneTag: [...document.querySelectorAll('.ach-card')].find(c => c.textContent.includes('走南闯北'))?.querySelector('.ach-tag.done')?.textContent || ''
  }));
  check('点击领取按钮成功', claimed.clicked, claimed);
  check('领奖后灵石 +120', after.coins === before.coins + 120, { before: before.coins, after: after.coins });
  check('领奖后普通灵兽球 +5', after.ball === before.ball + 5, { before: before.ball, after: after.ball });
  check('领奖后写入 flag', after.flag, after);
  check('领奖后卡片显示已领取', after.doneTag === '已领取', { doneTag: after.doneTag });

  check('零页面错误', errors.length === 0, errors.slice(0, 3));

  await browser.close();
  const pass = R.filter(x => x.pass).length;
  console.log('\n=== ACHIEVEMENT UI E2E ' + pass + '/' + R.length + ' PASS ===');
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
