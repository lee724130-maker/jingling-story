/* E2E：记住登录态（刷新/重开直达选角页）
 * 验证：登录后刷新直达选角页且无需重新登录 / 账号token保留 / 角色token已清 /
 *       切换账号后登录态清空回到开始页 / 删除角色按钮有二次确认。
 * 依赖：5180 + 3001。运行：node docs/_e2e_remember_login.js
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  const username = '记住登录' + Date.now();
  await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);

  // 注册新账号（进入创建角色页）
  await page.click('.bigbtn.primary'); await sleep(250);
  const regBtn = await page.$$('.account-mode .bigbtn');
  if (regBtn[1]) await regBtn[1].click();
  await page.fill('.login-input', username);
  const pw = await page.$$('input[type=password]');
  if (pw[0]) await pw[0].fill('pass1234');
  await page.click('.account-submit'); await sleep(600);
  check('注册后进入创建角色页', !!(await page.$('.title-card-create')));

  // 创建一个角色
  await page.fill('.role-form .login-input', '记忆角色' + Date.now());
  const createBtn = await page.$$('.role-form .bigbtn.primary');
  if (createBtn[0]) await createBtn[0].click();
  await sleep(1200);
  for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(120); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 10; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(100); }
  await sleep(400);

  // 退出到角色选择（保留账号 token，清角色 token）
  await page.click('.menu-toggle'); await sleep(250);
  await page.click('.pause-exit'); await sleep(600);
  check('退出后到达选角页', !!(await page.$('.title-card-select')));

  // 核心：刷新页面，应记住登录直达选角页
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(900);
  const afterReload = await page.evaluate(() => ({
    card: document.querySelector('.title-card')?.className || '',
    text: document.querySelector('.title-card')?.innerText || '',
    accountToken: !!localStorage.getItem('jingling_account_token'),
    roleToken: !!localStorage.getItem('jingling_token'),
    inputs: document.querySelectorAll('.login-input').length
  }));
  check('刷新后直达选角页无需重新登录', /title-card-select/.test(afterReload.card), afterReload);
  check('刷新后账号token保留', afterReload.accountToken, afterReload);
  check('刷新后角色token清空（停在选角页）', !afterReload.roleToken, afterReload);

  // 删除按钮二次确认
  const delBtn = await page.$('.char-del');
  check('角色卡片有删除按钮', !!delBtn);
  if (delBtn) {
    await delBtn.click(); await sleep(200);
    const confirm = await page.$('.char-del-confirm');
    check('点击删除弹出二次确认', !!confirm);
    if (confirm) {
      const cancel = await page.$('.char-del-no');
      if (cancel) { await cancel.click(); await sleep(150); }
      check('取消删除后角色仍在', !!(await page.$('.char-card')));
    }
  }

  // 切换账号后登录态清空
  await page.evaluate(() => { const bs = [...document.querySelectorAll('.title-actions-row .bigbtn')]; const b = bs.find(x => (x.textContent || '').includes('切换账号')); if (b) b.click(); });
  await sleep(400);
  const switched = await page.evaluate(() => ({
    intro: !!document.querySelector('.title-card-intro'),
    accountToken: !!localStorage.getItem('jingling_account_token')
  }));
  check('切换账号后清空登录态回开始页', switched.intro && !switched.accountToken, switched);

  check('零页面错误', errors.length === 0, errors.slice(0, 5));
  await browser.close();
  const pass = R.filter(r => r.pass).length;
  console.log(`\n===== REMEMBER LOGIN E2E: ${pass}/${R.length} PASS =====`);
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('E2E 崩溃:', e); process.exit(2); });
