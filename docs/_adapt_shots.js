/* 生成关键视口适配截图，用于人工核对视觉效果 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox'] });
  const cases = [
    { key: 'desktop', w: 1920, h: 1080 },
    { key: 'laptop', w: 1280, h: 720 },
    { key: 'landscape', w: 812, h: 375 }
  ];
  for (const c of cases) {
    const page = await browser.newPage({ viewport: { width: c.w, height: c.h } });
    await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
    await sleep(200);
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(400);
    await page.click('.bigbtn.primary'); await sleep(300);
    await page.screenshot({ path: `docs/_adapt_${c.key}_login.png` });
    console.log(`docs/_adapt_${c.key}_login.png`);
    if (c.key === 'landscape') {
      await page.evaluate(() => { const bs = [...document.querySelectorAll('.account-mode .bigbtn')]; if (bs[1]) bs[1].click(); });
      await sleep(150);
      await page.fill('.login-input', '适配核对' + Date.now());
      await page.fill('input[type="password"]', 'pass1234');
      await page.click('.account-submit'); await sleep(1100);
      await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(700);
      await page.screenshot({ path: 'docs/_adapt_landscape_select.png' });
      console.log('docs/_adapt_landscape_select.png');
    }
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
