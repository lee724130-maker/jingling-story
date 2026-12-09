/* 第六世代副本选择界面视觉验收：三关 + 第三道馆的解锁态与场景卡片。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 2 });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = '关卡视觉' + Date.now();
  await page.fill('.login-input', user); await sleep(150);
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(400);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); const b = bs[bs.length-1]; if (b) b.click(); });
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }

  // 注入：三关全通 flag + 全章已读，使所有关卡卡片解锁
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.progress.flags = [...new Set([...(save.progress.flags || []),
      'balance:pp_v2', 'story:growth:read', 'story:dojo_triumph:read', 'story:ember_call:read',
      'story:together_again:read', 'boss:frost_trial:cleared', 'boss:meteor_trial:cleared', 'boss:dawn_trial:cleared'])];
    await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version: r.data.version, data: save })
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1200);

  // 找到副本入口按钮（中文），点击
  const btns = await page.$$('button, .bigbtn, .navbtn, .tab');
  for (const b of btns) {
    const t = (await b.textContent() || '').trim();
    if (t.includes('副本')) { await b.evaluate(el => el.click()); break; }
  }
  await sleep(800);
  // 滚动副本列表容器到底部，露出第六世代三关 + 第三道馆
  await page.evaluate(() => {
    const cands = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 300);
    cands.forEach(e => { e.scrollTop = e.scrollHeight; });
    window.scrollTo(0, document.body.scrollHeight);
  });
  await sleep(500);
  const cardTexts = await page.evaluate(() => [...document.querySelectorAll('[class*="dungeon"]')].map(e => e.textContent.trim().slice(0,24)).filter(Boolean));
  console.log('副本卡片:', JSON.stringify(cardTexts.slice(0,30)));
  await page.screenshot({ path: 'docs/_gen6_dungeons_bottom.png' });
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
