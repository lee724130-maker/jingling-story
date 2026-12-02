/* 4 套视觉方案预览：在真实游戏页面上注入主题 CSS 截图，不改主代码
 * 依赖：5180 + 3001。运行：node docs/_style_proposals.js
 * 输出：docs/_prop_{A|B|C|D}_{home|battle}.png */
const { chromium } = require('../tools/playwright-core');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- 4 套主题定义 ---------- */
const THEMES = {
  A: {
    name: '晴空绘本',
    bodyBg: 'linear-gradient(180deg,#dff2fb,#eaf7e2 70%,#f6fbe8)',
    frameBorder: '#bcd9c2', frameShadow: '0 16px 44px rgba(74,130,90,.22)',
    font: '"YouYuan","幼圆","PingFang SC",sans-serif',
    titleColor: '#2c6e8f', accent: '#4a90d9', accent2: '#6ab04c',
    primary: 'linear-gradient(160deg,#5bb0e8,#3a86c8)', primaryBorder: '#8fd0f2', primaryText: '#ffffff',
    cardBg: 'linear-gradient(160deg,#ffffff,#f3fbf3)', cardBorder: '#cfe6d2',
    panelBg: 'linear-gradient(160deg,#ffffff,#f0f9ef)',
    soft: '#e4f4e6', softText: '#3a8b5a',
    sealChar: '精', sealBg: 'linear-gradient(145deg,#5bb0e8,#3a86c8)',
    advenBg: 'linear-gradient(150deg,#ffffff,#eaf7ee)', advenBorder: '#7ec8a0',
    labelBg: 'rgba(255,255,255,.95)', labelColor: '#2c6e8f',
    rail1: 'linear-gradient(160deg,#5bb0e8,#3a86c8)', rail2: 'linear-gradient(160deg,#e8663d,#c9471f)',
    rail3: 'linear-gradient(160deg,#f0b429,#d18a06)', rail4: 'linear-gradient(160deg,#8fa5b8,#6b8095)',
    battleBg: '/art/scene_grass.png', battleTint: 'rgba(226,247,235,.32)',
    dark: false
  },
  B: {
    name: '日系卡牌',
    bodyBg: 'radial-gradient(1200px 620px at 50% -10%,#3a4a86,#1b2549 72%)',
    frameBorder: '#5a6bb5', frameShadow: '0 18px 50px rgba(12,18,48,.5)',
    font: '"Microsoft YaHei","PingFang SC",sans-serif',
    titleColor: '#ffe9a8', accent: '#f1c40f', accent2: '#e74c3c',
    primary: 'linear-gradient(160deg,#f1c40f,#d19a06)', primaryBorder: '#ffe9a8', primaryText: '#3a2600',
    cardBg: 'linear-gradient(160deg,#38498c,#283570)', cardBorder: '#6a7bc4',
    panelBg: 'linear-gradient(160deg,#38498c,#243165)',
    soft: 'rgba(241,196,15,.16)', softText: '#ffe08a',
    sealChar: '★', sealBg: 'linear-gradient(145deg,#f1c40f,#d19a06)',
    advenBg: 'linear-gradient(150deg,#38498c,#283570)', advenBorder: '#f1c40f',
    labelBg: 'rgba(24,34,74,.9)', labelColor: '#ffe9a8',
    rail1: 'linear-gradient(160deg,#3aa0e8,#2068b8)', rail2: 'linear-gradient(160deg,#e74c3c,#b6281c)',
    rail3: 'linear-gradient(160deg,#f1c40f,#c89a06)', rail4: 'linear-gradient(160deg,#6a7bc4,#485a9c)',
    battleBg: '/art/scene_meadow.png', battleTint: 'rgba(16,24,58,.42)',
    dark: true
  },
  C: {
    name: '糖霜森林',
    bodyBg: 'radial-gradient(1200px 620px at 50% -10%,#fff6f8,#f0faf4 72%)',
    frameBorder: '#f4cdd9', frameShadow: '0 16px 44px rgba(190,130,155,.2)',
    font: '"YouYuan","幼圆","PingFang SC",sans-serif',
    titleColor: '#d4718f', accent: '#f49ab5', accent2: '#7fd6b0',
    primary: 'linear-gradient(160deg,#ffb3c9,#f284a8)', primaryBorder: '#ffd6e2', primaryText: '#ffffff',
    cardBg: 'linear-gradient(160deg,#ffffff,#fff5f8)', cardBorder: '#f7d9e2',
    panelBg: 'linear-gradient(160deg,#ffffff,#fff4f7)',
    soft: '#ffe9f0', softText: '#d4718f',
    sealChar: '♪', sealBg: 'linear-gradient(145deg,#ffb3c9,#f284a8)',
    advenBg: 'linear-gradient(150deg,#ffffff,#fff0f5)', advenBorder: '#f4a9c0',
    labelBg: 'rgba(255,255,255,.95)', labelColor: '#d4718f',
    rail1: 'linear-gradient(160deg,#8fd8f0,#62b8da)', rail2: 'linear-gradient(160deg,#ffb3c9,#f284a8)',
    rail3: 'linear-gradient(160deg,#ffe08a,#f5c451)', rail4: 'linear-gradient(160deg,#c9b8d8,#a794bf)',
    battleBg: '/art/scene_fairy.png', battleTint: 'rgba(255,240,246,.34)',
    dark: false
  },
  D: {
    name: '星辉秘境',
    bodyBg: 'radial-gradient(1000px 560px at 50% -10%,#2b2a5e,#12132c 76%)',
    frameBorder: '#3f4a86', frameShadow: '0 18px 52px rgba(4,6,24,.6)',
    font: '"Microsoft YaHei","PingFang SC",sans-serif',
    titleColor: '#ffe9a8', accent: '#7fe3d4', accent2: '#c9a6ff',
    primary: 'linear-gradient(160deg,#7fe3d4,#3aa89a)', primaryBorder: '#b6f5ea', primaryText: '#08322e',
    cardBg: 'linear-gradient(160deg,#232a55,#1a2042)', cardBorder: '#404b86',
    panelBg: 'linear-gradient(160deg,#232a55,#171d3e)',
    soft: 'rgba(127,227,212,.14)', softText: '#9ff0e4',
    sealChar: '✦', sealBg: 'linear-gradient(145deg,#7fe3d4,#3aa89a)',
    advenBg: 'linear-gradient(150deg,#232a55,#1a2042)', advenBorder: '#7fe3d4',
    labelBg: 'rgba(14,18,44,.92)', labelColor: '#ffe9a8',
    rail1: 'linear-gradient(160deg,#7fe3d4,#3aa89a)', rail2: 'linear-gradient(160deg,#c9a6ff,#8b6ad8)',
    rail3: 'linear-gradient(160deg,#ffe08a,#d9a83c)', rail4: 'linear-gradient(160deg,#5a6a9e,#3b4772)',
    battleBg: '/art/battle_bg_ink.png', battleTint: 'rgba(10,14,38,.5)',
    dark: true
  }
};

function themeCSS(t) {
  const darkPanelText = t.dark ? '#eef2ff' : '#34405a';
  const darkMuted = t.dark ? '#b9c4e8' : '#7b8a9c';
  return `
  :root{ --accent:${t.accent}; --accent2:${t.accent2}; --panel:${t.dark ? '#232a55' : '#ffffff'};
    --panel2:${t.dark ? '#1a2042' : '#f4faf7'}; --line:${t.cardBorder}; --text:${darkPanelText}; --muted:${darkMuted};
    --font-kai:${t.font}; --shadow-paper:${t.frameShadow}; }
  body{ background:${t.bodyBg} !important; font-family:${t.font} !important; }
  .frame{ border:1.5px solid ${t.frameBorder} !important; box-shadow:${t.frameShadow} !important; }
  /* 入口 */
  .title-screen{ background:linear-gradient(180deg,rgba(20,30,60,.12),rgba(20,30,60,.3)),url('/art/title_bg.png') center/cover no-repeat !important; }
  .title-card{ background:${t.panelBg} !important; border:2px solid ${t.advenBorder} !important;
    box-shadow:0 24px 60px rgba(20,30,60,.34),inset 0 0 0 3px rgba(255,255,255,.32) !important; }
  .title-card::before{ background:linear-gradient(90deg,${t.accent},${t.accent2}) !important; }
  .title-emblem{ background:${t.sealBg} !important; font-family:${t.font} !important; border-radius:12px !important; transform:rotate(-6deg) !important; }
  .title-card h1,.title-subtitle,.tagline{ font-family:${t.font} !important; color:${t.titleColor} !important; letter-spacing:4px !important; }
  .bigbtn{ background:${t.cardBg} !important; border:1px solid ${t.cardBorder} !important; color:${darkPanelText} !important; font-family:${t.font} !important; border-radius:12px !important; }
  .bigbtn.primary{ background:${t.primary} !important; border:1px solid ${t.primaryBorder} !important; color:${t.primaryText} !important;
    box-shadow:0 5px 16px rgba(20,30,60,.25),inset 0 1px 0 rgba(255,255,255,.35) !important; }
  .login-input{ background:${t.dark ? 'rgba(255,255,255,.94)' : '#fff'} !important; color:#2a2e42 !important; border:1px solid ${t.cardBorder} !important; border-radius:10px !important; }
  .account-mode{ background:${t.soft} !important; border-color:${t.cardBorder} !important; }
  .account-mode .bigbtn.selected{ background:${t.primary} !important; color:${t.primaryText} !important; }
  .field-tag,.role-count,.preview-caption,.pause-user{ color:${t.softText} !important; }
  /* 通用面板 */
  .panel-box{ background:${t.panelBg} !important; border:2px solid ${t.advenBorder} !important;
    box-shadow:0 18px 46px rgba(20,30,60,.34) !important; border-radius:16px !important; }
  .panel-head::before{ content:'${t.sealChar}' !important; background:${t.sealBg} !important; color:#fff !important;
    font-family:${t.font} !important; border-radius:9px !important; }
  .panel-head h2{ font-family:${t.font} !important; color:${t.titleColor} !important; letter-spacing:2px !important; }
  .menu-item,.mon-card,.dex-card,.quest-card,.bag-card,.ach-item,.story-card,.world-card,.shop-item{
    background:${t.cardBg} !important; border:1px solid ${t.cardBorder} !important; border-radius:12px !important; color:${darkPanelText} !important; }
  .dex-status.caught,.quest-stage,.ps-value,.ds-lv{ color:${t.softText} !important; background:${t.soft} !important; }
  .quest-claim,.shop-buy,.ds-go,.explore-btn{ background:${t.primary} !important; color:${t.primaryText} !important; border-radius:10px !important; }
  .iconbtn,.pe-icon{ color:${t.accent} !important; }
  /* 主页 */
  .adventure-card{ background:${t.advenBg} !important; border:2px solid ${t.advenBorder} !important; border-radius:14px !important; }
  .adv-title,.adv-kicker{ font-family:${t.font} !important; color:${t.titleColor} !important; }
  .adv-seal{ background:${t.sealBg} !important; font-family:${t.font} !important; border-radius:9px !important; }
  .adv-goal{ background:${t.soft} !important; color:${t.softText} !important; border-radius:10px !important; }
  .spot-label{ background:${t.labelBg} !important; border-color:${t.advenBorder} !important; color:${t.titleColor} !important; border-radius:11px !important; }
  .spot-tip{ background:${t.labelBg} !important; border-color:${t.accent} !important; }
  .scene-spot.primary .spot-label{ background:${t.primary} !important; color:${t.primaryText} !important; border-color:${t.primaryBorder} !important; }
  .game-intro{ background:${t.panelBg} !important; border-color:${t.cardBorder} !important; }
  .intro-logo{ background:${t.sealBg} !important; font-family:${t.font} !important; }
  .intro-text h1{ font-family:${t.font} !important; color:${t.titleColor} !important; }
  .intro-text p{ color:${t.softText} !important; }
  /* 副本 */
  .dungeon-select{ background:${t.panelBg} !important; }
  .ds-card{ background:${t.cardBg} !important; border-color:${t.cardBorder} !important; color:${darkPanelText} !important; }
  .ds-card-top h3{ color:${t.titleColor} !important; font-family:${t.font} !important; }
  .ds-index{ background:${t.sealBg} !important; }
  .ds-desc,.ds-species{ color:${darkMuted} !important; text-shadow:none !important; }
  /* 暂停菜单 */
  .pause-menu{ background:${t.panelBg} !important; border-left-color:${t.advenBorder} !important; }
  .pause-head h2,.pause-section-title{ font-family:${t.font} !important; color:${t.titleColor} !important; letter-spacing:2px !important; }
  .pause-setting,.pause-entry{ background:${t.cardBg} !important; border-color:${t.cardBorder} !important; color:${darkPanelText} !important; border-radius:12px !important; }
  .pause-exit{ background:${t.primary} !important; color:${t.primaryText} !important; border-color:${t.primaryBorder} !important; }
  /* 对话 / Toast */
  .dialog-box{ background:${t.panelBg} !important; border:2px solid ${t.advenBorder} !important; border-radius:14px !important; }
  .dialog-box p{ font-family:${t.font} !important; color:${darkPanelText} !important; }
  .toast{ background:${t.labelBg} !important; border-color:${t.accent} !important; color:${t.titleColor} !important; border-radius:16px !important; }
  /* 对战 */
  .battle-bg{ background-image:url('${t.battleBg}') !important; opacity:1 !important; }
  .battle-bg::after{ background:linear-gradient(180deg,${t.battleTint},transparent 40%,${t.battleTint}) !important; }
  .battle-info{ background:${t.cardBg} !important; border:1.5px solid ${t.advenBorder} !important; border-radius:12px !important; }
  .bname{ font-family:${t.font} !important; color:${t.titleColor} !important; }
  .battle-msgbox{ background:${t.panelBg} !important; border:2px solid ${t.advenBorder} !important; border-radius:14px !important; font-family:${t.font} !important; color:${darkPanelText} !important; }
  .battle-msgbox::before{ background:${t.accent} !important; }
  .battle-skillbar{ background:${t.panelBg} !important; border:1.5px solid ${t.advenBorder} !important; border-radius:14px !important; }
  .battle-skillbar .skill-btn{ background:${t.cardBg} !important; border-color:${t.cardBorder} !important; border-radius:11px !important; }
  .skill-main{ color:${darkPanelText} !important; font-family:${t.font} !important; }
  .skillbar-title{ color:${t.softText} !important; font-family:${t.font} !important; }
  .battle-rail{ background:${t.panelBg} !important; border-color:${t.advenBorder} !important; border-radius:14px !important; }
  .rail-switch{ background:${t.rail1} !important; } .rail-ball{ background:${t.rail2} !important; }
  .rail-item{ background:${t.rail3} !important; } .rail-run{ background:${t.rail4} !important; }
  `;
}

async function enterGame(page) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '方案预览' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(140); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });

  // 主页：一个 page 走完进入流程，逐套注入主题截图
  const homePage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await enterGame(homePage);
  for (const key of Object.keys(THEMES)) {
    await homePage.evaluate((css) => {
      let el = document.getElementById('__theme');
      if (!el) { el = document.createElement('style'); el.id = '__theme'; document.head.appendChild(el); }
      el.textContent = css;
    }, themeCSS(THEMES[key]));
    await sleep(250);
    await homePage.screenshot({ path: path.join(__dirname, `_prop_${key}_home.png`) });
    console.log(`主页预览 ${key} ${THEMES[key].name} ✓`);
  }
  await homePage.close();

  // 对战：一个 page 进入战斗，逐套注入主题截图
  const battlePage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await enterGame(battlePage);
  await battlePage.evaluate(() => {
    const g = window.__game;
    g.save.team[0].skills = ['tackle', 'surge', 'heal', 'bubble'];
    g.save.team[0].pp = [40, 40, 40, 40];
    g.startBattle(2, 50);
    const b = g.state.battle;
    b.weather = 'clear'; b.terrain = 'plain';
    b.enemy.hp = 3000; b.enemy.maxHp = 3000;
    b.ally.hp = 3000; b.ally.maxHp = 3000;
    b.locked = false;
  });
  await sleep(350);
  for (const key of Object.keys(THEMES)) {
    await battlePage.evaluate((css) => {
      let el = document.getElementById('__theme');
      if (!el) { el = document.createElement('style'); el.id = '__theme'; document.head.appendChild(el); }
      el.textContent = css;
    }, themeCSS(THEMES[key]));
    await sleep(250);
    await battlePage.screenshot({ path: path.join(__dirname, `_prop_${key}_battle.png`) });
    console.log(`对战预览 ${key} ${THEMES[key].name} ✓`);
  }
  await battlePage.close();

  await browser.close();
  console.log('\nSTYLE PROPOSALS DONE');
})().catch(e => { console.error('预览脚本崩溃:', e); process.exit(2); });
