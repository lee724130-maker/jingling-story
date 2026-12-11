/* E2E：战斗 AI 精灵贴图 + 技能属性特效验证 */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
const OUT = path.resolve(__dirname, '../.chrome-e2e');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'networkidle' });
  await sleep(600);
  await page.fill('.login-input', '战斗特效' + Date.now());
  await page.click('.bigbtn.primary');
  await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  // 新流程：推进引导对话 → 选初始伙伴 → 清残留对话
  for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(180);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { if (!(await page.$('.dialog-box'))) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(2200); // 等 AI 精灵贴图预加载完成

  // 直接进战斗：焰苗兽(fire) vs 潮泡兽(water)，用高等级己方保证能连续出手
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 30; g.save.team[0].hp = g.save.team[0].maxHp;
    g.startBattle(3, 5);
  });
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, 'battle_01_ai_sprites.png') });

  // 精灵渲染校验：立绘已改为 DOM（.fighter-art），canvas 只画特效不画精灵。
  // 因此这里断言「两只 DOM 立绘已渲染」+「静止时 canvas 无精灵像素（无重复绘制）」。
  const idle = await page.evaluate(() => {
    const arts = [...document.querySelectorAll('.fighter-art')];
    const cv = document.querySelector('canvas.fx-canvas');
    let colored = 0;
    if (cv) {
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 40 && (d[i] > 60 || d[i + 1] > 60 || d[i + 2] > 60)) colored++;
      }
    }
    return {
      artCount: arts.length,
      artsOk: arts.every(e => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 40; }),
      canvasColored: colored,
    };
  });
  const px = idle.canvasColored;

  // 施放技能：4 技能已直接展示在主面板，点第二个（火星，fire 属性彩色粒子更明显）
  const skillBtns = await page.$$('.skillbar-grid .skill-btn');
  await skillBtns[Math.min(1, skillBtns.length - 1)].click();

  // 轮询等待特效进入飞行中段（渲染进度 now-startAt ≈ 260ms），同时采样 canvas 特效像素
  let fxMid1 = {};
  let fxPx = 0;
  for (let i = 0; i < 70; i++) {
    const snap = await page.evaluate(() => {
      const b = window.__game.state.battle;
      const rt = b?.skillFx ? Math.round(performance.now() - b.skillFx.startAt) : 0;
      let colored = 0;
      const cv = document.querySelector('canvas.fx-canvas');
      if (cv) {
        const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        for (let j = 0; j < d.length; j += 4) {
          if (d[j + 3] > 40 && (d[j] > 60 || d[j + 1] > 60 || d[j + 2] > 60)) colored++;
        }
      }
      return { hasFx: !!b?.skillFx, type: b?.skillFx?.type, kind: b?.skillFx?.kind,
        t: rt, name: b?.skillName, colored };
    });
    const { colored, ...state } = snap;
    // 记录抓到绘制像素的那一帧；headless 下 RAF 与采样不同步，单次 0 像素不代表没绘制
    if (colored > fxPx) { fxPx = colored; fxMid1 = state; }
    if (snap.hasFx && snap.t >= 250 && snap.t <= 330 && fxPx > 120) break;
    if (!snap.hasFx && fxPx > 120) break;
    await sleep(20);
  }
  await page.screenshot({ path: path.join(OUT, 'battle_02_skill_travel.png') });

  // 等特效进入命中爆裂阶段（渲染进度 ≈ 420ms）
  let fxMid2 = {};
  for (let i = 0; i < 40; i++) {
    fxMid2 = await page.evaluate(() => {
      const b = window.__game.state.battle;
      const rt = b?.skillFx ? Math.round(performance.now() - b.skillFx.startAt) : 0;
      return { hasFx: !!b?.skillFx, t: rt, banner: !!document.querySelector('.skill-banner') };
    });
    if (fxMid2.hasFx && fxMid2.t >= 400) break;
    await sleep(20);
  }
  await page.screenshot({ path: path.join(OUT, 'battle_03_skill_impact.png') });

  await sleep(700);
  const fxAfter = await page.evaluate(() => ({ hasFx: !!window.__game.state.battle?.skillFx }));

  // 核心断言：两只 DOM 立绘 + 静止 canvas 无重复精灵 + 技能特效绘制与清除 + 进度推进 + 零错误。
  // 横幅与具体属性受交战时序影响（可能抓到敌方回合），作观察项。
  const pass = idle.artCount === 2 && idle.artsOk && px < 500 && fxPx > 120
    && fxMid1.hasFx && fxMid1.t >= 150 && !fxAfter.hasFx && errors.length === 0;
  console.log('SPRITES', JSON.stringify(idle));
  console.log('FX_PIXELS', fxPx);
  console.log('PIXELS(idle)', px);
  console.log('FX_TRAVEL', JSON.stringify(fxMid1));
  console.log('FX_IMPACT', JSON.stringify(fxMid2));
  console.log('FX_AFTER', JSON.stringify(fxAfter));
  console.log('RESULT', JSON.stringify({ pass, errors }));
  await browser.close();
  process.exit(pass ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
