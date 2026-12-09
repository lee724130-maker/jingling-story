/* 成就系统 E2E（服务端权威领奖，纯 HTTP 无浏览器）
 * 验证：成就 id 存在性校验 / 未完成拒绝 3001 / 防重复 3003 /
 *       六类成就进度从权威存档推导 / 6 种球+灵石+活力草奖励入袋 / flag 写入 / version 递增。
 * 运行：node docs/_e2e_achievement.js  （需服务端 3001 已用最新代码启动）
 */
const http = require('http');
const fs = require('fs');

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

function makeSave(name, patch) {
  const base = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 1000, gems: 0 },
    team: [{ id: 'm_anchor', species: 1, race: 'beast', level: 5, exp: 0, iv: [8,8,8,8], skills: ['tackle'], hp: 100, maxHp: 100, gender: 'male', nature: '勇敢' }],
    storage: [],
    bag: { ball: 0, ball_good: 0, ball_best: 0, fairy_ball: 0, fairy_ball_good: 0, fairy_ball_best: 0, herb: 0 },
    progress: { map: 'qingya', flags: [] },
    pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  return Object.assign(base, patch || {});
}

let acctSeq = 0;
async function accountWith(savePatch) {
  const uname = '成就E2E_' + Date.now() + '_' + (++acctSeq);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) throw new Error('登录失败 ' + JSON.stringify(login));
  const token = login.data.token;
  const init = await post('/api/player/save', { version: 0, data: makeSave(uname, savePatch) }, token);
  if (init.code !== 0) throw new Error('初始存档失败 ' + JSON.stringify(init));
  return { token, uid: login.data.uid };
}

(async () => {
  const R = [];
  const check = (name, cond, detail) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, detail ? '| ' + detail : ''); };

  // 1) 非法成就 id → 3001
  {
    const { token } = await accountWith();
    const r = await post('/api/game/achievement/claim', { achievementId: 'not_exist' }, token);
    check('非法成就 id 拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }

  // 2) 未完成成就拒绝（step_100 需要 100 步，新号 0 步）→ 3001
  {
    const { token } = await accountWith();
    const r = await post('/api/game/achievement/claim', { achievementId: 'step_100' }, token);
    check('未完成成就拒绝（3001）', r.code === 3001, 'code=' + r.code + ' ' + r.message);
  }

  // 3) 探索类成就：注入 100 步 → 领奖成功，coins +120、ball +5，flag 写入，version 递增
  {
    const { token } = await accountWith({ profile: { name: 'x', gender: 'male', steps: 100, battles: 0, wins: 0 } });
    const before = (await get('/api/player/save', token)).data;
    const r = await post('/api/game/achievement/claim', { achievementId: 'step_100' }, token);
    check('探索成就领奖成功', r.code === 0, 'code=' + r.code + ' ' + r.message);
    check('成就奖励灵石 +120', r.data.data.resources.coins === before.data.resources.coins + 120,
      r.data.data.resources.coins + ' vs ' + (before.data.resources.coins + 120));
    check('成就奖励普通灵兽球 +5', r.data.data.bag.ball === 5, 'ball=' + r.data.data.bag.ball);
    check('成就 flag 已写入', r.data.data.progress.flags.includes('achievement:step_100:claimed'));
    check('version 递增 1', r.data.version === before.version + 1, r.data.version + ' vs ' + (before.version + 1));
    // 防重复
    const again = await post('/api/game/achievement/claim', { achievementId: 'step_100' }, token);
    check('重复领取拒绝（3003）', again.code === 3003, 'code=' + again.code);
  }

  // 4) 战斗类成就：注入 50 胜 → win_50 黄金成就，coins +600、顶级球 +5
  {
    const { token } = await accountWith({ profile: { name: 'x', gender: 'male', steps: 0, battles: 60, wins: 50 } });
    const r = await post('/api/game/achievement/claim', { achievementId: 'win_50' }, token);
    check('战斗黄金成就领奖成功', r.code === 0, 'code=' + r.code);
    check('战斗成就顶级球 +5', r.data.data.bag.ball_best === 5, 'ball_best=' + r.data.data.bag.ball_best);
    check('战斗成就灵石 +600', r.data.data.resources.coins === 1600, 'coins=' + r.data.data.resources.coins);
  }

  // 5) 球种类成就：注入 9 只妖精 caught → fairy_catch_all，顶级妖精球 +5（验证种族推导 + 妖精球发放入袋）
  {
    const caught = [19,20,21,22,23,24,25,26,27];
    const { token } = await accountWith({ pokedex: { seen: caught.slice(), caught: caught.slice() } });
    const r = await post('/api/game/achievement/claim', { achievementId: 'fairy_catch_all' }, token);
    check('妖精大师成就领奖成功', r.code === 0, 'code=' + r.code + ' ' + r.message);
    check('顶级妖精球 +5', r.data.data.bag.fairy_ball_best === 5, 'fairy_ball_best=' + r.data.data.bag.fairy_ball_best);
    // 少一只时应拒绝
    const { token: t2 } = await accountWith({ pokedex: { seen: caught.slice(0,8), caught: caught.slice(0,8) } });
    const r2 = await post('/api/game/achievement/claim', { achievementId: 'fairy_catch_all' }, t2);
    check('妖精不足 9 只拒绝', r2.code === 3001, 'code=' + r2.code);
  }

  // 6) 养成类成就：注入进化终点物种 → evolve_3（拥有 3 种进化终点）
  {
    const mons = [2,4,6].map((sp, i) => ({ id: 'm_evo_' + i, species: sp, race: 'beast', level: 30, exp: 0, iv: [8,8,8,8], skills: ['tackle'], hp: 100, maxHp: 100, gender: 'male', nature: '勇敢' }));
    const { token } = await accountWith({ team: mons });
    const r = await post('/api/game/achievement/claim', { achievementId: 'evolve_3' }, token);
    check('进化之光成就领奖成功', r.code === 0, 'code=' + r.code + ' ' + r.message);
    check('进化成就活力草 +5', r.data.data.bag.herb === 5, 'herb=' + r.data.data.bag.herb);
  }

  // 7) 剧情类成就：注入全部 18 章 read flag → story_all，顶级球 +3
  {
    const flags = ['awaken','first_trail','first_win','bonds','growth','horizon','dojo_call','dojo_triumph','ember_call','flame_triumph','fairy_call','starlight_vow','new_life','together_again','trinity_call','frost_triumph','star_dawn','trinity_crown'].map(id => 'story:' + id + ':read');
    const { token } = await accountWith({ progress: { map: 'qingya', flags } });
    const r = await post('/api/game/achievement/claim', { achievementId: 'story_all' }, token);
    check('传说续写成就领奖成功', r.code === 0, 'code=' + r.code + ' ' + r.message);
    check('剧情成就顶级球 +3', r.data.data.bag.ball_best === 3, 'ball_best=' + r.data.data.bag.ball_best);
  }

  // 8) 收集类成就：注入全部图鉴 seen → dex_master，顶级球 +3（gold 档）
  {
    // 目标数从物种表派生，新增世代后夹具自动跟随
    const gd = fs.readFileSync(require('path').join(__dirname, '..', 'shared', 'gamedata.ts'), 'utf8');
    const block = gd.slice(gd.indexOf('export const MONSTERS'), gd.indexOf('export const RACES'));
    const speciesTotal = [...block.matchAll(/^\s*(\d+):\s*\{ id:/gm)].length;
    const seen = Array.from({ length: speciesTotal }, (_, i) => i + 1);
    const { token } = await accountWith({ pokedex: { seen, caught: [] } });
    const r = await post('/api/game/achievement/claim', { achievementId: 'dex_master' }, token);
    check('图鉴大师成就领奖成功', r.code === 0, 'code=' + r.code + ' ' + r.message);
    check('图鉴成就顶级球 +3', r.data.data.bag.ball_best === 3, 'ball_best=' + r.data.data.bag.ball_best);
  }

  // 9) 参数完整性：缺 achievementId → 3001
  {
    const { token } = await accountWith();
    const r = await post('/api/game/achievement/claim', {}, token);
    check('缺参数拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }

  const pass = R.filter(x => x.pass).length;
  console.log('\n=== ACHIEVEMENT E2E ' + pass + '/' + R.length + ' PASS ===');
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
