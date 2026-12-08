/* E2E：战斗体验打磨（包1）
 * 验证：技能卡显示实际命中率 / 连续落空后保底提示与「必中」标记 /
 *       1x→2x 演出速度切换 / 跳过本回合后速度自动恢复 / 零 JS 错误
 * 依赖：5180 + 3001。运行：node docs/_e2e_battle_ux.js
 */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'networkidle' });
  await sleep(500);
  await page.fill('.login-input', '战斗体验' + Date.now());
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(300);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.bigbtn.primary')]; if (b.length) b[b.length - 1].click(); });
  await sleep(1200);
  for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => document.querySelector('.starter-card')?.click());
    await sleep(180);
    await page.evaluate(() => document.querySelector('.starter-confirm')?.click());
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { if (!(await page.$('.dialog-box'))) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(800);

  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 30; g.save.team[0].hp = g.save.team[0].maxHp;
    g.startBattle(3, 5);
    g.state.battle.enemy.maxHp = 9999; g.state.battle.enemy.hp = 9999;
  });
  await sleep(800);

  // ---- 1) 技能卡命中率 ----
  const accTexts = await page.$$eval('.skill-acc', els => els.map(e => e.textContent || ''));
  const skillCount = await page.$$eval('.skillbar-grid .skill-btn', els => els.length);
  check('技能卡均显示命中率', accTexts.length === skillCount && skillCount > 0 && accTexts.every(t => /必中|^\s*\d+%\s*$/.test(t)), { accTexts, skillCount });
  const title = await page.$eval('.skill-btn', e => e.getAttribute('title') || '');
  check('技能提示含命中率说明', /命中 \d+%/.test(title), title);

  // ---- 2) 速度切换 ----
  const speedBtn = await page.$('.fx-speed-btn');
  check('演出速度按钮存在', !!speedBtn);
  await page.evaluate(() => document.querySelector('.fx-speed-btn')?.click());
  await sleep(120);
  const sp2 = await page.evaluate(() => ({ label: document.querySelector('.fx-speed-btn')?.textContent, speed: window.__game.state.battle?.fxSpeed }));
  check('切换到 2x 演出', sp2.label === '2×' && sp2.speed === 2, sp2);
  await page.evaluate(() => document.querySelector('.fx-speed-btn')?.click());
  await sleep(120);
  const sp1 = await page.evaluate(() => ({ label: document.querySelector('.fx-speed-btn')?.textContent, speed: window.__game.state.battle?.fxSpeed }));
  check('切回 1x 演出', sp1.label === '1×' && sp1.speed === 1, sp1);

  // ---- 3) 连续两次落空 → 保底提示 ----
  async function forceMissTurn() {
    await page.evaluate(() => {
      window.__game.testHitOverride = 'miss';
      const btn = document.querySelector('.skillbar-grid .skill-btn');
      if (btn) btn.click();
    });
    let sawMiss = false;
    for (let i = 0; i < 120; i++) {
      sawMiss = await page.evaluate(() => window.__game.state.battle?.missFx?.side === 'enemy');
      if (sawMiss) break;
      await sleep(25);
    }
    if (!sawMiss) return false;
    // 等敌方回合也走完（双方都被强制 miss），再回到可操作态
    await sleep(1500);
    return true;
  }
  check('第一次强制落空演出触发', await forceMissTurn() === true);
  let streak1 = await page.evaluate(() => window.__game.state.battle?.allyMissStreak);
  check('第一次落空计数为 1', streak1 === 1, { streak1 });
  await forceMissTurn();
  const state2 = await page.evaluate(() => ({
    streak: window.__game.state.battle?.allyMissStreak,
    pity: !!document.querySelector('.pity-hint'),
    pityText: document.querySelector('.pity-hint')?.textContent,
    accs: [...document.querySelectorAll('.skill-acc')].map(e => e.textContent),
  }));
  check('第二次落空后计数为 2', state2.streak === 2, { streak: state2.streak });
  check('保底提示可见', state2.pity && /下一击必中/.test(state2.pityText || ''), state2.pityText);
  check('技能卡显示「必中」', state2.accs.every(t => t === '必中'), state2.accs);

  // ---- 4) 命中后保底重置 ----
  await page.evaluate(() => {
    window.__game.testHitOverride = 'hit';
    const btn = document.querySelector('.skillbar-grid .skill-btn');
    if (btn) btn.click();
  });
  await sleep(900);
  const afterHit = await page.evaluate(() => ({
    streak: window.__game.state.battle?.allyMissStreak,
    accs: [...document.querySelectorAll('.skill-acc')].map(e => e.textContent),
  }));
  check('命中后落空计数清零', afterHit.streak === 0, afterHit);
  check('技能卡恢复命中率显示', afterHit.accs.some(t => /^\s*\d+%\s*$/.test(t)), afterHit.accs);

  // ---- 5) 跳过本回合演出 ----
  await page.evaluate(() => { window.__game.toggleFxSpeed(); });
  await sleep(120);
  await page.evaluate(() => {
    const btn = document.querySelector('.skillbar-grid .skill-btn');
    if (btn) btn.click();
    document.querySelector('.fx-skip-btn')?.click();
  });
  await sleep(120);
  const skipped = await page.evaluate(() => window.__game.state.battle?.fxSpeed);
  check('点击跳过后进入极速演出', skipped === 8, { skipped });
  let restored = false;
  for (let i = 0; i < 160; i++) {
    restored = await page.evaluate(() => {
      const b = window.__game.state.battle;
      return !!b && b.mode === 'main' && !b.locked && b.fxSpeed === 2;
    });
    if (restored) break;
    await sleep(25);
  }
  check('回合结束后恢复 2x 设定', restored === true);
  check('零 JS 错误', errors.length === 0, errors);

  await page.screenshot({ path: path.resolve(__dirname, '_battle_ux.png') });
  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== BATTLE UX E2E ${pass}/${R.length} ===`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
