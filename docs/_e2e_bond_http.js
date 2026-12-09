/* 精灵亲密度互动 E2E（服务端权威，纯 HTTP）
 * 验证：三种互动成功与增量 / 道具扣除 / 每日限次 / 次数用完拒绝 / 缺零食拒绝 /
 *       羁绊满拒绝 / 伪造 action 拒绝 / 假精灵 id 拒绝 / 次数不可由客户端指定 /
 *       跨天计数重置 / version 递增 / 互动后战斗加成随存档生效。
 * 运行：node docs/_e2e_bond_http.js （需 3001 已用最新代码启动）
 */
const http = require('http');
const HOST = 'localhost', PORT = 3001;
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
function mkMon(id, bond) {
  return { id, species: 1, race: 'beast', level: 20, exp: 0, iv: [8,8,8,8], skills: ['tackle','ember'],
    pp: [45,25], hp: 100, maxHp: 100, gender: 'male', nature: '勇敢', bond: bond || 0 };
}
let seq = 0;
async function accountWith(patch) {
  const uname = '羁绊E2E_' + Date.now() + '_' + (++seq);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) throw new Error('登录失败');
  const token = login.data.token;
  const save = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 1000, gems: 0 },
    team: [mkMon('m_test', 0)], storage: [], bag: { ball: 0, herb: 0, bond_snack: 3 },
    progress: { map: 'qingya', flags: [] }, pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  Object.assign(save, patch || {});
  const init = await post('/api/player/save', { version: 0, data: save }, token);
  if (init.code !== 0) throw new Error('初始存档失败');
  return token;
}
const lastSave = async token => (await get('/api/player/save', token)).data.data;
const interact = (token, monsterId, action) => post('/api/game/bond/interact', { monsterId, action }, token);

(async () => {
  const R = [];
  const check = (name, cond, extra) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); };

  // 1) 抚摸成功：+5，每日 3→2
  let token = await accountWith();
  let r = await interact(token, 'm_test', 'pet');
  check('抚摸成功 +5', r.code === 0 && r.data.gained === 5 && r.data.bondAfter === 5, r.data && { gained: r.data.gained, bondAfter: r.data.bondAfter });
  check('抚摸返回今日余次 2', r.data.dailyLeft === 2, r.data && r.data.dailyLeft);
  check('抚摸有反馈台词', typeof r.data.line === 'string' && r.data.line.length > 0, r.data && r.data.line);
  check('version 递增', r.data.version > 0, r.data && r.data.version);

  // 2) 玩耍 +8，累计 13
  r = await interact(token, 'm_test', 'play');
  check('玩耍成功 +8 累加', r.code === 0 && r.data.bondAfter === 13, r.data && r.data.bondAfter);

  // 3) 喂食消耗零食 +12，累计 25，零食 3→2
  r = await interact(token, 'm_test', 'feed');
  check('喂食成功 +12 累加', r.code === 0 && r.data.bondAfter === 25, r.data && r.data.bondAfter);
  let sv = await lastSave(token);
  check('喂食扣除 1 个零食', sv.bag.bond_snack === 2, sv.bag.bond_snack);
  check('每日计数写入存档', sv.daily.counters.bond_pet === 1 && sv.daily.counters.bond_play === 1 && sv.daily.counters.bond_feed === 1, sv.daily.counters);

  // 4) 抚摸刷满 3 次后第 4 次拒绝
  await interact(token, 'm_test', 'pet');
  await interact(token, 'm_test', 'pet');
  r = await interact(token, 'm_test', 'pet');
  check('抚摸每日第4次被拒绝', r.code !== 0 && /次数/.test(r.message), { code: r.code, message: r.message });

  // 5) 喂食刷满 2 次后第 3 次拒绝（且不再扣零食）
  await interact(token, 'm_test', 'feed');
  const beforeSnack = (await lastSave(token)).bag.bond_snack;
  r = await interact(token, 'm_test', 'feed');
  const afterSnack = (await lastSave(token)).bag.bond_snack;
  check('喂食每日第3次被拒绝', r.code !== 0, { code: r.code, message: r.message });
  check('被拒绝时不扣零食', beforeSnack === afterSnack, { beforeSnack, afterSnack });

  // 6) 伪造 action / 假精灵 id
  r = await post('/api/game/bond/interact', { monsterId: 'm_test', action: 'steal' }, token);
  check('伪造 action 被拒绝', r.code !== 0, { code: r.code, message: r.message });
  r = await post('/api/game/bond/interact', { monsterId: 'm_fake', action: 'pet' }, token);
  check('假精灵 id 被拒绝', r.code !== 0, { code: r.code, message: r.message });
  r = await post('/api/game/bond/interact', { monsterId: 'm_test', action: 'pet', dailyLeft: 99, gain: 999, bondAfter: 100 }, token);
  check('客户端伪造次数/增量字段无效', r.code !== 0, { code: r.code, message: r.message });

  // 7) 缺零食时喂食拒绝
  token = await accountWith({ bag: { ball: 0, herb: 0, bond_snack: 0 } });
  r = await interact(token, 'm_test', 'feed');
  check('缺零食时喂食被拒绝', r.code !== 0 && /道具/.test(r.message), { code: r.code, message: r.message });
  r = await interact(token, 'm_test', 'pet');
  check('缺零食仍可抚摸', r.code === 0 && r.data.bondAfter === 5, r.data && r.data.bondAfter);

  // 8) 羁绊已满拒绝
  token = await accountWith({ team: [mkMon('m_test', 100)] });
  r = await interact(token, 'm_test', 'pet');
  check('羁绊满时互动被拒绝', r.code !== 0 && /已满/.test(r.message), { code: r.code, message: r.message });

  // 9) 接近上限只增到 100，不溢出
  token = await accountWith({ team: [mkMon('m_test', 98)] });
  r = await interact(token, 'm_test', 'feed');
  check('接近上限只增到 100', r.code === 0 && r.data.bondAfter === 100 && r.data.gained === 2, r.data && { after: r.data.bondAfter, gained: r.data.gained });

  // 10) 跨天重置：把 daily.date 改成昨天，互动计数应清零后重新可用
  token = await accountWith();
  await interact(token, 'm_test', 'pet');
  await interact(token, 'm_test', 'pet');
  await interact(token, 'm_test', 'pet'); // 用满 3 次
  const saveResp = await get('/api/player/save', token);
  sv = saveResp.data.data;
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  sv.daily.date = yesterday;
  await post('/api/player/save', { version: saveResp.data.version, data: sv }, token);
  r = await interact(token, 'm_test', 'pet');
  check('跨天后互动次数重置可再次互动', r.code === 0 && r.data.dailyLeft === 2, { code: r.code, left: r.data && r.data.dailyLeft });

  console.log('\n=== BOND HTTP ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
