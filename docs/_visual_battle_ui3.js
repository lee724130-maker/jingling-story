/* 对战界面 3.0 视觉 E2E
 * 验证：技能表与右侧指令栏等高对齐 / 指令栏 2×2 紧凑布局（图标+全称+角标）/ 施法态场景脉冲与技能高亮 /
 *       移动端四键横排且触摸目标合格 / 无横向溢出 / 零 JS 错误。
 * 依赖：5180 + 3001。运行：node docs/_visual_battle_ui3.js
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
  await page.fill('.login-input', '对战界面' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(140); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);

  // 进战斗：不依赖随机场景，直接固定环境并给足血量
  await page.evaluate(() => {
    const g = window.__game;
    // 初始精灵技能数不定，固定为 4 技能以验收完整技能表
    g.save.team[0].skills = ['tackle', 'surge', 'heal', 'bubble'];
    g.save.team[0].pp = [40, 40, 40, 40];
    g.startBattle(2, 50);
    const b = g.state.battle;
    b.weather = 'clear'; b.terrain = 'plain';
    b.enemy.hp = 3000; b.enemy.maxHp = 3000;
    b.ally.hp = 3000; b.ally.maxHp = 3000;
    b.locked = false;
  });
  await sleep(300);

  const box = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const layout = await page.evaluate((boxSrc) => {
    const B = eval('(' + boxSrc + ')');
    const q = s => document.querySelector(s);
    const ctrl = q('.battle-controls'), skill = q('.battle-skillbar'), rail = q('.battle-rail'), scene = q('.battle-scene');
    if (!ctrl || !skill || !rail || !scene) return null;
    const btns = [...rail.querySelectorAll('.rail-btn')];
    return {
      ctrl: B(ctrl), skill: B(skill), rail: B(rail), scene: B(scene),
      skillDots: [...skill.querySelectorAll('.skill-type-dot')].map(e => e.getAttribute('data-type')),
      ppPcts: [...skill.querySelectorAll('.skill-btn')].map(e => e.style.getPropertyValue('--pp-pct')),
      ppBarH: getComputedStyle(skill.querySelector('.skill-nums'), '::after').height,
      railGloss: getComputedStyle(rail.querySelector('.rail-btn'), '::before').content,
      skills: [...skill.querySelectorAll('.skill-btn')].map(B),
      rails: btns.map(b => ({
        ...B(b),
        label: b.querySelector('.rail-label b')?.textContent || '',
        icon: !!b.querySelector('.rail-ico'),
        count: b.querySelector('.rail-count')?.textContent || ''
      })),
      scrollW: document.documentElement.scrollWidth,
      vw: window.innerWidth
    };
  }, box.toString());

  check('底部统一控制区存在', !!layout, layout && layout.ctrl);
  check('技能表与指令栏等高（≤2px）', !!layout && Math.abs(layout.skill.h - layout.rail.h) <= 2,
    layout && { skillH: layout.skill.h, railH: layout.rail.h });
  check('技能表展示 4 个技能键', !!layout && layout.skills.length === 4, layout && layout.skills.map(s => s.w + 'x' + s.h));
  check('技能键带属性徽标文字', !!layout && layout.skillDots.length === 4 && layout.skillDots.every(t => !!t), layout && layout.skillDots);
  check('技能键带 PP 进度变量与进度条', !!layout && layout.ppPcts.every(v => /^\d{1,3}%$/.test(v)) && layout.ppBarH === '3px',
    layout && { pcts: layout.ppPcts, barH: layout.ppBarH });
  check('指令栏紧凑：宽度≤150px 且小于技能表 1/3', !!layout && layout.rail.w <= 150 && layout.rail.w < layout.skill.w / 3,
    layout && { railW: layout.rail.w, skillW: layout.skill.w });
  check('指令栏为 2×2 布局（两列两行）', !!layout && layout.rails.length === 4
    && new Set(layout.rails.map(r => r.x)).size === 2 && new Set(layout.rails.map(r => r.y)).size === 2,
    layout && layout.rails.map(r => [r.label, r.x, r.y]));
  check('四指令图标 + 全称 + 角标齐全', !!layout && layout.rails.every(r => r.icon && r.label && r.count),
    layout && layout.rails.map(r => r.label + r.count));
  check('四指令为换精灵/精灵球/道具/逃跑', !!layout
    && ['换精灵', '精灵球', '道具', '逃跑'].every(t => layout.rails.some(r => r.label === t)),
    layout && layout.rails.map(r => r.label));
  check('指令键带玻璃高光层', !!layout && layout.railGloss === '""', layout && layout.railGloss);
  check('控制区位于战斗场景下方', !!layout && layout.skill.y >= layout.scene.y + layout.scene.h - 2,
    layout && { sceneBottom: layout.scene.y + layout.scene.h, skillY: layout.skill.y });
  check('桌面无横向溢出', !!layout && layout.scrollW <= layout.vw, layout && { sw: layout.scrollW, vw: layout.vw });
  await page.screenshot({ path: 'docs/_battle_ui3_desktop.png' });

  // 施法态：技能键描边高亮 + 场景脉冲
  // 重新开一场战斗再施法：避免前一场敌方反击的定时器覆盖 skillFx，导致高亮断言偶发失败
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].skills = ['tackle', 'surge', 'heal', 'bubble'];
    g.save.team[0].pp = [40, 40, 40, 40];
    g.startBattle(2, 50);
    const b = g.state.battle;
    b.weather = 'clear'; b.terrain = 'plain';
    b.enemy.hp = 3000; b.enemy.maxHp = 3000;
    b.ally.hp = 3000; b.ally.maxHp = 3000;
    b.locked = false; b.mode = 'main';
  });
  await sleep(60);
  // 敌方反击可能临时锁定操作，施法前恢复主操作态；React 渲染是异步的，读 DOM 前等一帧
  await page.evaluate(() => {
    const g = window.__game;
    const b = g.state.battle;
    if (b) { b.locked = false; b.mode = 'main'; }
    g.useSkill(0);
  });
  // 阶段 14：回合制在 useSkill 后先走 200ms 起始延迟再排定双方行动，施法态出现更晚；
  // 轮询窗口放宽到 ~1s，捕获 first-seen 快照，避免固定采样错过施法窗口。
  const cast = await page.evaluate(async () => {
    const snap = () => {
      const scene = document.querySelector('.battle-scene');
      const active = document.querySelector('.skill-btn.skill-casting');
      const banner = document.querySelector('.skill-banner');
      return { scene: !!scene && scene.classList.contains('scene-casting'), skill: !!active, name: active?.textContent || '',
        bannerType: banner?.getAttribute('data-type') || '',
        bannerAfter: banner ? getComputedStyle(banner, '::after').content : '' };
    };
    for (let i = 0; i < 70; i++) {
      const s = snap();
      if (s.scene && s.skill && s.bannerType) return s;
      await new Promise(r => setTimeout(r, 15));
    }
    return snap();
  });
  check('释放技能时场景进入施法脉冲态', cast.scene, cast);
  check('释放技能时对应技能键高亮', cast.skill, cast);
  check('技能横幅带属性角标', !!cast.bannerType && cast.bannerAfter.includes('系'), cast);
  await sleep(180);
  await page.screenshot({ path: 'docs/_battle_ui3_casting.png' });
  await sleep(1100);
  const castEnd = await page.evaluate(() => !!document.querySelector('.battle-scene.scene-casting'));
  check('施法态结束后脉冲自动移除', !castEnd);

  // 移动端：四键横排、触摸目标≥40px、无横向溢出
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(350);
  const mobile = await page.evaluate((boxSrc) => {
    const B = eval('(' + boxSrc + ')');
    const rails = [...document.querySelectorAll('.battle-rail .rail-btn')].map(B);
    const skills = [...document.querySelectorAll('.battle-skillbar .skill-btn')].map(B);
    const scene = document.querySelector('.battle-scene');
    return {
      rails, skills, sceneY: scene ? Math.round(scene.getBoundingClientRect().y) : -1,
      scrollW: document.documentElement.scrollWidth, vw: window.innerWidth
    };
  }, box.toString());
  check('移动端四指令横排（单行）', mobile.rails.length === 4 && new Set(mobile.rails.map(r => r.y)).size === 1,
    mobile.rails.map(r => [r.x, r.y]));
  check('移动端指令触摸目标≥40px', mobile.rails.every(r => r.w >= 40 && r.h >= 40), mobile.rails.map(r => r.w + 'x' + r.h));
  check('移动端技能键触摸目标≥40px', mobile.skills.length === 4 && mobile.skills.every(s => s.w >= 40 && s.h >= 40),
    mobile.skills.map(s => s.w + 'x' + s.h));
  check('移动端指令栏在技能表下方', mobile.rails[0].y > mobile.skills[0].y,
    { skillY: mobile.skills[0]?.y, railY: mobile.rails[0]?.y });
  check('移动端无横向溢出', mobile.scrollW <= mobile.vw, { sw: mobile.scrollW, vw: mobile.vw });
  await page.screenshot({ path: 'docs/_battle_ui3_mobile.png' });

  check('零 JS 错误', errors.length === 0, errors.slice(0, 4));
  const passed = R.filter(r => r.pass).length;
  console.log(`\n=== BATTLE UI 3.0 VISUAL: ${passed}/${R.length} PASS ===`);
  await browser.close();
  process.exit(passed === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
