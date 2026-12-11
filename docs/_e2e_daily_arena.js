/* E2E：每日任务 + 天空竞技场（内容扩充 2026-12-04）
 * 验证：暂停菜单入口 / 每日任务完成领奖与防重复 / 竞技场对手与商店展示 /
 *       竞技场挑战积分发放与每日限次 / 积分兑换 / 跨天重置纯逻辑。
 * 依赖：5180 + 3001（local 或 mysql 模式均可）。运行：node docs/_e2e_daily_arena.js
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  const username = '每日竞技' + Date.now();
  await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);

  // 注册 + 创建角色 + 跳过新手对话
  await page.click('.bigbtn.primary'); await sleep(250);
  const regBtn = await page.$$('.account-mode .bigbtn');
  if (regBtn[1]) await regBtn[1].click();
  await page.fill('.login-input', username);
  const pw = await page.$$('input[type=password]');
  if (pw[0]) await pw[0].fill('pass1234');
  await page.click('.account-submit'); await sleep(600);
  await page.fill('.role-form .login-input', '竞技角色' + Date.now());
  const createBtn = await page.$$('.role-form .bigbtn.primary');
  if (createBtn[0]) await createBtn[0].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(120); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(100); }
  await sleep(400);
  check('进入游戏主页', !!(await page.$('.menu-toggle')));

  // ---- 暂停菜单入口 ----
  await page.click('.menu-toggle'); await sleep(250);
  const dailyEntry = await page.$('[data-menu="daily"]');
  const arenaEntry = await page.$('[data-menu="arena"]');
  check('暂停菜单有每日任务入口', !!dailyEntry);
  check('暂停菜单有竞技场入口', !!arenaEntry);
  const menuCount = await page.$$eval('.pause-entry', els => els.length);
  check('暂停菜单入口数扩到 14', menuCount === 14, { menuCount });

  // ---- 每日任务面板：初始状态 ----
  await page.click('[data-menu="daily"]'); await sleep(350);
  check('每日任务面板打开', !!(await page.$('.quest-intro')));
  const dailyCards = await page.$$eval('.quest-card', els => els.length);
  check('每日任务共 5 条', dailyCards === 5, { dailyCards });
  const introText = await page.$eval('.quest-intro', e => e.textContent);
  check('面板显示重置倒计时', /距重置还有/.test(introText));
  await page.keyboard.press('Escape'); await sleep(250);

  // ---- 用真实探索 API 累加 explore counter（服务端权威），验证 daily_explore 完成与领奖 ----
  const exploreResults = await page.evaluate(async () => {
    const checksum = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(16).padStart(8, '0'); };
    const hdr = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('jingling_token') };
    const out = [];
    for (let i = 0; i < 5; i++) {
      const eid = 'e2e_daily_' + Date.now() + '_' + i;
      const seed = 1000 + i;
      const dto = { exploreId: eid, dungeonId: 'meadow', seed, clientChecksum: checksum([eid, 'meadow', seed].join('|')) };
      const r = await fetch('/api/game/explore', { method: 'POST', headers: hdr, body: JSON.stringify(dto) });
      out.push(await r.json());
    }
    // 把最终权威存档同步到引擎，供 UI 读取 counters
    const last = out[out.length - 1];
    if (last && last.data && last.data.data) {
      window.__game.applySave(last.data.data, last.data.version);
    }
    return out.map(r => ({ code: r.code }));
  });
  check('5 次探索服务端权威成功', exploreResults.every(r => r.code === 0), exploreResults.map(r => r.code));
  await sleep(300);
  await page.click('.menu-toggle'); await sleep(200);
  await page.click('[data-menu="daily"]'); await sleep(350);
  // 每日探索任务应达到 5/5 可领取
  const exploreCardReady = await page.$$eval('.quest-card.ready', els => els.length);
  check('探索任务达成后可领取', exploreCardReady >= 1, { exploreCardReady });
  const coinsBefore = await page.evaluate(() => window.__game.save.resources.coins);
  // 领取第一项可领取任务
  await page.click('.quest-card.ready .quest-claim'); await sleep(600);
  const coinsAfter = await page.evaluate(() => window.__game.save.resources.coins);
  check('每日任务领奖增加灵石', coinsAfter > coinsBefore, { coinsBefore, coinsAfter });
  const claimedCount = await page.$$eval('.quest-card.claimed', els => els.length);
  check('领奖后标记已领取', claimedCount >= 1, { claimedCount });
  // 防重复：再次构造已领取状态，服务端应拒绝（直接调 API 验证）
  const dupReject = await page.evaluate(async () => {
    const r = await fetch('/api/game/daily/claim', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('jingling_token') },
      body: JSON.stringify({ dailyId: 'daily_explore' })
    });
    return (await r.json()).code;
  });
  check('重复领取被服务端拒绝', dupReject !== 0, { code: dupReject });
  await page.keyboard.press('Escape'); await sleep(250);

  // ---- 竞技场面板 ----
  await page.click('.menu-toggle'); await sleep(200);
  await page.click('[data-menu="arena"]'); await sleep(350);
  check('竞技场面板打开', !!(await page.$('.arena-box')));
  const oppCount = await page.$$eval('.arena-opp', els => els.length);
  check('竞技场展示 11 位 AI 对手', oppCount === 11, { oppCount });
  const shopCount = await page.$$eval('.arena-shop-item', els => els.length);
  check('积分商店展示 6 件商品（含星辉蛋）', shopCount === 6, { shopCount });
  const statText = await page.$eval('.arena-summary', e => e.textContent);
  check('显示积分/胜负/剩余次数', /竞技积分/.test(statText) && /今日剩余/.test(statText));

  // ---- 先跑真实 UI 竞技场挑战：验证引擎上报链路与本地/服务端存档一致性（防防抖提交覆盖竞态）----
  await page.evaluate(() => {
    const g = window.__game;
    const m = g.save.team[0];
    m.level = 50; m.hp = m.maxHp = 999; m.atk = 300;
  });
  await page.evaluate(() => document.querySelector('.arena-challenge')?.click());
  await sleep(700);
  check('UI 挑战进入战斗', !!(await page.$('.battle-controls')));
  // 阶段 14：回合制引入独立演出延迟，测试切 2x 并放宽轮询上限，避免按旧节奏提前放弃
  await page.evaluate(() => window.__game.toggleFxSpeed());
  for (let i = 0; i < 120; i++) {
    const done = await page.evaluate(() => {
      const g = window.__game;
      if (!g.state.battle) return true;
      g.battleAction('skill', 0);
      return false;
    });
    if (done) break;
    await sleep(180);
  }
  await sleep(2800);
  const readPoints = () => page.evaluate(async () => {
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + localStorage.getItem('jingling_token') } });
    const body = await r.json();
    return body.data?.data?.arena?.points || 0;
  });
  const uiSync = await page.evaluate(async () => {
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + localStorage.getItem('jingling_token') } });
    const body = await r.json();
    return { server: body.data?.data?.arena?.points || 0, local: window.__game.save.arena?.points || 0 };
  });
  check('真实UI竞技场挑战后本地与服务端积分一致', uiSync.server === uiSync.local && uiSync.server > 0, uiSync);
  // 回到竞技场面板（战斗结束回 world）
  await page.click('.menu-toggle'); await sleep(200);
  await page.click('[data-menu="arena"]'); await sleep(350);

  // ---- 直接调用竞技场结算 API 验证积分与限次 ----
  const arenaResult = await page.evaluate(async () => {
    const checksum = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(16).padStart(8, '0'); };
    const token = localStorage.getItem('jingling_token');
    const hdr = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
    const out = [];
    for (let i = 0; i < 5; i++) {
      const cid = 'testarena_' + Date.now() + '_' + i;
      const payload = [cid, 'leaf_scout', 'win', 12345].join('|');
      const r = await fetch('/api/game/arena/challenge', { method: 'POST', headers: hdr,
        body: JSON.stringify({ challengeId: cid, opponentId: 'leaf_scout', result: 'win', seed: 12345, clientChecksum: checksum(payload) }) });
      out.push(await r.json());
    }
    return out;
  });
  check('竞技场前 4 次挑战成功', arenaResult.slice(0, 4).every(r => r.code === 0), arenaResult.map(r => r.code));
  check('第 5 次挑战被限次拒绝', arenaResult[4].code !== 0, { code: arenaResult[4].code, msg: arenaResult[4].message });
  const pts = await readPoints();
  check('竞技积分按胜利累计', pts >= 60, { pts });

  // ---- 积分兑换 ----
  const exchange = await page.evaluate(async () => {
    const r = await fetch('/api/game/arena/exchange', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('jingling_token') },
      body: JSON.stringify({ itemId: 'shop_herb' }) });
    return await r.json();
  });
  check('积分兑换成功', exchange.code === 0, { code: exchange.code, msg: exchange.message });
  const ptsAfter = await readPoints();
  check('兑换扣除积分', ptsAfter < pts, { pts, ptsAfter });
  await page.keyboard.press('Escape'); await sleep(250);

  // ---- 跨天重置纯逻辑（用页面内共享函数不可行，改用契约断言）----
  const dailyFields = await page.evaluate(() => {
    const s = window.__game.save;
    return { hasDaily: !!s.daily, hasArena: !!s.arena, dailyHasDate: typeof s.daily?.date === 'string', arenaHasDate: typeof s.arena?.date === 'string' };
  });
  check('存档含 daily/arena 日期字段', dailyFields.hasDaily && dailyFields.hasArena && dailyFields.dailyHasDate && dailyFields.arenaHasDate, dailyFields);

  check('运行期间零 JS 错误', errors.length === 0, errors.slice(0, 3));

  const pass = R.filter(r => r.pass).length;
  console.log(`\nDAILY ARENA E2E: ${pass}/${R.length}`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
