/* 暂停菜单图标视觉验收：桌面 + 手机两套视口，检查所有入口/设置/关闭/退出均为统一 SVG 图标
 * 运行：node docs/_visual_pause.js （需 5180 + 3001 在跑）
 * 截图：docs/_pause_desktop.png / docs/_pause_mobile.png
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, ok, extra) {
  R.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra === undefined ? '' : ' ' + JSON.stringify(extra)));
}

async function enterGame(page, user) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(300);
  const en = await page.$$('.bigbtn.primary'); if (en.length) await en[en.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 14; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
}

async function checkPause(page, tag) {
  await page.click('.menu-in-frame');
  await page.waitForSelector('.pause-menu', { timeout: 5000 });
  await sleep(350);
  const info = await page.evaluate(() => {
    const entries = [...document.querySelectorAll('.pause-entry')];
    const size = el => { const r = el?.getBoundingClientRect(); return r && { w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      keys: entries.map(e => e.getAttribute('data-menu')),
      entrySvgs: entries.filter(e => e.querySelector('.pe-icon svg')).length,
      iconSizes: entries.map(e => size(e.querySelector('.pe-icon svg'))),
      iconBg: entries.map(e => {
        const el = e.querySelector('.pe-icon');
        return el ? getComputedStyle(el).backgroundColor : '';
      }),
      titleSvg: !!document.querySelector('.pause-head h2 svg.pause-title-icon'),
      settingSvgs: document.querySelectorAll('.pause-setting .ps-icon svg').length,
      closeSvg: !!document.querySelector('.pause-head .iconbtn svg'),
      exitSvg: !!document.querySelector('.pause-exit svg'),
      overflow: (() => { const m = document.querySelector('.pause-menu'); return m ? m.scrollWidth - m.clientWidth : -1; })(),
      labels: entries.map(e => e.querySelector('.pe-label')?.childNodes[0]?.textContent?.trim())
    };
  });
  const expected = ['profile', 'team', 'bag', 'dex', 'story', 'world', 'quest', 'daily', 'arena', 'egg', 'achievement', 'shop', 'save', 'help'];
  check(`${tag}：14 个功能入口齐全`, JSON.stringify(info.keys) === JSON.stringify(expected), info.keys);
  check(`${tag}：功能入口均为 SVG 图标`, info.entrySvgs === expected.length, info.entrySvgs);
  check(`${tag}：图标尺寸一致且可见`, info.iconSizes.every(s => s && s.w >= 16 && s.h >= 16 && s.w === s.h), info.iconSizes[0]);
  check(`${tag}：图标无红色背景块`, info.iconBg.every(bg => bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent'), info.iconBg[0]);
  check(`${tag}：标题/设置/关闭/退出图标齐全`, info.titleSvg && info.settingSvgs === 2 && info.closeSvg && info.exitSvg,
    { title: info.titleSvg, settings: info.settingSvgs, close: info.closeSvg, exit: info.exitSvg });
  check(`${tag}：暂停面板无横向溢出`, info.overflow <= 1, info.overflow);
  check(`${tag}：入口文字未变化`, JSON.stringify(info.labels) === JSON.stringify(['名片', '队伍', '背包', '图鉴', '主线', '世界志', '主线任务', '每日任务', '竞技场', '孵化', '成就', '商店', '存档', '说明']), info.labels);
  return info;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const errors = [];
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  desktop.on('pageerror', e => errors.push('desktop: ' + e.message));
  await enterGame(desktop, 'PauseIcon' + Date.now());
  await checkPause(desktop, '桌面 1440×1000');
  await desktop.screenshot({ path: 'docs/_pause_desktop.png' });
  const panel = await desktop.$('.pause-menu');
  if (panel) await panel.screenshot({ path: 'docs/_pause_desktop_panel.png' });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  mobile.on('pageerror', e => errors.push('mobile: ' + e.message));
  await enterGame(mobile, 'PauseMobile' + Date.now());
  await checkPause(mobile, '手机 390×844');
  await mobile.screenshot({ path: 'docs/_pause_mobile.png' });

  check('零页面运行时错误', errors.length === 0, errors);
  console.log(`\n=== PAUSE ICON CHECK ${R.filter(x => x.ok).length}/${R.length} PASS ===`);
  await browser.close();
  process.exit(R.every(x => x.ok) ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
