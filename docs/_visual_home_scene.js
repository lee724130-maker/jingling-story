/* 主界面场景升级视觉 E2E（氛围层 + 地标精修）
 * 验证：氛围层存在且不吞点击 / 光点数量与动画 / 云影光束 / 地标 data-key 与入场动画 /
 *       已删的 scene-status/scene-greeting 未复活 / 移动端光点减少 / 零 JS 错误。
 * 依赖：5180 + 3001。运行：node docs/_visual_home_scene.js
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
  const user = '场景氛围' + Date.now();
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(900);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(900); // 等地标入场动画结束

  // 1) 氛围层存在且不吃事件
  const amb = await page.evaluate(() => {
    const el = document.querySelector('.scene-ambience');
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      pointer: cs.pointerEvents, hidden: el.getAttribute('aria-hidden'),
      motes: el.querySelectorAll('.amb-mote').length,
      clouds: el.querySelectorAll('.amb-cloud').length,
      beam: !!el.querySelector('.amb-sunbeam'), shimmer: !!el.querySelector('.amb-shimmer'),
      moteAnim: getComputedStyle(el.querySelector('.amb-mote')).animationName,
      beamAnim: getComputedStyle(el.querySelector('.amb-sunbeam')).animationName
    };
  });
  check('场景氛围层已渲染', !!amb, amb);
  check('氛围层不吃点击且对辅助技术隐藏', !!amb && amb.pointer === 'none' && amb.hidden === 'true', amb && { pointer: amb.pointer, hidden: amb.hidden });
  check('12 个漂浮光点 + 2 云影 + 光束/微光', !!amb && amb.motes === 12 && amb.clouds === 2 && amb.beam && amb.shimmer, amb);
  check('光点/光束动画已启用', !!amb && /ambFloat/.test(amb.moteAnim) && /ambBeam/.test(amb.beamAnim), amb && { mote: amb.moteAnim, beam: amb.beamAnim });

  // 2) 地标：data-key + 入场动画 + 6 个齐全
  const spots = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.home-scene .scene-spot')];
    return {
      count: els.length,
      keys: els.map(e => e.getAttribute('data-key')),
      anim: els.map(e => getComputedStyle(e).animationName),
      opacity: els.map(e => getComputedStyle(e).opacity)
    };
  });
  check('6 个地标且 data-key 齐全', spots.count === 6 && ['shop','story','quest','team','dex','explore'].every(k => spots.keys.includes(k)), spots.keys);
  check('地标带入场动画（spotEnter）', spots.anim.every(a => /spotEnter/.test(a)), spots.anim);
  check('入场结束后地标完全可见', spots.opacity.every(o => parseFloat(o) > 0.95), spots.opacity);
  await page.screenshot({ path: 'docs/_home_scene_ambience.png' });

  // 3) 已删信息组件未复活
  const removed = await page.evaluate(() => ({
    status: !!document.querySelector('.scene-status'),
    greeting: !!document.querySelector('.scene-greeting')
  }));
  check('已删底部信息组件未复活', !removed.status, removed);
  check('已删顶部村名提示未复活', !removed.greeting, removed);

  // 4) 氛围层不遮挡：热点仍可点击（点击主线热点应打开剧情面板）
  await page.click('.scene-spot[data-key="story"]'); await sleep(400);
  const storyOpened = await page.evaluate(() => !!document.querySelector('.story-panel, .quest-panel'));
  check('氛围层不影响地标点击（主线面板打开）', storyOpened, { storyOpened });

  // 5) 移动端：光点减半、氛围层仍在、热点可见
  await page.setViewportSize({ width: 390, height: 844 }); await sleep(500);
  const mobile = await page.evaluate(() => {
    const motes = [...document.querySelectorAll('.scene-ambience .amb-mote')];
    const visible = motes.filter(m => getComputedStyle(m).display !== 'none').length;
    const spots = [...document.querySelectorAll('.home-scene .scene-spot')];
    const scene = document.querySelector('.home-scene');
    const sr = scene && scene.getBoundingClientRect();
    const inScene = spots.every(s => {
      const r = s.getBoundingClientRect();
      return r.left >= sr.left - 2 && r.right <= sr.right + 2;
    });
    return { total: motes.length, visible, inScene, beamWidth: getComputedStyle(document.querySelector('.amb-sunbeam')).width };
  });
  check('移动端光点减少（可见 < 总数）', mobile.visible < mobile.total && mobile.visible >= 6, mobile);
  check('移动端地标仍在场景内', mobile.inScene, mobile);
  await page.screenshot({ path: 'docs/_home_scene_mobile.png' });

  check('零 JS 错误', errors.length === 0, errors.slice(0, 5));

  const pass = R.filter(x => x.pass).length;
  console.log(`\nHOME SCENE VISUAL: ${pass}/${R.length} PASS`);
  await browser.close();
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
