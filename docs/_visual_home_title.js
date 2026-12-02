/* 首页纯净布局 E2E（无标题卡 + 副本页顶部重构 + Toast 下沉）
 * 验证：首页为纯场景+6热点无叠加卡片 / 热点可跳转 / 移动端方屏布局 /
 *       副本页无 HUD 与队伍徽章挤压、横幅换天空主题 / 面板打开时 Toast 下沉不挡标题。
 * 依赖：5180 + 3001。运行：node docs/_visual_home_title.js
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

const overlap = (a, b) => !!a && !!b && a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2;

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
  const user = '首屏标题' + Date.now();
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
  await sleep(900);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(900);

  // 1) 桌面：首页为纯场景 + 6 热点，无叠加标题卡
  const home = await page.evaluate(() => {
    const frame = document.querySelector('.frame.home')?.getBoundingClientRect();
    return {
      card: !!document.querySelector('.home-scene .adventure-card'),
      scene: !!document.querySelector('.home-scene'),
      ambience: !!document.querySelector('.scene-ambience'),
      frame: frame && { left: frame.left, top: frame.top, right: frame.right, bottom: frame.bottom },
      spots: [...document.querySelectorAll('.home-scene .scene-spot')].map(s => {
        const b = s.getBoundingClientRect();
        return { key: s.getAttribute('data-key'), left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      })
    };
  });
  check('首页不再渲染冒险标题卡', !home.card, { card: home.card });
  check('首页保留场景铺底与氛围层', home.scene && home.ambience, { scene: home.scene, ambience: home.ambience });
  check('首页保留 6 个功能热点', home.spots.length === 6
    && ['shop','story','quest','team','dex','explore'].every(k => home.spots.some(s => s.key === k)), home.spots.map(s => s.key));
  check('所有热点在画框内', home.spots.every(s => s.left >= home.frame.left && s.right <= home.frame.right
    && s.top >= home.frame.top && s.bottom <= home.frame.bottom), home.frame);
  await page.screenshot({ path: 'docs/_home_title_desktop.png' });

  // 2) 热点跳转：点击主线热点应打开剧情面板
  await page.click('.scene-spot[data-key="story"]'); await sleep(350);
  const goalOpened = await page.evaluate(() => ({
    story: !!document.querySelector('.story-panel'), quest: !!document.querySelector('.quest-panel')
  }));
  check('主线热点可跳转到剧情面板', goalOpened.story, goalOpened);
  await page.keyboard.press('Escape'); await sleep(250);

  // 3) 副本页：顶部不再拥挤
  await page.click('.scene-spot[data-key="explore"]'); await sleep(500);
  const ds = await page.evaluate(() => {
    const banner = document.querySelector('.ds-banner');
    const back = document.querySelector('.ds-back')?.getBoundingClientRect();
    const text = document.querySelector('.ds-banner-text')?.getBoundingClientRect();
    const menu = document.querySelector('.menu-in-frame')?.getBoundingClientRect();
    return {
      exists: !!banner,
      bg: banner ? getComputedStyle(banner).backgroundImage : '',
      rail: !!document.querySelector('.team-rail'), hud: !!document.querySelector('.hud'),
      seal: !!document.querySelector('.ds-seal'),
      cards: document.querySelectorAll('.ds-card').length,
      back: back && { left: back.left, top: back.top, right: back.right, bottom: back.bottom },
      text: text && { left: text.left, top: text.top, right: text.right, bottom: text.bottom },
      menu: menu && { left: menu.left, top: menu.top, right: menu.right, bottom: menu.bottom }
    };
  });
  check('副本选择页横幅改用天空主题并带朱印', ds.exists && /scene_sky\.png/.test(ds.bg) && ds.seal, ds);
  check('副本选择页不再叠加队伍徽章与 HUD', !ds.rail && !ds.hud, { rail: ds.rail, hud: ds.hud });
  check('返回按钮不与横幅标题/菜单按钮重叠', !overlap(ds.back, ds.text) && !overlap(ds.back, ds.menu), { back: ds.back, text: ds.text, menu: ds.menu });
  check('副本卡片完整渲染', ds.cards >= 6, { cards: ds.cards });
  await page.screenshot({ path: 'docs/_dungeon_banner_fixed.png' });

  // 4) 面板打开时 Toast 下沉，不盖住面板标题
  await page.click('.ds-back'); await sleep(350);
  await page.click('.menu-toggle'); await sleep(250);
  await page.evaluate(() => { const e = [...document.querySelectorAll('.pause-entry')].find(x => (x.textContent || '').includes('商店')); if (e) e.click(); });
  await sleep(350);
  await page.evaluate(() => { const b = document.querySelector('.shop-buy:not(:disabled)'); if (b) b.click(); });
  await sleep(400);
  const toast = await page.evaluate(() => {
    const t = document.querySelector('.toast');
    const p = document.querySelector('.panel-box');
    const h = document.querySelector('.panel-head');
    const f = document.querySelector('.frame')?.getBoundingClientRect();
    if (!t || !p || !h || !f) return null;
    const tr = t.getBoundingClientRect(), pr = p.getBoundingClientRect(), hr = h.getBoundingClientRect();
    return {
      docked: t.classList.contains('toast-docked'), text: t.innerText,
      toast: { top: tr.top, bottom: tr.bottom },
      panel: { top: pr.top, bottom: pr.bottom }, head: { top: hr.top, bottom: hr.bottom },
      frame: { top: f.top, bottom: f.bottom }
    };
  });
  check('面板打开时 Toast 下沉为 docked', !!toast && toast.docked, toast);
  check('下沉 Toast 不遮挡面板标题', !!toast && toast.toast.top > toast.head.bottom, toast && { toast: toast.toast, head: toast.head });
  check('下沉 Toast 仍在画框内', !!toast && toast.toast.bottom <= toast.frame.bottom && toast.toast.top >= toast.frame.top,
    toast && { toast: toast.toast, frame: toast.frame });
  await page.screenshot({ path: 'docs/_toast_docked.png' });
  await page.keyboard.press('Escape'); await sleep(250);

  // 5) 移动端：方屏、无标题卡、热点完整
  await page.setViewportSize({ width: 390, height: 844 }); await sleep(600);
  const mobile = await page.evaluate(() => {
    const f = document.querySelector('.frame.home')?.getBoundingClientRect();
    return {
      card: !!document.querySelector('.home-scene .adventure-card'),
      frame: f && { left: f.left, top: f.top, right: f.right, bottom: f.bottom, width: f.width, height: f.height },
      spots: [...document.querySelectorAll('.home-scene .scene-spot')].map(s => {
        const b = s.getBoundingClientRect();
        return { key: s.getAttribute('data-key'), left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      }),
      sw: document.documentElement.scrollWidth, vw: window.innerWidth, vh: window.innerHeight
    };
  });
  check('移动端首页无标题卡', !mobile.card, { card: mobile.card });
  check('移动端首页占满视口且无需滚动', !!mobile.frame && mobile.frame.bottom <= mobile.vh
    && mobile.frame.height > 300, mobile.frame);
  check('移动端 6 个热点在画框内', mobile.spots.length === 6 && mobile.spots.every(s => s.left >= mobile.frame.left
    && s.right <= mobile.frame.right && s.top >= mobile.frame.top && s.bottom <= mobile.frame.bottom), mobile.frame);
  check('移动端无横向溢出', mobile.sw <= mobile.vw + 1, { sw: mobile.sw, vw: mobile.vw });
  await page.screenshot({ path: 'docs/_home_title_mobile.png' });

  check('零 JS 错误', errors.length === 0, errors);
  await browser.close();
  const pass = R.filter(r => r.pass).length;
  console.log(`\nHOME TITLE VISUAL: ${pass}/${R.length} PASS`);
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
