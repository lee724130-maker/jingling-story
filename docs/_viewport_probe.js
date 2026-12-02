/* 视口占用探针：测量各页面在不同视口下是否需要滚动、各区块实际高度
 * 运行：node docs/_viewport_probe.js （需 5180 + 3001）
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const VPS = [
  { name: '桌面 1920x1080', w: 1920, h: 1080 },
  { name: '笔记本 1366x768', w: 1366, h: 768 },
  { name: '小笔记本 1280x720', w: 1280, h: 720 },
  { name: 'iPad竖 768x1024', w: 768, h: 1024 },
  { name: '手机 390x844', w: 390, h: 844 },
  { name: '小手机 375x667', w: 375, h: 667 }
];

async function measure(page, label) {
  return await page.evaluate((label) => {
    const box = s => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom) };
    };
    return {
      label,
      scrollH: document.documentElement.scrollHeight,
      clientH: document.documentElement.clientHeight,
      scrollY: window.scrollY,
      bodyPadTop: getComputedStyle(document.body).paddingTop,
      bodyPadBottom: getComputedStyle(document.body).paddingBottom,
      zoom: getComputedStyle(document.querySelector('#app')).zoom,
      frame: box('.frame'),
      titleCard: box('.title-card'),
      help: box('.controls-help'),
      intro: box('.game-intro'),
      stage: box('.stage')
    };
  }, label);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  for (const vp of VPS) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
    await sleep(200);
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(400);

    const title = await measure(page, vp.name + ' · 入口页');
    console.log(JSON.stringify({ ...title, needScroll: title.scrollH > title.clientH + 1 }));

    // 进入游戏
    const user = '视口探针' + Date.now();
    await page.fill('.login-input', user);
    await page.click('.bigbtn.primary'); await sleep(250);
    const enters = await page.$$('.bigbtn.primary');
    if (enters.length) await enters[enters.length - 1].click();
    await sleep(900);
    for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(120); }
    if (await page.$('.starter-box')) {
      await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
      await sleep(180);
      await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
    }
    await sleep(700);
    for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(100); }
    await sleep(500);
    const home = await measure(page, vp.name + ' · 主页');
    console.log(JSON.stringify({ ...home, needScroll: home.scrollH > home.clientH + 1 }));
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
