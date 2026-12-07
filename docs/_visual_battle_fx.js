/* 战斗场景升级视觉 E2E
 * 验证：伤害飘字（拔群放大红色 + 效果拔群徽章）/ 效果不佳灰字徽章 / 治疗飘字 /
 *       镜头震动状态由倍率触发 / 强命中 Canvas 特效 mult 透传 / 移动端布局 / 零 JS 错误。
 * 依赖：5180 + 3001；纯前端演出，不改存档与结算。
 * 运行：node docs/_visual_battle_fx.js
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
  const user = '战斗演出' + Date.now();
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

  // 命中率系统上线后技能可能落空，本脚本只验证伤害演出：强制命中保证可复现
  await page.evaluate(() => { if (window.__game) window.__game.testHitOverride = 'hit'; });

  // 注入可控存档：队伍首只可替换为任意物种/技能，高血量避免中途结束
  async function injectTeam(species, skills, hp = 5000) {
    await page.evaluate(async ({ species, skills, hp }) => {
      const token = localStorage.getItem('jingling_token');
      const H = { Authorization: 'Bearer ' + token };
      const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
      const save = JSON.parse(JSON.stringify(r.data.data));
      save.progress.flags = [...new Set([...(save.progress.flags || []), 'balance:pp_v2', 'story:growth:read'])];
      save.team[0].species = species; save.team[0].race = 'beast';
      save.team[0].level = 50; save.team[0].skills = skills;
      save.team[0].pp = skills.map(() => 40);
      save.team[0].hp = hp; save.team[0].maxHp = hp;
      save.team[0].status = null; save.team[0].statusTurns = 0;
      await fetch('/api/player/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
        body: JSON.stringify({ version: r.data.version, data: save })
      });
    }, { species, skills, hp });
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(700);
    // 重载后重新强制命中（本脚本只验证伤害演出，不验证命中率）
    await page.evaluate(() => { if (window.__game) window.__game.testHitOverride = 'hit'; });
  }

  // 1) 效果拔群：水系 4 潮涛兽(潮汐之息) 洪流 打 火系 2 焰鬃兽 → 2×1.3×1.25 = 3.25
  await injectTeam(4, ['surge', 'heal', 'bubble', 'tackle']);
  await page.evaluate(() => {
    window.__game.startBattle(2, 50);
    const b = window.__game.state.battle;
    b.weather = 'clear'; b.terrain = 'plain';   // 固定环境，倍率确定
    b.enemy.hp = 3000; b.enemy.maxHp = 3000;
    b.locked = false;
  });
  await sleep(300);
  // spawnSkillFx 同步执行，立刻读取本次技能倍率（避免敌方抢先出手覆盖 skillFx）
  const skillMult = await page.evaluate(() => { window.__game.useSkill(0); return window.__game.state.battle.skillFx?.mult; });
  await sleep(520);
  const superFx = await page.evaluate(() => {
    const b = window.__game.state.battle;
    return { dmg: b.damageFx, shake: b.shakeFx };
  });
  superFx.skillMult = skillMult;
  check('拔群产生伤害飘字且落在敌方', !!superFx.dmg && superFx.dmg.side === 'enemy' && superFx.dmg.kind === 'damage', superFx.dmg);
  check('飘字判定为拔群 eff=super', !!superFx.dmg && superFx.dmg.eff === 'super', superFx.dmg && superFx.dmg.eff);
  check('拔群触发强镜头震动 power=1', !!superFx.shake && superFx.shake.power === 1, superFx.shake);
  check('技能特效 mult 透传（>2）', typeof superFx.skillMult === 'number' && superFx.skillMult > 2, superFx.skillMult);
  const superDOM = await page.evaluate(() => {
    const el = document.querySelector('.dmg-float.dmg-enemy.dmg-super');
    return el ? { num: el.querySelector('.dmg-num')?.textContent, eff: el.querySelector('.dmg-eff-super')?.textContent } : null;
  });
  check('DOM 显示红色拔群飘字与徽章', !!superDOM && /^−\d+$/.test(superDOM.num || '') && /效果拔群/.test(superDOM.eff || ''), superDOM);
  await page.screenshot({ path: 'docs/_battle_fx_super.png' });

  // 2) 效果不佳：岩系 9 岩仔(磐石之躯无增伤) 洪流 打 木系 6 木角兽（水系打木系 ×0.5）
  await injectTeam(9, ['surge', 'heal', 'bubble', 'tackle']);
  await page.evaluate(() => {
    window.__game.startBattle(6, 50);
    const b = window.__game.state.battle;
    b.weather = 'clear'; b.terrain = 'plain';
    b.enemy.hp = 3000; b.enemy.maxHp = 3000;
    b.locked = false;
  });
  await sleep(300);
  await page.evaluate(() => window.__game.useSkill(0));
  await sleep(520);
  const weakFx = await page.evaluate(() => {
    const b = window.__game.state.battle;
    const el = document.querySelector('.dmg-float.dmg-enemy.dmg-weak');
    return { eff: b.damageFx && b.damageFx.eff, shake: b.shakeFx, dom: el ? { num: el.querySelector('.dmg-num')?.textContent, eff: el.querySelector('.dmg-eff-weak')?.textContent } : null };
  });
  check('不佳飘字判定 eff=weak', weakFx.eff === 'weak', weakFx.eff);
  check('不佳不触发强震动', !weakFx.shake || weakFx.shake.power < 1, weakFx.shake);
  check('DOM 显示灰色效果不佳徽章', !!weakFx.dom && /效果不佳/.test(weakFx.dom.eff || ''), weakFx.dom);

  // 3) 治疗飘字：回春回复 50% 生命
  await page.evaluate(() => {
    const b = window.__game.state.battle;
    b.ally.hp = Math.floor(b.ally.maxHp * 0.4);
    b.locked = false;
  });
  await page.evaluate(() => window.__game.useSkill(1));
  await sleep(520);
  const healFx = await page.evaluate(() => {
    const b = window.__game.state.battle;
    const el = document.querySelector('.dmg-float.dmg-ally.dmg-heal');
    return { dmg: b.damageFx, dom: el ? el.querySelector('.dmg-num')?.textContent : null };
  });
  check('治疗产生 ally 侧 heal 飘字', !!healFx.dmg && healFx.dmg.side === 'ally' && healFx.dmg.kind === 'heal', healFx.dmg);
  check('DOM 显示绿色 +N 治疗数字', !!healFx.dom && /^\+\d+$/.test(healFx.dom), healFx.dom);
  await page.screenshot({ path: 'docs/_battle_fx_heal.png' });

  // 4) 移动端 390×844：飘字在场景内、不遮挡信息框
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(300);
  await injectTeam(4, ['surge', 'heal', 'bubble', 'tackle']);
  await page.evaluate(() => {
    window.__game.startBattle(2, 50);
    const b = window.__game.state.battle;
    b.weather = 'clear'; b.terrain = 'plain'; b.enemy.hp = 3000; b.enemy.maxHp = 3000; b.locked = false;
  });
  await sleep(300);
  await page.evaluate(() => window.__game.useSkill(0));
  await sleep(450);
  const mobile = await page.evaluate(() => {
    const el = document.querySelector('.dmg-float.dmg-super');
    const scene = document.querySelector('.battle-scene');
    if (!el || !scene) return null;
    const a = el.getBoundingClientRect(), s = scene.getBoundingClientRect();
    return { inside: a.left >= s.left - 4 && a.right <= s.right + 4 && a.top >= s.top - 4 && a.bottom <= s.bottom + 4,
      numFont: getComputedStyle(el.querySelector('.dmg-num')).fontSize };
  });
  check('移动端飘字在战斗场景内', !!mobile && mobile.inside, mobile);
  check('移动端飘字字号缩小（<=32px）', !!mobile && parseFloat(mobile.numFont) <= 32, mobile && mobile.numFont);
  await page.screenshot({ path: 'docs/_battle_fx_mobile.png' });

  check('零 JS 错误', errors.length === 0, errors.slice(0, 5));

  const pass = R.filter(x => x.pass).length;
  console.log(`\nBATTLE FX VISUAL: ${pass}/${R.length} PASS`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
