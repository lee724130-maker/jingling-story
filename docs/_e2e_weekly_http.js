/* 每周挑战 E2E（服务端权威，纯 HTTP）
 * 验证：未登录拒绝 / 真实事件累加周进度 / 未完成拒绝 / 完成后领奖入账 / 重复领奖拒绝 /
 *       旧周进度不能领本周奖 / 伪造 id 拒绝 / 客户端伪造字段无效 / 领取不改他人数据。
 * 运行：node docs/_e2e_weekly_http.js （需 3001 已用最新代码启动）
 */
const http = require('http');
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const HOST = 'localhost', PORT = 3001;
const R = [];
function check(name, cond, extra) {
  R.push({ name, pass: !!cond });
  console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : '');
}
function req(p, method, body, token) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const headers = {};
    if (data) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(data); }
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = http.request({ host: HOST, port: PORT, path: p, method, headers }, res => {
      let buf = ''; res.on('data', c => buf += c);
      res.on('end', () => { try { resolve(JSON.parse(buf)); } catch { resolve({ raw: buf, status: res.statusCode }); } });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const get = (p, token) => req(p, 'GET', undefined, token);
const post = (p, b, token) => req(p, 'POST', b, token);

function loadBundle(entry) {
  const result = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'shared', entry)], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent' });
  const m = new Module(entry + '_bundle', module);
  m.filename = path.join(__dirname, '_' + entry + '_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(result.outputFiles[0].text, m.filename);
  return m.exports;
}

function mkMon(id) {
  return { id, species: 1, race: 'beast', level: 20, exp: 0, iv: [8, 8, 8, 8], skills: ['tackle', 'ember'],
    pp: [45, 25], hp: 100, maxHp: 100, gender: 'male', nature: '勇敢', bond: 0 };
}

async function newToken() {
  const uname = '周挑战E2E_' + Date.now() + '_' + Math.floor(Math.random() * 1e4);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) throw new Error('登录失败: ' + login.message);
  const save = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 100, gems: 0 },
    team: [mkMon('m1')], storage: [], bag: { ball: 5, herb: 2 },
    progress: { map: 'qingya', flags: [] }, pokedex: { seen: [1], caught: [1] }, lastHeal: { x: 0, y: 0 }
  };
  const init = await post('/api/player/save', { version: 0, data: save }, login.data.token);
  if (init.code !== 0) throw new Error('初始存档失败: ' + init.message);
  return login.data.token;
}

/** 读存档（返回完整 SaveResult：{ version, data }） */
async function readSave(token) {
  const r = await get('/api/player/save', token);
  return r.data;
}
/** 改存档：cb 直接改 save 对象，按当前 version 写回 */
async function patchSave(token, cb) {
  const cur = await readSave(token);
  const data = JSON.parse(JSON.stringify(cur.data));
  cb(data);
  const w = await post('/api/player/save', { version: cur.version, data }, token);
  if (w.code !== 0) throw new Error('写存档失败: ' + w.message);
  return w;
}

async function main() {
  console.log('==== WEEKLY HTTP E2E ====');
  const wk = loadBundle('weekly.ts');
  const { weeklyKey } = wk;

  // 1) 未登录拒绝
  const anon = await post('/api/game/weekly/claim', { weeklyId: 'weekly_win' });
  check('未登录领取被拒绝', anon.statusCode === 401 || anon.code !== 0, anon);

  const token = await newToken();

  // 2) 真实事件累加周进度：抚摸一次精灵（pet 不耗道具）
  const before = await readSave(token);
  const bondRes = await post('/api/game/bond/interact', { monsterId: 'm1', action: 'pet' }, token);
  check('抚摸互动成功（触发周计数）', bondRes.code === 0, bondRes.message);
  const afterPet = await readSave(token);
  const bondCount = afterPet.data.weekly?.counters?.bond ?? 0;
  check('真实事件累加 weekly.bond', bondCount >= 1, { before: before.data.weekly?.counters?.bond, after: bondCount });
  check('weekly.week 为本周周一', afterPet.data.weekly?.week === weeklyKey(), { server: afterPet.data.weekly?.week, expect: weeklyKey() });

  // 3) 未完成不能领
  const notDone = await post('/api/game/weekly/claim', { weeklyId: 'weekly_bond' }, token);
  check('未完成时领取被拒', notDone.code !== 0, notDone.message);

  // 4) 伪造 id 拒绝
  const badId = await post('/api/game/weekly/claim', { weeklyId: 'weekly_not_exist' }, token);
  check('伪造挑战 id 被拒', badId.code !== 0, badId.message);
  const noId = await post('/api/game/weekly/claim', {}, token);
  check('缺少 id 被拒', noId.code !== 0, noId.message);

  // 5) 客户端伪造进度字段无效（服务端只认存档里的权威计数）
  const fake = await post('/api/game/weekly/claim', { weeklyId: 'weekly_win', progress: 999, counters: { win: 999 }, reward: { coins: 99999 } }, token);
  check('客户端伪造 progress/counters 无效', fake.code !== 0, fake.message);

  // 6) 达成后领奖：直接把权威计数写到目标值（模拟服务端累计结果）
  await patchSave(token, s => {
    s.weekly = s.weekly || { week: weeklyKey(), counters: {}, claimed: [] };
    s.weekly.week = weeklyKey();
    s.weekly.counters.win = 12;
  });
  const coinsBefore = (await readSave(token)).data.resources.coins;
  const claim = await post('/api/game/weekly/claim', { weeklyId: 'weekly_win' }, token);
  check('达成后领取成功', claim.code === 0, claim.message);
  check('奖励按定义发放（400 灵石 + 3 优质球）',
    claim.data && claim.data.reward.coins === 400 && claim.data.reward.ball_good === 3, claim.data && claim.data.reward);
  const afterClaim = await readSave(token);
  check('灵石实际入账', afterClaim.data.resources.coins === coinsBefore + 400, { before: coinsBefore, after: afterClaim.data.resources.coins });
  check('优质球实际入账', (afterClaim.data.bag.ball_good || 0) === 3, afterClaim.data.bag.ball_good);
  check('claimed 记录已写入', (afterClaim.data.weekly?.claimed || []).includes('weekly_win'), afterClaim.data.weekly?.claimed);
  check('version 递增', claim.data.version > 0, claim.data.version);

  // 7) 重复领奖拒绝
  const dup = await post('/api/game/weekly/claim', { weeklyId: 'weekly_win' }, token);
  check('重复领取被拒', dup.code !== 0, dup.message);

  // 8) 旧周进度不能领本周奖励：把 week 改成上周并塞满计数
  await patchSave(token, s => {
    s.weekly = { week: '2020-01-06', counters: { catch: 99 }, claimed: [] };
  });
  const staleClaim = await post('/api/game/weekly/claim', { weeklyId: 'weekly_catch' }, token);
  check('旧周进度无法领取本周奖励', staleClaim.code !== 0, staleClaim.message);
  // 领奖失败不写存档（避免无意义写入），但读取视图时必须按新周归零
  const afterStale = await readSave(token);
  const staleViews = wk.allWeeklyViews(afterStale.data);
  check('旧周数据读取时进度归零、不可领取',
    staleViews.every(v => v.progress === 0 && !v.claimed && !v.complete),
    staleViews.map(v => ({ id: v.id, p: v.progress, c: v.claimed })));

  // 9) 计数上限：写超目标值也能正常领（进度裁剪）
  await patchSave(token, s => {
    s.weekly = { week: weeklyKey(), counters: { explore: 999 }, claimed: [] };
  });
  const bigClaim = await post('/api/game/weekly/claim', { weeklyId: 'weekly_explore' }, token);
  check('超目标计数可正常领取（不因超量报错）', bigClaim.code === 0, bigClaim.message);

  // 10) 不同账号互不影响
  const token2 = await newToken();
  const other = await readSave(token2);
  check('新账号周挑战独立（无 claimed 残留）', (other.data.weekly?.claimed || []).length === 0, other.data.weekly);

  const pass = R.filter(x => x.pass).length;
  console.log(`\n=== WEEKLY HTTP ${pass}/${R.length} PASS ===`);
  if (pass !== R.length) process.exit(1);
}

main().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
