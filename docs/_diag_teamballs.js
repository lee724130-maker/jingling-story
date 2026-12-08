/* 诊断队伍精灵球：数量/变灰/实时更新/溢出。 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function boot(page, tag) {
  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '队伍球' + tag + Date.now());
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
  { n: 6, dead: [1, 4], status: 'poison', tag: '6球-2倒-带状态' },
  { n: 5, dead: [0], status: null, tag: '5球-1倒' },
  { n: 4, dead: [], status: null, tag: '4球' },
  { n: 2, dead: [], status: null, tag: '2球' },
];

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const [vw, vh] = (process.env.VP || '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 3 });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));

  for (const c of CASES) {
    await boot(page, String(c.n));
    await page.evaluate(({ n, dead, status }) => {
      const g = window.__game;
      const base = JSON.parse(JSON.stringify(g.save.team[0]));
      const sp = [1, 3, 5, 7, 9, 11];
      const team = [];
      for (let i = 0; i < n; i++) {
        const m = JSON.parse(JSON.stringify(base));
        m.id = 'tm' + i + '_' + Date.now(); m.species = sp[i % sp.length]; m.level = 20;
        m.hp = m.maxHp = 2000;
        team.push(m);
      }
      dead.forEach(i => { team[i].hp = 0; });
      g.save.team = team;
      g.startBattle(3, 20);
      const b = g.state.battle;
      b.enemy.hp = 5000; b.enemy.maxHp = 5000; b.ally.hp = 1500; b.ally.maxHp = 2000; b.locked = false;
      if (status) { b.ally.status = status; b.ally.statusTurns = 3; }
    }, c);
    await sleep(450);

    const ally = await page.$('.ally-info');
    if (ally) await ally.screenshot({ path: `docs/_diag_balls_${c.n}${process.env.TAG||''}.png` });
    const enemy = await page.$('.enemy-info');
    if (enemy) await enemy.screenshot({ path: `docs/_diag_balls_enemy_${c.n}.png` });

    const stat = await page.evaluate(() => {
      const box = document.querySelector('.ally-info');
      const row = box.querySelector('.team-balls');
      const br = box.getBoundingClientRect(), rr = row.getBoundingClientRect();
      const foot = box.querySelector('.hp-foot');
      return {
        balls: [...box.querySelectorAll('.tb')].map(e => ({
          down: e.classList.contains('tb-down'), current: e.classList.contains('tb-current'),
          w: Math.round(e.getBoundingClientRect().width),
        })),
        rowW: Math.round(rr.width), boxW: Math.round(br.width),
        rowOverflow: rr.right > br.right + 0.5 || rr.left < br.left - 0.5,
        footOverflow: foot.scrollWidth > foot.clientWidth + 1,
        enemyBalls: document.querySelectorAll('.enemy-info .tb').length,
        hasBallPseudo: getComputedStyle(box, '::after').content,
      };
    });
    console.log(c.tag, JSON.stringify(stat));

    // 实时更新：让第 3 只倒下，触发一次真实 re-render（点演出速度按钮）
    const live = await page.evaluate(async () => {
      const g = window.__game;
      if (g.save.team[2]) g.save.team[2].hp = 0;
      document.querySelector('.fx-speed-btn')?.click();
      await new Promise(r => setTimeout(r, 200));
      const box = document.querySelector('.ally-info');
      return [...box.querySelectorAll('.tb')].map(e => e.classList.contains('tb-down'));
    });
    console.log('  实时倒下第3只 →', JSON.stringify(live));
  }
  console.log('ERRORS', errors.length, errors.slice(0, 2).join(' | '));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
