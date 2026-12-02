/* 单屏无滚动专项验收：覆盖入口/账号/创建/主页/副本/战斗/面板 × 6 视口
 * 核心断言：documentElement.scrollHeight <= clientHeight（页面不出现滚动条）
 * 运行：node docs/_visual_noscroll.js （需 5180 + 3001）
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

const VPS = [
  { key: '桌面1920', w: 1920, h: 1080 },
  { key: '笔记本1366', w: 1366, h: 768 },
  { key: '小笔记本1280', w: 1280, h: 720 },
  { key: 'iPad竖', w: 768, h: 1024 },
  { key: '手机390', w: 390, h: 844 },
  { key: '小手机375', w: 375, h: 667 }
];

const noScroll = async page => await page.evaluate(() => {
  const d = document.documentElement;
  return { sh: d.scrollHeight, ch: d.clientHeight, ok: d.scrollHeight <= d.clientHeight + 1 };
});

// 进入游戏（复用已验证的 autostart 兼容流程）
async function enterGame(page, label) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.fill('.login-input', label);
  await page.click('.bigbtn.primary'); await sleep(300);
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
  for (const vp of VPS) {
    const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));

    // 入口链路（正常无 autostart 流程）
    await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
    await sleep(200);
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(400);

    let m = await noScroll(page);
    check(vp.key + ' 入口页无滚动', m.ok, m);
    await page.click('.bigbtn.primary'); await sleep(250);
    m = await noScroll(page);
    check(vp.key + ' 登录注册页无滚动', m.ok, m);
    await page.evaluate(() => { const bs = [...document.querySelectorAll('.account-mode .bigbtn')]; if (bs[1]) bs[1].click(); });
    await sleep(120);
    m = await noScroll(page);
    check(vp.key + ' 注册态无滚动', m.ok, m);

    await page.fill('.login-input', '单屏' + Date.now());
    await page.fill('input[type="password"]', 'pass1234');
    await page.click('.account-submit'); await sleep(500);
    m = await noScroll(page);
    check(vp.key + ' 角色创建页无滚动', m.ok, m);

    // 游戏内链路
    await enterGame(page, '单屏游戏' + Date.now());
    m = await noScroll(page);
    check(vp.key + ' 主页无滚动', m.ok, m);

    if (!(await page.$('.scene-spot[data-key="explore"]'))) {
      check(vp.key + ' 游戏已进入主页', false, { msg: '未找到探索热点' });
      await page.close(); continue;
    }
    await page.click('.scene-spot[data-key="explore"]'); await sleep(350);
    m = await noScroll(page);
    check(vp.key + ' 副本选择页无滚动', m.ok, m);
    await page.click('.ds-card:not(:disabled)'); await sleep(350);
    m = await noScroll(page);
    check(vp.key + ' 副本探索页无滚动', m.ok, m);

    await page.evaluate(() => window.__game && window.__game.startBattle && window.__game.startBattle(5, 5));
    await sleep(900);
    m = await noScroll(page);
    check(vp.key + ' 对战页无滚动', m.ok, m);
    await page.keyboard.press('Escape'); await sleep(250);

    if (await page.$('.menu-toggle')) {
      await page.click('.menu-toggle'); await sleep(250);
      m = await noScroll(page);
      check(vp.key + ' 暂停菜单无滚动', m.ok, m);
      await page.keyboard.press('Escape'); await sleep(200);
    }
    check(vp.key + ' 零 JS 错误', errors.length === 0, errors);
    await page.close();
  }
  await browser.close();
  const pass = R.filter(r => r.pass).length;
  console.log(`\nNO-SCROLL CHECK: ${pass}/${R.length} PASS`);
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
