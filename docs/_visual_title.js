/* 登录 / 注册 / 角色创建页视觉 E2E
 * 验证：Agnes 背景图铺底 / 卡片紧凑不占位 / 按钮触摸目标 / 输入与切换可用 /
 *       移动端无溢出 / 零 JS 错误。
 * 依赖：5180 + 3001。运行：node docs/_visual_title.js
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
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
  await sleep(500);
  const intro = await page.evaluate(() => {
    const screen = document.querySelector('.title-screen');
    const card = document.querySelector('.title-card');
    const frame = document.querySelector('.frame.title-frame');
    const btn = document.querySelector('.title-screen .bigbtn.primary');
    const box = e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      bg: screen ? getComputedStyle(screen).backgroundImage : '',
      bgSize: screen ? getComputedStyle(screen).backgroundSize : '',
      card: card ? box(card) : null, frame: frame ? box(frame) : null, btn: btn ? box(btn) : null,
      introHidden: !document.querySelector('.controls-help') && !document.querySelector('.game-intro'),
      scrollW: document.documentElement.scrollWidth, vw: window.innerWidth
    };
  });
  check('Agnes 背景图已铺满标题屏', /(?:title_bg(?:_ink|_sky)?|bg_home_b)\.png/.test(intro.bg) && /cover/.test(intro.bgSize),
    { img: intro.bg.slice(0, 100), size: intro.bgSize });
  check('入口画框进入沉浸模式且页脚已移除', !!intro.frame && intro.introHidden, intro.introHidden);
  check('首页卡片紧凑（高度≤画框 65%）', !!intro.card && !!intro.frame && intro.card.h <= intro.frame.h * 0.65,
    { cardH: intro.card?.h, frameH: intro.frame?.h });
  check('开始按钮触摸目标≥40px', !!intro.btn && intro.btn.w >= 100 && intro.btn.h >= 40, intro.btn);
  check('桌面登录页无横向溢出', intro.scrollW <= intro.vw, { sw: intro.scrollW, vw: intro.vw });
  await page.screenshot({ path: 'docs/_title_visual_intro.png' });

  // 账号页：登录/注册切换 + 两个输入框 + 启用的提交按钮
  await page.evaluate(() => { const b = document.querySelector('.title-screen .bigbtn.primary'); if (b) b.click(); });
  await sleep(200);
  const account = await page.evaluate(() => {
    const modes = [...document.querySelectorAll('.account-mode .bigbtn')].map(b => b.textContent);
    const fields = [...document.querySelectorAll('.title-actions .login-input')];
    const submit = document.querySelector('.account-submit');
    const card = document.querySelector('.title-card');
    return { modes, inputs: fields.length, disabled: submit?.disabled, cardH: card ? Math.round(card.getBoundingClientRect().height) : -1 };
  });
  check('账号页登录/注册切换可用', account.modes.length === 2 && account.modes.join('/').includes('登录') && account.modes.join('/').includes('注册'), account.modes);
  check('账号页两个输入框齐全', account.inputs === 2, account.inputs);
  check('账号页卡片高度在单屏内（≤560px）', account.cardH > 0 && account.cardH <= 560, account.cardH);
  await page.fill('.title-actions .login-input', '视觉验证' + Date.now());
  const fields = await page.$$('.title-actions .login-input');
  await fields[1].fill('1234');
  await sleep(120);
  const enabled = await page.evaluate(() => !document.querySelector('.account-submit').disabled);
  check('填写后提交按钮启用', enabled);
  await page.screenshot({ path: 'docs/_title_visual_account.png' });

  // 角色创建页（autostart 兼容入口直达）
  const create = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  create.on('pageerror', e => errors.push('CREATE PAGE: ' + String(e)));
  await create.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(500);
  const createInfo = await create.evaluate(() => {
    const card = document.querySelector('.title-card');
    return {
      title: document.querySelector('.title-subtitle')?.textContent || '',
      inputs: document.querySelectorAll('.login-input').length,
      genders: document.querySelectorAll('.gender-opt').length,
      cardH: card ? Math.round(card.getBoundingClientRect().height) : -1,
      scrollW: document.documentElement.scrollWidth, vw: window.innerWidth
    };
  });
  check('角色创建页入口正常（含形象选择）', /新建角色/.test(createInfo.title) && createInfo.genders === 2, createInfo);
  check('角色创建页无横向溢出', createInfo.scrollW <= createInfo.vw, createInfo);
  await create.screenshot({ path: 'docs/_title_visual_create.png' });

  // 移动端：无溢出、按钮够大、背景图生效
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  mobile.on('pageerror', e => errors.push('MOBILE PAGE: ' + String(e)));
  await mobile.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded' });
  await sleep(500);
  const m = await mobile.evaluate(() => {
    const btn = document.querySelector('.title-screen .bigbtn.primary');
    const card = document.querySelector('.title-card');
    const r = btn?.getBoundingClientRect(), cr = card?.getBoundingClientRect();
    return {
      btn: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
      cardH: cr ? Math.round(cr.height) : -1,
      bg: getComputedStyle(document.querySelector('.title-screen')).backgroundImage,
      scrollW: document.documentElement.scrollWidth, vw: window.innerWidth,
      frameH: Math.round(document.querySelector('.frame.title-frame').getBoundingClientRect().height)
    };
  });
  check('移动端背景图生效', /(?:title_bg(?:_ink|_sky)?|bg_home_b)\.png/.test(m.bg));
  check('移动端无横向溢出', m.scrollW <= m.vw, { sw: m.scrollW, vw: m.vw });
  check('移动端按钮触摸目标≥40px', !!m.btn && m.btn.h >= 40 && m.btn.w >= 120, m.btn);
  check('移动端卡片不占满全屏', m.cardH < m.frameH * 0.6, { cardH: m.cardH, frameH: m.frameH });
  await mobile.screenshot({ path: 'docs/_title_visual_mobile.png' });

  check('零 JS 错误', errors.length === 0, errors.slice(0, 4));
  const passed = R.filter(r => r.pass).length;
  console.log(`\n=== TITLE VISUAL: ${passed}/${R.length} PASS ===`);
  await browser.close();
  process.exit(passed === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
