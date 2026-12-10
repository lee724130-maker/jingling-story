/* 每周挑战 UI 视觉验收：页签切换 / 5 张卡片 / 进度与倒计时 / 达标领取 / 已领取态 / 移动端 / 零 JS 错误。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
const check = (name, cond, extra) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); };

async function boot(page, user) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', user);
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(400);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); const b = bs[bs.length - 1]; if (b) b.click(); });
  await sleep(1100);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(140); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(400);
}

async function openTasks(page) {
  await page.click('.menu-toggle'); await sleep(260);
  await page.click('.pause-entry[data-menu="daily"]'); await sleep(420);
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 900 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE:' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE:' + m.text()); });
  await boot(page, '周挑战' + Date.now());

  await openTasks(page);

  // 1) 页签存在且默认每日
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.task-tab')].map(e => ({
    text: e.textContent.replace(/\s+/g, ''), active: e.classList.contains('active'), dot: !!e.querySelector('.task-dot')
  })));
  check('任务面板有「每日任务/每周挑战」两个页签',
    tabs.length === 2 && /每日任务/.test(tabs[0].text) && /每周挑战/.test(tabs[1].text), tabs);
  check('默认停在每日任务页签', tabs[0].active && !tabs[1].active, tabs.map(t => t.active));
  check('每日卡片正常渲染', (await page.$$('.quest-card')).length === 5);

  // 2) 切到每周
  await page.evaluate(() => { const t = document.querySelectorAll('.task-tab')[1]; if (t) t.click(); });
  await sleep(320);
  const weekly = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.quest-card')];
    return {
      title: document.querySelector('.panel-head h2')?.textContent || '',
      intro: document.querySelector('.quest-intro')?.textContent || '',
      count: cards.length,
      cards: cards.map(c => ({
        stage: c.querySelector('.quest-stage')?.textContent,
        title: c.querySelector('.quest-title')?.textContent,
        desc: c.querySelector('.quest-desc')?.textContent,
        progress: c.querySelector('.quest-progress')?.textContent,
        reward: c.querySelector('.quest-reward')?.textContent,
        tag: c.querySelector('.quest-tag')?.textContent || null,
        barW: c.querySelector('.quest-bar i')?.style.width
      }))
    };
  });
  check('标题切换为每周挑战', /每周挑战/.test(weekly.title), weekly.title);
  check('展示 5 个周挑战', weekly.count === 5, weekly.count);
  check('卡片标记「每周」', weekly.cards.every(c => c.stage === '每周'), weekly.cards.map(c => c.stage));
  check('卡片含标题与描述', weekly.cards.every(c => c.title && c.desc && c.desc.length > 4), weekly.cards.map(c => c.desc));
  check('卡片含进度 x / y', weekly.cards.every(c => /^\d+ \/ \d+$/.test((c.progress || '').trim())), weekly.cards.map(c => c.progress));
  check('卡片含奖励文案', weekly.cards.every(c => /奖励：/.test(c.reward || '')), weekly.cards.map(c => c.reward));
  check('介绍文案含周一重置与倒计时', /每周一 0 点重置/.test(weekly.intro) && /距重置还有/.test(weekly.intro), weekly.intro.slice(0, 60));
  await page.screenshot({ path: 'docs/_weekly_panel.png' });

  // 3) 造一个达标状态 → 出现「可领取」→ 领取成功
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    const d = new Date(Date.now() + 8 * 3600_000);
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff));
    const week = monday.getUTCFullYear() + '-' + String(monday.getUTCMonth() + 1).padStart(2, '0') + '-' + String(monday.getUTCDate()).padStart(2, '0');
    save.weekly = { week, counters: { win: 12, bond: 20 }, claimed: [] };
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H }, body: JSON.stringify({ version: r.data.version, data: save }) });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1400);
  await openTasks(page);
  await page.evaluate(() => { const t = document.querySelectorAll('.task-tab')[1]; if (t) t.click(); });
  await sleep(360);

  const ready = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.quest-card')];
    return {
      tags: cards.map(c => c.querySelector('.quest-tag')?.textContent || null),
      claims: cards.filter(c => c.querySelector('.quest-claim')).length,
      bars: cards.map(c => c.querySelector('.quest-bar i')?.style.width),
      dot: !!document.querySelectorAll('.task-tab')[1]?.querySelector('.task-dot')
    };
  });
  check('达标卡片显示「可领取」', ready.tags.filter(t => t === '可领取').length === 2, ready.tags);
  check('可领取卡片带领取按钮', ready.claims === 2, ready.claims);
  check('达标进度条满格', ready.bars.filter(b => b === '100%').length === 2, ready.bars);
  check('页签红点提示可领', ready.dot === true);

  const coinsBefore = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(x => x.json());
    return r.data.data.resources.coins;
  });
  await page.evaluate(() => { const b = document.querySelector('.quest-card .quest-claim'); if (b) b.click(); });
  await sleep(1100);
  const afterClaim = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(x => x.json());
    const cards = [...document.querySelectorAll('.quest-card')];
    return {
      coins: r.data.data.resources.coins,
      claimed: r.data.data.weekly?.claimed || [],
      tags: cards.map(c => c.querySelector('.quest-tag')?.textContent || null),
      toast: document.querySelector('.toast')?.textContent || ''
    };
  });
  check('领取后灵石增加 400', afterClaim.coins === coinsBefore + 400, { before: coinsBefore, after: afterClaim.coins });
  check('服务端记录已领取', afterClaim.claimed.includes('weekly_win'), afterClaim.claimed);
  check('卡片变为「已领取」', afterClaim.tags.includes('已领取'), afterClaim.tags);
  check('领取有 Toast 反馈', /周挑战奖励已领取/.test(afterClaim.toast), afterClaim.toast);
  await page.screenshot({ path: 'docs/_weekly_claimed.png' });

  // 4) 移动端
  await page.setViewportSize({ width: 375, height: 760 });
  await sleep(400);
  const mobile = await page.evaluate(() => {
    const box = document.querySelector('.panel-box');
    const cards = [...document.querySelectorAll('.quest-card')];
    if (!box) return null;
    const r = box.getBoundingClientRect();
    return {
      boxRight: Math.round(r.right), vw: innerWidth,
      overflow: r.right > innerWidth + 1,
      cardOverflow: cards.some(c => c.getBoundingClientRect().right > innerWidth + 1),
      tabCount: document.querySelectorAll('.task-tab').length
    };
  });
  check('移动端面板不溢出', !!mobile && !mobile.overflow && !mobile.cardOverflow, mobile);
  check('移动端页签仍可见', !!mobile && mobile.tabCount === 2, mobile && mobile.tabCount);
  await page.screenshot({ path: 'docs/_weekly_mobile.png' });

  check('零 JS 运行时错误', errors.length === 0, errors.slice(0, 4));

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== WEEKLY UI ${pass}/${R.length} PASS ===`);
  await browser.close();
  if (pass !== R.length) process.exit(1);
})();
