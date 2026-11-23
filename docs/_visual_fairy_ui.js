/* 妖精族全套 UI 视觉验收 E2E
 * 验证：① 战斗选球菜单 6 球 + 对症概率显示 ② 妖精图鉴分区与 3x3 裁切
 *       ③ 副本选择含妖精秘境卡片 ④ 零页面错误
 * 运行：node docs/_visual_fairy_ui.js （需 5180 前端 + 3001 后端）
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? '| ' + JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '妖精UI验收' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1000);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  const starter = await page.$('.starter-box');
  if (starter) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(600);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(100); }
  await sleep(300);

  // —— ① 战斗选球菜单（妖精种靶子）——
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 10;
    ['ball','ball_good','ball_best','fairy_ball','fairy_ball_good','fairy_ball_best'].forEach(id => g.save.bag[id] = 5);
    g.startBattle(19, 5);
  });
  await sleep(600);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.actbtn')].find(x => (x.textContent||'').includes('精灵球')); if (b) b.click(); });
  await sleep(300);
  const ballOpts = await page.$$eval('.ball-opt', els => els.map(e => e.textContent));
  check('选球菜单显示 6 种球', ballOpts.length === 6, { count: ballOpts.length, ballOpts });
  const matchedCount = await page.$$eval('.ball-opt.matched', els => els.length);
  check('对妖精种：3 种妖精球标记为对症', matchedCount === 3, { matchedCount });
  check('球按钮显示捕获概率', ballOpts.some(t => /\d+%/.test(t)));
  const bestFairy = ballOpts.find(t => t.includes('顶级妖精球'));
  check('顶级妖精球对症显示 100%', bestFairy && /100%/.test(bestFairy), { bestFairy });
  await page.screenshot({ path: 'docs/_verify_ball_menu.png' });
  // 退出战斗回主面板：直接 reload 靠服务端权威存档恢复
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1200);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(90); }

  // —— ② 妖精图鉴分区 + 3x3 裁切 ——
  // 通过 API 把 19-27 写入 seen，reload 让 UI 读取权威存档
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    [19,20,21,22,23,24,25,26,27].forEach(id => { if (!save.pokedex.seen.includes(id)) save.pokedex.seen.push(id); });
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type':'application/json', ...H }, body: JSON.stringify({ version: r.data.version, data: save }) });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1200);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(90); }
  // Esc 打开暂停菜单 → 点「图鉴」入口
  await page.keyboard.press('Escape'); await sleep(300);
  const dexEntry = await page.$('.pause-entry[data-menu="dex"]');
  check('暂停菜单含图鉴入口', !!dexEntry);
  if (dexEntry) await dexEntry.click();
  await sleep(400);
  const dexWrap = await page.$('.dex-wrap');
  check('图鉴分区容器渲染', !!dexWrap);
  const dexSections = await page.$$eval('.dex-section-title', els => els.map(e => e.textContent));
  check('图鉴分灵兽/妖精两区', dexSections.length === 2 && dexSections.some(t => t.includes('妖精族')) && dexSections.some(t => t.includes('灵兽族')), { dexSections });
  const dexCards = await page.$$eval('.dex-card', els => els.length);
  check('图鉴渲染 27 张卡（18 灵兽 + 9 妖精）', dexCards === 27, { dexCards });
  const fairyBg = await page.evaluate(() => {
    const arts = [...document.querySelectorAll('.dex-card .spirit-art')];
    const fairy = arts.find(a => (a.getAttribute('style')||'').includes('spirits_fairy'));
    return fairy ? { size: fairy.style.backgroundSize, pos: fairy.style.backgroundPosition } : null;
  });
  check('妖精头像使用 3x3 图集与正确 background-size', fairyBg && fairyBg.size.includes('300% 300%'), { fairyBg });
  await page.screenshot({ path: 'docs/_verify_dex_fairy.png' });
  await page.keyboard.press('Escape'); await sleep(300);

  // —— ③ 副本选择含妖精秘境 ——
  await page.evaluate(() => { const s = [...document.querySelectorAll('.scene-spot.primary')]; if (s[0]) s[0].click(); });
  await sleep(500);
  const dungeonNames = await page.$$eval('.ds-card h3', els => els.map(e => e.textContent));
  check('副本选择含妖精秘境卡片', dungeonNames.some(n => n.includes('妖精秘境')), { dungeonNames });
  check('副本卡片数 6 个', dungeonNames.length === 6, { count: dungeonNames.length });
  await page.screenshot({ path: 'docs/_verify_fairy_dungeon.png' });

  check('零页面错误', errors.length === 0, errors.slice(0, 4));
  const passed = R.filter(x => x.pass).length;
  console.log('\n=== VISUAL FAIRY UI E2E ' + passed + '/' + R.length + ' PASS ===');
  await browser.close();
  process.exit(passed === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
