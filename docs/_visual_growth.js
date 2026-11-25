/* 养成深化视觉验收：详情面板（有效属性+性格+技能机学习）+ 商店技能机截图 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 1050 } });
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = '养成视觉' + Date.now();
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  const starter = await page.$('.starter-box');
  if (starter) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(300);
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const getR = await fetch('/api/player/save', { headers: H }).then(r => r.json());
    const save = JSON.parse(JSON.stringify(getR.data.data));
    save.team[0].nature = '勇敢'; save.team[0].iv = [15,15,15,15];
    save.bag.tm_bolt = 2; save.bag.tm_heal = 1; save.bag.tm_spark = 1;
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H }, body: JSON.stringify({ version: getR.data.version, data: save }) });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);
  await page.click('.menu-toggle'); await sleep(300);
  await page.click('.pause-entry[data-menu="team"]'); await sleep(500);
  await page.evaluate(() => { const c = document.querySelector('.mon-card .mon-card-top'); if (c) c.click(); });
  await sleep(400);
  await page.screenshot({ path: 'docs/_verify_growth_detail.png' });
  await page.click('.tm-toggle'); await sleep(250);
  await page.screenshot({ path: 'docs/_verify_growth_tm.png' });
  console.log('截图已生成: docs/_verify_growth_detail.png / docs/_verify_growth_tm.png');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
