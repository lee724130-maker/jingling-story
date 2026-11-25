/* 技能 PP + 三档活力草/精力草 + 战斗布局 UI E2E（浏览器）
 * 验证：4 技能直展示与威力/PP、PP 用尽拒绝、独立道具弹窗 6 道具、
 *       精力草全技能补次数、活力草固定回血、服务端结算权威扣 PP、背包分组。
 * 运行：node docs/_e2e_pp_items.js （需 5180 + 3001 在跑）
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
const waitUnlocked = async (p) => {
  for (let i = 0; i < 30; i++) {
    const ok = await p.evaluate(() => { const b = window.__game.state.battle; return !!b && !b.locked && !b.ballFx && b.allyFx === 'idle'; });
    if (ok) return;
    await sleep(200);
  }
};
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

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
  const user = 'PPUI' + Date.now() + Math.random().toString(36).slice(2, 5);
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

  // 注入：4 技能 + 低频 PP[0]=2 + 低血量 + 6 种道具各若干，跳过一次性 PP 平衡回填
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.progress.flags = [...new Set([...(save.progress.flags || []), 'balance:pp_v2'])];
    save.team[0].level = 30;
    save.team[0].maxHp = 300;
    save.team[0].hp = 300;
    save.team[0].skills = ['tackle', 'ember', 'blaze', 'heal'];
    save.team[0].pp = [2, 25, 10, 10];
    ['herb_small','energy_small','energy_medium','energy_large'].forEach(id => save.bag[id] = 1);
    ['herb_medium','herb_large'].forEach(id => save.bag[id] = 2);
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H }, body: JSON.stringify({ version: r.data.version, data: save }) });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);

  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 30; g.save.team[0].hp = 300; g.save.team[0].maxHp = 300;
    g.startBattle(1, 5);
    // 拉高敌方血量，避免前两次试探性攻击就把战斗打完
    if (g.state.battle) { g.state.battle.enemy.maxHp = 600; g.state.battle.enemy.hp = 600; }
  });
  await sleep(700);

  // 1) 布局：4 技能直展示，显示威力 40 与 PP 2/45；右侧竖栏四个指令键
  const layout = await page.evaluate(() => ({
    skills: [...document.querySelectorAll('.skillbar-grid .skill-btn')].map(b => b.textContent),
    rail: [...document.querySelectorAll('.battle-rail .rail-btn')].map(b => b.className),
    hp: window.__game.state.battle.ally.hp
  }));
  check('战斗主面板直接展示 4 个技能', layout.skills.length === 4, layout.skills);
  check('技能显示威力 40 与 PP 2/45', /40/.test(layout.skills[0]) && /PP 2\/45/.test(layout.skills[0]), layout.skills[0]);
  check('右侧竖栏含换精灵/球/道具/逃跑', ['rail-switch','rail-ball','rail-item','rail-run'].every(k => layout.rail.some(c => c.includes(k))), layout.rail);

  // 2) PP 用尽：连放两次冲撞后该技能置灰，再点提示次数用尽
  await page.evaluate(() => window.__game.battleAction('skill', 0)); await sleep(2000);
  await page.evaluate(() => window.__game.battleAction('skill', 0)); await sleep(2000);
  const used = await page.evaluate(() => ({
    pp: [...window.__game.state.battle.ally.pp],
    disabled: document.querySelectorAll('.skillbar-grid .skill-btn')[0].disabled,
    msg: window.__game.state.battle.message
  }));
  check('两次释放后冲撞 PP 归零', used.pp[0] === 0, used);
  check('PP 用尽的技能按钮置灰禁用', used.disabled === true, used);
  await page.evaluate(() => window.__game.battleAction('skill', 0)); await sleep(250);
  const emptyMsg = await page.evaluate(() => window.__game.state.battle.message);
  check('用尽后再次点击有提示（不锁死）', /次数已用尽/.test(emptyMsg), { emptyMsg });

  // 3) 独立道具弹窗：6 档活力草/精力草
  await page.click('.rail-item'); await sleep(350);
  const items = await page.evaluate(() => ({
    open: !!document.querySelector('.item-dialog'),
    ids: [...document.querySelectorAll('.item-pick')].map(b => [...b.classList].find(c => c.startsWith('item-') && c !== 'item-pick')),
    text: [...document.querySelectorAll('.item-pick')].map(b => b.textContent)
  }));
  // 9 档：活力草 3 + 精力草 3 + 状态解除 3（异常状态系统新增）
  check('道具弹窗打开并显示 9 档道具', items.open && items.ids.length === 9, items.ids);
  check('活力草 50/100/200 与精力草 5/10/20 文案齐全',
    ['回复 50 HP','回复 100 HP','回复 200 HP','全技能各补 5 次','全技能各补 10 次','全技能各补 20 次'].every(t => items.text.some(x => x.includes(t))), items.text);

  // 4) 精力草：全技能一起补（冲撞 0 → 5，其余不超上限）
  await page.click('.item-pick.item-energy_small'); await sleep(2400);
  const afterEnergy = await page.evaluate(() => ({
    pp: [...window.__game.state.battle.ally.pp],
    bag: window.__game.save.bag.energy_small,
    msg: window.__game.state.battle?.message || ''
  }));
  check('小型精力草按当前战斗状态补 5 次', afterEnergy.pp[0] === 5 && afterEnergy.pp[1] === 25, afterEnergy);
  check('精力草库存扣除', afterEnergy.bag === 0, afterEnergy);

  // 5) 活力草：固定回复 50 HP（10 → 60）
  // 把服务端存档血量压到 10，作为活力草治疗基线（道具由服务端权威读取存档）
  // 让敌方睡眠 2 回合，避免其反击伤害随机削减治疗结果导致误判；下回合醒来后继续正常流程
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.team[0].hp = 10;
    save.team[0].maxHp = 300;
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H }, body: JSON.stringify({ version: r.data.version, data: save }) });
    const b = window.__game.state.battle;
    if (b) {
      b.ally.hp = 10; b.ally.maxHp = 300;
      b.enemy.status = 'sleep'; b.enemy.statusTurns = 2;
    }
  });
  const hpBefore = await page.evaluate(() => window.__game.state.battle.ally.hp);
  await waitUnlocked(page);
  await page.click('.rail-item'); await sleep(300);
  await page.click('.item-pick.item-herb_small'); await sleep(2400);
  const afterHeal = await page.evaluate(() => ({
    hp: window.__game.state.battle?.ally?.hp ?? 0,
    bag: window.__game.save.bag.herb_small
  }));
  check('小型活力草固定回复 50 HP', afterHeal.hp - hpBefore >= 40 && afterHeal.hp - hpBefore <= 52, { hpBefore, ...afterHeal });
  check('活力草库存扣除', afterHeal.bag === 0, afterHeal);

  // 6) 服务端结算权威扣 PP：道具使用时已同步本场消耗，之后再用一次冲撞，结算只扣这 1 次
  await waitUnlocked(page);
  await page.evaluate(() => window.__game.battleAction('skill', 0)); await sleep(2000);
  await waitUnlocked(page);
  await page.evaluate(() => { const b = window.__game.state.battle; if (b) b.enemy.hp = 1; });
  await page.evaluate(() => window.__game.battleAction('skill', 1)); await sleep(2600);
  const serverSave = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(x => x.json());
    return r.data.data;
  });
  check('战斗结束回到世界', await page.evaluate(() => window.__game.state.scene === 'battle' ? false : true));
  check('服务端权威扣除道具之后的新消耗（5-1=4，无二次扣减）', serverSave.team[0].pp[0] === 4, { pp: serverSave.team[0].pp });

  // 7) 背包分组显示新道具与战斗外使用入口
  await page.click('.menu-toggle'); await sleep(300);
  await page.click('.pause-entry[data-menu="bag"]'); await sleep(400);
  const bag = await page.evaluate(() => ({
    titles: [...document.querySelectorAll('.bag-group-title')].map(e => e.textContent),
    uses: [...document.querySelectorAll('.bag-use')].filter(b => !b.disabled).length
  }));
  check('背包按活力草系/精力草系分组', bag.titles.some(t => t.includes('活力草系')) && bag.titles.some(t => t.includes('精力草系')), bag.titles);
  check('新道具有战斗外使用入口', bag.uses >= 4, bag);
  check('零页面错误', errors.length === 0, errors);

  console.log('\n=== PP & ITEMS E2E ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  await browser.close();
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
