/* 六维种族值雷达图视觉 + 逻辑验收：多个物种 / 性格，桌面与移动端。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
const check = (name, cond, extra) => { R.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); };

async function boot(page, user) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(350);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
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

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 1100 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await boot(page, '六维雷达' + Date.now());

  // 造 4 只不同特长的精灵，性格分别固执 / 保守 / 慎重 / 勇敢
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const getR = await fetch('/api/player/save', { headers: H }).then(r => r.json());
    const save = JSON.parse(JSON.stringify(getR.data.data));
    const base = save.team[0];
    const cases = [[1, '固执'], [10, '保守'], [27, '慎重'], [33, '勇敢']];
    save.team = cases.map(([sp, nature], i) => ({
      ...JSON.parse(JSON.stringify(base)), id: 'radar_' + i + '_' + Date.now(), species: sp, level: 50, nature,
      hp: 200, maxHp: 200
    }));
    const r = await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H }, body: JSON.stringify({ version: getR.data.version, data: save }) });
    if (!r.ok) throw new Error('save failed ' + r.status);
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1400);
  await page.click('.menu-toggle'); await sleep(250);
  await page.click('.pause-entry[data-menu="team"]'); await sleep(400);

  for (let i = 0; i < 4; i++) {
    await page.evaluate((i) => { const c = document.querySelectorAll('.mon-card .mon-card-top')[i]; if (c) c.click(); }, i);
    await sleep(300);
    const d = await page.evaluate(() => {
      const svg = document.querySelector('.stat-radar');
      const labels = [...document.querySelectorAll('.stat-radar .radar-label')].map(e => e.textContent.trim());
      const stats = [...document.querySelectorAll('.effective-stats.six > div')].map(e => e.textContent.trim());
      const sk = [...document.querySelectorAll('.mon-detail-skills .skill-chip small')].map(e => e.textContent.trim());
      return {
        hasSvg: !!svg, points: svg?.querySelector('.radar-area')?.getAttribute('points'),
        labels, stats, sk,
        up: [...document.querySelectorAll('.radar-label.radar-up')].map(e => e.textContent.trim()),
        down: [...document.querySelectorAll('.radar-label.radar-down')].map(e => e.textContent.trim()),
        nature: document.querySelector('.nature-mod')?.textContent
      };
    });
    check(`第${i + 1}只 六边形雷达已渲染`, d.hasSvg && (d.points || '').split(' ').length === 6, { points: d.points });
    check(`第${i + 1}只 六个轴标签`, d.labels.length === 6 && ['生命','物攻','魔攻','物防','魔防','速度'].every(k => d.labels.some(x => x.startsWith(k))), d.labels);
    check(`第${i + 1}只 六项有效属性`, d.stats.length === 6, d.stats);
    check(`第${i + 1}只 技能物魔分类`, d.sk.length > 0 && d.sk.every(x => /物攻|魔攻|回复/.test(x)), d.sk);
    check(`第${i + 1}只 性格双向修正可见`, d.up.length === 1 && d.down.length === 1, { up: d.up, down: d.down, nature: d.nature });
    const el = await page.$('.mon-detail');
    if (el) await el.screenshot({ path: `docs/_verify_radar_${i + 1}.png` });
    await page.evaluate(() => { const b = document.querySelector('.mon-detail .btn-back'); if (b) b.click(); });
    await sleep(250);
  }

  // 移动端窄屏
  await page.setViewportSize({ width: 390, height: 844 }); await sleep(300);
  await page.evaluate(() => { const c = document.querySelector('.mon-card .mon-card-top'); if (c) c.click(); });
  await sleep(300);
  const mob = await page.evaluate(() => {
    const svg = document.querySelector('.stat-radar');
    const r = svg?.getBoundingClientRect();
    return { w: r && Math.round(r.width), overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  });
  check('移动端雷达不溢出', !!mob.w && mob.w <= 390 && !mob.overflow, mob);
  await page.screenshot({ path: 'docs/_verify_radar_mobile.png' });
  check('零 JS 错误', errors.length === 0, errors.slice(0, 2));

  console.log('\n=== STATS RADAR VISUAL ' + R.filter(Boolean).length + '/' + R.length + ' ===');
  await browser.close();
  process.exit(R.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
