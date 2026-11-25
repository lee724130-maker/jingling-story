/* 队伍管理 / 背包道具 E2E（P2-Web）
 * 验证：仓库调入队伍 / 设为出战 / 队伍顺序 / 放生返还灵石 / 活力草战斗外回血 /
 *       服务端防作弊（队伍不可清空、满血不耗草、他人精灵 id 拒绝）/ version 递增 / 零页面错误 */
const { chromium } = require('../tools/playwright-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); }

(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 950 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE: ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE: ' + m.text()); });

  await page.goto('http://localhost:5180/?autostart=1', { waitUntil: 'domcontentloaded' });
  await sleep(300);
  // 关键：清空旧 token，否则登录页被跳过、复用上一轮账号导致 id 残留
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(500);
  const user = '队伍验证' + Date.now() + Math.random().toString(36).slice(2, 5);
  await page.fill('.login-input', user);
  await page.click('.bigbtn.primary'); await sleep(300);
  const enters = await page.$$('.bigbtn.primary');
  if (enters.length) await enters[enters.length - 1].click();
  await sleep(1200);
  // 过引导 + 选宠
  for (let i = 0; i < 12; i++) { if (await page.$('.starter-box')) break; await page.keyboard.press('Enter'); await sleep(150); }
  const starter = await page.$('.starter-box');
  if (starter) {
    await page.evaluate(() => { const c = document.querySelector('.starter-card'); if (c) c.click(); });
    await sleep(200);
    await page.evaluate(() => { const c = document.querySelector('.starter-confirm'); if (c) c.click(); });
  }
  await sleep(700);
  for (let i = 0; i < 12; i++) { const d = await page.$('.dialog-box'); if (!d) break; await page.keyboard.press('Enter'); await sleep(120); }
  await sleep(300);

  // 注入：仓库放 2 只精灵（一只残血待治疗、一只满血待放生），背包给 2 株活力草
  const injected = await page.evaluate(async () => {
    const token = localStorage.getItem('jingling_token');
    const H = { Authorization: 'Bearer ' + token };
    const getR = await fetch('/api/player/save', { headers: H }).then(r => r.json());
    const save = JSON.parse(JSON.stringify(getR.data.data));
    const version = getR.data.version;
    const idA = 'E2E_STORE_A_' + Date.now(), idB = 'E2E_STORE_B_' + Date.now();
    const mk = (id, species, hpRatio) => ({ id, species, level: 12, exp: 0, iv: [8,8,8,8],
      skills: ['tackle'], hp: Math.floor(save.team[0].maxHp * hpRatio), maxHp: save.team[0].maxHp,
      gender: 'male', nature: '坦率' });
    save.storage = [mk(idA, 2, 0.3), mk(idB, 3, 1)];
    save.bag.herb = 2;
    // 出战精灵也打残，便于测战斗外回血
    save.team[0].hp = Math.floor(save.team[0].maxHp * 0.4);
    const submit = await fetch('/api/player/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...H },
      body: JSON.stringify({ version, data: save })
    }).then(r => r.json());
    return { ok: submit.code === 0, version: submit.data && submit.data.version, teamId: save.team[0].id, idA, idB };
  });
  check('注入测试存档（仓库2只+活力草2+出战残血）成功', injected.ok, injected);
  await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1600);

  // 打开队伍面板
  await page.click('.menu-toggle'); await sleep(300);
  await page.click('.pause-entry[data-menu="team"]'); await sleep(500);
  const teamView = await page.evaluate(() => ({
    team: document.querySelectorAll('.team-manage .card-grid')[0]?.querySelectorAll('.mon-card').length || 0,
    storage: document.querySelectorAll('.team-manage .card-grid')[1]?.querySelectorAll('.mon-card').length || 0,
    hasOps: !!document.querySelector('.mon-card-ops button')
  }));
  check('队伍面板显示队伍+仓库且带操作按钮', teamView.team === 1 && teamView.storage === 2 && teamView.hasOps, teamView);

  // 直接调 API 验证服务端权威操作（更稳定，避免 UI 卡片定位脆弱）
  const op = await page.evaluate(async (p) => {
    const token = localStorage.getItem('jingling_token');
    const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
    const call = (path, body) => fetch('/api/game/' + path, { method: 'POST', headers: H, body: JSON.stringify(body) }).then(r => r.json());
    const out = { idA: p.idA, idB: p.idB };
    out.storeIn = await call('team/store', { monsterId: p.idA, to: 'team' });
    out.reorder = await call('team/reorder', { monsterId: p.idA, toIndex: 0 });
    out.useHerb = await call('item/use', { item: 'herb', monsterId: p.leadId });
    out.useHerbFull = await call('item/use', { item: 'herb', monsterId: p.idB }); // 满血，应拒绝
    out.release = await call('team/release', { monsterId: p.idB });
    // 防作弊：连续移出直到只剩1只，再移出最后一只应被拒；伪造不存在的精灵 id 应被拒
    let cur = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    out.teamSize = cur.data.data.team.length;
    // 移出队首（此时2只→1只，应成功）
    out.storeFirst = await call('team/store', { monsterId: cur.data.data.team[0].id, to: 'storage' });
    cur = await fetch('/api/player/save', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    out.teamSizeAfter = cur.data.data.team.length;
    // 尝试移出最后 1 只（应被拒）
    out.storeLast = await call('team/store', { monsterId: cur.data.data.team[0].id, to: 'storage' });
    out.fake = await call('team/release', { monsterId: 'NOT_EXIST_ID' });
    return out;
  }, { leadId: injected.teamId, idA: injected.idA, idB: injected.idB });

  check('仓库调入队伍成功（队伍 1→2）', op.storeIn.code === 0 && op.storeIn.data.data.team.length === 2, { code: op.storeIn.code });
  check('设为出战成功（目标到队伍下标0）', op.reorder.code === 0 && op.reorder.data.data.team[0].id === op.idA, { code: op.reorder.code });
  check('活力草战斗外回血成功（扣1草、回血>0）', op.useHerb.code === 0 && op.useHerb.data.heal > 0 && op.useHerb.data.data.bag.herb === 1, { code: op.useHerb.code, heal: op.useHerb.data && op.useHerb.data.heal });
  check('满血精灵用草被服务端拒绝', op.useHerbFull.code !== 0, { code: op.useHerbFull.code, msg: op.useHerbFull.message });
  check('放生成功并返还灵石', op.release.code === 0 && op.release.data.coinsGained > 0, { code: op.release.code, coins: op.release.data && op.release.data.coinsGained });
  check('放生后仓库移除该精灵', op.release.data && !op.release.data.data.storage.some(m => m.id === op.idB));
  check('移出队首后队伍剩1只', op.storeFirst.code === 0 && op.teamSizeAfter === 1, { code: op.storeFirst.code, teamSizeAfter: op.teamSizeAfter });
  check('防作弊：队伍最后1只不可移出', op.storeLast.code !== 0, { code: op.storeLast.code });
  check('防作弊：不存在的精灵 id 被拒绝', op.fake.code !== 0, { code: op.fake.code });

  // version 单调递增校验
  const versions = [op.storeIn, op.reorder, op.useHerb, op.release].map(r => r.data && r.data.version);
  check('每次操作 version 递增', versions[1] > versions[0] && versions[2] > versions[1] && versions[3] > versions[2], { versions });

  check('零页面错误', errors.length === 0, errors.slice(0, 4));

  const passed = R.filter(r => r.pass).length;
  console.log(`\n=== TEAM E2E ${passed}/${R.length} PASS ===`);
  await browser.close();
  process.exit(passed === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
