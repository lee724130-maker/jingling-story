/* E2E：竞技场赛季 · 周榜 UI
 * 验证：竞技场面板新增「赛季 · 周榜」标签 / 赛季积分与排名展示 /
 *       里程碑卡片（达标可领/未达禁用）/ 周榜渲染含玩家行 / 领取走服务端并同步存档 / 零 JS 错误
 * 依赖：5180 + 3001。运行：node docs/_e2e_arena_season_ui.js
 */
const { chromium } = require('../tools/playwright-core');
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
  await page.fill('.login-input', '赛季UI' + Date.now());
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

  // 注入赛季积分 60（可领首个里程碑）并落盘
  await page.evaluate(() => {
    const g = window.__game;
    const week = (() => {
      const d = new Date(), day = d.getDay(), diff = (day === 0 ? -6 : 1 - day);
      const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
      return `${m.getFullYear()}-${String(m.getMonth()+1).padStart(2,'0')}-${String(m.getDate()).padStart(2,'0')}`;
    })();
    g.save.arena = { ...(g.save.arena || {}), points: 60, wins: 5, losses: 0,
      season: { week, points: 60, wins: 5, claimed: [] } };
    g.onSaveDirty();
  });
  await sleep(900);

  // 打开竞技场面板（暂停菜单）
  await page.click('.menu-toggle'); await sleep(300);
  await page.click('[data-menu="arena"]'); await sleep(400);

  // 标签存在
  const tabs = await page.$$eval('.arena-tabs button', els => els.map(e => e.textContent));
  check('竞技场新增两个标签页', tabs.length === 2 && tabs.some(t => /赛季/.test(t)) && tabs.some(t => /挑战/.test(t)), tabs);

  // 切到赛季页
  await page.evaluate(() => { const b = [...document.querySelectorAll('.arena-tabs button')].find(e => /赛季/.test(e.textContent || '')); if (b) b.click(); });
  await sleep(350);

  const intro = await page.$eval('.season-intro', el => el.textContent || '');
  check('赛季简介显示本周积分与排名', /本周积分/.test(intro) && /周榜第/.test(intro), intro);

  const milestones = await page.$$eval('.season-milestone', els => els.length);
  check('渲染 3 个赛季里程碑', milestones === 3, { milestones });

  const firstClaim = await page.$eval('.season-milestone .season-ms-claim', el => ({ text: el.textContent, disabled: el.disabled }));
  check('首个里程碑达标可领取', /领取/.test(firstClaim.text || '') && firstClaim.disabled === false, firstClaim);
  const secondClaim = await page.$$eval('.season-milestone .season-ms-claim', els => els[1].disabled);
  check('更高里程碑未达禁用', secondClaim === true, { secondClaim });

  const leaders = await page.$$eval('.leader-row', els => els.length);
  check('周榜渲染 12 行', leaders === 12, { leaders });
  const me = await page.$$eval('.leader-row.me', els => els.length);
  check('周榜含玩家高亮行', me === 1, { me });
  const meName = await page.$eval('.leader-row.me .leader-name', el => el.textContent || '');
  check('玩家行标注（你）', /你/.test(meName), meName);

  // 点击领取
  const goodBefore = await page.evaluate(() => window.__game.save.bag.ball_good || 0);
  await page.click('.season-milestone.reached .season-ms-claim');
  await sleep(1200);
  const after = await page.evaluate(() => ({
    good: window.__game.save.bag.ball_good || 0,
    claimed: (window.__game.save.arena?.season?.claimed || []),
    toast: document.querySelector('.toast')?.textContent || ''
  }));
  check('赛季奖励发放优质球 ×3', after.good === goodBefore + 3, { before: goodBefore, after: after.good });
  check('领取后 claimed 写入本地存档', after.claimed.includes('season_60'), after.claimed);
  check('领取成功提示', /领取/.test(after.toast), after.toast);
  const claimedBtn = await page.$eval('.season-milestone .season-ms-claim', el => el.textContent);
  check('首个里程碑变为已领取', /已领取/.test(claimedBtn || ''), claimedBtn);

  // 服务端存档同步
  const serverClaimed = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } });
    const j = await r.json();
    return (j?.data?.data?.arena?.season?.claimed || []);
  });
  check('服务端赛季领取状态同步', serverClaimed.includes('season_60'), serverClaimed);
  check('零 JS 错误', errors.length === 0, errors);

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== ARENA SEASON UI E2E ${pass}/${R.length} ===`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
