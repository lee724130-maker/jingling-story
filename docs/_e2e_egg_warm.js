/* E2E：暖石孵化加速（服务端权威，纯 HTTP）
 * 验证：商店上架暖石 / 购买暖石 / 无暖石拒绝加温 / 加温按种子推进固定步数并扣道具 /
 *       临近完成封顶+就绪 / 已完成蛋拒绝 / 伪造 uid 拒绝 / version 递增 /
 *       加温后可孵化且暖石不重复扣 / 每日养成计数累加。
 * 运行：node docs/_e2e_egg_warm.js （需服务端 3001 已用最新代码启动）
 */
const http = require('http');
const HOST = 'localhost', PORT = 3001;

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

function post(path, body, token) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) };
    if (token) headers.Authorization = 'Bearer ' + token;
    const req = http.request({ host: HOST, port: PORT, path, method: 'POST', headers }, res => {
      let buf = ''; res.on('data', c => buf += c); res.on('end', () => { try { resolve(JSON.parse(buf)); } catch { resolve(buf); } });
    });
    req.on('error', reject); req.write(data); req.end();
  });
}
function get(path, token) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: HOST, port: PORT, path, method: 'GET', headers: { Authorization: 'Bearer ' + token } }, res => {
      let buf = ''; res.on('data', c => buf += c); res.on('end', () => { try { resolve(JSON.parse(buf)); } catch { resolve(buf); } });
    });
    req.on('error', reject); req.end();
  });
}
function checksum(payload) { let h = 5381; for (let i = 0; i < payload.length; i++) h = ((h << 5) + h + payload.charCodeAt(i)) >>> 0; return h.toString(16).padStart(8, '0'); }
function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

const EGG_IDS = ['leaf_egg', 'flame_egg', 'tide_egg', 'mystic_egg'];
const NEED = { leaf_egg: 8, flame_egg: 10, tide_egg: 10, mystic_egg: 14 };
const WEIGHT = { leaf_egg: 46, flame_egg: 24, tide_egg: 22, mystic_egg: 8 };
function simulateDrop(seed) {
  const rng = seeded(seed + 7777);
  if (rng() >= 0.08) return null;
  const total = EGG_IDS.reduce((s, id) => s + WEIGHT[id], 0);
  let r = rng() * total;
  for (const id of EGG_IDS) { r -= WEIGHT[id]; if (r < 0) return id; }
  return EGG_IDS[EGG_IDS.length - 1];
}
let exSeq = 0;
async function explore(token, seed, dungeonId = 'meadow') {
  const exploreId = `ex_warm_${Date.now()}_${++exSeq}`;
  const dto = { exploreId, dungeonId, seed, clientChecksum: checksum([exploreId, dungeonId, seed].join('|')) };
  return post('/api/game/explore', dto, token);
}

(async () => {
  const uname = 'WARM_e2e_' + Date.now();
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) { console.error('登录失败', login); process.exit(1); }
  const token = login.data.token;
  check('登录成功', !!token);

  const initSave = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 500, gems: 0 },
    team: [{ id: 'm_warm', species: 1, race: 'beast', level: 20, exp: 0, iv: [8, 8, 8, 8],
      skills: ['tackle', 'ember'], pp: [45, 25], hp: 90, maxHp: 90, gender: 'male', nature: '勇敢' }],
    storage: [],
    bag: { ball: 0, herb: 0 },
    progress: { map: 'qingya', flags: ['story:starter_chosen', 'balance:pp_v2'] },
    pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  const init = await post('/api/player/save', { version: 0, data: initSave }, token);
  check('初始化存档成功', init.code === 0, { code: init.code, msg: init.message });

  // ---- 1) 商店购买暖石（服务端权威定价，SHOP_ITEMS 未含则会被拒） ----
  const buy = await post('/api/game/shop/buy', { item: 'warm_stone', count: 3 }, token);
  check('商店可购买暖石 ×3', buy.code === 0 && (buy.data?.data?.bag?.warm_stone || 0) === 3,
    { code: buy.code, msg: buy.message, bag: buy.data?.data?.bag });

  // ---- 2) 找必掉种子的蛋，先确认无暖石时拒绝（用另一账号清空 warm_stone 太麻烦，这里先造无库存场景） ----
  let dropSeed = 0, expectEgg = null;
  for (let s = 1000; s < 6000; s++) { const id = simulateDrop(s); if (id) { dropSeed = s; expectEgg = id; break; } }
  const r1 = await explore(token, dropSeed);
  check('探索掉落精灵蛋', r1.code === 0 && r1.data?.egg?.id === expectEgg, r1.data?.egg);
  const eggUid = r1.data.data.eggs[0].uid;
  const need = r1.data.data.eggs[0].need;

  // ---- 3) 无暖石时拒绝加温（临时把暖石清零） ----
  const cur = await get('/api/player/save', token);
  const drained = JSON.parse(JSON.stringify(cur.data.data));
  drained.bag.warm_stone = 0;
  const drainPut = await post('/api/player/save', { version: cur.data.version, data: drained }, token);
  check('清空暖石存档成功', drainPut.code === 0, { code: drainPut.code });
  const noStone = await post('/api/game/egg/warm', { eggUid }, token);
  check('无暖石时拒绝加温', noStone.code === 3001 && /暖石/.test(noStone.message || ''), { code: noStone.code, msg: noStone.message });

  // ---- 4) 补 3 颗暖石，验证加温推进固定步数并扣道具 ----
  const cur2 = await get('/api/player/save', token);
  const filled = JSON.parse(JSON.stringify(cur2.data.data));
  filled.bag.warm_stone = 3;
  const fillPut = await post('/api/player/save', { version: cur2.data.version, data: filled }, token);
  check('注入 3 颗暖石成功', fillPut.code === 0, { code: fillPut.code });

  const beforeSave = fillPut.data.data;
  const beforeEgg = beforeSave.eggs.find(e => e.uid === eggUid);
  const beforeVer = beforeSave.version ?? 0;
  const warm1 = await post('/api/game/egg/warm', { eggUid }, token);
  check('加温成功', warm1.code === 0, { code: warm1.code, msg: warm1.message });
  check('暖石推进 3 步', warm1.data?.stepsAdvanced === 3, warm1.data && { stepsAdvanced: warm1.data.stepsAdvanced });
  const afterEgg1 = warm1.data?.data?.eggs?.find(e => e.uid === eggUid);
  check('存档蛋步数 +3', afterEgg1 && afterEgg1.steps === beforeEgg.steps + 3, { before: beforeEgg.steps, after: afterEgg1?.steps });
  check('暖石扣除 1 颗', warm1.data?.data?.bag?.warm_stone === 2, { warm: warm1.data?.data?.bag?.warm_stone });
  check('版本递增', (warm1.data?.version ?? 0) > beforeVer, { before: beforeVer, after: warm1.data?.version });
  check('加温文案含蛋名与步数', /暖石/.test(warm1.data?.text || '') && /3 步/.test(warm1.data?.text || ''), warm1.data?.text);
  check('每日养成计数累加', (warm1.data?.data?.daily?.counters?.train || 0) >= 1, warm1.data?.data?.daily?.counters);

  // ---- 5) 连续加温到封顶，验证 capped 与 ready ----
  let last = warm1;
  let guard = 0;
  while (!(last.data?.data?.eggs?.find(e => e.uid === eggUid)?.steps >= need) && guard++ < 6) {
    last = await post('/api/game/egg/warm', { eggUid }, token);
    if (last.code !== 0) break;
  }
  const readyEgg = last.data?.data?.eggs?.find(e => e.uid === eggUid);
  check('连续加温推进至可孵化', readyEgg && readyEgg.steps === need && last.data?.ready === true,
    { steps: readyEgg?.steps, need, ready: last.data?.ready });
  check('封顶时 stepsAdvanced 不超过剩余步数', last.data?.stepsAdvanced <= 3, { stepsAdvanced: last.data?.stepsAdvanced });
  check('暖石恰好扣完', last.data?.data?.bag?.warm_stone === 0, { warm: last.data?.data?.bag?.warm_stone });

  // ---- 6) 已完成蛋拒绝再加温 ----
  const done = await post('/api/game/egg/warm', { eggUid }, token);
  check('已完成蛋拒绝加温', done.code === 3001 && /孵化/.test(done.message || ''), { code: done.code, msg: done.message });

  // ---- 7) 伪造 uid 拒绝 ----
  const bogus = await post('/api/game/egg/warm', { eggUid: 'egg_not_exist' }, token);
  check('伪造蛋 uid 拒绝加温', bogus.code === 3001, { code: bogus.code, msg: bogus.message });

  // ---- 8) 加温后的蛋可正常孵化，暖石不重复扣 ----
  const warmBeforeHatch = last.data.data.bag.warm_stone;
  const hat = await post('/api/game/egg/hatch', { eggUid }, token);
  check('加温后的蛋可以孵化', hat.code === 0, { code: hat.code, msg: hat.message });
  check('孵化不额外扣暖石', hat.data?.data?.bag?.warm_stone === warmBeforeHatch, { warm: hat.data?.data?.bag?.warm_stone });
  check('孵化后蛋从存档移除', !(hat.data?.data?.eggs || []).some(e => e.uid === eggUid));

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== EGG WARM E2E ${pass}/${R.length} ===`);
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
