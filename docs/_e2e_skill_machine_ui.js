/* 养成深化 UI E2E（浏览器）
 * 验证：精灵详情显示有效属性(HP/攻/防/速)+性格修正 / 技能机学习交互(选机→选槽) /
 *       学习后技能替换+库存扣除+详情刷新 / 背包技能机分组 / 商店上架技能机 / 零错误。
 * 运行：node docs/_e2e_skill_machine_ui.js （需 5180 + 3001 在跑）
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
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = '养成UI' + Date.now() + Math.random().toString(36).slice(2, 5);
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

  // 注入：给队伍出战精灵固定性格「勇敢」(攻+速-)、IV 全 15、背包放 tm_bolt ×2
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const getR = await fetch('/api/player/save', { headers: H }).then(r => r.json());
    const save = JSON.parse(JSON.stringify(getR.data.data));
    save.team[0].nature = '勇敢';
    save.team[0].iv = [15, 15, 15, 15];
    save.team[0].skills = ['tackle', 'ember'];
    save.bag.tm_bolt = 2;
    save.bag.tm_heal = 1;
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H }, body: JSON.stringify({ version: getR.data.version, data: save }) });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);

  // 打开队伍 → 点第一只精灵详情
  await page.click('.menu-toggle'); await sleep(300);
  await page.click('.pause-entry[data-menu="team"]'); await sleep(500);
  await page.evaluate(() => { const c = document.querySelector('.mon-card .mon-card-top'); if (c) c.click(); });
  await sleep(400);

  const detail = await page.evaluate(() => ({
    open: !!document.querySelector('.mon-detail'),
    effStats: [...document.querySelectorAll('.effective-stats>div')].map(d => d.querySelector('b')?.textContent),
    natureMod: document.querySelector('.nature-mod')?.textContent || '',
    hasTmToggle: !!document.querySelector('.tm-toggle')
  }));
  check('详情面板打开且显示 4 项有效属性', detail.open && detail.effStats.length === 4, detail);
  // 勇敢：攻+10% 速-10%，IV15 → atk=(base52+lvl?+15)*1.1。至少验证数值非默认且性格修正显示
  check('性格修正文案显示（攻击↑ 速度↓）', detail.natureMod.includes('攻击↑') && detail.natureMod.includes('速度↓'), detail);
  check('有效属性已计算（非 0）', detail.effStats.every(v => Number(v) > 0), detail);
  check('技能机学习按钮存在', detail.hasTmToggle, detail);

  // 展开技能机 → 选雷击 → 选槽 0
  await page.click('.tm-toggle'); await sleep(250);
  const tmList = await page.evaluate(() => [...document.querySelectorAll('.tm-item')].map(x => x.textContent));
  check('背包技能机列出（雷击×2/回春×1）', tmList.some(t => t.includes('雷击')) && tmList.some(t => t.includes('回春')), tmList);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.tm-item')].find(x => x.textContent.includes('雷击')); if (b) b.click(); });
  await sleep(250);
  const slots = await page.evaluate(() => document.querySelectorAll('.tm-slot').length);
  check('显示技能槽选择（2 槽）', slots === 2, { slots });
  const before = await page.evaluate(() => ({ tm: window.__game.save.bag.tm_bolt, skills: [...window.__game.save.team[0].skills] }));
  await page.evaluate(() => { const b = document.querySelector('.tm-slot'); if (b) b.click(); });
  await sleep(700);
  const after = await page.evaluate(() => ({
    tm: window.__game.save.bag.tm_bolt,
    skills: [...window.__game.save.team[0].skills],
    detailSkills: [...document.querySelectorAll('.skill-chip')].map(x => x.textContent)
  }));
  check('学习后槽0替换为 bolt', after.skills[0] === 'bolt' && after.skills[1] === 'ember', { before, after: after.skills });
  check('技能机库存 -1', after.tm === before.tm - 1, { before: before.tm, after: after.tm });
  check('详情面板技能实时刷新', after.detailSkills.some(s => s.includes('雷击')), after.detailSkills);

  // 背包分组：技能机组存在
  await page.evaluate(() => { const b = document.querySelector('.btn-back'); if (b) b.click(); });
  await sleep(200);
  await page.evaluate(() => { const b = document.querySelector('.iconbtn'); if (b) b.click(); });
  await sleep(200);
  await page.click('.menu-toggle'); await sleep(250);
  await page.click('.pause-entry[data-menu="bag"]'); await sleep(400);
  const bagHasTm = await page.evaluate(() => [...document.querySelectorAll('.bag-group-title')].some(x => x.textContent.includes('技能机')));
  check('背包显示技能机分组', bagHasTm);

  // 商店上架技能机
  await page.evaluate(() => { const b = document.querySelector('.iconbtn'); if (b) b.click(); });
  await sleep(200);
  await page.click('.menu-toggle'); await sleep(250);
  await page.click('.pause-entry[data-menu="shop"]'); await sleep(400);
  const shopTms = await page.evaluate(() => [...document.querySelectorAll('.shop-name')].filter(x => x.textContent.includes('技能机')).length);
  check('商店上架技能机（10 种）', shopTms === 10, { shopTms });

  check('零页面错误', errors.length === 0, errors.slice(0, 3));

  await browser.close();
  const pass = R.filter(x => x.pass).length;
  console.log('\n=== SKILL MACHINE UI E2E ' + pass + '/' + R.length + ' PASS ===');
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
