/* 全设备全页面适配审计：多视口 × 多页面态
 * 测量维度：页面/横向滚动、画框边界、卡片内容裁切、关键按钮是否完整可见且可命中
 * 运行：node docs/_visual_adaptive_all.js （需 5180 + 3001）
 */
const fs = require('fs');
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const VPS = [
  { key: '桌面1920x1080', w: 1920, h: 1080 },
  { key: '桌面1600x900', w: 1600, h: 900 },
  { key: '桌面1440x900', w: 1440, h: 900 },
  { key: '笔记本1366x768', w: 1366, h: 768 },
  { key: '笔记本1280x720', w: 1280, h: 720 },
  { key: '平板1024x768', w: 1024, h: 768 },
  { key: '矮屏1024x600', w: 1024, h: 600 },
  { key: 'iPad竖768x1024', w: 768, h: 1024 },
  { key: '横屏手机812x375', w: 812, h: 375 },
  { key: '手机390x844', w: 390, h: 844 },
  { key: '小手机375x667', w: 375, h: 667 }
];

const KEY_SELECTORS = [
  '.title-card-intro .bigbtn.primary',
  '.account-mode .bigbtn',
  '.account-submit',
  '.title-actions-row .bigbtn',
  '.char-enter',
  '.char-del',
  '.role-create-grid .bigbtn',
  '.scene-spot',
  '.ds-card'
];

async function measure(page, label) {
  return await page.evaluate(({ label, KEY_SELECTORS }) => {
    const d = document.documentElement;
    const frame = document.querySelector('.frame');
    const fb = frame ? frame.getBoundingClientRect() : null;
    const near = (a, b) => Math.abs(a - b) <= 2;
    const btn = el => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return { sel: '', visible: false };
      let hit = false;
      try {
        const x = Math.max(0, Math.min(r.left + r.width / 2, window.innerWidth - 1));
        const y = Math.max(0, Math.min(r.top + r.height / 2, window.innerHeight - 1));
        const e = document.elementFromPoint(x, y);
        hit = !!(e && (e === el || el.contains(e)));
      } catch (_) { /* 忽略命中异常 */ }
      return {
        visible: true,
        text: (el.textContent || '').trim().slice(0, 12),
        top: Math.round(r.top), bottom: Math.round(r.bottom),
        left: Math.round(r.left), right: Math.round(r.right),
        inFrame: !fb || (r.top >= fb.top - 2 && r.bottom <= fb.bottom + 2 && r.left >= fb.left - 2 && r.right <= fb.right + 2),
        hit
      };
    };
    const buttons = {};
    for (const sel of KEY_SELECTORS) {
      const els = [...document.querySelectorAll(sel)];
      if (els.length) buttons[sel] = els.map(btn);
    }
    const card = document.querySelector('.title-card');
    let cardInfo = null;
    if (card) {
      const r = card.getBoundingClientRect();
      cardInfo = {
        top: Math.round(r.top), bottom: Math.round(r.bottom),
        left: Math.round(r.left), right: Math.round(r.right),
        scrollH: card.scrollHeight, clientH: card.clientHeight,
        overflowY: getComputedStyle(card).overflowY,
        truncated: card.scrollHeight > card.clientHeight + 2 && !/auto|scroll/.test(getComputedStyle(card).overflowY),
        inFrame: !fb || (near(r.top, fb.top) || r.top > fb.top) && r.bottom <= fb.bottom + 2
      };
    }
    const issues = [];
    if (d.scrollHeight > d.clientHeight + 1) issues.push(`页面纵向溢出 ${d.scrollHeight - d.clientHeight}px`);
    if (d.scrollWidth > d.clientWidth + 1) issues.push(`页面横向溢出 ${d.scrollWidth - d.clientWidth}px`);
    if (cardInfo && cardInfo.truncated) issues.push(`卡片内容被裁 ${cardInfo.scrollH - cardInfo.clientH}px`);
    if (cardInfo && !cardInfo.inFrame) issues.push('卡片超出画框');
    // 副本卡片位于 .dungeon-select 内部滚动容器，超出画框属正常设计
    const dsScrollable = (() => {
      const box = document.querySelector('.dungeon-select');
      if (!box) return false;
      return /auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 2;
    })();
    for (const [sel, list] of Object.entries(buttons)) {
      list.forEach((b, i) => {
        if (!b.visible) { issues.push(`${sel}[${i}] 不可见`); return; }
        if (!b.inFrame) {
          if (sel === '.ds-card' && dsScrollable) return;
          issues.push(`${sel}[${i}]「${b.text}」超出画框`);
        } else if (!b.hit) issues.push(`${sel}[${i}]「${b.text}」被遮挡无法点击`);
      });
    }
    return {
      label, issues,
      page: { sh: d.scrollHeight, ch: d.clientHeight, sw: d.scrollWidth, cw: d.clientWidth },
      frame: fb ? { top: Math.round(fb.top), bottom: Math.round(fb.bottom), left: Math.round(fb.left), right: Math.round(fb.right) } : null,
      card: cardInfo, buttons
    };
  }, { label, KEY_SELECTORS });
}

async function enterGame(page, label) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.fill('.login-input', label);
  await page.click('.bigbtn.primary'); await sleep(350);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1000);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(120); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(900);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(100); }
  await sleep(700);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const report = [];
  for (const vp of VPS) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    const tag = vp.key;
    const snap = async label => {
      const m = await measure(page, `${tag} / ${label}`);
      report.push(m);
      console.log(`${m.issues.length ? 'FAIL' : 'PASS'} ${m.label}${m.issues.length ? ' :: ' + m.issues.join(' | ') : ''}`);
      return m;
    };

    await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
    await sleep(200);
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(450);
    await snap('开始页');

    await page.click('.bigbtn.primary'); await sleep(250);
    await snap('登录页');
    await page.evaluate(() => { const bs = [...document.querySelectorAll('.account-mode .bigbtn')]; if (bs[1]) bs[1].click(); });
    await sleep(150);
    await snap('注册页');

    // 用注册态提交，落点为新建角色页
    await page.fill('.login-input', '适配' + Date.now());
    await page.fill('input[type="password"]', 'pass1234');
    await page.click('.account-submit'); await sleep(550);
    await snap('新建角色页');

    // 创建角色后刷新：账号 token 恢复直达选角页，纳入审计
    await page.click('.account-submit'); await sleep(1100);
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(700);
    await snap('选角页');

    // 游戏内链路
    await enterGame(page, '适配游戏' + Date.now());
    await snap('主页');

    if (await page.$('.scene-spot[data-key="explore"]')) {
      await page.click('.scene-spot[data-key="explore"]'); await sleep(350);
      await snap('副本选择');
      if (await page.$('.ds-card:not(:disabled)')) {
        await page.click('.ds-card:not(:disabled)'); await sleep(350);
        await snap('副本探索');
      }
      await page.evaluate(() => window.__game && window.__game.startBattle && window.__game.startBattle(5, 5));
      await sleep(900);
      await snap('对战页');
      await page.keyboard.press('Escape'); await sleep(250);
      if (await page.$('.menu-toggle')) {
        await page.click('.menu-toggle'); await sleep(250);
        await snap('暂停菜单');
        // 退出到选角页后测量（链路末尾，无需再返回游戏）
        if (await page.$('.pause-exit')) {
          await page.click('.pause-exit'); await sleep(650);
          await snap('选角页');
        }
      }
    } else {
      report.push({ label: `${tag} / 游戏进入失败`, issues: ['未进入主页'], page: {}, frame: null, card: null, buttons: {} });
      console.log(`FAIL ${tag} / 游戏进入失败`);
    }
    if (errors.length) {
      report.push({ label: `${tag} / JS错误`, issues: errors, page: {}, frame: null, card: null, buttons: {} });
      console.log(`FAIL ${tag} / JS错误 :: ${errors.join(' | ')}`);
    }
    await page.close();
  }
  await browser.close();
  fs.writeFileSync(require('path').join(__dirname, '_adaptive_audit.json'), JSON.stringify(report, null, 2), 'utf8');
  const bad = report.filter(r => r.issues.length);
  console.log(`\nADAPTIVE AUDIT: ${report.length - bad.length}/${report.length} 快照无问题，${bad.length} 个快照存在问题`);
  console.log('详细数据：docs/_adaptive_audit.json');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
