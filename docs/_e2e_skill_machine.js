/* 技能机系统 E2E（服务端权威，纯 HTTP）
 * 验证：技能机学习成功 / 技能替换 / 库存扣除 / 槽位非法 / 无库存拒绝 /
 *       假精灵 id 拒绝 / 已会技能拒绝 / 跨种族可学（打破物种技能池）/ version 递增。
 * 运行：node docs/_e2e_skill_machine.js （需服务端 3001 已用最新代码启动）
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
function mkMon(id, species, skills) {
  return { id, species, race: species >= 19 ? 'fairy' : 'beast', level: 20, exp: 0, iv: [8,8,8,8],
    skills, hp: 100, maxHp: 100, gender: 'male', nature: '勇敢' };
}
let seq = 0;
async function accountWith(patch) {
  const uname = '技能机E2E_' + Date.now() + '_' + (++seq);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) throw new Error('登录失败');
  const token = login.data.token;
  const save = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 1000, gems: 0 },
    team: [mkMon('m_test', 1, ['tackle','ember'])],
    storage: [], bag: { ball: 0, herb: 0 },
    progress: { map: 'qingya', flags: [] }, pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  Object.assign(save, patch || {});
  const init = await post('/api/player/save', { version: 0, data: save }, token);
  if (init.code !== 0) throw new Error('初始存档失败');
  return token;
}

(async () => {
  const R = [];
  const check = (name, cond, extra) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); };

  // 1) 学习成功：焰苗兽（火系）学雷系电光（打破物种技能池），替换槽 0
  {
    const token = await accountWith({ bag: { ball: 0, herb: 0, tm_spark: 2 } });
    const before = (await get('/api/player/save', token)).data;
    const r = await post('/api/game/skill/learn', { monsterId: 'm_test', tmId: 'tm_spark', slot: 0 }, token);
    check('跨种族学习技能机成功', r.code === 0, 'code=' + r.code + ' ' + r.message);
    check('技能槽被正确替换', r.data.data.team[0].skills[0] === 'spark' && r.data.data.team[0].skills[1] === 'ember',
      r.data.data.team[0].skills);
    check('技能机库存 -1', r.data.data.bag.tm_spark === 1, 'tm_spark=' + r.data.data.bag.tm_spark);
    check('version 递增 1', r.data.version === before.version + 1);
    check('返回学会的技能 id', r.data.skill === 'spark' && r.data.replaced === 'tackle', r.data);
  }

  // 2) 库存不足拒绝
  {
    const token = await accountWith({ bag: { ball: 0, herb: 0 } });
    const r = await post('/api/game/skill/learn', { monsterId: 'm_test', tmId: 'tm_ember', slot: 0 }, token);
    check('无技能机拒绝（3001）', r.code === 3001, 'code=' + r.code + ' ' + r.message);
  }

  // 3) 槽位非法拒绝
  {
    const token = await accountWith({ bag: { tm_bolt: 1 } });
    const r = await post('/api/game/skill/learn', { monsterId: 'm_test', tmId: 'tm_bolt', slot: 5 }, token);
    check('非法槽位拒绝（3001）', r.code === 3001, 'code=' + r.code);
    const r2 = await post('/api/game/skill/learn', { monsterId: 'm_test', tmId: 'tm_bolt', slot: -1 }, token);
    check('负槽位拒绝（3001）', r2.code === 3001, 'code=' + r2.code);
  }

  // 4) 假精灵 id 拒绝
  {
    const token = await accountWith({ bag: { tm_vine: 1 } });
    const r = await post('/api/game/skill/learn', { monsterId: 'fake_id_xxx', tmId: 'tm_vine', slot: 0 }, token);
    check('假精灵 id 拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }

  // 5) 已会该技能拒绝（焰苗兽自带 ember，用 tm_ember）
  {
    const token = await accountWith({ bag: { tm_ember: 1 } });
    const r = await post('/api/game/skill/learn', { monsterId: 'm_test', tmId: 'tm_ember', slot: 1 }, token);
    check('已会技能拒绝（3001）', r.code === 3001, 'code=' + r.code + ' ' + r.message);
  }

  // 6) 非法技能机 id 拒绝
  {
    const token = await accountWith({ bag: { ball: 0 } });
    const r = await post('/api/game/skill/learn', { monsterId: 'm_test', tmId: 'tm_fake', slot: 0 }, token);
    check('非法技能机拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }

  // 7) 妖精族精灵学技能（跨种族，验证 fairy 也能学）
  {
    const token = await accountWith({ team: [mkMon('m_fairy', 19, ['tackle','vine'])], bag: { tm_bolt: 1 } });
    const r = await post('/api/game/skill/learn', { monsterId: 'm_fairy', tmId: 'tm_bolt', slot: 1 }, token);
    check('妖精族跨种族学技能成功', r.code === 0 && r.data.data.team[0].skills[1] === 'bolt', 'code=' + r.code);
  }

  // 8) 缺参数拒绝
  {
    const token = await accountWith({ bag: { tm_ember: 1 } });
    const r = await post('/api/game/skill/learn', { monsterId: 'm_test' }, token);
    check('缺参数拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }

  const pass = R.filter(x => x.pass).length;
  console.log('\n=== SKILL MACHINE E2E ' + pass + '/' + R.length + ' PASS ===');
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
