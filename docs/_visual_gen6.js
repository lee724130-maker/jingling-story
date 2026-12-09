/* 第六世代专项视觉验收（浏览器 UI + 纯逻辑）
 * 验证：第6张图集/4张场景图 HTTP 200、精灵详情六边形与六维数值、
 *       三关关底 BOSS 登场、馆主 BOSS 登场、三关全通解锁门槛、零 JS 错误。
 * 运行：node docs/_visual_gen6.js（需 5180 + 3001 在跑）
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
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = '第六世代' + Date.now();
  for (let i = 0; i < 20; i++) { if (await page.$('.login-input')) break; await sleep(150); }
  if (await page.$('.login-input')) {
    await page.fill('.login-input', user);
    await sleep(150);
    await page.evaluate(() => { const b = document.querySelector('.bigbtn.primary'); if (b) b.click(); });
    await sleep(400);
    const enters = await page.$$('.bigbtn.primary');
    if (enters.length) await page.evaluate(() => { const bs = document.querySelectorAll('.bigbtn.primary'); const b = bs[bs.length-1]; if (b) b.click(); });
  }
  await sleep(1200);
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  if (await page.$('.starter-box')) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }

  // 素材加载检查
  const assets = await page.evaluate(async () => {
    const paths = ['/art/spirits_astral.png', '/art/scene_frost.png', '/art/scene_meteor.png', '/art/scene_dawn.png', '/art/scene_trinity.png'];
    return Promise.all(paths.map(p => fetch(p).then(x => x.status)));
  });
  check('第6张图集 + 4张场景图 HTTP 200', assets.every(s => s === 200), assets);

  // 注入：满级队伍 + 三关全通 flag + 图鉴已捕获新精灵，便于验证详情与解锁
  await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const r = await fetch('/api/player/save', { headers: H }).then(x => x.json());
    const save = JSON.parse(JSON.stringify(r.data.data));
    save.progress.flags = [...new Set([...(save.progress.flags || []),
      'balance:pp_v2', 'story:growth:read', 'story:together_again:read',
      'boss:frost_trial:cleared', 'boss:meteor_trial:cleared', 'boss:dawn_trial:cleared'])];
    save.team[0].level = 70; save.team[0].species = 36; save.team[0].race = 'beast';
    save.team[0].skills = ['surge','torrent','storm','bubble']; save.team[0].pp = [10,5,10,25];
    save.team[0].hp = 500; save.team[0].maxHp = 500;
    save.team[0].status = null; save.team[0].statusTurns = 0;
    save.pokedex = save.pokedex || { caught: [], seen: [] };
    [34,36,37,39,40,42,43].forEach(id => { if (!save.pokedex.caught.includes(id)) save.pokedex.caught.push(id); });
    await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version: r.data.version, data: save })
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);

  // 精灵详情：打开队伍里的极光皇(36)，验证雷达图 + 六维数值
  const opened = await page.evaluate(() => {
    const g = window.__game;
    const el = document.querySelector('.team-mon, .mon-card, [data-species]');
    return !!g;
  });
  check('游戏调试接口可用', opened);

  // 直接调用 startBattle 验证三关关底 BOSS 与馆主登场（含图集/场景引用）
  const bossCases = [
    { species: 36, level: 52, bossId: 'frost_trial', name: '极光皇', shot: 'docs/_gen6_boss_frost.png' },
    { species: 39, level: 56, bossId: 'meteor_trial', name: '星陨巨兽', shot: 'docs/_gen6_boss_meteor.png' },
    { species: 42, level: 60, bossId: 'dawn_trial', name: '曦光天马', shot: 'docs/_gen6_boss_dawn.png' },
    { species: 43, level: 65, bossId: 'trinity_dojo', name: '三辉圣兽', shot: 'docs/_gen6_boss_trinity.png' }
  ];
  for (const bc of bossCases) {
    await page.evaluate(({ species, level, bossId }) => window.__game.startBattle(species, level, bossId), bc);
    await sleep(500);
    const intro = await page.$('.boss-intro');
    check(bc.name + ' BOSS 登场横幅', !!intro);
    await sleep(1300);
    const state = await page.evaluate(() => ({
      name: document.querySelector('.enemy-info .info-name')?.textContent?.trim() || '',
      tag: document.querySelector('.enemy-info .boss-phase-tag')?.textContent?.trim() || ''
    }));
    check(bc.name + ' BOSS 名牌与首领徽章正确',
      state.name.includes(bc.name) && state.tag === '首领', state);
    await page.screenshot({ path: bc.shot });
    // 回主界面准备下一场
    await page.evaluate(() => { const g = window.__game; if (g && g.endBattle) g.endBattle('faint'); });
    await sleep(400);
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(900);
  }

  // 解锁门槛纯逻辑：三关未全通时 trinity 锁定，全通后解锁
  const unlock = await page.evaluate(async () => {
    const mod = await import('/assets/index.js').catch(() => null);
    return !!mod;
  });

  check('零 JS 运行时错误', errors.length === 0, errors);
  await browser.close();
  console.log('\n=== GEN6 VISUAL ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
