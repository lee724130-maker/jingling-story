/* E2E：精灵蛋孵化（服务端权威，纯 HTTP）
 * 验证：探索按种子掉落精灵蛋 / 蛋进入权威存档 / 未满步数拒绝孵化 /
 *       探索推进步数到可孵化 / 孵化产出池内物种并进入仓库 / 重复与伪造 uid 拒绝 /
 *       背包上限 6 枚 / 竞技场商店上架星辉蛋与积分校验。
 * 运行：node docs/_e2e_egg.js （需服务端 3001 已用最新代码启动）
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
/** 与服务端 shared/rules 一致的 djb2 校验和（16 进制补零 8 位） */
function checksum(payload) { let h = 5381; for (let i = 0; i < payload.length; i++) h = ((h << 5) + h + payload.charCodeAt(i)) >>> 0; return h.toString(16).padStart(8, '0'); }
/** 与服务端一致的 LCG 伪随机 */
function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

const EGG_IDS = ['leaf_egg', 'flame_egg', 'tide_egg', 'mystic_egg'];
const NEED = { leaf_egg: 8, flame_egg: 10, tide_egg: 10, mystic_egg: 14 };
const WEIGHT = { leaf_egg: 46, flame_egg: 24, tide_egg: 22, mystic_egg: 8 };
const POOL = { leaf_egg: [1, 3, 6, 9], flame_egg: [2, 5, 7, 10], tide_egg: [4, 8, 11, 12], mystic_egg: [21, 24, 27, 31] };

/** 复算服务端掉落：seededRandom(seed+7777) 第一次 < 0.08 即掉落，第二次按权重抽蛋 */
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
  const exploreId = `ex_egg_${Date.now()}_${++exSeq}`;
  const dto = { exploreId, dungeonId, seed, clientChecksum: checksum([exploreId, dungeonId, seed].join('|')) };
  return post('/api/game/explore', dto, token);
}

(async () => {
  const uname = 'EGGe2e_' + Date.now();
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) { console.error('登录失败', login); process.exit(1); }
  const token = login.data.token;
  check('登录成功', !!token);

  // 初始化权威存档（legacy 登录只建账号，不自动建存档）
  const initSave = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 200, gems: 0 },
    team: [{ id: 'm_egg', species: 1, race: 'beast', level: 20, exp: 0, iv: [8, 8, 8, 8],
      skills: ['tackle', 'ember'], pp: [45, 25], hp: 90, maxHp: 90, gender: 'male', nature: '勇敢' }],
    storage: [],
    bag: { ball: 0, herb: 0 },
    progress: { map: 'qingya', flags: ['story:starter_chosen', 'balance:pp_v2'] },
    pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  const init = await post('/api/player/save', { version: 0, data: initSave }, token);
  check('初始化存档成功', init.code === 0, { code: init.code, msg: init.message });

  // ---- 1) 找到必定掉蛋的种子 ----
  let dropSeed = 0, expectEgg = null;
  for (let s = 1000; s < 6000; s++) {
    const id = simulateDrop(s);
    if (id) { dropSeed = s; expectEgg = id; break; }
  }
  check('找到必定掉蛋的种子', dropSeed > 0 && !!expectEgg, { dropSeed, expectEgg });

  const r1 = await explore(token, dropSeed);
  check('探索成功', r1.code === 0, r1.message);
  const eggs1 = r1.data?.data?.eggs || [];
  check('探索掉落精灵蛋', r1.data?.egg?.id === expectEgg, r1.data?.egg);
  check('蛋写入权威存档', eggs1.length === 1 && eggs1[0].egg === expectEgg, eggs1);
  check('新蛋步数为 0 且 need 正确', eggs1[0].steps === 0 && eggs1[0].need === NEED[expectEgg], eggs1[0]);
  check('探索文案包含蛋名', /蛋/.test(r1.data?.text || ''), r1.data?.text);

  const eggUid = eggs1[0].uid;

  // ---- 2) 未满步数拒绝孵化 ----
  const early = await post('/api/game/egg/hatch', { eggUid }, token);
  check('步数未满拒绝孵化', early.code === 3001, { code: early.code, msg: early.message });

  // ---- 3) 探索推进步数到可孵化 ----
  let save = r1.data.data;
  let steps = 0;
  for (let i = 0; i < NEED[expectEgg] + 4; i++) {
    const r = await explore(token, 200000 + i * 37);
    if (r.code !== 0) break;
    save = r.data.data;
    const e = (save.eggs || []).find(x => x.uid === eggUid);
    if (!e) break;
    steps = e.steps;
    if (steps >= e.need) break;
  }
  check('探索推进蛋的步数', steps >= NEED[expectEgg], { steps, need: NEED[expectEgg] });

  // ---- 4) 孵化 ----
  const storageBefore = save.storage.length;
  const verBefore = save.version ?? 0;
  const hat = await post('/api/game/egg/hatch', { eggUid }, token);
  check('可孵化时孵化成功', hat.code === 0, { code: hat.code, msg: hat.message });
  const mon = hat.data?.monster;
  check('孵化物种来自蛋池', !!mon && POOL[expectEgg].includes(mon.species), mon && { species: mon.species, pool: POOL[expectEgg] });
  check('孵化精灵等级 5 且满血', !!mon && mon.level === 5 && mon.hp === mon.maxHp, mon && { lv: mon.level, hp: mon.hp, maxHp: mon.maxHp });
  check('孵化精灵进入仓库', hat.data.data.storage.length === storageBefore + 1);
  check('蛋从存档移除', !(hat.data.data.eggs || []).some(e => e.uid === eggUid));
  check('孵化后版本递增', (hat.data.version ?? 0) > verBefore, { before: verBefore, after: hat.data.version });
  check('孵化文案含精灵名', /孵化出来了/.test(hat.data.text || ''), hat.data.text);

  // ---- 5) 重复 / 伪造 uid ----
  const again = await post('/api/game/egg/hatch', { eggUid }, token);
  check('重复孵化被拒绝', again.code === 3001, { code: again.code, msg: again.message });
  const bogus = await post('/api/game/egg/hatch', { eggUid: 'egg_not_exist' }, token);
  check('伪造蛋 uid 被拒绝', bogus.code === 3001, { code: bogus.code, msg: bogus.message });

  // ---- 6) 背包上限 6 枚 ----
  const dropSeeds = [];
  for (let s = 100000; s < 200000 && dropSeeds.length < 9; s++) {
    if (simulateDrop(s)) dropSeeds.push(s);
  }
  let maxLen = 0, last = null;
  for (const s of dropSeeds) {
    const r = await explore(token, s);
    if (r.code !== 0) continue;
    last = r.data.data;
    maxLen = Math.max(maxLen, (last.eggs || []).length);
  }
  check('连续掉蛋时背包不超过 6 枚', maxLen <= 6 && (last.eggs || []).length === 6, { maxLen, now: (last.eggs || []).length });
  const extra = await explore(token, dropSeeds[dropSeeds.length - 1] + 1);
  check('背包满后不再掉落新蛋', extra.code === 0 && (extra.data.data.eggs || []).length === 6, { len: (extra.data.data.eggs || []).length });

  // ---- 7) 竞技场商店（视图由前端 shared/arena 本地生成，这里验证服务端兑换校验）----
  const ex = await post('/api/game/arena/exchange', { itemId: 'shop_egg' }, token);
  check('积分不足时兑换蛋被拒绝', ex.code === 3001 && /积分不足/.test(ex.message || ''), { code: ex.code, msg: ex.message });
  const bad = await post('/api/game/arena/exchange', { itemId: 'shop_not_exist' }, token);
  check('伪造商品 id 被拒绝', bad.code === 3001, { code: bad.code, msg: bad.message });

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== EGG E2E ${pass}/${R.length} ===`);
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
