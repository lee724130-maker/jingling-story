/* 方向C 养成扩充视觉/交互 E2E：羁绊展示 / 特性胶囊 / 个体洗练锁定 / 技能回忆 /
 *       背包成长分组 / 商店上架 / 截图 / 零页面错误。
 * 运行：node docs/_visual_growth_expansion.js（需 5180 + 3001 在跑）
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
  const page = await browser.newPage({ viewport: { width: 920, height: 1050 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });
  const clickText = async (sel, text) => page.evaluate(({ sel, text }) => {
    const b = [...document.querySelectorAll(sel)].find(x => x.textContent.includes(text));
    if (b) b.click();
    return !!b;
  }, { sel, text });

  console.log('==== GROWTH EXPANSION VISUAL ====');

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = '养成扩充视觉' + Date.now();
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

  // 注入养成状态：羁绊 60 / 特性覆盖 clarity / 学会 bolt / 三种成长道具
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const getR = await fetch('/api/player/save', { headers: H }).then(r => r.json());
    const save = JSON.parse(JSON.stringify(getR.data.data));
    const m = save.team[0];
    m.bond = 60; m.abilityOverride = 'clarity';
    m.iv = [4, 5, 6, 7]; m.skills = ['tackle', 'bolt']; m.pp = [12, 3];
    save.bag.reroll_stone = 3; save.bag.ability_capsule = 3; save.bag.forget_stone = 3;
    save.resources.coins = 5000;
    await fetch('/api/player/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version: getR.data.version, data: save }) });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);

  // 打开队伍详情
  await page.click('.menu-toggle'); await sleep(300);
  await page.click('.pause-entry[data-menu="team"]'); await sleep(500);
  await page.evaluate(() => { const c = document.querySelector('.mon-card .mon-card-top'); if (c) c.click(); });
  await sleep(400);

  const detail = await page.evaluate(() => ({
    open: !!document.querySelector('.mon-detail'),
    rows: [...document.querySelectorAll('.bond-row')].map(x => x.textContent),
    hearts: document.querySelectorAll('.bond-hearts')[0]?.childNodes[0]?.textContent || '',
    ability: document.querySelector('.detail-ability-line')?.textContent || '',
    buttons: [...document.querySelectorAll('.growth-btn')].map(x => x.textContent)
  }));
  check('详情面板打开', detail.open, detail);
  check('羁绊 60 显示 3 颗实心心与 60/100', detail.hearts === '♥♥♥' && detail.rows.some(r => r.includes('60/100')),
    { hearts: detail.hearts, rows: detail.rows });
  check('羁绊加成文案正确（+6.0% / 减伤 4.8%）', detail.rows.some(r => r.includes('伤害 +6.0%') && r.includes('减伤 4.8%')), detail.rows);
  check('个体特性覆盖显示澄明之心与胶囊标记', detail.ability.includes('澄明之心') && detail.ability.includes('胶囊'), detail.ability);
  check('三项成长入口均存在', ['特性胶囊', '遗忘/回忆初始技能', '洗练个体值'].every(t => detail.buttons.some(b => b.includes(t))), detail.buttons);
  await page.screenshot({ path: 'docs/_growth_expansion_detail.png' });

  // 特性胶囊：切换为磐石之躯
  await clickText('.growth-btn', '特性胶囊'); await sleep(250);
  const abilityOpts = await page.evaluate(() => [...document.querySelectorAll('.ability-option')].map(x => x.textContent));
  check('胶囊列出 8 种特性（含物种默认）', abilityOpts.length === 8, { count: abilityOpts.length });
  await clickText('.ability-option', '磐石之躯'); await sleep(700);
  const afterAbility = await page.evaluate(() => ({
    override: window.__game.save.team[0].abilityOverride,
    capsule: window.__game.save.bag.ability_capsule,
    text: document.querySelector('.detail-ability-line')?.textContent || ''
  }));
  check('胶囊切换特性成功并扣库存', afterAbility.override === 'sturdy' && afterAbility.capsule === 2, afterAbility);
  check('详情特性实时刷新', afterAbility.text.includes('磐石之躯'), afterAbility.text);

  // 个体洗练：锁定生命项
  const ivBefore = await page.evaluate(() => [...window.__game.save.team[0].iv]);
  await page.evaluate(() => { const c = document.querySelector('.iv-lock input'); if (c) c.click(); });
  await clickText('.growth-btn', '洗练个体值'); await sleep(800);
  const afterReroll = await page.evaluate(() => ({
    iv: [...window.__game.save.team[0].iv],
    stone: window.__game.save.bag.reroll_stone,
    lockChecked: document.querySelector('.iv-lock input')?.checked
  }));
  check('洗练锁定生命项不变', afterReroll.iv[0] === ivBefore[0] && afterReroll.lockChecked === true,
    { before: ivBefore, after: afterReroll.iv });
  check('洗炼扣除洗练石且未锁定项变化', afterReroll.stone === 2
    && (afterReroll.iv[1] !== ivBefore[1] || afterReroll.iv[2] !== ivBefore[2] || afterReroll.iv[3] !== ivBefore[3]),
    { before: ivBefore, after: afterReroll.iv, stone: afterReroll.stone });
  await page.screenshot({ path: 'docs/_growth_expansion_reroll.png' });

  // 技能回忆
  await clickText('.growth-btn', '遗忘/回忆初始技能'); await sleep(800);
  const afterReset = await page.evaluate(() => ({
    skills: [...window.__game.save.team[0].skills],
    pp: [...window.__game.save.team[0].pp],
    stone: window.__game.save.bag.forget_stone,
    chips: [...document.querySelectorAll('.skill-chip')].map(x => x.textContent)
  }));
  check('技能回忆回物种默认池', JSON.stringify(afterReset.skills) === JSON.stringify(['tackle', 'ember']), afterReset.skills);
  check('回忆后 PP 全满并扣遗忘石', JSON.stringify(afterReset.pp) === JSON.stringify([45, 25]) && afterReset.stone === 2, afterReset);
  check('详情技能标签实时刷新', afterReset.chips.some(s => s.includes('火星')), afterReset.chips);

  // 背包成长分组
  await page.evaluate(() => { const b = document.querySelector('.btn-back'); if (b) b.click(); });
  await sleep(200);
  await page.evaluate(() => { const b = document.querySelector('.iconbtn'); if (b) b.click(); });
  await sleep(200);
  await page.click('.menu-toggle'); await sleep(250);
  await page.click('.pause-entry[data-menu="bag"]'); await sleep(400);
  const bag = await page.evaluate(() => ({
    group: [...document.querySelectorAll('.bag-group-title')].map(x => x.textContent),
    names: [...document.querySelectorAll('.bag-row')].map(x => x.textContent)
  }));
  check('背包显示养成成长分组', bag.group.some(g => g.includes('养成成长')), bag.group);
  check('背包列出三种成长道具', ['洗练石','特性胶囊','遗忘石'].every(n => bag.names.some(x => x.includes(n))));

  // 商店上架
  await page.evaluate(() => { const b = document.querySelector('.iconbtn'); if (b) b.click(); });
  await sleep(200);
  await page.click('.menu-toggle'); await sleep(250);
  await page.click('.pause-entry[data-menu="shop"]'); await sleep(400);
  const shop = await page.evaluate(() => [...document.querySelectorAll('.shop-name')].map(x => x.textContent));
  check('商店上架三种成长道具', ['洗练石','特性胶囊','遗忘石'].every(n => shop.some(x => x.includes(n))), shop.filter(x => /洗练|胶囊|遗忘/.test(x)));
  await page.screenshot({ path: 'docs/_growth_expansion_shop.png' });

  check('零页面错误', errors.length === 0, errors.slice(0, 3));

  await browser.close();
  const pass = R.filter(x => x.pass).length;
  console.log('\n=== GROWTH EXPANSION VISUAL ' + pass + '/' + R.length + ' PASS ===');
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
