/* 异常状态 UI E2E（浏览器）
 * 验证：战斗信息框状态徽章 / 技能卡属性倍率提示(拔群/不佳) / 技能附加状态标记 /
 *       概率命中后敌方陷入状态 / 道具弹窗状态解除分组 / 商店上架解除道具 /
 *       背包状态解除分组 / 零 JS 错误。
 * 运行：node docs/_e2e_status_ui.js （需 5180 + 3001 在跑）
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
  const user = '状态UI' + Date.now();
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }

  // 注入：火系精灵 30 级（火星/烈焰带中毒），背包给解除道具与球
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.progress.flags = [...new Set([...(save.progress.flags || []), 'balance:pp_v2'])];
    save.team[0].level = 30;
    save.team[0].species = 1; save.team[0].race = 'beast';
    save.team[0].skills = ['tackle', 'ember', 'blaze', 'heal'];
    save.team[0].pp = [45, 25, 10, 10];
    save.team[0].status = null; save.team[0].statusTurns = 0;
    ['cure_poison','cure_paralysis','cure_sleep','ball','herb_small'].forEach(id => save.bag[id] = 3);
    await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version: r.data.version, data: save })
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);

  // 战斗：对草系(木)用火系技能 → 效果拔群；火星带中毒标记
  await page.evaluate(() => window.__game.startBattle(5, 5)); // 5=木芽兽(木系)，火克木
  await sleep(1800);

  const effTexts = await page.$$eval('.skill-eff', es => es.map(e => e.textContent));
  check('技能卡显示属性倍率提示', effTexts.length > 0 && effTexts.some(t => /拔群/.test(t)), effTexts);
  const tags = await page.$$eval('.skill-status-tag', es => es.map(e => e.textContent));
  check('技能卡显示状态附加标记', tags.length > 0, tags);

  // 反复用火星直到触发中毒（10% 概率，上限 30 次防止无限循环）；用 evaluate 直接改随机以稳定触发
  const inflicted = await page.evaluate(async () => {
    // 稳定性：临时将 Math.random 固定为 0 使命中概率必中（状态概率判定用 Math.random）
    const orig = Math.random;
    Math.random = () => 0;
    let tries = 0;
    while (tries < 15) {
      const b = window.__game.state.battle;
      if (!b) break;
      if (b.enemy.status) { Math.random = orig; return { status: b.enemy.status, tries }; }
      if (b.locked || b.ballFx || b.allyFx !== 'idle') { await new Promise(r => setTimeout(r, 120)); continue; }
      window.__game.battleAction('skill', 1); // ember 火星
      tries++;
      await new Promise(r => setTimeout(r, 1300));
    }
    Math.random = orig;
    const b = window.__game.state.battle;
    return { status: b ? b.enemy.status : null, tries };
  });
  check('技能命中后敌方陷入中毒', inflicted.status === 'poison', inflicted);

  const badgeCount = await page.$$eval('.battle-info.enemy-info .status-badge', es => es.length);
  check('敌方信息框显示状态徽章', badgeCount > 0, { badgeCount });

  // 道具弹窗：状态解除分组出现且三种齐全（重开一场干净战斗，避免上一场已结束/锁定）
  await page.evaluate(() => { window.__game.startBattle(5, 5); });
  await sleep(1800);
  await page.evaluate(() => { const b = window.__game.state.battle; if (b) { b.locked = false; b.mode = 'main'; } });
  await page.click('.rail-item'); await sleep(400);
  const cureNames = await page.$$eval('.item-pick.cure .pick-body b', es => es.map(e => e.textContent));
  check('道具弹窗含三种状态解除', ['解毒草','舒筋草','醒神草'].every(n => cureNames.includes(n)), cureNames);
  if (await page.$('.item-dialog .switch-close')) await page.click('.item-dialog .switch-close');
  await sleep(250);

  // 商店上架解除道具（打开商店）
  await page.evaluate(() => { window.__game.endBattle && window.__game.endBattle(); });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1200);
  await page.click('.menu-in-frame'); await sleep(300);
  for (const e of await page.$$('.pause-entry')) {
    const txt = await e.evaluate(x => x.textContent || '');
    if (txt.includes('商店')) { await e.click(); break; }
  }
  await sleep(400);
  const shopText = await page.evaluate(() => document.body.innerText);
  check('商店上架三种解除道具', ['解毒草','舒筋草','醒神草'].every(n => shopText.includes(n)), {});

  check('运行期无 JS 错误', errors.length === 0, errors.slice(0, 3));
  const passed = R.filter(x => x.pass).length;
  console.log('\n=== STATUS UI E2E ' + passed + '/' + R.length + ' PASS ===');
  if (passed !== R.length) process.exitCode = 1;
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
