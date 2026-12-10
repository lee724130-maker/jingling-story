/* 全项目 CSS / 布局体检：登录 / 选角 / 主页 / 副本 / 战斗 / 12 个功能面板 × 多分辨率。
 * 检测：页面横向溢出、元素越界、按钮文字溢出、隐藏裁切、关键按钮重叠、过小字号。
 * 运行：node docs/_full_css_audit.js  （需 5180 + 3001）
 * 输出：docs/_full_css_audit.json + 控制台摘要
 */
const { chromium } = require('../tools/playwright-core');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const VIEWPORTS = [
  { name: 'pc1920', w: 1920, h: 1080 },
  { name: 'pc1366', w: 1366, h: 768 },
  { name: 'pad768', w: 768, h: 1024 },
  { name: 'phone390', w: 390, h: 844 },
  { name: 'phone320', w: 320, h: 640 },
  { name: 'phoneLandscape', w: 844, h: 390 }
];
const PANELS = [
  ['team', '队伍'], ['dex', '图鉴'], ['bag', '背包'], ['daily', '每日每周'],
  ['quest', '主线任务'], ['shop', '商店'], ['world', '世界志'], ['story', '剧情'],
  ['achievement', '成就'], ['arena', '竞技场'], ['egg', '孵化'], ['profile', '名片']
];

async function boot(page, user) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(250);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(400);
  await page.fill('.login-input', user);
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(320);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); bs[bs.length - 1].click(); });
  await sleep(1000);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(120); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { document.querySelector('.starter-card')?.click(); });
    await sleep(180);
    await page.evaluate(() => { document.querySelector('.starter-confirm')?.click(); });
  }
  await sleep(650);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);
}

const MEASURE = () => {
  const vw = innerWidth, vh = innerHeight;
  const sel = e => (typeof e.className === 'string' && e.className.trim()
    ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : e.tagName.toLowerCase());
  // 只看当前活动层：面板打开时只审计面板；否则审计主界面（排除氛围装饰层）
  const panel = document.querySelector('.panel-box');
  const scene = window.__game?.state?.scene;
  const root = panel || (scene === 'battle' ? (document.querySelector('.battle-view') || document.querySelector('#app')) : document.querySelector('#app'));
  if (!root) return { noRoot: true };
  const decor = e => /amb-|scene-ambience|fx-canvas|background|backdrop|ambient/i.test(e.className || '');
  const list = [...root.querySelectorAll('*')].filter(e => {
    if (decor(e)) return false;
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = e.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  });
  const outOfView = list.filter(e => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    if (['auto', 'scroll'].includes(cs.overflowY) || ['auto', 'scroll'].includes(cs.overflowX)) return false;
    return r.right > vw + 2 || r.left < -2;
  }).slice(0, 12).map(e => sel(e) + '@' + Math.round(e.getBoundingClientRect().left));
  const textOverflow = list.filter(e => {
    if (!['BUTTON', 'A', 'LABEL', 'SPAN', 'B', 'SMALL', 'H1', 'H2', 'H3', 'P'].includes(e.tagName)) return false;
    const cs = getComputedStyle(e);
    if (['auto', 'scroll', 'hidden'].includes(cs.overflowX) || cs.textOverflow === 'ellipsis') return false;
    return e.scrollWidth > e.clientWidth + 4 && e.clientWidth > 24;
  }).slice(0, 12).map(e => sel(e) + '(' + e.scrollWidth + '>' + e.clientWidth + ')');
  const clipped = list.filter(e => {
    const cs = getComputedStyle(e);
    if (cs.overflowY !== 'hidden' || /ps-scroll|scroll|frame|overlay|panel-box|intro|card/i.test(e.className || '')) return false;
    return e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 20;
  }).slice(0, 12).map(e => sel(e) + '(' + e.scrollHeight + '>' + e.clientHeight + ')');
  const tiny = list.filter(e => e.tagName === 'BUTTON' && parseFloat(getComputedStyle(e).fontSize) < 9)
    .slice(0, 12).map(e => sel(e) + ':' + getComputedStyle(e).fontSize);
  const keySel = '.skill-btn,.rail-btn,.menu-toggle,.scene-spot,.bigbtn,.arena-challenge,.task-tab,.egg-hatch,.egg-warm,.iconbtn';
  const keys = [...root.querySelectorAll(keySel)].filter(e => {
    const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    return !decor(e) && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 6 && r.height > 6;
  });
  const overlaps = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = keys[i].getBoundingClientRect(), b = keys[j].getBoundingClientRect();
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 3 && h > 3) {
      const ratio = (w * h) / Math.min(a.width * a.height, b.width * b.height);
      if (ratio > 0.18) overlaps.push(sel(keys[i]) + '×' + sel(keys[j]) + ':' + Math.round(ratio * 100) + '%');
    }
  }
  return {
    pageOverflowX: document.documentElement.scrollWidth > vw + 1,
    bodyOverflowX: document.body.scrollWidth > vw + 1,
    outOfView, textOverflow, clipped, tiny, overlaps: overlaps.slice(0, 10)
  };
};

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const report = {};
  const errors = [];

  // 登录页 / 选角页（仅桌面与手机各一次）
  for (const vp of VIEWPORTS.filter(v => ['pc1366', 'phone390'].includes(v.name))) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    page.on('pageerror', e => errors.push(vp.name + ' login: ' + String(e)));
    await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' }); await sleep(500);
    report[vp.name + ':login'] = await page.evaluate(MEASURE);
    await page.close();
  }

  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', e => errors.push(String(e)));
  await boot(page, '全站体检' + Date.now());

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await sleep(320);
    report[vp.name + ':home'] = await page.evaluate(MEASURE);

    // 战斗态
    await page.evaluate(() => {
      const g = window.__game;
      g.save.team[0].level = 30;
      g.save.team[0].hp = g.save.team[0].maxHp;
      g.startBattle(3, 5);
    });
    await sleep(700);
    report[vp.name + ':battle'] = await page.evaluate(MEASURE);
    await page.evaluate(() => { window.__game.abortBattle?.(); window.__game.exitBattle?.(); });
    await sleep(250);
    // 关掉可能残留的战斗
    if (await page.$('.battle-skillbar')) {
      await page.evaluate(() => { const g = window.__game; g.state.scene = 'world'; g.emit?.(); });
      await sleep(200);
    }
    if (await page.$('.panel-box')) {
      await page.evaluate(() => document.querySelector('.panel-box .iconbtn')?.click());
      await sleep(150);
    }

    // 功能面板
    for (const [key, label] of PANELS) {
      await page.evaluate(() => { document.querySelector('.menu-toggle')?.click(); });
      await sleep(170);
      const entry = await page.$(`.pause-entry[data-menu="${key}"]`);
      if (!entry) { report[vp.name + ':' + key] = { missing: true }; continue; }
      await entry.click(); await sleep(330);
      report[vp.name + ':' + key] = await page.evaluate(MEASURE);
      await page.keyboard.press('Escape'); await sleep(200);
      if (await page.$('.panel-box')) {
        await page.evaluate(() => document.querySelector('.panel-box .iconbtn')?.click());
        await sleep(150);
      }
    }
  }
  await browser.close();

  const issues = [];
  for (const [state, m] of Object.entries(report)) {
    if (m.missing) { issues.push({ state, type: 'missing', value: '入口不存在' }); continue; }
    for (const k of ['pageOverflowX', 'bodyOverflowX']) if (m[k]) issues.push({ state, type: k, value: true });
    for (const k of ['outOfView', 'textOverflow', 'clipped', 'tiny', 'overlaps']) {
      if (m[k]?.length) issues.push({ state, type: k, value: m[k] });
    }
  }
  fs.writeFileSync('docs/_full_css_audit.json', JSON.stringify({ report, issues, errors }, null, 2));
  console.log('=== FULL CSS AUDIT ===');
  console.log('states=' + Object.keys(report).length + ' issues=' + issues.length + ' pageErrors=' + errors.length);
  const byType = {};
  for (const i of issues) byType[i.type] = (byType[i.type] || 0) + 1;
  console.log('byType', JSON.stringify(byType));
  for (const i of issues.slice(0, 40)) console.log(i.state, i.type, JSON.stringify(i.value).slice(0, 240));
  if (errors.length) console.log('errors', errors.slice(0, 10));
})().catch(e => { console.error('FATAL', e); process.exit(1); });
