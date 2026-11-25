/* 跨设备 / 跨分辨率适配验收
 * 覆盖：PC(1920×1080/1366×768)、Mac(1440×900)、iPad 竖/横屏、iOS(390×844)、
 *       Android(393×851)、手机横屏(844×390)。检查无横向溢出、窗口居中、关键元素可见、无 JS 错误。
 * 运行：node docs/_visual_devices.js （需 5180 + 3001）
 * 截图：docs/_dev_{pc1920,pc1366,mac1440,ipad_portrait,ipad_landscape,ios,android,phone_landscape}.png */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const DEVICES = [
  { key: 'pc1920',   label: 'PC 1920×1080',   w: 1920, h: 1080, mobile: false, minApp: 1200 },
  { key: 'pc1366',   label: 'PC 1366×768',    w: 1366, h: 768,  mobile: false, minApp: 850  },
  { key: 'mac1440',  label: 'Mac 1440×900',   w: 1440, h: 900,  mobile: false, minApp: 1050 },
  { key: 'ipad_portrait',  label: 'iPad 竖屏 768×1024', w: 768, h: 1024, mobile: false, minApp: 700 },
  { key: 'ipad_landscape', label: 'iPad 横屏 1024×768', w: 1024, h: 768, mobile: false, minApp: 800 },
  { key: 'ios',      label: 'iOS 390×844',    w: 390,  h: 844,  mobile: true,  minApp: 360 },
  { key: 'android',  label: 'Android 393×851',w: 393,  h: 851,  mobile: true,  minApp: 360 },
  { key: 'phone_landscape', label: '手机横屏 844×390', w: 844, h: 390, mobile: true, minApp: 380 }
];

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const R = [];
  const check = (name, cond, extra) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); };

  for (const dev of DEVICES) {
    const page = await browser.newPage({
      viewport: { width: dev.w, height: dev.h },
      deviceScaleFactor: dev.mobile ? 3 : 2,
      isMobile: dev.mobile,
      hasTouch: dev.mobile
    });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
    await sleep(250);
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(450);
    const user = 'Dev' + dev.key + Date.now();
    await page.fill('.login-input', user);
    await page.click('.bigbtn.primary'); await sleep(280);
    const enters = await page.$$('.bigbtn.primary');
    if (enters.length) await enters[enters.length - 1].click();
    await sleep(1000);
    for (let i = 0; i < 10; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(120); }
    if (await page.$('.starter-box')) {
      await page.evaluate(() => document.querySelector('.starter-card')?.click());
      await sleep(180);
      await page.evaluate(() => document.querySelector('.starter-confirm')?.click());
    }
    await sleep(600);
    for (let i = 0; i < 10; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(100); }
    await sleep(300);

    // 主面板布局断言
    const m = await page.evaluate(() => {
      const app = document.querySelector('#app').getBoundingClientRect();
      const frame = document.querySelector('.frame').getBoundingClientRect();
      const intro = document.querySelector('.game-intro');
      const introVisible = intro ? getComputedStyle(intro).display !== 'none' : false;
      return {
        appW: Math.round(app.width), centered: Math.abs((app.left + app.right) / 2 - innerWidth / 2) < 3,
        frameW: Math.round(frame.width), frameH: Math.round(frame.height),
        scrollW: document.documentElement.scrollWidth, vw: innerWidth,
        introVisible, loginFont: parseFloat(getComputedStyle(document.querySelector('.login-input') || document.body).fontSize)
      };
    });
    check(dev.label + ' 无横向溢出', m.scrollW <= m.vw + 2, { scrollW: m.scrollW, vw: m.vw });
    check(dev.label + ' 窗口居中', m.centered, { appW: m.appW });
    check(dev.label + ' 窗口宽度达标', m.appW >= dev.minApp, { appW: m.appW, min: dev.minApp });
    check(dev.label + ' 画框可见', m.frameW > 300 && m.frameH > 200, { frameW: m.frameW, frameH: m.frameH });
    if (dev.key === 'phone_landscape') {
      check(dev.label + ' 横屏隐藏非核心介绍', !m.introVisible, { introVisible: m.introVisible });
    }
    await page.screenshot({ path: 'docs/_dev_' + dev.key + '.png' });

    // 战斗画面断言（横屏也开战斗，验证紧凑布局不溢出）
    await page.evaluate(() => window.__game.startBattle(5, 5));
    await sleep(1500);
    const b = await page.evaluate(() => {
      const skills = [...document.querySelectorAll('.skillbar-grid .skill-btn')].map(e => {
        const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      });
      const rails = [...document.querySelectorAll('.battle-rail .rail-btn')].map(e => {
        const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) };
      });
      return { skills, rails, scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight };
    });
    check(dev.label + ' 战斗页无横向溢出', b.scrollW <= b.vw + 2, { scrollW: b.scrollW, vw: b.vw });
    // 初始精灵只有 2 个技能，随养成/技能机可扩充到 4；断言「技能数≥2 且都可见」即可
    check(dev.label + ' 技能与四指令可见', b.skills.length >= 2 && b.rails.length === 4 &&
      b.skills.every(s => s.y >= 0 && s.y + s.h <= b.vh + 2) &&
      b.rails.every(r => r.w >= 30 && r.h >= 30), { skills: b.skills.length, rails: b.rails.length });
    if (dev.mobile && dev.key !== 'phone_landscape') {
      check(dev.label + ' 触摸目标≥40px', b.skills.every(s => s.h >= 40) && b.rails.every(r => r.h >= 40), {});
      check(dev.label + ' 输入框字号≥16px(防缩放)', m.loginFont >= 16, { font: m.loginFont });
    }
    check(dev.label + ' 运行期无 JS 错误', errors.length === 0, errors.slice(0, 2));
    await page.screenshot({ path: 'docs/_dev_' + dev.key + '_battle.png' });
    await page.close();
  }

  const passed = R.filter(x => x.pass).length;
  console.log('\n=== DEVICES CHECK ' + passed + '/' + R.length + ' PASS ===');
  if (passed !== R.length) process.exitCode = 1;
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
