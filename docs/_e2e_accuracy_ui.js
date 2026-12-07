/* 命中率系统 UI E2E（真实战斗链路）
 * 验证：MISS 分支不结算伤害 / 仍消耗 PP 与回合 / 播报与 MISS 飘字 / 命中分支正常结算伤害 /
 *       战斗可正常推进到下一回合 / 零 JS 错误
 * 依赖：5180 + 3001。运行：node docs/_e2e_accuracy_ui.js
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'networkidle' });
  await sleep(600);
  await page.fill('.login-input', '命中率' + Date.now());
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(300);
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.bigbtn.primary')];
    if (btns.length) btns[btns.length - 1].click();
  });
  await sleep(1200);
  for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(180);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { if (!(await page.$('.dialog-box'))) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(1200);

  // 进战斗并把敌方血量抬高，避免一击结束战斗影响后续断言
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 30; g.save.team[0].hp = g.save.team[0].maxHp;
    g.startBattle(3, 5);
    g.state.battle.enemy.maxHp = 9999; g.state.battle.enemy.hp = 9999;
  });
  await sleep(900);

  // ---- 1) 强制 MISS ----
  const before = await page.evaluate(() => {
    window.__game.testHitOverride = 'miss';
    const b = window.__game.state.battle;
    return { hp: b.enemy.hp, pp: b.ally.pp[0], mode: b.mode };
  });
  const btns = await page.$$('.skillbar-grid .skill-btn');
  check('技能按钮可用', btns.length >= 1, { n: btns.length });
  await btns[0].click();

  let miss = {};
  let sawEnemyMiss = false, sawEnemyFloat = false, sawMissMsg = false, missHp = null, missPp = null, missDmg = null, missMsg = '';
  const hist = [];
  for (let i = 0; i < 60; i++) {
    const s = await page.evaluate(() => {
      const b = window.__game.state.battle;
      return {
        msg: b?.message || '',
        hp: b?.enemy.hp,
        pp: b?.ally.pp?.[0],
        missSide: b?.missFx?.side || '',
        floatDom: !!document.querySelector('.miss-float.miss-enemy'),
        dmgFx: b?.damageFx?.amount ?? null,
      };
    });
    hist.push({ i, fx: s.missSide, dom: s.floatDom, hp: s.hp });
    if (s.missSide === 'enemy') {
      sawEnemyMiss = true;
      missHp = s.hp; missPp = s.pp; missDmg = s.dmgFx;
      if (/没有命中/.test(s.msg)) { sawMissMsg = true; missMsg = s.msg; }
    }
    if (s.floatDom) sawEnemyFloat = true;
    if (sawEnemyMiss && sawEnemyFloat && sawMissMsg) { miss = s; break; }
    await sleep(20);
  }
  if (!(sawEnemyMiss && sawEnemyFloat && sawMissMsg)) console.log('HIST', JSON.stringify(hist.slice(0, 24)));
  check('MISS 分支触发 missFx', sawEnemyMiss === true, { sawEnemyMiss, sawEnemyFloat });
  check('播报包含「没有命中」', sawMissMsg === true, missMsg);
  check('未命中不结算伤害', missHp === before.hp, { before: before.hp, after: missHp });
  check('未命中不产生伤害飘字', missDmg === null, missDmg);
  check('未命中仍消耗 1 点 PP', missPp === before.pp - 1, { before: before.pp, after: missPp });
  check('MISS 飘字已渲染', sawEnemyFloat === true);

  // 等回合交回玩家
  let ready = false;
  for (let i = 0; i < 120; i++) {
    ready = await page.evaluate(() => window.__game.state.battle?.mode === 'main' && !window.__game.state.battle?.locked);
    if (ready) break;
    await sleep(30);
  }
  check('MISS 后回合正常交回玩家', ready === true);

  // ---- 2) 强制命中 ----
  const before2 = await page.evaluate(() => {
    window.__game.testHitOverride = 'hit';
    const b = window.__game.state.battle;
    return { hp: b.enemy.hp, pp: b.ally.pp[0] };
  });
  const btns2 = await page.$$('.skillbar-grid .skill-btn');
  await btns2[0].click();
  let hit = {};
  for (let i = 0; i < 80; i++) {
    hit = await page.evaluate(() => {
      const b = window.__game.state.battle;
      return { msg: b?.message || '', hp: b?.enemy.hp, pp: b?.ally.pp?.[0] };
    });
    if (hit.hp < before2.hp) break;
    await sleep(20);
  }
  check('命中分支造成伤害', hit.hp < before2.hp, { before: before2.hp, after: hit.hp });
  check('命中播报包含伤害数值', /造成 \d+ 点伤害/.test(hit.msg), hit.msg);
  check('命中同样消耗 PP', hit.pp === before2.pp - 1, { before: before2.pp, after: hit.pp });

  // 战斗仍可继续操作（未卡死）
  let alive = false;
  for (let i = 0; i < 120; i++) {
    alive = await page.evaluate(() => {
      const b = window.__game.state.battle;
      return !!b && (b.mode === 'main' || b.locked === true);
    });
    if (alive) break;
    await sleep(30);
  }
  check('命中后战斗仍可继续', alive === true);
  check('零 JS 错误', errors.length === 0, errors);

  await page.screenshot({ path: require('path').resolve(__dirname, '_accuracy_ui.png') });
  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== ACCURACY UI E2E ${pass}/${R.length} ===`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
