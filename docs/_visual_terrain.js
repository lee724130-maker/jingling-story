/* 场地系统视觉验收（浏览器 UI）
 * 验证：场地条显示（按副本固定）/ 天气+场地双条并存 / 悬浮说明 /
 *       技能卡倍率含场地 / 不同副本场地不同 / 移动端不遮挡 / 零 JS 错误。
 * 运行：node docs/_visual_terrain.js （需 5180 + 3001 在跑）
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
  const user = 'TERRAIN视觉' + Date.now();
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

  // 草野战斗：startBattle(species, level, bossId, dungeonId)
  await page.evaluate(() => window.__game.startBattle(5, 20, undefined, 'meadow'));
  await sleep(700);

  // 场地条
  const terrain = await page.$('.terrain-chip');
  check('场地条显示', !!terrain);
  const terrainText = terrain ? await terrain.evaluate(e => e.textContent.trim()) : '';
  check('草野副本地场为「草野」', /草野/.test(terrainText), terrainText);
  const terrainTitle = terrain ? await terrain.evaluate(e => e.title) : '';
  check('场地悬浮说明含增减伤', /当前场地/.test(terrainTitle) && /×/.test(terrainTitle), terrainTitle);

  // 天气 + 场地双条并存
  const stack = await page.$('.env-chip-stack');
  const chips = stack ? await stack.$$eval('> div', els => els.length) : 0;
  check('天气+场地双条并存', chips === 2, { chips });
  const weatherText = await page.$eval('.weather-chip', e => e.textContent.trim()).catch(() => '');
  check('天气条仍显示', /晴朗|烈日|阴雨|雷暴|沙暴|劲风/.test(weatherText), weatherText);

  // 技能卡倍率提示：藤鞭(木) 打 岩仔(岩) 在草野，倍率含场地
  const effTexts = await page.$$eval('.skill-eff', els => els.map(e => e.textContent.trim()));
  check('技能卡显示倍率提示', effTexts.length > 0, effTexts);
  check('倍率提示带两位小数数值', effTexts.some(t => /×[\d.]+/.test(t)), effTexts);
  check('倍率无浮点噪声', !effTexts.some(t => /×\d+\.\d{6,}/.test(t)), effTexts);

  await page.screenshot({ path: 'docs/_terrain_grass.png' });

  // 切换到道馆副本场地：应显示雷纹台
  await page.evaluate(() => window.__game.startBattle(30, 42, 'thunder_dojo', 'dojo'));
  await sleep(700);
  const dojoTerrain = await page.$eval('.terrain-chip', e => e.textContent.trim()).catch(() => '');
  check('道馆副本地场为「雷纹台」', /雷纹台/.test(dojoTerrain), dojoTerrain);
  const bossBadge = await page.$('.battle-info.is-boss');
  check('BOSS 战徽章与场地共存', !!bossBadge);
  await page.screenshot({ path: 'docs/_terrain_dojo.png' });

  // 移动端：切到 375 视口，场地条与天气条都不遮挡
  await page.setViewportSize({ width: 375, height: 812 });
  await sleep(500);
  const mobile = await page.evaluate(() => {
    const w = document.querySelector('.weather-chip'), t = document.querySelector('.terrain-chip'), e = document.querySelector('.enemy-info');
    if (!w || !t || !e) return null;
    const wr = w.getBoundingClientRect(), tr = t.getBoundingClientRect(), er = e.getBoundingClientRect();
    // 两矩形相交判定：仅在 x 与 y 两轴都重叠时才算遮挡
    const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    return {
      wRight: wr.right, tRight: tr.right, tLeft: tr.left, tTop: tr.top, tBottom: tr.bottom,
      eRight: er.right, eLeft: er.left, eTop: er.top, eBottom: er.bottom,
      overlap: overlap(tr, er), vw: innerWidth, vh: innerHeight
    };
  });
  check('移动端双条在视口内', mobile && mobile.wRight <= mobile.vw + 1 && mobile.tRight <= mobile.vw + 1, mobile);
  check('移动端场地条不遮挡敌方信息框', mobile && mobile.overlap === false, mobile);
  await page.screenshot({ path: 'docs/_terrain_mobile.png' });

  check('无 JS 运行时错误', errors.length === 0, errors.slice(0, 3));
  await browser.close();
  console.log('\n=== TERRAIN VISUAL ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error('VISUAL ERROR', e); process.exit(1); });
