/* 道馆 BOSS 战 E2E（服务端权威，纯 HTTP）
 * 验证：首通稀有奖励 / 二次击败不重复发奖 / 校验和篡改拒绝 /
 *       BOSS 白名单与物种等级校验 / 探索按 bossRate 触发 BOSS 遭遇 /
 *       首通标记写入权威存档 / 剧情章节解锁条件从存档推导。
 * 覆盖两场 BOSS：thunder_dojo（雷霆道馆）/ flame_dojo（熔火道馆）。
 * 运行：node docs/_e2e_boss.js （需服务端 3001 已用最新代码启动）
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
  const base = [d.battleId, d.result, d.enemySpecies, d.enemyLevel, d.allyIndex, d.rounds, d.herbsUsed,
    (d.ppUsed || []).join(','), d.allyStatus || 'none', d.allyStatusTurns || 0, d.seed].join('|');
  return d.bossId ? base + '|boss:' + d.bossId : base;
}
function explorePayload(d) { return [d.exploreId, d.dungeonId, d.seed].join('|'); }
function mkMon(id) {
  return { id, species: 29, race: 'beast', level: 42, exp: 0, iv: [10,10,10,10],
    skills: ['rockfall','quake','spark','tackle'], pp: [25,5,25,45], hp: 200, maxHp: 200,
    gender: 'male', nature: '勇敢' };
}
let seq = 0;
async function accountWith(patch) {
  const uname = 'BOSSe2e_' + Date.now() + '_' + (++seq);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) throw new Error('登录失败');
  const token = login.data.token;
  const save = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 100, gems: 0 },
    team: [mkMon('m_boss')], storage: [],
    bag: { ball: 0, herb: 0 },
    progress: { map: 'qingya', flags: ['story:growth:read', 'balance:pp_v2'] },
    pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  Object.assign(save, patch || {});
  const init = await post('/api/player/save', { version: 0, data: save }, token);
  if (init.code !== 0) throw new Error('初始存档失败: ' + init.message);
  return token;
}
async function settle(token, opts) {
  const d = {
    battleId: 'boss_e2e_' + Date.now() + '_' + (++seq), result: 'win',
    enemySpecies: 30, enemyLevel: 42, allyIndex: 0, rounds: 8, herbsUsed: 0,
    ppUsed: [2,1,1,0], allyStatus: null, allyStatusTurns: 0,
    bossId: 'thunder_dojo', seed: 888888, clientChecksum: ''
  };
  Object.assign(d, opts || {});
  d.clientChecksum = checksum(settlePayload(d));
  return { r: await post('/api/game/battle/settle', d, token), dto: d };
}
async function explore(token, opts) {
  const d = { exploreId: 'ex_boss_' + Date.now() + '_' + (++seq), dungeonId: 'dojo', seed: 100, clientChecksum: '' };
  Object.assign(d, opts || {});
  d.clientChecksum = checksum(explorePayload(d));
  return post('/api/game/explore', d, token);
}

(async () => {
  const R = [];
  const check = (name, cond, extra) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); };

  // 1) 首次击败 BOSS：稀有技能机 + 高级球 + 灵石 + 首通标记
  {
    const token = await accountWith();
    const { r } = await settle(token);
    check('首次击败 BOSS 结算成功', r.code === 0 && !!r.data, { code: r.code, msg: r.message });
    const save = r.data && r.data.data;
    check('发放雷暴技能机', !!save && save.bag.tm_thunderstorm === 1, { tm: save && save.bag.tm_thunderstorm });
    check('发放高级灵兽球×5', !!save && save.bag.ball_good === 5, { ball: save && save.bag.ball_good });
    check('发放灵石含首通 600', !!save && save.resources.coins >= 600, { coins: save && save.resources.coins });
    check('写入首通标记 boss:thunder_dojo:cleared', !!save && save.progress.flags.includes('boss:thunder_dojo:cleared'));
    check('返回 bossReward 供 UI 播报', !!r.data.bossReward && r.data.bossReward.tm === 'tm_thunderstorm', r.data && r.data.bossReward);
    check('结算事件含 BOSS 首通文本', r.data.events.some(e => e.type === 'boss' && e.text.includes('首次击败')));
  }

  // 2) 二次击败同一 BOSS：不重复发稀有奖励
  {
    const token = await accountWith();
    const first = await settle(token);
    const coinsAfterFirst = first.r.data.data.resources.coins;
    const second = await settle(token);
    check('二次击败 BOSS 结算成功', second.r.code === 0 && !!second.r.data, { code: second.r.code });
    const save = second.r.data.data;
    check('二次击败不重复发技能机', save.bag.tm_thunderstorm === 1, { tm: save.bag.tm_thunderstorm });
    check('二次击败不重复发高级球', save.bag.ball_good === 5, { ball: save.bag.ball_good });
    check('二次击败无 bossReward 播报', !second.r.data.bossReward);
    check('二次击败仍有基础灵石奖励', save.resources.coins > coinsAfterFirst, { before: coinsAfterFirst, after: save.resources.coins });
  }

  // 3) 校验和篡改：附加 bossId 后旧式校验和（不含 Boss 段）必须被拒
  {
    const token = await accountWith();
    const d = {
      battleId: 'boss_e2e_bad_' + Date.now(), result: 'win',
      enemySpecies: 30, enemyLevel: 42, allyIndex: 0, rounds: 1, herbsUsed: 0,
      ppUsed: [], allyStatus: null, allyStatusTurns: 0,
      bossId: 'thunder_dojo', seed: 1, clientChecksum: ''
    };
    // 故意用「不含 boss 段」的旧 payload 算校验和（即伪造漏签 BOSS 字段）
    const legacy = [d.battleId, d.result, d.enemySpecies, d.enemyLevel, d.allyIndex, d.rounds, d.herbsUsed,
      '', 'none', 0, d.seed].join('|');
    d.clientChecksum = checksum(legacy);
    const r = await post('/api/game/battle/settle', d, token);
    check('BOSS 战校验和漏签被拒绝', r.code === 3002, { code: r.code, msg: r.message });
  }

  // 4) BOSS 身份白名单 / 物种等级一致性校验
  {
    const token = await accountWith();
    const badId = await settle(token, { bossId: 'not_a_boss' });
    check('非法 BOSS id 被拒绝', badId.r.code === 3001, { code: badId.r.code, msg: badId.r.message });
    const badSpecies = await settle(token, { enemySpecies: 1 });
    check('BOSS 物种与配置不符被拒绝', badSpecies.r.code === 3001, { code: badSpecies.r.code, msg: badSpecies.r.message });
    const badLevel = await settle(token, { enemyLevel: 30 });
    check('BOSS 等级与配置不符被拒绝', badLevel.r.code === 3001, { code: badLevel.r.code, msg: badLevel.r.message });
  }

  // 5) 探索：道馆副本可触发 BOSS 遭遇（物种/等级由服务端配置，返回 bossId 与登场台词）
  {
    const token = await accountWith();
    let bossSeen = false, bossInfo = null, bossText = '';
    for (let i = 0; i < 80 && !bossSeen; i++) {
      const r = await explore(token, { seed: 1000 + i });
      if (r.code === 0 && r.data && r.data.kind === 'monster' && r.data.encounter && r.data.encounter.bossId) {
        bossSeen = true; bossInfo = r.data.encounter; bossText = r.data.text;
      }
    }
    check('道馆探索可触发 BOSS 遭遇', bossSeen, bossInfo);
    check('BOSS 遭遇物种/等级由服务端配置', !!bossInfo && bossInfo.species === 30 && bossInfo.level === 42, bossInfo);
    check('BOSS 遭遇文本为登场台词', /霆岳王/.test(bossText) && /挡在了你面前/.test(bossText), bossText);

    const lock = await explore(token, { seed: 2000 });
    const dup = await explore(token, { exploreId: lock.data && lock.data.exploreId, seed: 2000 });
    check('道馆探索幂等键防重复', lock.code === 0 && dup.code === 3003, { code: dup.code });
  }

  // 6) 剧情新章：服务端按权威存档推导解锁条件（Lv.10 / BOSS 首通 flag）
  {
    const token = await accountWith();
    const locked8 = await post('/api/game/story/advance', { chapterId: 'dojo_triumph' }, token);
    check('未击败 BOSS 前终章不可阅读', locked8.code === 3001, { code: locked8.code, msg: locked8.message });

    const read7 = await post('/api/game/story/advance', { chapterId: 'dojo_call' }, token);
    check('第七章可阅读并领奖（含高级球2）', read7.code === 0 && read7.data.reward.ball_good === 2,
      { code: read7.code, reward: read7.data && read7.data.reward });

    const repeat7 = await post('/api/game/story/advance', { chapterId: 'dojo_call' }, token);
    check('第七章防重复阅读', repeat7.code === 3003, { code: repeat7.code });

    await settle(token); // 击败 BOSS 写入首通 flag
    const read8 = await post('/api/game/story/advance', { chapterId: 'dojo_triumph' }, token);
    check('击败 BOSS 后终章可阅读并领奖（顶级球3）',
      read8.code === 0 && read8.data.reward.ball_best === 3,
      { code: read8.code, reward: read8.data && read8.data.reward });
  }

  // ============ 熔火道馆 BOSS（flame_dojo，方向A 第五世代）============

  // 7) 熔火 BOSS 首通：烈日技能机 + 顶级灵兽球×3 + 900 灵石 + 首通标记
  {
    const token = await accountWith();
    const { r } = await settle(token, { bossId: 'flame_dojo', enemySpecies: 33, enemyLevel: 50, seed: 777777 });
    check('熔火 BOSS 首次击败结算成功', r.code === 0 && !!r.data, { code: r.code, msg: r.message });
    const save = r.data && r.data.data;
    check('发放烈日技能机', !!save && save.bag.tm_solarflare === 1, { tm: save && save.bag.tm_solarflare });
    check('发放顶级灵兽球×3', !!save && save.bag.ball_best === 3, { ball: save && save.bag.ball_best });
    check('发放灵石含熔火首通 900', !!save && save.resources.coins >= 900, { coins: save && save.resources.coins });
    check('写入首通标记 boss:flame_dojo:cleared', !!save && save.progress.flags.includes('boss:flame_dojo:cleared'));
    check('返回熔火 bossReward 供 UI 播报', !!r.data.bossReward && r.data.bossReward.tm === 'tm_solarflare', r.data && r.data.bossReward);
    check('熔火结算事件含首通文本', r.data.events.some(e => e.type === 'boss' && e.text.includes('首次击败')));
  }

  // 8) 熔火 BOSS 二次击败：不重复发稀有奖励
  {
    const token = await accountWith();
    const first = await settle(token, { bossId: 'flame_dojo', enemySpecies: 33, enemyLevel: 50 });
    const coinsAfterFirst = first.r.data.data.resources.coins;
    const second = await settle(token, { bossId: 'flame_dojo', enemySpecies: 33, enemyLevel: 50 });
    check('熔火 BOSS 二次击败结算成功', second.r.code === 0 && !!second.r.data, { code: second.r.code });
    const save = second.r.data.data;
    check('熔火二次击败不重复发技能机', save.bag.tm_solarflare === 1, { tm: save.bag.tm_solarflare });
    check('熔火二次击败不重复发顶级球', save.bag.ball_best === 3, { ball: save.bag.ball_best });
    check('熔火二次击败无 bossReward 播报', !second.r.data.bossReward);
    check('熔火二次击败仍有基础灵石奖励', save.resources.coins > coinsAfterFirst, { before: coinsAfterFirst, after: save.resources.coins });
  }

  // 9) 熔火 BOSS 校验和漏签 + 身份白名单校验
  {
    const token = await accountWith();
    const d = {
      battleId: 'flame_bad_' + Date.now(), result: 'win',
      enemySpecies: 33, enemyLevel: 50, allyIndex: 0, rounds: 1, herbsUsed: 0,
      ppUsed: [], allyStatus: null, allyStatusTurns: 0,
      bossId: 'flame_dojo', seed: 1, clientChecksum: ''
    };
    const legacy = [d.battleId, d.result, d.enemySpecies, d.enemyLevel, d.allyIndex, d.rounds, d.herbsUsed,
      '', 'none', 0, d.seed].join('|');
    d.clientChecksum = checksum(legacy);
    const r = await post('/api/game/battle/settle', d, token);
    check('熔火 BOSS 校验和漏签被拒绝', r.code === 3002, { code: r.code, msg: r.message });

    const badSpecies = await settle(token, { bossId: 'flame_dojo', enemySpecies: 30, enemyLevel: 50 });
    check('熔火 BOSS 物种与配置不符被拒绝（33）', badSpecies.r.code === 3001, { code: badSpecies.r.code });
    const badLevel = await settle(token, { bossId: 'flame_dojo', enemySpecies: 33, enemyLevel: 42 });
    check('熔火 BOSS 等级与配置不符被拒绝（50）', badLevel.r.code === 3001, { code: badLevel.r.code });
  }

  // 10) 探索：熔火道馆副本触发焚天炎帝 BOSS（需解锁 story:ember_call:read）
  {
    const token = await accountWith({ progress: { map: 'qingya', flags: ['story:growth:read', 'balance:pp_v2', 'story:dojo_triumph:read', 'story:ember_call:read'] } });
    let bossSeen = false, bossInfo = null, bossText = '';
    for (let i = 0; i < 80 && !bossSeen; i++) {
      const r = await explore(token, { dungeonId: 'flame', seed: 3000 + i });
      if (r.code === 0 && r.data && r.data.kind === 'monster' && r.data.encounter && r.data.encounter.bossId === 'flame_dojo') {
        bossSeen = true; bossInfo = r.data.encounter; bossText = r.data.text;
      }
    }
    check('熔火道馆探索可触发 BOSS 遭遇', bossSeen, bossInfo);
    check('熔火 BOSS 遭遇物种/等级由服务端配置', !!bossInfo && bossInfo.species === 33 && bossInfo.level === 50, bossInfo);
    check('熔火 BOSS 遭遇文本为登场台词', /焚天炎帝/.test(bossText) && /烈翼/.test(bossText), bossText);

    const lock = await explore(token, { dungeonId: 'flame', seed: 4000 });
    const dup = await explore(token, { dungeonId: 'flame', exploreId: lock.data && lock.data.exploreId, seed: 4000 });
    check('熔火道馆探索幂等键防重复', lock.code === 0 && dup.code === 3003, { code: dup.code });
  }

  // 11) 剧情续章：第九章需读完雷霆之证，终章需击败熔火 BOSS
  {
    const token = await accountWith({ progress: { map: 'qingya', flags: ['story:growth:read', 'balance:pp_v2', 'story:dojo_triumph:read'] } });
    const locked9 = await post('/api/game/story/advance', { chapterId: 'ember_call' }, token);
    check('第九章在读完雷霆之证后可开启', locked9.code === 0 && locked9.data.reward.ball_best === 2,
      { code: locked9.code, reward: locked9.data && locked9.data.reward });
    const locked10 = await post('/api/game/story/advance', { chapterId: 'flame_triumph' }, token);
    check('未击败熔火 BOSS 前终章不可阅读', locked10.code === 3001, { code: locked10.code });

    await settle(token, { bossId: 'flame_dojo', enemySpecies: 33, enemyLevel: 50 });
    const read10 = await post('/api/game/story/advance', { chapterId: 'flame_triumph' }, token);
    check('击败熔火 BOSS 后终章可阅读并领奖（顶级球5）',
      read10.code === 0 && read10.data.reward.ball_best === 5,
      { code: read10.code, reward: read10.data && read10.data.reward });
  }

  const pass = R.filter(x => x.pass).length;
  console.log(`\nBOSS E2E: ${pass}/${R.length} PASS`);
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
