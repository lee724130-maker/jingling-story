/* 异常状态系统 E2E（服务端权威，纯 HTTP）
 * 验证：合法状态写入存档 / 状态回合数按定义截断 / 非法状态拒绝 / 非法回合数拒绝 /
 *       校验和篡改拒绝 / 战败全队清状态 / 三种解除道具成功与错配拒绝 / version 递增。
 * 运行：node docs/_e2e_status.js （需服务端 3001 已用最新代码启动）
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
function checksum(payload) { let h = 5381; for (let i = 0; i < payload.length; i++) h = ((h << 5) + h + payload.charCodeAt(i)) >>> 0; return h.toString(16).padStart(8, '0'); }
function settlePayload(d) {
  return [d.battleId, d.result, d.enemySpecies, d.enemyLevel, d.allyIndex, d.rounds, d.herbsUsed,
    (d.ppUsed || []).join(','), d.allyStatus || 'none', d.allyStatusTurns || 0, d.seed].join('|');
}
function mkMon(id, status, turns) {
  const m = { id, species: 1, race: 'beast', level: 20, exp: 0, iv: [8,8,8,8],
    skills: ['tackle','ember'], pp: [45,25], hp: 60, maxHp: 100,
    gender: 'male', nature: '勇敢' };
  if (status) { m.status = status; m.statusTurns = turns; }
  return m;
}
let seq = 0;
async function accountWith(patch) {
  const uname = '状态E2E_' + Date.now() + '_' + (++seq);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) throw new Error('登录失败');
  const token = login.data.token;
  const save = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 1000, gems: 0 },
    team: [mkMon('m_test')], storage: [],
    bag: { ball: 0, herb: 0, cure_poison: 1, cure_paralysis: 1, cure_sleep: 1 },
    progress: { map: 'qingya', flags: ['balance:pp_v2'] }, pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  Object.assign(save, patch || {});
  const init = await post('/api/player/save', { version: 0, data: save }, token);
  if (init.code !== 0) throw new Error('初始存档失败');
  return token;
}
async function settle(token, opts) {
  const d = {
    battleId: 'st_e2e_' + Date.now() + '_' + (++seq), result: 'win',
    enemySpecies: 3, enemyLevel: 5, allyIndex: 0, rounds: 3, herbsUsed: 0,
    ppUsed: [1, 0], allyStatus: null, allyStatusTurns: 0, seed: 424242, clientChecksum: ''
  };
  Object.assign(d, opts || {});
  d.clientChecksum = checksum(settlePayload(d));
  return { r: await post('/api/game/battle/settle', d, token), dto: d };
}

(async () => {
  const R = [];
  const check = (name, cond, extra) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); };

  // 1) 合法中毒状态写入权威存档
  {
    const token = await accountWith();
    const { r } = await settle(token, { allyStatus: 'poison', allyStatusTurns: 2 });
    check('结算写入中毒状态成功', r.code === 0, 'code=' + r.code + ' ' + r.message);
    const save = (await get('/api/player/save', token)).data.data;
    check('存档中精灵状态为中毒', save.team[0].status === 'poison', { status: save.team[0].status });
    check('状态回合数按上报写入', save.team[0].statusTurns === 2, { turns: save.team[0].statusTurns });
  }

  // 2) 回合数超上限被截断（中毒上限 3）
  {
    const token = await accountWith();
    const { r } = await settle(token, { allyStatus: 'poison', allyStatusTurns: 9 });
    const save = (await get('/api/player/save', token)).data.data;
    check('状态回合数按定义上限截断', r.code === 0 && save.team[0].statusTurns === 3, { turns: save.team[0].statusTurns });
  }

  // 3) 显式 null 清除旧状态
  {
    const token = await accountWith({ team: [mkMon('m_test', 'sleep', 2)] });
    const { r } = await settle(token, { allyStatus: null });
    const save = (await get('/api/player/save', token)).data.data;
    check('结算上报 null 清除旧状态', r.code === 0 && !save.team[0].status, { status: save.team[0].status });
  }

  // 4) 非法状态被拒
  {
    const token = await accountWith();
    const { r } = await settle(token, { allyStatus: 'burn' });
    check('非法异常状态被拒', r.code === 3001 || r.code === 1 || r.code !== 0, 'code=' + r.code + ' ' + r.message);
  }

  // 5) 非法回合数被拒
  {
    const token = await accountWith();
    const { r } = await settle(token, { allyStatus: 'poison', allyStatusTurns: -1 });
    check('非法状态回合数被拒', r.code !== 0, 'code=' + r.code + ' ' + r.message);
  }

  // 6) 校验和篡改被拒（改状态不改校验和）
  {
    const token = await accountWith();
    const d = { battleId: 'tamper_' + Date.now(), result: 'win', enemySpecies: 3, enemyLevel: 5,
      allyIndex: 0, rounds: 3, herbsUsed: 0, ppUsed: [0,0], allyStatus: null, allyStatusTurns: 0, seed: 1, clientChecksum: '' };
    d.clientChecksum = checksum(settlePayload(d));
    d.allyStatus = 'poison'; // 篡改状态字段
    const r = await post('/api/game/battle/settle', d, token);
    check('篡改状态字段校验和被拒', r.code === 3002 || r.code !== 0, 'code=' + r.code + ' ' + r.message);
  }

  // 7) 战败全队清状态
  {
    const token = await accountWith({ team: [mkMon('m_test', 'paralysis', 2), mkMon('m_bench', 'poison', 1)] });
    const { r } = await settle(token, { result: 'faint', allyStatus: 'paralysis', allyStatusTurns: 2 });
    const save = (await get('/api/player/save', token)).data.data;
    check('战败全队清除异常状态', r.code === 0 && save.team.every(m => !m.status),
      { statuses: save.team.map(m => m.status) });
  }

  // 8) 三种解除道具：正确解除 + 错配拒绝 + 库存扣除 + version 递增
  for (const [item, status] of [['cure_poison','poison'], ['cure_paralysis','paralysis'], ['cure_sleep','sleep']]) {
    const token = await accountWith({ team: [mkMon('m_test', status, 3)] });
    const before = (await get('/api/player/save', token)).data;
    const r = await post('/api/game/item/use', { item, monsterId: 'm_test' }, token);
    const after = (await get('/api/player/save', token)).data;
    check(`${item} 解除 ${status}`, r.code === 0 && !after.data.team[0].status, 'code=' + r.code + ' ' + r.message);
    check(`${item} 库存扣除且 version 递增`, after.data.bag[item] === 0 && after.version > before.version,
      { bag: after.data.bag[item], v: before.version + '->' + after.version });
  }
  {
    const token = await accountWith({ team: [mkMon('m_test', 'poison', 3)] });
    const r = await post('/api/game/item/use', { item: 'cure_sleep', monsterId: 'm_test' }, token);
    check('解除道具错配状态被拒', r.code !== 0, 'code=' + r.code + ' ' + r.message);
  }

  const passed = R.filter(x => x.pass).length;
  console.log('\n=== STATUS E2E ' + passed + '/' + R.length + ' PASS ===');
  process.exit(passed === R.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
