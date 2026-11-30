/* 道馆 BOSS 战视觉验收（浏览器 UI）
 * 验证：BOSS 登场横幅 / 首领徽章 / 高血量 / 半血切换狂暴形态 /
 *       二阶段技能池 / 道馆图集与场景图加载 200 / 零 JS 错误。
 * 覆盖两场：thunder_dojo（雷暴）/ flame_dojo（烈日，方向A）。
 * 运行：node docs/_visual_boss.js （需 5180 + 3001 在跑）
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
  const user = 'BOSS视觉' + Date.now();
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

  // 素材加载检查：道馆图集与场景图
  const assets = await page.evaluate(async () => {
    const r = await Promise.all(['/art/spirits_dojo.png', '/art/scene_dojo.png'].map(p => fetch(p).then(x => x.status)));
    return r;
  });
  check('道馆图集与场景图 HTTP 200', assets.every(s => s === 200), assets);

  // 注入：50 级满技能队伍，确保能扛住 BOSS 打到半血
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.progress.flags = [...new Set([...(save.progress.flags || []), 'balance:pp_v2', 'story:growth:read'])];
    save.team[0].level = 50;
    save.team[0].species = 16; save.team[0].race = 'beast'; // 冰川兽水系高血
    save.team[0].skills = ['surge', 'torrent', 'bubble', 'heal'];
    save.team[0].pp = [10, 5, 25, 10];
    save.team[0].hp = 400; save.team[0].maxHp = 400;
    save.team[0].status = null; save.team[0].statusTurns = 0;
    await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version: r.data.version, data: save })
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);

  // 触发 BOSS 战
  await page.evaluate(() => window.__game.startBattle(30, 42, 'thunder_dojo'));
  await sleep(600);
  const intro = await page.$('.boss-intro');
  check('BOSS 登场横幅显示', !!intro, !!intro);
  if (intro) await page.screenshot({ path: 'docs/_boss_intro.png' });

  await sleep(1600);
  const bossBox = await page.$('.battle-info.is-boss');
  check('敌方信息框显示 BOSS 态', !!bossBox);
  const phaseTag = await page.$eval('.battle-info.is-boss .boss-phase-tag', e => e.textContent).catch(() => '');
  check('一阶段显示「首领」徽章', /首领/.test(phaseTag), phaseTag);
  const enemyHp = await page.$eval('.enemy-info .hptext', e => e.textContent).catch(() => '');
  check('BOSS 高血量（>500）', parseInt(enemyHp) > 500, enemyHp);
  await page.screenshot({ path: 'docs/_boss_phase1.png' });

  // 打到半血：把敌人血量设到阈值正上方，再用高威力技能跨过 50%（确保触发一次切换）
  await page.evaluate(() => {
    const b = window.__game.state.battle;
    b.enemy.hp = Math.ceil(b.enemy.maxHp * 0.5) + 5;
    b.locked = false;
  });
  await page.evaluate(() => window.__game.useSkill(0)); // surge 高威力，确保一击过线
  await sleep(1600);
  const bossBox2 = await page.$('.battle-info.is-boss.boss-rage');
  check('半血进入狂暴形态（boss-rage）', !!bossBox2);
  const phaseTag2 = await page.$eval('.battle-info.is-boss .boss-phase-tag', e => e.textContent).catch(() => '');
  check('二阶段显示「狂暴」徽章', /狂暴/.test(phaseTag2), phaseTag2);
  const phase = await page.evaluate(() => window.__game.state.battle.boss && window.__game.state.battle.boss.phase);
  check('引擎阶段字段为 2', phase === 2, { phase });
  const skills2 = await page.evaluate(() => window.__game.state.battle.enemy.skills);
  check('二阶段技能池切换为雷暴', skills2.includes('thunderstorm'), skills2);
  await page.screenshot({ path: 'docs/_boss_phase2.png' });

  // ============ 熔火道馆 BOSS（flame_dojo）============
  // 熔火图集与场景图加载检查
  const flameAssets = await page.evaluate(async () => {
    const r = await Promise.all(['/art/spirits_flame.png', '/art/scene_flame.png'].map(p => fetch(p).then(x => x.status)));
    return r;
  });
  check('熔火图集与场景图 HTTP 200', flameAssets.every(s => s === 200), flameAssets);

  // 触发熔火 BOSS 战（species 33 / Lv50 / flame_dojo / 熔岩场地）
  await page.evaluate(() => window.__game.startBattle(33, 50, 'flame_dojo', 'flame'));
  await sleep(600);
  const flameIntro = await page.$('.boss-intro');
  check('熔火 BOSS 登场横幅显示', !!flameIntro);
  const introText = flameIntro ? await flameIntro.textContent() : '';
  check('熔火登场横幅含焚天炎帝', /焚天炎帝/.test(introText), introText);
  await page.screenshot({ path: 'docs/_flame_boss_intro.png' });

  await sleep(1600);
  const flameBox = await page.$('.battle-info.is-boss');
  check('熔火敌方信息框显示 BOSS 态', !!flameBox);
  const flamePhaseTag = await page.$eval('.battle-info.is-boss .boss-phase-tag', e => e.textContent).catch(() => '');
  check('熔火一阶段显示「首领」徽章', /首领/.test(flamePhaseTag), flamePhaseTag);
  const flameHp = await page.$eval('.enemy-info .hptext', e => e.textContent).catch(() => '');
  check('熔火 BOSS 高血量（>600）', parseInt(flameHp) > 600, flameHp);
  const flameName = await page.$eval('.enemy-info .bname', e => e.textContent).catch(() => '');
  check('熔火 BOSS 名称显示焚天炎帝', /焚天炎帝/.test(flameName), flameName);
  // 场地条：熔岩场地
  const terrainChip = await page.$eval('.terrain-chip', e => e.getAttribute('title') || e.textContent).catch(() => '');
  check('熔火 BOSS 使用熔岩场地', /熔岩|焰/.test(terrainChip), terrainChip);
  await page.screenshot({ path: 'docs/_flame_boss_phase1.png' });

  // 打到半血触发焚天形态
  await page.evaluate(() => {
    const b = window.__game.state.battle;
    b.enemy.hp = Math.ceil(b.enemy.maxHp * 0.5) + 5;
    b.locked = false;
  });
  await page.evaluate(() => window.__game.useSkill(0));
  await sleep(1600);
  const flameRage = await page.$('.battle-info.is-boss.boss-rage');
  check('熔火半血进入焚天形态（boss-rage）', !!flameRage);
  const flamePhaseTag2 = await page.$eval('.battle-info.is-boss .boss-phase-tag', e => e.textContent).catch(() => '');
  check('熔火二阶段显示「狂暴」徽章', /狂暴/.test(flamePhaseTag2), flamePhaseTag2);
  const flamePhase = await page.evaluate(() => window.__game.state.battle.boss && window.__game.state.battle.boss.phase);
  check('熔火引擎阶段字段为 2', flamePhase === 2, { phase: flamePhase });
  const flameSkills2 = await page.evaluate(() => window.__game.state.battle.enemy.skills);
  check('熔火二阶段技能池切换为烈日', flameSkills2.includes('solarflare'), flameSkills2);
  await page.screenshot({ path: 'docs/_flame_boss_phase2.png' });

  check('零 JS 错误', errors.length === 0, errors.slice(0, 5));

  const pass = R.filter(x => x.pass).length;
  console.log(`\nBOSS VISUAL: ${pass}/${R.length} PASS`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
