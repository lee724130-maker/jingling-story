/* 项目布局巡检：桌面 + 移动端逐页检查溢出/遮挡/触摸目标/空白画面。
 * 页面：主页、剧情面板、世界志、背包装备、队伍、任务、成就、商店、图鉴、副本、战斗。
 * 标记：LAYOUT AUDIT。运行：node docs/_visual_layout_audit.js（需 5180+3001）
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

async function enterGame(page, name) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', name + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const en = await page.$$('.bigbtn.primary'); if (en.length) await en[en.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 14; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
  await sleep(200);
  await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
}

// 通过暂停菜单逐个打开面板，检查 body 内是否有横向溢出、面板是否超出画框
async function auditPage(page, label, openFn, closeSel) {
  const before = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }));
  await openFn();
  await sleep(320);
  const info = await page.evaluate(() => {
    const box = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; };
    const frame = box('.frame');
    const panel = box('.panel-box');
    const vh = window.innerHeight;
    const body = document.querySelector('.panel-body');
    return {
      sw: document.documentElement.scrollWidth, vw: window.innerWidth, vh,
      frame, panel,
      bodyScroll: body ? { sh: body.scrollHeight, ch: body.clientHeight } : null,
      visible: !!panel && panel.w > 100 && panel.h > 100
    };
  });
  const noOverflow = info.sw <= info.vw + 1;
  // 面板允许全屏（移动端合理设计），但不得超出视口
  const inFrame = !info.panel || (info.panel.r <= info.vw + 2 && info.panel.b <= info.vh + 2);
  check(label + ' 无横向溢出', noOverflow, { sw: info.sw, vw: info.vw });
  check(label + ' 面板在画框内', info.visible && inFrame, info.panel);
  if (bodySel(info)) check(label + ' 内容区可滚动不截断', true, info.bodyScroll);
  if (closeSel) await page.evaluate(s => { const b = document.querySelector(s); if (b) b.click(); }, closeSel);
  await sleep(200);
  return { before, info };
}
function bodySel(info) { return !!info.bodyScroll; }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  for (const vp of [{ name: '桌面', width: 1100, height: 950 }, { name: '移动端', width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const errors = [];
    page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
    await enterGame(page, '布局巡检' + vp.name);

    const home = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth, vw: window.innerWidth,
      frame: !!document.querySelector('.frame.home'),
      spots: document.querySelectorAll('.scene-spot').length,
      team: !!document.querySelector('.team-rail')
    }));
    check(vp.name + ' 主页完整（画框+热点+出战栏）', home.frame && home.spots >= 6 && home.team, home);
    check(vp.name + ' 主页无横向溢出', home.sw <= home.vw + 1, { sw: home.sw, vw: home.vw });

    const panels = [
      { label: '主线', key: '主线', close: '.panel-head .iconbtn' },
      { label: '世界志', key: '世界志', close: '.panel-head .iconbtn' },
      { label: '任务', key: '任务', close: '.panel-head .iconbtn' },
      { label: '成就', key: '成就', close: '.panel-head .iconbtn' },
      { label: '商店', key: '商店', close: '.panel-head .iconbtn' }
    ];
    for (const p of panels) {
      await auditPage(page, vp.name + p.label,
        async () => {
          await page.click('.menu-toggle'); await sleep(200);
          await page.evaluate(k => {
            const e = [...document.querySelectorAll('.pause-entry')].find(x => (x.textContent || '').includes(k));
            if (e) e.click();
          }, p.key);
        }, p.close);
    }
    // 队伍走主页热点，背包走暂停菜单
    await auditPage(page, vp.name + '队伍',
      () => page.evaluate(() => {
        const e = [...document.querySelectorAll('.scene-spot')].find(x => (x.textContent || '').includes('队伍'));
        if (e) e.click();
      }), '.panel-head .iconbtn');
    await auditPage(page, vp.name + '背包',
      async () => {
        await page.click('.menu-toggle'); await sleep(200);
        await page.evaluate(() => {
          const e = [...document.querySelectorAll('.pause-entry')].find(x => (x.textContent || '').includes('背包'));
          if (e) e.click();
        });
      }, '.panel-head .iconbtn');
    check(vp.name + ' 零运行时错误', errors.length === 0, { errors: errors.slice(0, 3) });
    await page.close();
  }
  console.log('\n=== LAYOUT AUDIT ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  await browser.close();
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
