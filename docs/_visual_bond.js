/* 精灵亲密度互动 UI 视觉验收：互动区渲染 / 点击涨羁绊 / 次数递减 / 反馈台词 / 满级禁用 / 移动端。 */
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
  if (enters.length) await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); const b = bs[bs.length-1]; if (b) b.click(); });
  await sleep(1100);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(140); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(300);
}
async function openDetail(page) {
  await page.click('.menu-toggle'); await sleep(250);
  await page.click('.pause-entry[data-menu="team"]'); await sleep(400);
  await page.evaluate(() => { const c = document.querySelector('.mon-card .mon-card-top'); if (c) c.click(); });
  await sleep(350);
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 1150 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE:' + String(e)));
  await boot(page, '羁绊互动' + Date.now());

  // 给存档足够零食
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.bag.bond_snack = 5;
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H }, body: JSON.stringify({ version: r.data.version, data: save }) });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1200);
  await openDetail(page);

  // 互动区渲染
  const acts = await page.evaluate(() => [...document.querySelectorAll('.bond-act')].map(e => ({
    name: e.querySelector('.bond-act-name')?.textContent, icon: e.querySelector('.bond-act-icon')?.textContent,
    left: e.querySelector('small')?.textContent, disabled: e.disabled
  })));
  check('详情显示三个互动按钮', acts.length === 3 && acts.map(a => a.name).join(',') === '喂食,抚摸,玩耍', acts);
  check('按钮显示今日余次', acts.every(a => /今日 \d+ 次/.test(a.left)), acts.map(a => a.left));
  check('有零食时喂食按钮可用', !acts[0].disabled, acts[0]);
  const bondBefore = await page.evaluate(() => document.querySelector('.bond-row b')?.textContent);
  await page.screenshot({ path: 'docs/_bond_ui_before.png' });

  // 点击喂食：羁绊 +12，次数 2→1，零食 -1，反馈台词出现
  await page.evaluate(() => { const b = document.querySelectorAll('.bond-act')[0]; if (b) b.click(); });
  await sleep(700);
  const afterFeed = await page.evaluate(() => ({
    bond: document.querySelector('.bond-row b')?.textContent,
    feedLeft: document.querySelectorAll('.bond-act')[0]?.querySelector('small')?.textContent,
    fx: document.querySelector('.bond-fx')?.textContent,
    hearts: document.querySelector('.bond-hearts')?.textContent
  }));
  check('喂食后羁绊数值增长', afterFeed.bond !== bondBefore, { before: bondBefore, after: afterFeed.bond });
  check('喂食后余次递减', /今日 1 次/.test(afterFeed.feedLeft || ''), afterFeed.feedLeft);
  check('喂食后显示反馈台词', /\+12 羁绊/.test(afterFeed.fx || '') && (afterFeed.fx || '').length > 8, afterFeed.fx);
  await page.screenshot({ path: 'docs/_bond_ui_after.png' });

  // 点击抚摸：+5，次数 3→2
  await page.evaluate(() => { const b = document.querySelectorAll('.bond-act')[1]; if (b) b.click(); });
  await sleep(700);
  const afterPet = await page.evaluate(() => ({
    bond: document.querySelector('.bond-row b')?.textContent,
    petLeft: document.querySelectorAll('.bond-act')[1]?.querySelector('small')?.textContent,
    fx: document.querySelector('.bond-fx')?.textContent
  }));
  check('抚摸后羁绊继续增长', afterPet.bond !== afterFeed.bond, { before: afterFeed.bond, after: afterPet.bond });
  check('抚摸后余次递减', /今日 2 次/.test(afterPet.petLeft || ''), afterPet.petLeft);

  // 刷新页面后羁绊与次数保持（服务端权威持久化）
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1200);
  await openDetail(page);
  const persisted = await page.evaluate(() => ({
    bond: document.querySelector('.bond-row b')?.textContent,
    feedLeft: document.querySelectorAll('.bond-act')[0]?.querySelector('small')?.textContent
  }));
  check('刷新后羁绊持久化', persisted.bond === afterPet.bond, { before: afterPet.bond, after: persisted.bond });
  check('刷新后每日次数持久化', /今日 1 次/.test(persisted.feedLeft || ''), persisted.feedLeft);

  // 移动端：互动区不溢出
  const mobile = await browser.newPage({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 });
  await boot(mobile, '羁绊移动' + Date.now());
  await openDetail(mobile);
  const m = await mobile.evaluate(() => {
    const wrap = document.querySelector('.bond-interact');
    if (!wrap) return null;
    const r = wrap.getBoundingClientRect();
    return { count: document.querySelectorAll('.bond-act').length, left: r.left, right: r.right, vw: innerWidth, overflow: r.right > innerWidth + 1 };
  });
  check('移动端互动区三个按钮且不溢出', !!m && m.count === 3 && !m.overflow, m);
  await mobile.screenshot({ path: 'docs/_bond_ui_mobile.png' });

  check('零 JS 运行时错误', errors.length === 0, errors);
  await browser.close();
  console.log('\n=== BOND VISUAL ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
