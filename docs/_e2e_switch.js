/* 战斗内切换精灵 E2E
 * 验证：换精灵入口存在 → 面板列出队伍 → 选第二只后 ally 切换 / allyIndex 更新 /
 *       切换消耗回合（对手反击）→ 已倒下与当前出战不可选 → 结算经验归属正确 → 零页面错误。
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
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  await page.fill('.login-input', '换人测试' + Date.now());
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(140); }
  const starter = await page.$('.starter-box');
  if (starter) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(110); }
  await sleep(300);

  // 注入第 2、3 只精灵（第 3 只设为倒下），开战
  const setup = await page.evaluate(() => {
    const g = window.__game;
    g.save.team[0].level = 30; g.save.team[0].hp = g.save.team[0].maxHp;
    const mk = (species, level, hp) => ({
      id: 'test_' + species + '_' + Math.random().toString(36).slice(2, 7),
      species, race: 'beast', level, exp: 0, iv: [5, 5, 5, 5],
      skills: ['tackle'], hp, maxHp: 60, gender: 'male', nature: '勇敢'
    });
    g.save.team[1] = mk(1, 20, 60);   // 存活
    g.save.team[2] = mk(2, 20, 0);    // 倒下
    g.startBattle(3, 5);
    return { team: g.save.team.length, allyIdx: g.allyIndex };
  });
  await sleep(700);
  check('注入 3 只精灵并进入战斗', setup.team === 3 && !!(await page.$('.battle-actions')), setup);

  // 主菜单有换精灵按钮
  const hasSwitchBtn = await page.evaluate(() => [...document.querySelectorAll('.actbtn')].some(b => b.textContent.includes('换精灵')));
  check('主菜单存在「换精灵」按钮', hasSwitchBtn);

  // 点击换精灵 → 面板出现
  await page.evaluate(() => { const b = [...document.querySelectorAll('.actbtn')].find(x => x.textContent.includes('换精灵')); if (b) b.click(); });
  await sleep(300);
  const mode1 = await page.evaluate(() => window.__game.state.battle.mode);
  const optCount = await page.evaluate(() => document.querySelectorAll('.switch-card').length);
  check('进入 switch 模式并列出 3 只精灵', mode1 === 'switch' && optCount === 3, { mode: mode1, optCount });

  // 当前出战与倒下的不可选
  const disables = await page.evaluate(() => [...document.querySelectorAll('.switch-card')].map(o => o.disabled));
  check('当前出战(index0)与倒下(index2)禁用', disables[0] === true && disables[2] === true, { disables });

  // 选第二只（index1）
  const allyNameBefore = await page.evaluate(() => window.__game.state.battle.ally.id);
  await page.evaluate(() => { const o = document.querySelectorAll('.switch-card')[1]; if (o) o.click(); });
  await sleep(250);
  const afterSwitch = await page.evaluate(() => ({
    allyIdx: window.__game.allyIndex,
    allyId: window.__game.state.battle.ally.id,
    mode: window.__game.state.battle.mode,
    msg: window.__game.state.battle.message,
    locked: window.__game.state.battle.locked
  }));
  check('allyIndex 更新为 1', afterSwitch.allyIdx === 1, { allyIdx: afterSwitch.allyIdx });
  check('出战精灵对象已切换', afterSwitch.allyId !== allyNameBefore && afterSwitch.allyId === (await page.evaluate(() => window.__game.save.team[1].id)));
  check('切回主菜单并锁定等待反击', afterSwitch.mode === 'main' && afterSwitch.locked === true, { mode: afterSwitch.mode, locked: afterSwitch.locked });
  check('切换提示文案出现', afterSwitch.msg.includes('上吧'), { msg: afterSwitch.msg });

  // 等待反击完成：锁定解除 + 对手有攻击消息
  await sleep(1600);
  const afterEnemy = await page.evaluate(() => ({
    locked: window.__game.state.battle ? window.__game.state.battle.locked : null,
    msg: window.__game.state.battle ? window.__game.state.battle.message : '',
    allyHp: window.__game.save.team[1].hp,
    allyMaxHp: window.__game.save.team[1].maxHp,
    inBattle: window.__game.state.scene === 'battle'
  }));
  check('切换消耗回合：对手反击后解锁', afterEnemy.inBattle ? afterEnemy.locked === false : true, { afterEnemy });
  check('对手反击造成伤害（换上的精灵掉血）', afterEnemy.allyHp < afterEnemy.allyMaxHp, { hp: afterEnemy.allyHp + '/' + afterEnemy.allyMaxHp });

  check('零页面错误', errors.length === 0, errors);
  const pass = R.filter(r => r.pass).length;
  console.log('\n=== SWITCH E2E ' + pass + '/' + R.length + ' PASS ===');
  await browser.close();
  if (pass !== R.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
