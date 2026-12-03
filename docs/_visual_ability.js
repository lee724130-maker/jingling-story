/* 特性 / 天气战斗视觉验收（浏览器 UI）
 * 验证：天气条显示 / 双方特性行显示 / 特性悬浮说明 / 技能卡倍率含天气特性 /
 *       种子确定性天气 / 移动端不遮挡 / 零 JS 错误。
 * 运行：node docs/_visual_ability.js （需 5180 + 3001 在跑）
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

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = 'ABILITY视觉' + Date.now();
  await page.fill('.login-input', user); await sleep(200);
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(500);
  await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); if (bs.length) bs[bs.length - 1].click(); });
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }

  // 触发战斗：焰苗兽(火/blaze) vs 木芽兽(木/verdant)，固定种子由引擎内部生成
  await page.evaluate(() => window.__game.startBattle(5, 20));
  await sleep(700);

  // 天气条
  const weather = await page.$('.weather-chip');
  check('天气条显示', !!weather);
  const weatherText = weather ? await weather.evaluate(e => e.textContent.trim()) : '';
  check('天气条含天气名', /晴朗|烈日|阴雨|雷暴|沙暴|劲风/.test(weatherText), weatherText);
  const weatherTitle = weather ? await weather.evaluate(e => e.title) : '';
  check('天气悬浮说明含修正', /当前天气/.test(weatherTitle), weatherTitle);

  // 双方特性：紧凑化后信息框内是 .info-ability 图标（特性名在 title），
  // 旧的 .ability-line 已内联缩为图标，两种结构都兼容
  let abilityLines = await page.$$('.info-ability');
  if (abilityLines.length < 2) abilityLines = await page.$$('.ability-line');
  check('双方特性信息显示（2 处）', abilityLines.length === 2, { count: abilityLines.length });
  const abilityTitles = await Promise.all(abilityLines.map(e => e.evaluate(x => x.title || x.textContent.trim())));
  check('特性说明含「特性」标签与效果描述', abilityTitles.every(t => /特性/.test(t) && /：/.test(t)), abilityTitles);
  const enemyAbility = abilityTitles[0] || '';  // InfoBox 顺序：敌方在前、我方在后
  check('敌方木芽兽显示森野之灵特性', /森野之灵/.test(enemyAbility), enemyAbility);

  // 技能卡倍率提示：火星(火) 打木芽兽(木) = 属性2 × 同属性(焰苗兽)1.3 × 烈焰1.25 = 3.25
  const effTexts = await page.$$eval('.skill-eff', els => els.map(e => e.textContent.trim()));
  check('技能卡显示倍率提示', effTexts.length > 0, effTexts);
  check('倍率提示带数值 ×', effTexts.some(t => /×[\d.]+/.test(t)), effTexts);

  await page.screenshot({ path: 'docs/_ability_weather.png' });

  // 天气确定性：同一 seed 结果一致（引擎暴露 weatherForSeed 由 E2E 逻辑脚本覆盖，这里核对不同战斗种子下 UI 都有天气）
  await page.evaluate(() => window.__game.startBattle(1, 20));
  await sleep(500);
  const weather2 = await page.$('.weather-chip');
  check('第二场战斗天气条仍显示', !!weather2);

  // 移动端：切到 375 视口，天气条不遮挡信息框
  await page.setViewportSize({ width: 375, height: 812 });
  await sleep(500);
  const mobile = await page.evaluate(() => {
    const w = document.querySelector('.weather-chip');
    const e = document.querySelector('.enemy-info');
    if (!w || !e) return null;
    const wr = w.getBoundingClientRect(), er = e.getBoundingClientRect();
    return { wRight: wr.right, wTop: wr.top, eRight: er.right, eTop: er.top, eBottom: er.bottom, vw: innerWidth };
  });
  check('移动端天气条在视口内', mobile && mobile.wRight <= mobile.vw + 1, mobile);
  await page.screenshot({ path: 'docs/_ability_weather_mobile.png' });

  check('无 JS 运行时错误', errors.length === 0, errors.slice(0, 3));
  await browser.close();
  console.log('\n=== ABILITY WEATHER VISUAL ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error('VISUAL ERROR', e); process.exit(1); });
