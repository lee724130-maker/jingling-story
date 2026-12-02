/* 世界志视觉 E2E
 * 验证：暂停菜单入口 / 12 条设定条目 / 分类页签 / 解锁态 / 详情弹层与插画 /
 *       移动端无溢出 / 零 JS 错误。标记：WORLD LORE VISUAL
 * 依赖：5180 + 3001。运行：node docs/_visual_world.js */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

async function enterGame(page, name) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', name + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const en = await page.$$('.bigbtn.primary'); if (en.length) await en[en.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 14; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
  await sleep(200);
  await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await enterGame(page, '世界志视觉');

  // 通过暂停菜单打开世界志
  await page.click('.menu-toggle'); await sleep(250);
  const entry = await page.evaluate(() => {
    const es = [...document.querySelectorAll('.pause-entry')];
    const e = es.find(x => (x.textContent || '').includes('世界志'));
    return { found: !!e, key: e && e.getAttribute('data-menu') };
  });
  check('暂停菜单含世界志入口', entry.found && entry.key === 'world', entry);
  await page.evaluate(() => {
    const e = [...document.querySelectorAll('.pause-entry')].find(x => (x.textContent || '').includes('世界志'));
    if (e) e.click();
  });
  await sleep(400);

  const panel = await page.evaluate(() => {
    const p = document.querySelector('.world-panel');
    if (!p) return null;
    const cards = [...p.querySelectorAll('.world-card')];
    return {
      tabs: [...p.querySelectorAll('.world-tab')].map(t => t.textContent.trim()),
      total: cards.length,
      unlocked: cards.filter(c => !c.classList.contains('locked')).length,
      locked: cards.filter(c => c.classList.contains('locked')).length,
      firstTitle: cards[0] && cards[0].querySelector('b') && cards[0].querySelector('b').textContent,
      scrollW: document.documentElement.scrollWidth, vw: window.innerWidth
    };
  });
  check('世界志面板正常打开', !!panel, panel);
  check('显示 12 条设定条目', panel && panel.total === 12, panel && panel.total);
  check('四类页签齐全（全部/地域/人物/族群/传说）', panel && panel.tabs.length === 5, panel && panel.tabs);
  check('新档有解锁也有锁定条目', panel && panel.unlocked > 0 && panel.locked > 0,
    panel && { unlocked: panel.unlocked, locked: panel.locked });
  check('桌面无横向溢出', panel && panel.scrollW <= panel.vw, panel && { sw: panel.scrollW, vw: panel.vw });
  await page.screenshot({ path: 'docs/_world_visual_list.png' });

  // 分类页签：点击「地域」应只显示地域条目
  await page.evaluate(() => {
    const t = [...document.querySelectorAll('.world-tab')].find(x => x.textContent.includes('地域'));
    if (t) t.click();
  });
  await sleep(250);
  const placeTab = await page.evaluate(() => ({
    active: document.querySelector('.world-tab.active') && document.querySelector('.world-tab.active').textContent.trim(),
    count: document.querySelectorAll('.world-card').length
  }));
  check('分类页签可切换并过滤条目', placeTab.active && placeTab.active.includes('地域') && placeTab.count === 5, placeTab);

  // 详情弹层：点击第一条解锁条目
  await page.evaluate(() => {
    const t = [...document.querySelectorAll('.world-tab')].find(x => x.textContent.includes('全部'));
    if (t) t.click();
  });
  await sleep(200);
  await page.evaluate(() => {
    const c = document.querySelector('.world-card:not(.locked)');
    if (c) c.click();
  });
  await sleep(300);
  const detail = await page.evaluate(() => {
    const d = document.querySelector('.world-detail');
    if (!d) return null;
    return {
      title: d.querySelector('h3') && d.querySelector('h3').textContent,
      paras: d.querySelectorAll('.world-detail-body p').length,
      hasArt: !!d.querySelector('.world-detail-art'),
      cat: d.querySelector('.world-detail-cat') && d.querySelector('.world-detail-cat').textContent.trim()
    };
  });
  check('点击条目打开详情弹层', !!detail && !!detail.title, detail);
  check('详情含正文段落与插画区', detail && detail.paras >= 2 && detail.hasArt, detail);
  await page.screenshot({ path: 'docs/_world_visual_detail.png' });

  // 关闭详情与面板
  await page.evaluate(() => { const c = document.querySelector('.world-detail-close'); if (c) c.click(); });
  await sleep(200);
  const closed = await page.evaluate(() => !document.querySelector('.world-detail'));
  check('详情弹层可关闭', closed);

  // 移动端
  const m = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await enterGame(m, '世界志移动');
  await m.click('.menu-toggle'); await sleep(250);
  await m.evaluate(() => {
    const e = [...document.querySelectorAll('.pause-entry')].find(x => (x.textContent || '').includes('世界志'));
    if (e) e.click();
  });
  await sleep(400);
  const mob = await m.evaluate(() => {
    const p = document.querySelector('.world-panel');
    const grid = document.querySelector('.world-grid');
    return {
      open: !!p, scrollW: document.documentElement.scrollWidth, vw: window.innerWidth,
      cols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0
    };
  });
  check('移动端世界志可打开且无横向溢出', mob.open && mob.scrollW <= mob.vw, mob);
  check('移动端条目网格为 2 列', mob.cols === 2, mob);
  await m.screenshot({ path: 'docs/_world_visual_mobile.png' });

  check('零运行时错误', errors.length === 0, { errors: errors.slice(0, 3) });
  console.log('\n=== WORLD LORE VISUAL ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  await browser.close();
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
