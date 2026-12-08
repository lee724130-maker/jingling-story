/* 诊断：不同技能数量（2/3/4）下的技能按钮排版，确认无溢出、名字不截断。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function boot(page, tag) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '技能数' + tag + Date.now());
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
}

const CASES = [
  [1, ['tackle', 'ember'], '2技能'],
  [2, ['tackle', 'ember', 'blaze'], '3技能'],
  [14, ['tackle', 'ember', 'blaze', 'inferno'], '4技能'],
];

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));

  for (const [sp, skills, label] of CASES) {
    await boot(page, label);
    await page.evaluate(({ sp, skills }) => {
      const g = window.__game;
      const m = JSON.parse(JSON.stringify(g.save.team[0]));
      m.species = sp; m.level = 50; m.skills = skills; m.hp = m.maxHp = 4000; m.pp = undefined;
      g.save.team = [m];
      g.startBattle(3, 20);
      const b = g.state.battle;
      b.enemy.hp = 5000; b.enemy.maxHp = 5000; b.ally.hp = 4000; b.ally.maxHp = 4000; b.locked = false;
    }, { sp, skills });
    await sleep(500);
    const el = await page.$('.battle-skillbar');
    if (el) await el.screenshot({ path: `docs/_diag_skills_${skills.length}.png` });
    const d = await page.evaluate(() => [...document.querySelectorAll('.skill-btn')].map(b => {
      const br = b.getBoundingClientRect();
      const kids = [...b.querySelectorAll('.skill-main,.skill-nums,.skill-eff')];
      const overflow = kids.some(k => { const r = k.getBoundingClientRect(); return r.right > br.right + 1 || r.bottom > br.bottom + 1; });
      const nm = b.querySelector('.skill-name');
      const acc = b.querySelector('.skill-acc');
      return { name: nm?.textContent, nameClipped: nm ? nm.scrollWidth > nm.clientWidth + 1 : null,
        accText: acc?.textContent, accClipped: acc ? acc.scrollWidth > acc.clientWidth + 1 : null,
        overflow, scrollW: b.scrollWidth, clientW: b.clientWidth, texts: kids.map(k => k.textContent.trim()) };
    }));
    console.log(label, JSON.stringify(d));
  }
  console.log('ERRORS', errors.length, errors.slice(0, 2).join(' | '));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
