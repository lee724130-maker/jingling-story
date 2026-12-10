/* 面板布局审计：逐面板在多分辨率下采集尺寸占比 / 横向溢出 / 裁切 / 页面滚动。
 * 只诊断不改代码。运行：node docs/_panel_layout_audit.js
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PANELS = [
  ['team', '队伍'], ['dex', '图鉴'], ['bag', '背包'], ['daily', '每日每周'],
  ['quest', '主线任务'], ['shop', '商店'], ['world', '世界志'], ['story', '剧情'],
  ['achievement', '成就'], ['arena', '竞技场'], ['egg', '孵化'], ['profile', '名片']
];
const VPC = [
  { name: 'desktop-1024', w: 1024, h: 768, maxW: 88 },
  { name: 'wide-1600', w: 1600, h: 900, maxW: 88 },
  { name: 'mobile-375', w: 375, h: 812, maxW: 96 },
  { name: 'mobile-320', w: 320, h: 640, maxW: 96 }
];

async function boot(page, user) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(250);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(450);
  await page.fill('.login-input', user);
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(350);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); bs[bs.length - 1].click(); });
  await sleep(1000);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(180);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(650);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);
}

async function metrics(page) {
  return page.evaluate(() => {
    const box = document.querySelector('.panel-box');
    if (!box) return { noPanel: true, pageOverflowX: document.documentElement.scrollWidth > innerWidth + 1 };
    const br = box.getBoundingClientRect();
    const all = [...box.querySelectorAll('*')];
    const label = e => (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : e.tagName.toLowerCase());
    const overflowX = all.filter(e => e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0
      && !['auto', 'scroll'].includes(getComputedStyle(e).overflowX)).slice(0, 6).map(label);
    const clipped = all.filter(e => e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 0
      && getComputedStyle(e).overflowY === 'hidden').slice(0, 6).map(label);
    const body = box.querySelector('.panel-body');
    return {
      w: Math.round(br.width), h: Math.round(br.height),
      pctW: Math.round(br.width / innerWidth * 100), pctH: Math.round(br.height / innerHeight * 100),
      bodyScroll: body ? body.scrollHeight > body.clientHeight + 2 : null,
      overflowX, clipped,
      pageOverflowX: document.documentElement.scrollWidth > innerWidth + 1
    };
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1 });
  await boot(page, '面板审计' + Date.now());
  const report = {};
  for (const vp of VPC) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await sleep(300);
    report[vp.name] = {};
    for (const [key, label] of PANELS) {
      try {
        await page.evaluate(() => { const b = document.querySelector('.menu-toggle'); if (b) b.click(); });
        await sleep(200);
        const entry = await page.$(`.pause-entry[data-menu="${key}"]`);
        if (!entry) { report[vp.name][key] = { error: '入口不存在' }; continue; }
        await entry.click();
        await sleep(420);
        report[vp.name][key] = await metrics(page);
        // 关键截图：桌面/手机各存队伍、图鉴、任务
        if ((vp.name === 'desktop-1024' || vp.name === 'mobile-375') && ['team', 'dex', 'daily'].includes(key)) {
          await page.screenshot({ path: `docs/_audit_${key}_${vp.name}.png` });
        }
        await page.keyboard.press('Escape');
        await sleep(260);
        // 兜底：Esc 没关则点关闭按钮
        if (await page.$('.panel-box')) {
          await page.evaluate(() => { const b = document.querySelector('.panel-box .iconbtn'); if (b) b.click(); });
          await sleep(200);
        }
      } catch (e) {
        report[vp.name][key] = { error: String(e).slice(0, 100) };
      }
    }
  }
  require('fs').writeFileSync('docs/_panel_audit.json', JSON.stringify(report, null, 2));
  console.log('=== PANEL LAYOUT AUDIT ===');
  for (const [vp, data] of Object.entries(report)) {
    console.log('\n-- ' + vp + ' --');
    for (const [key, m] of Object.entries(data)) {
      if (m.noPanel || m.error) { console.log(key.padEnd(12), 'NO PANEL/ERR', m.error || ''); continue; }
      const flags = [];
      if (m.pctW >= vp.maxW) flags.push('WIDE');
      if (m.pageOverflowX) flags.push('PAGE-OVERFLOW-X');
      if (m.overflowX?.length) flags.push('X:' + m.overflowX.join(','));
      if (m.clipped?.length) flags.push('CLIP:' + m.clipped.join(','));
      console.log(key.padEnd(12), `${m.pctW}%×${m.pctH}%`.padEnd(10), flags.join(' | ') || 'ok');
    }
  }
  await browser.close();
})();
