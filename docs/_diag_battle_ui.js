/* 诊断战斗UI：截整图 + 技能栏/状态栏局部放大，看清文字溢出与配色问题。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function enterBattle(page) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '诊断UI' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(350);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1100);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(130); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);
  // 造一支 6 人满队，便于验证队伍球展示
  await page.evaluate(() => {
    const g = window.__game;
    const base = g.save.team[0];
    const mk = (sp, lv) => ({ ...JSON.parse(JSON.stringify(base)), id: 'tm' + sp + Date.now(), species: sp, level: lv, hp: base.maxHp, maxHp: base.maxHp });
    g.save.team = [base, mk(3, 20), mk(5, 20), mk(7, 20), mk(9, 20), mk(11, 20)];
    g.save.team[1].hp = 0; // 让第二只倒下，验证变灰
    g.startBattle(2, 50);
    const b = g.state.battle;
    b.enemy.hp = 3000; b.enemy.maxHp = 3000; b.ally.hp = 3000; b.ally.maxHp = 3000; b.locked = false;
  });
  await sleep(500);
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await enterBattle(page);
  await page.screenshot({ path: 'docs/_diag_battle_full.png' });

  const shots = [
    ['.battle-skillbar', 'docs/_diag_skillbar.png'],
    ['.battle-controls', 'docs/_diag_controls.png'],
    ['.enemy-info', 'docs/_diag_enemyinfo.png'],
    ['.ally-info', 'docs/_diag_allyinfo.png'],
  ];
  for (const [sel, path] of shots) {
    const el = await page.$(sel);
    if (el) await el.screenshot({ path });
    else console.log('MISSING', sel);
  }
  // 采集技能按钮溢出诊断
  const diag = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.skill-btn')];
    return btns.map(b => {
      const br = b.getBoundingClientRect();
      const kids = [...b.querySelectorAll('.skill-main,.skill-nums,.skill-eff')];
      const overflow = kids.some(k => { const r = k.getBoundingClientRect(); return r.right > br.right + 1 || r.bottom > br.bottom + 1; });
      const texts = kids.map(k => k.textContent.trim());
      const nm = b.querySelector('.skill-name');
      const nameClipped = nm ? nm.scrollWidth > nm.clientWidth + 1 : false;
      return { w: Math.round(br.width), h: Math.round(br.height), overflow, texts, nameClipped,
        scrollW: b.scrollWidth, clientW: b.clientWidth };
    });
  });
  console.log('SKILL_DIAG', JSON.stringify(diag, null, 1));
  console.log('ERRORS', errors.length, errors.slice(0,2).join(' | '));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
