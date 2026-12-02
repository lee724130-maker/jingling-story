/* 账号密码 + 账号下多角色隔离 E2E
 * 验证：开始页 → 账号登录/注册 → 账号角色列表/创建角色 → 游戏 /
 *       不同账号角色完全隔离 / 密码错误拒绝 / 刷新回开始页 /
 *       场景信息组件已移除 / 左上角出战徽框只显示当前精灵与顺序。
 * 运行：node docs/_e2e_characters.js （需 5180 + 3001 在跑）
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, ok, extra) {
  R.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra === undefined ? '' : ' ' + JSON.stringify(extra)));
}

async function clickText(page, selector, text) {
  const btns = await page.$$(selector);
  for (const b of btns) {
    const t = (await b.textContent()) || '';
    if (t.includes(text)) { await b.click(); return true; }
  }
  return false;
}

async function clearDialogs(page) {
  for (let i = 0; i < 14; i++) {
    if (await page.$('.starter-box')) break;
    await page.keyboard.press('Enter'); await sleep(140);
  }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(220);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(600);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(300);
}

async function submitAccount(page, mode, username, password) {
  await clickText(page, '.account-mode .bigbtn', mode === 'register' ? '注册' : '登录');
  const inputs = await page.$$('.account-submit');
  void inputs;
  const fields = await page.$$('.title-actions .login-input');
  await fields[0].fill(username);
  await fields[1].fill(password);
  await page.click('.account-submit');
  await sleep(700);
}

async function createRole(page, name, female) {
  await page.fill('.title-actions .login-input', name);
  const btns = await page.$$('.gender-pick .bigbtn');
  for (const b of btns) {
    const t = await b.textContent();
    if (t && t.includes(female ? '女生' : '男生')) { await b.click(); break; }
  }
  await page.click('.account-submit');
  await sleep(1100);
  await clearDialogs(page);
}

async function exitToSelect(page) {
  await page.click('.menu-in-frame'); await sleep(220);
  await page.click('.pause-exit'); await sleep(500);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const suffix = Date.now().toString().slice(-6);
  const accountA = 'acctA' + suffix, accountB = 'acctB' + suffix;
  const roleA1 = '甲一' + suffix, roleA2 = '甲二' + suffix, roleB1 = '乙一' + suffix;
  const password = 'pass1234';

  await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);

  const intro = await page.evaluate(() => ({
    text: document.querySelector('.title-card')?.innerText || '',
    inputs: document.querySelectorAll('.login-input').length,
    buttons: document.querySelectorAll('.bigbtn').length
  }));
  check('开始页只有开始游戏入口', intro.text.includes('开始游戏')
    && !intro.text.includes('新建角色') && intro.inputs === 0 && intro.buttons === 1, intro);
  await page.screenshot({ path: 'docs/_char_intro.png' });

  await clickText(page, '.title-screen .bigbtn', '开始游戏');
  await sleep(300);
  const accountPage = await page.evaluate(() => ({
    title: document.querySelector('.title-subtitle')?.textContent || '',
    inputs: document.querySelectorAll('.title-actions .login-input').length,
    modes: [...document.querySelectorAll('.account-mode .bigbtn')].map(b => b.textContent)
  }));
  check('账号页提供登录与注册且都要密码', accountPage.title === '账号登录 / 注册'
    && accountPage.inputs === 2 && accountPage.modes.includes('登录') && accountPage.modes.includes('注册'), accountPage);
  await page.screenshot({ path: 'docs/_char_account.png' });

  await submitAccount(page, 'register', accountA, password);
  const newAccountCreate = await page.evaluate(() => ({
    title: document.querySelector('.title-subtitle')?.textContent || '',
    submit: !!document.querySelector('.account-submit'),
    gender: document.querySelectorAll('.gender-pick .bigbtn').length
  }));
  check('注册后无角色直接进入新建角色页', newAccountCreate.title === '新建角色'
    && newAccountCreate.submit && newAccountCreate.gender === 2, newAccountCreate);
  await page.screenshot({ path: 'docs/_char_create.png' });

  await createRole(page, roleA1, false);
  check('账号A创建首个角色后进入游戏', !!(await page.$('.team-rail')) && !!(await page.evaluate(() => !!window.__game)));

  const removed = await page.evaluate(() => ({
    status: !!document.querySelector('.scene-status'),
    greeting: !!document.querySelector('.scene-greeting'),
    text: document.body.innerText
  }));
  check('底部三枚信息组件已移除', !removed.status);
  check('场景顶部村名与提示已移除', !removed.greeting
    && !removed.text.includes('点击场景中的物件开始冒险'));
  const rail = await page.evaluate(() => {
    const el = document.querySelector('.team-rail');
    const r = el?.getBoundingClientRect();
    const save = window.__game.save;
    return {
      exists: !!el, w: r && Math.round(r.width), h: r && Math.round(r.height),
      order: el?.querySelector('.tr-order')?.textContent || '',
      bg: el ? getComputedStyle(el).backgroundColor : '',
      slots: document.querySelectorAll('.team-rail .tr-slot').length,
      railRight: r && Math.round(r.right),
      minSpotLeft: Math.min(...[...document.querySelectorAll('.home-scene .scene-spot')]
        .map(s => Math.round(s.getBoundingClientRect().left)))
    };
  });
  check('左上角出战徽框紧凑且不遮挡热点', rail.exists && rail.w <= 100 && rail.h <= 100
    && /rgba\(255, 255, 255, 0\./.test(rail.bg) && rail.slots === 0 && rail.order === '1/6'
    && rail.railRight <= rail.minSpotLeft, rail);
  await page.screenshot({ path: 'docs/_char_game.png' });

  await exitToSelect(page);
  const selectA1 = await page.evaluate(() => ({
    title: document.querySelector('.title-subtitle')?.textContent || '',
    text: document.querySelector('.title-card')?.innerText || '',
    cards: document.querySelectorAll('.char-card').length
  }));
  check('退出游戏回到当前账号的角色列表', selectA1.title === '选择角色'
    && selectA1.cards === 1 && selectA1.text.includes(roleA1), selectA1);
  await page.screenshot({ path: 'docs/_char_select.png' });

  await clickText(page, '.title-actions-row .bigbtn', '新建角色');
  await sleep(300);
  await createRole(page, roleA2, true);
  await exitToSelect(page);
  const selectA2 = await page.evaluate(() => ({
    cards: document.querySelectorAll('.char-card').length,
    text: document.querySelector('.title-card')?.innerText || ''
  }));
  check('同一账号可保存多个角色', selectA2.cards === 2
    && selectA2.text.includes(roleA1) && selectA2.text.includes(roleA2), selectA2);

  // 切换账号：账号B 不能看到账号A的角色
  await clickText(page, '.title-actions-row .bigbtn', '切换账号');
  await sleep(300);
  await clickText(page, '.title-screen .bigbtn', '开始游戏');
  await sleep(250);
  await submitAccount(page, 'register', accountB, password);
  await createRole(page, roleB1, false);
  await exitToSelect(page);
  const selectB = await page.evaluate(() => ({
    text: document.querySelector('.title-card')?.innerText || '',
    cards: document.querySelectorAll('.char-card').length,
    accountName: window.localStorage.getItem('jingling_account_token') ? true : false
  }));
  check('账号B只能看到自己的角色', selectB.cards === 1
    && selectB.text.includes(roleB1) && !selectB.text.includes(roleA1)
    && !selectB.text.includes(roleA2), selectB);

  // 账号A 密码登录：角色列表回到 A 的两个角色
  await clickText(page, '.title-actions-row .bigbtn', '切换账号');
  await sleep(250);
  await clickText(page, '.title-screen .bigbtn', '开始游戏');
  await sleep(250);
  await submitAccount(page, 'login', accountA, password);
  const selectALogin = await page.evaluate(() => ({
    title: document.querySelector('.title-subtitle')?.textContent || '',
    text: document.querySelector('.title-card')?.innerText || '',
    cards: document.querySelectorAll('.char-card').length
  }));
  check('密码登录恢复账号A的角色列表', selectALogin.title === '选择角色'
    && selectALogin.cards === 2 && selectALogin.text.includes(roleA1)
    && selectALogin.text.includes(roleA2), selectALogin);

  // 错误密码必须被拒绝
  await clickText(page, '.title-actions-row .bigbtn', '切换账号');
  await sleep(250);
  await clickText(page, '.title-screen .bigbtn', '开始游戏');
  await sleep(250);
  await submitAccount(page, 'login', accountA, 'wrongpass');
  const wrongPass = await page.evaluate(() => ({
    stillAccount: !!document.querySelector('.account-mode'),
    error: document.querySelector('.title-error')?.textContent || ''
  }));
  check('错误密码无法登录', wrongPass.stillAccount && wrongPass.error.includes('密码错误'), wrongPass);

  // 切换账号后已清 token：刷新回开始页，需重新登录
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(600);
  const afterReload = await page.evaluate(() => ({
    text: document.querySelector('.title-card')?.innerText || '',
    inputs: document.querySelectorAll('.login-input').length,
    accountToken: !!localStorage.getItem('jingling_account_token'),
    roleToken: !!localStorage.getItem('jingling_token')
  }));
  check('切换账号后刷新回开始页且无登录态', afterReload.text.includes('开始游戏')
    && afterReload.inputs === 0 && !afterReload.accountToken && !afterReload.roleToken, afterReload);

  check('零页面运行时错误', errors.length === 0, errors);
  console.log(`\n=== CHARACTER E2E ${R.filter(x => x.ok).length}/${R.length} PASS ===`);
  await browser.close();
  process.exit(R.every(x => x.ok) ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
