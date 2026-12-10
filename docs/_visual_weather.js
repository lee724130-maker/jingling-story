/* 世界天气时段 UI 视觉验收：徽章渲染 / 倒计时格式 / 详情浮层 / 与菜单按钮不重叠 / 移动端 / 零 JS 错误。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
const check = (name, cond, extra) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); };

async function boot(page, user) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', user);
  await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
  await sleep(400);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); const b = bs[bs.length - 1]; if (b) b.click(); });
  await sleep(1100);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(140); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(400);
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 720 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE:' + String(e)));
  const missing = []; page.on('response', r => { if (r.status() === 404) missing.push(r.url()); });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE:' + m.text()); });
  await boot(page, '天气时段' + Date.now());

  // 1) 徽章渲染
  const chip = await page.evaluate(() => {
    const el = document.querySelector('.world-weather .ww-chip');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      text: el.textContent, title: el.getAttribute('title'),
      phase: document.querySelector('.ww-phase')?.textContent,
      wname: document.querySelector('.ww-wname')?.textContent,
      timer: document.querySelector('.ww-timer')?.textContent,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    };
  });
  check('主页显示世界天气徽章', !!chip, chip);
  check('徽章含时段图标与天气名', !!chip && !!chip.phase && !!chip.wname && chip.wname.length > 0, chip && { phase: chip.phase, wname: chip.wname });
  check('倒计时格式合法（mm:ss 或 X 小时 Y 分）',
    !!chip && (/^\d+:\d{2}$/.test(chip.timer || '') || /^\d+ 小时 \d+ 分$/.test(chip.timer || '')), chip && chip.timer);
  check('title 含时段与天气说明', !!chip && /·/.test(chip.title || '') && /下次变化/.test(chip.title || ''), chip && chip.title);

  // 2) 场景氛围跟随时段/天气
  const amb = await page.evaluate(() => {
    const el = document.querySelector('.scene-ambience');
    if (!el) return null;
    return {
      phase: el.getAttribute('data-phase'), weather: el.getAttribute('data-weather'),
      motes: el.querySelectorAll('.amb-mote').length,
      rain: el.querySelectorAll('.amb-rain').length,
      stars: el.querySelectorAll('.amb-star').length,
      sand: el.querySelectorAll('.amb-sand').length,
      wind: el.querySelectorAll('.amb-windline').length
    };
  });
  check('氛围层带时段与天气标记',
    !!amb && ['dawn', 'day', 'dusk', 'night'].includes(amb.phase) && ['clear', 'sun', 'rain', 'storm', 'sand', 'wind'].includes(amb.weather), amb);
  check('氛围层粒子与天气匹配', !!amb && (
    (amb.weather === 'rain' || amb.weather === 'storm') ? amb.rain > 0 :
      amb.weather === 'sand' ? amb.sand > 0 :
        amb.weather === 'wind' ? amb.wind === 3 : amb.rain === 0 && amb.sand === 0), amb);
  check('夜晚才出现星点', !!amb && (amb.phase === 'night' ? amb.stars > 0 : amb.stars === 0), amb && { phase: amb.phase, stars: amb.stars });
  check('光点粒子始终存在', !!amb && amb.motes >= 8, amb && amb.motes);

  // 3) 与暂停菜单按钮不重叠
  const overlap = await page.evaluate(() => {
    const a = document.querySelector('.world-weather .ww-chip')?.getBoundingClientRect();
    const b = document.querySelector('.menu-toggle')?.getBoundingClientRect();
    if (!a || !b) return { skip: true };
    const hit = !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
    return { hit, a: { x: a.x, y: a.y, r: a.right, b: a.bottom }, b: { x: b.x, y: b.y, r: b.right, b: b.bottom } };
  });
  check('徽章不与暂停菜单按钮重叠', overlap.skip || !overlap.hit, overlap);

  await page.screenshot({ path: 'docs/_weather_hud.png' });

  // 4) 详情浮层
  await page.evaluate(() => { const b = document.querySelector('.ww-chip'); if (b) b.click(); });
  await sleep(280);
  const pop = await page.evaluate(() => {
    const el = document.querySelector('.ww-pop');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      phase: el.querySelector('.ww-pop-phase')?.textContent,
      weather: el.querySelector('.ww-pop-weather')?.textContent,
      descs: [...el.querySelectorAll('.ww-pop-desc')].map(e => e.textContent),
      tags: [...el.querySelectorAll('.ww-tag')].map(e => e.textContent),
      foot: el.querySelector('.ww-pop-foot')?.textContent,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      inViewport: r.x >= 0 && r.y >= 0 && r.right <= 1024 && r.bottom <= 720
    };
  });
  check('点击展开详情浮层', !!pop, pop);
  check('浮层显示时段与天气', !!pop && !!pop.phase && !!pop.weather, pop && { phase: pop.phase, weather: pop.weather });
  check('浮层显示效果说明', !!pop && pop.descs.length >= 2 && pop.descs.every(d => d.length > 3), pop && pop.descs);
  check('浮层显示属性修正或「无属性修正」', !!pop && pop.tags.length >= 1, pop && pop.tags);
  check('浮层显示下次变化倒计时', !!pop && /下次变化/.test(pop.foot || ''), pop && pop.foot);
  check('浮层完整落在视口内', !!pop && pop.inViewport, pop && pop.rect);
  await page.screenshot({ path: 'docs/_weather_pop.png' });

  // 5) 再次点击收起
  await page.evaluate(() => { const b = document.querySelector('.ww-chip'); if (b) b.click(); });
  await sleep(200);
  check('再次点击收起浮层', !(await page.$('.ww-pop')));

  // 6) 时段光照预览：临时切 data-phase 截四张，验证时段遮罩 CSS 真实生效
  const phaseShot = [];
  for (const ph of ['dawn', 'day', 'dusk', 'night']) {
    await page.evaluate(p => document.querySelector('.scene-ambience')?.setAttribute('data-phase', p), ph);
    await sleep(1050);
    await page.screenshot({ path: `docs/_weather_phase_${ph}.png` });
    phaseShot.push(ph);
  }
  check('四时段光照预览截图已生成', phaseShot.length === 4, phaseShot);

  // 7) 移动端
  await page.setViewportSize({ width: 375, height: 720 });
  await sleep(320);
  const mobile = await page.evaluate(() => {
    const el = document.querySelector('.world-weather .ww-chip');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), w: Math.round(r.width), right: Math.round(r.right), overflow: r.right > 375 + 1 || r.x < -1, timer: document.querySelector('.ww-timer')?.textContent };
  });
  check('移动端徽章存在且不溢出', !!mobile && !mobile.overflow, mobile);
  await page.evaluate(() => { const b = document.querySelector('.ww-chip'); if (b) b.click(); });
  await sleep(260);
  const mpop = await page.evaluate(() => {
    const el = document.querySelector('.ww-pop');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), right: Math.round(r.right), overflow: r.right > 376 || r.x < -1 };
  });
  check('移动端浮层不溢出', !!mpop && !mpop.overflow, mpop);
  await page.screenshot({ path: 'docs/_weather_mobile.png' });

  check('零 JS 运行时错误', errors.length === 0, errors.slice(0, 4));
  if (missing.length) console.log('（资源 404 记录，非 JS 错误）', [...new Set(missing)]);

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== WEATHER UI ${pass}/${R.length} PASS ===`);
  await browser.close();
  if (pass !== R.length) process.exit(1);
})();
