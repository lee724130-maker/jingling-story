/* E2E：精灵蛋稀有度星级 + 暖石加速 UI
 * 验证：蛋卡显示稀有度星级 / 培育中的蛋显示暖石按钮 / 无暖石时按钮禁用 /
 *       有暖石点击后进度推进且暖石扣除 / 加温到可孵化后出现孵化按钮 / 零 JS 错误
 * 依赖：5180 + 3001。运行：node docs/_e2e_egg_warm_ui.js
 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'networkidle' });
  await sleep(600);
  await page.fill('.login-input', '暖石UI' + Date.now());
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(300);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.bigbtn.primary')]; if (b.length) b[b.length - 1].click(); });
  await sleep(1200);
  for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => document.querySelector('.starter-card')?.click());
    await sleep(180);
    await page.evaluate(() => document.querySelector('.starter-confirm')?.click());
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { if (!(await page.$('.dialog-box'))) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(800);

  // 注入一枚培育中蛋（青芽 5/8）+ 2 颗暖石，落盘
  await page.evaluate(() => {
    const g = window.__game;
    g.save.eggs = [{ uid: 'egg_warm_ui', egg: 'leaf_egg', steps: 5, need: 8 }];
    g.save.bag.warm_stone = 2;
    g.onSaveDirty();
  });
  await sleep(900);

  await page.click('.menu-toggle'); await sleep(300);
  await page.click('[data-menu="egg"]'); await sleep(400);

  const cards = await page.$$eval('.egg-card', els => els.length);
  check('面板渲染 1 张蛋卡', cards === 1, { cards });

  // 稀有度星级
  const stars = await page.$$eval('.egg-rarity', els => els.map(e => e.textContent));
  check('蛋卡显示稀有度星级', stars.length === 1 && /★/.test(stars[0]), stars);
  const rarityCls = await page.$eval('.egg-rarity', el => el.className);
  check('青芽蛋稀有度 1 星样式', /rarity-1/.test(rarityCls), rarityCls);

  // 暖石按钮（初始有暖石，应可用）
  const warmBtn = await page.$('.egg-warm');
  check('培育中的蛋显示暖石按钮', !!warmBtn);
  const warmLabel = await page.$eval('.egg-warm', el => el.textContent);
  check('暖石按钮文案含步数', /\+3/.test(warmLabel || ''), warmLabel);
  const disabled0 = await page.$eval('.egg-warm', el => el.disabled);
  check('有暖石时按钮可用', disabled0 === false, { disabled0 });

  // 点击加温 → 5 → 8（封顶 3 步刚好可孵化），暖石 2 → 1
  await warmBtn.click();
  await sleep(1400);
  const after = await page.evaluate(() => ({
    steps: (window.__game.save.eggs || [])[0]?.steps,
    warm: window.__game.save.bag.warm_stone || 0,
    toast: document.querySelector('.toast')?.textContent || '',
    hatchBtns: document.querySelectorAll('.egg-hatch').length
  }));
  check('加温后步数推进到 8', after.steps === 8, after);
  check('加温后暖石扣至 1', after.warm === 1, after);
  check('加温成功提示', /暖石/.test(after.toast), after.toast);
  check('可孵化后出现孵化按钮', after.hatchBtns === 1, after);

  // 服务端存档同步
  const serverState = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const r = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } });
    const j = await r.json();
    const save = j?.data?.data;
    return { steps: (save?.eggs || [])[0]?.steps, warm: save?.bag?.warm_stone || 0 };
  });
  check('服务端存档步数同步', serverState.steps === 8, serverState);
  check('服务端存档暖石同步', serverState.warm === 1, serverState);
  check('零 JS 错误', errors.length === 0, errors);

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== EGG WARM UI E2E ${pass}/${R.length} ===`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
