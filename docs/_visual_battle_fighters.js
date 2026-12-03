/* 对战场景 · 双精灵对峙立绘视觉 E2E
 * 断言：敌我双方立绘存在且可见 / 位于场景对角线 / 不与信息框重叠 /
 *       信息框与消息框/技能面板不重叠 / 技能面板高度受控 / 零 JS 错误
 * 依赖：5180 + 3001。运行：node docs/_visual_battle_fighters.js
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

const VPS = [
  { key: '桌面1920', w: 1920, h: 1080 },
  { key: '笔记本1366', w: 1366, h: 768 },
  { key: '笔记本1280', w: 1280, h: 720 },
  { key: '平板768', w: 768, h: 1024 },
  { key: '手机390', w: 390, h: 844 },
  { key: '横屏812', w: 812, h: 375 }
];

async function enterBattle(page) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '对峙视觉' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(350);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1100);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);
  await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].skills = ['tackle', 'surge', 'heal', 'bubble'];
    g.save.team[0].pp = [40, 40, 40, 40];
    g.startBattle(2, 50);
    const b = g.state.battle;
    b.enemy.hp = 3000; b.enemy.maxHp = 3000;
    b.ally.hp = 3000; b.ally.maxHp = 3000;
    b.locked = false;
  });
  await sleep(450);
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  for (const vp of VPS) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    try {
      await enterBattle(page);
      const m = await page.evaluate(() => {
        const box = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; };
        const overlap = (a, b) => a && b ? !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top) : false;
        const scene = box('.battle-scene'), enemy = box('.fighter-enemy'), ally = box('.fighter-ally');
        const enemyInfo = box('.enemy-info'), allyInfo = box('.ally-info');
        const msg = box('.battle-msgbox'), ctrl = box('.battle-controls');
        const fighterArts = [...document.querySelectorAll('.fighter-art')];
        return {
          scene, enemy, ally, enemyInfo, allyInfo, msg, ctrl,
          artCount: fighterArts.length,
          artsVisible: fighterArts.every(e => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 40 && getComputedStyle(e).display !== 'none'; }),
          enemyInScene: !!enemy && !!scene && enemy.top >= scene.top - 2 && enemy.bottom <= scene.bottom + 2 && enemy.left >= scene.left - 2 && enemy.right <= scene.right + 2,
          allyInScene: !!ally && !!scene && ally.top >= scene.top - 2 && ally.bottom <= scene.bottom + 2 && ally.left >= scene.left - 2 && ally.right <= scene.right + 2,
          enemyVsAllyInfo: overlap(enemy, enemyInfo),
          allyVsAllyInfo: overlap(ally, allyInfo),
          infoOverlap: overlap(enemyInfo, allyInfo),
          msgVsCtrl: overlap(msg, ctrl),
          skillBtns: document.querySelectorAll('.skill-btn').length,
          railBtns: document.querySelectorAll('.rail-btn').length,
          ctrlH: ctrl && ctrl.h, sceneH: scene && scene.h,
          pageScroll: document.documentElement.scrollHeight - document.documentElement.clientHeight,
          pageScrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
      });
      check(vp.key + ' 双方精灵立绘已渲染', m.artCount === 2 && m.artsVisible, { artCount: m.artCount, artsVisible: m.artsVisible });
      check(vp.key + ' 敌方立绘位于右上场景内', m.enemyInScene && m.enemy && m.enemy.left > (m.scene ? m.scene.left + m.scene.w * 0.45 : 0), m.enemy);
      check(vp.key + ' 我方立绘位于左下场景内', m.allyInScene && m.ally && m.ally.left < (m.scene ? m.scene.left + m.scene.w * 0.45 : 0), m.ally);
      check(vp.key + ' 立绘不被己方信息框遮挡', !m.enemyVsAllyInfo && !m.allyVsAllyInfo, { enemyVsInfo: m.enemyVsAllyInfo, allyVsInfo: m.allyVsAllyInfo });
      check(vp.key + ' 两个信息框不互相重叠', !m.infoOverlap);
      check(vp.key + ' 消息框与技能面板不重叠', !m.msgVsCtrl);
      check(vp.key + ' 四技能+四指令键齐全', m.skillBtns === 4 && m.railBtns === 4, { skillBtns: m.skillBtns, railBtns: m.railBtns });
      // 手机竖屏用 2×2 技能网格，面板自然较高但场景仍占主导；横屏/桌面要求更严格
      // 统一用比例约束：场景至少比控制区高 15%，保证精灵对战是视觉主体
      check(vp.key + ' 场景主导于技能面板', m.sceneH >= m.ctrlH * 1.15, { sceneH: m.sceneH, ctrlH: m.ctrlH, ratio: (m.sceneH / m.ctrlH).toFixed(2) });
      check(vp.key + ' 页面无滚动与横向溢出', m.pageScroll <= 1 && m.pageScrollX <= 1, { scroll: m.pageScroll, scrollX: m.pageScrollX });
      check(vp.key + ' 零 JS 错误', errors.length === 0, errors);
    } catch (e) {
      check(vp.key + ' 脚本执行成功', false, { error: e.message });
    }
    await page.close();
  }
  await browser.close();
  const pass = R.filter(r => r.pass).length;
  console.log(`\nBATTLE FIGHTERS VISUAL: ${pass}/${R.length} PASS`);
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
