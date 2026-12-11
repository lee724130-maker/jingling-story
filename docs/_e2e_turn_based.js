/* 阶段 14 · 完整回合制对战专项 E2E
 * 覆盖：速度出手顺序、技能先制度、连点防护、双方技能释放完才进下一回合、敌方 PP 扣减、回合锁定。
 * 运行：node docs/_e2e_turn_based.js
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
};

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(250);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sleep(400);
  await page.fill('.login-input', '回合制' + Date.now());
  await page.evaluate(() => document.querySelector('.bigbtn.primary')?.click());
  await sleep(320);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await page.evaluate(() => {
    const bs = document.querySelectorAll('.bigbtn.primary');
    bs[bs.length - 1].click();
  });
  await sleep(1000);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(120); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => document.querySelector('.starter-card')?.click());
    await sleep(180);
    await page.evaluate(() => document.querySelector('.starter-confirm')?.click());
  }
  await sleep(650);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);

  /** 开一场可控战斗：等上一场回合定时器全部走完，避免旧回调落到新战斗上。 */
  const setup = async (allySpecies, enemySpecies, allySkill, enemySkill) => {
    await sleep(2400);
    await page.evaluate(args => {
    const g = window.__game;
    g.state.battle = null;
    g.state.scene = 'world';
    g.settled = false;
    g.save.team[0].level = 50;
    g.startBattle(args.enemySpecies, 50);
    const b = g.state.battle;
    b.ally.species = args.allySpecies; b.ally.level = 50; b.ally.nature = '野生'; b.ally.iv = [8, 8, 8, 8];
    b.ally.skills = [args.allySkill]; b.ally.pp = [99]; b.ally.maxHp = 2000; b.ally.hp = 2000;
    b.enemy.species = args.enemySpecies; b.enemy.level = 50; b.enemy.nature = '野生'; b.enemy.iv = [8, 8, 8, 8];
    b.enemy.skills = [args.enemySkill]; b.enemy.pp = [99]; b.enemy.maxHp = 2000; b.enemy.hp = 2000;
    b.phase = 'select'; b.locked = false; b.round = 1; b.order = [];
      return true;
    }, { allySpecies, enemySpecies, allySkill, enemySkill });
  };

  // 1. 有效速度决定出手顺序：风翔兽(spd100) 对 岩仔(spd35)
  await setup(12, 9, 'tackle', 'tackle');
  await sleep(120);
  const fast = await page.evaluate(() => {
    const g = window.__game;
    g.useSkill(0);
    const b = g.state.battle;
    return { order: [...b.order], round: b.round, locked: b.locked, phase: b.phase };
  });
  check('高速精灵先出手', fast.order[0] === 'ally' && fast.order[1] === 'enemy', fast);
  check('回合开始即锁定并离开 select', fast.locked === true && fast.phase === 'resolve', fast);

  // 2. 低速方后手
  await setup(9, 12, 'tackle', 'tackle');
  await sleep(120);
  const slow = await page.evaluate(() => { const g = window.__game; g.useSkill(0); return [...g.state.battle.order]; });
  check('低速精灵后出手', slow[0] === 'enemy' && slow[1] === 'ally', slow);

  // 3. 技能先制度优先于速度：低速方用电光(priority 1)，高速方用冲撞(priority 0)
  await setup(9, 12, 'spark', 'tackle');
  await sleep(120);
  const prio = await page.evaluate(() => { const g = window.__game; g.useSkill(0); return [...g.state.battle.order]; });
  check('技能先制度优先于速度', prio[0] === 'ally' && prio[1] === 'enemy', prio);

  // 4. 连点防护：50ms 内点两次，只能扣 1 PP
  await setup(12, 9, 'tackle', 'tackle');
  await sleep(120);
  const before = await page.evaluate(() => ({
    pp: window.__game.state.battle.ally.pp[0],
    enemyHp: window.__game.state.battle.enemy.hp
  }));
  await page.evaluate(() => {
    const btn = document.querySelectorAll('.skill-btn')[0];
    btn.click();
    setTimeout(() => btn.click(), 50);
  });
  await sleep(90);
  const during = await page.evaluate(() => ({
    pp: window.__game.state.battle.ally.pp[0],
    disabled: document.querySelectorAll('.skill-btn')[0].disabled,
    phase: window.__game.state.battle.phase
  }));
  check('连点只扣一次 PP', before.pp - during.pp === 1, { before, during });
  check('演出期间技能按钮禁用', during.disabled === true && during.phase !== 'select', during);

  // 5. 本回合双方技能都释放完，才解锁进入下一回合
  await sleep(2300);
  const after = await page.evaluate(() => {
    const b = window.__game.state.battle;
    return { round: b.round, phase: b.phase, locked: b.locked, enemyHp: b.enemy.hp, allyHp: b.ally.hp, enemyPp: [...b.enemy.pp] };
  });
  check('双方技能均在本回合释放', after.enemyHp < 2000 && after.allyHp < 2000, after);
  check('全部释放后才进入下一回合并可操作', after.round === 2 && after.phase === 'select' && after.locked === false, after);
  check('敌方 PP 与玩家统一扣减', after.enemyPp[0] === 98, after.enemyPp);

  // 6. 战斗中不允许在 resolve/fx 阶段插入换人/球/道具指令
  await page.evaluate(() => window.__game.useSkill(0));
  await sleep(80);
  const busy = await page.evaluate(() => ({
    phase: window.__game.state.battle.phase,
    rail: [...document.querySelectorAll('.battle-rail .rail-btn')].map(b => b.disabled)
  }));
  check('回合演出期间全部指令锁定', busy.rail.every(x => x === true), busy);

  check('无运行时 JS 错误', errors.length === 0, errors);
  console.log('\n=== TURN BASED E2E ' + pass + '/' + (pass + fail) + ' PASS ===');
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
