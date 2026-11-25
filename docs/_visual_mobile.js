/* 移动端响应式验收：375×812 视口截图 + 布局断言 + 关键交互复跑
 * 运行：node docs/_visual_mobile.js （需 5180 + 3001 在跑）
 * 截图：docs/_mobile_{home,battle,ball,item,switch,bag,dex}.png */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, ok, extra) {
  R.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra === undefined ? '' : ' ' + JSON.stringify(extra)));
}

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);

  const user = 'Mobile' + Date.now();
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

  // 注入测试基线：PP 满档、6 道具与 6 球充足
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.progress.flags = [...new Set([...(save.progress.flags || []), 'balance:pp_v2'])];
    save.team[0].level = 30;
    save.team[0].skills = ['tackle', 'ember', 'blaze', 'heal'];
    save.team[0].pp = [45, 25, 5, 10];
    ['herb_small', 'herb_medium', 'herb_large', 'energy_small', 'energy_medium', 'energy_large',
      'ball', 'ball_good', 'ball_best', 'fairy_ball', 'fairy_ball_good', 'fairy_ball_best'].forEach(id => save.bag[id] = 5);
    await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version: r.data.version, data: save })
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);

  // 1) 主面板
  await page.screenshot({ path: 'docs/_mobile_home.png' });
  const home = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth }));
  check('主面板无横向溢出', home.sw <= home.vw + 1, home);
  const spot = await page.evaluate(() => {
    const b = document.querySelector('.scene-spot')?.getBoundingClientRect();
    return b && { w: Math.round(b.width), h: Math.round(b.height) };
  });
  check('主面板热点触摸目标≥40px', !!spot && spot.w >= 40 && spot.h >= 40, spot);

  // 2) 战斗主面板
  await page.evaluate(() => window.__game.startBattle(3, 5));
  await sleep(1800);
  await page.screenshot({ path: 'docs/_mobile_battle.png' });
  const layout = await page.evaluate(() => {
    const box = e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      skills: [...document.querySelectorAll('.skillbar-grid .skill-btn')].map(box),
      rails: [...document.querySelectorAll('.battle-rail .rail-btn')].map(box),
      scene: document.querySelector('.battle-scene') ? box(document.querySelector('.battle-scene')) : null,
      msg: document.querySelector('.battle-msgbox') ? box(document.querySelector('.battle-msgbox')) : null,
      vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth
    };
  });
  check('四个技能卡都在视口内且≥40px', layout.skills.length === 4 &&
    layout.skills.every(s => s.y >= 0 && s.y + s.h <= layout.vh && s.w >= 40 && s.h >= 40), layout.skills);
  check('底部四指令都在视口内且≥40px', layout.rails.length === 4 &&
    layout.rails.every(r => r.y >= 0 && r.y + r.h <= layout.vh && r.w >= 40 && r.h >= 40), layout.rails);
  check('战斗场景有足够高度', !!layout.scene && layout.scene.h >= 150, layout.scene);
  check('技能条位于场景下方、指令栏位于最底部', !!layout.scene && !!layout.msg &&
    layout.skills[0].y > layout.scene.y && layout.rails[0].y > layout.skills[0].y, {
      sceneY: layout.scene && layout.scene.y, skillY: layout.skills[0] && layout.skills[0].y,
      railY: layout.rails[0] && layout.rails[0].y
    });
  check('战斗页无横向溢出', layout.sw <= layout.vw + 1, { sw: layout.sw, vw: layout.vw });

  // 3) 三类弹窗
  const dialogCheck = async (name, file, opener, selector) => {
    await page.click(opener); await sleep(400);
    await page.screenshot({ path: 'docs/' + file });
    const d = await page.evaluate(sel => {
      const e = document.querySelector(sel); if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight };
    }, selector);
    check(name, !!d && d.x >= 0 && d.y >= 0 && d.x + d.w <= d.vw + 1 && d.y + d.h <= d.vh + 1, d);
    await page.click(selector + ' .switch-close'); await sleep(250);
  };
  await dialogCheck('选球弹窗全屏可见', '_mobile_ball.png', '.rail-ball', '.ball-dialog');
  await dialogCheck('道具弹窗全屏可见', '_mobile_item.png', '.rail-item', '.item-dialog');
  await dialogCheck('换精灵弹窗全屏可见', '_mobile_switch.png', '.rail-switch', '.switch-dialog:not(.choice-dialog)');

  // 4) 关键交互复跑：技能扣 PP → 精力草补 PP → 投球有反馈
  const before = await page.evaluate(() => (window.__game.state.battle.ally.pp || [])[0]);
  await page.evaluate(() => window.__game.battleAction('skill', 0));
  await sleep(2100);
  const afterSkill = await page.evaluate(() => {
    const b = window.__game.state.battle;
    return b ? (b.ally.pp || [])[0] : null;
  });
  check('移动视口释放技能后 PP 减少', afterSkill !== null && afterSkill === before - 1, { before, afterSkill });

  await page.click('.rail-item'); await sleep(350);
  await page.click('.item-pick.item-energy_small'); await sleep(2400);
  const afterEnergy = await page.evaluate(() => {
    const b = window.__game.state.battle;
    return b ? (b.ally.pp || [])[0] : null;
  });
  check('移动视口精力草补充 PP', afterEnergy !== null && afterEnergy > afterSkill, { afterSkill, afterEnergy });

  await page.click('.rail-ball'); await sleep(350);
  await page.click('.ball-opt.item-ball'); await sleep(1500);
  const threw = await page.evaluate(() => {
    const b = window.__game.state.battle;
    return { inBattle: !!b, ballFx: b ? b.ballFx : null, msg: b ? b.message : '' };
  });
  check('移动视口投球有战斗反馈', threw.ballFx !== null || /捕捉|挣脱|收服/.test(threw.msg) || !threw.inBattle, threw);

  // 5) 功能面板（刷新回主面板后打开）
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1600);
  const menu = await page.$('.menu-in-frame');
  check('刷新后回到主面板', !!menu, { hasMenu: !!menu });
  if (menu) {
    await page.click('.menu-in-frame'); await sleep(300);
    const entries = await page.$$('.pause-entry');
    for (const e of entries) {
      const txt = await e.evaluate(x => x.textContent || '');
      if (txt.includes('背包')) { await e.click(); break; }
    }
    await sleep(450);
    await page.screenshot({ path: 'docs/_mobile_bag.png' });
    const bag = await page.evaluate(() => {
      const e = document.querySelector('.panel-box'); if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight };
    });
    check('背包面板全屏可见', !!bag && bag.x >= 0 && bag.y >= 0 && bag.x + bag.w <= bag.vw + 1 && bag.y + bag.h <= bag.vh + 1, bag);
    const closes = await page.$$('.panel-head button');
    if (closes.length) await closes[0].click();
    await sleep(250);
    // 图鉴面板
    await page.click('.menu-in-frame'); await sleep(300);
    for (const e of await page.$$('.pause-entry')) {
      const txt = await e.evaluate(x => x.textContent || '');
      if (txt.includes('图鉴')) { await e.click(); break; }
    }
    await sleep(400);
    await page.screenshot({ path: 'docs/_mobile_dex.png' });
    const dex = await page.evaluate(() => {
      const e = document.querySelector('.panel-box'); if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight };
    });
    check('图鉴面板全屏可见', !!dex && dex.x >= 0 && dex.y >= 0 && dex.x + dex.w <= dex.vw + 1 && dex.y + dex.h <= dex.vh + 1, dex);
  }

  check('运行期无 JS 错误', errors.length === 0, errors.slice(0, 3));
  const passed = R.filter(x => x.ok).length;
  console.log('\n=== MOBILE CHECK ' + passed + '/' + R.length + ' PASS ===');
  if (passed !== R.length) process.exitCode = 1;
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
