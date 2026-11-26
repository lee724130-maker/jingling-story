/* 妖精族球种概率矩阵 E2E（服务端权威，纯 HTTP 无浏览器）
 * 验证：6 球种 × 2 种族，满血捕获结果逐条与 shared/rules captureRate+seededRandom 一致；
 *       对症/错配概率矩阵正确；顶级球对症必中；种族复核/校验和/球种白名单/扣对应球等防作弊。
 * 运行：node docs/_e2e_ball_matrix.js  （需服务端 3001 已用最新代码启动）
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
// —— 与 shared/rules.ts 完全一致的本地复算 ——
function checksum(payload) {
  let h = 5381;
  for (let i = 0; i < payload.length; i++) h = ((h << 5) + h + payload.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(8, '0');
}
function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const BALLS = {
  ball: { race: 'beast', rate: 0.50 }, ball_good: { race: 'beast', rate: 0.70 }, ball_best: { race: 'beast', rate: 1.00 },
  fairy_ball: { race: 'fairy', rate: 0.50 }, fairy_ball_good: { race: 'fairy', rate: 0.70 }, fairy_ball_best: { race: 'fairy', rate: 1.00 }
};
const MISMATCH = 0.6;
function captureRate(hp, maxHp, ballId, race) {
  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
  const ball = BALLS[ballId];
  if (ball.rate >= 1 && ball.race === race) return 1;
  const factor = ball.race === race ? 1 : MISMATCH;
  return Math.min(1, Math.max(0, ball.rate * factor * (1 - 0.4 * ratio)));
}
function capturePayload(d) {
  return [d.battleId, d.ballId, d.enemySpecies, d.enemyRace, d.enemyLevel, d.enemyHp, d.enemyMaxHp, d.allyIndex, d.seed].join('|');
}

const N = 30; // 每组合采样次数
const BEAST_SPECIES = 1, FAIRY_SPECIES = 19; // 灵兽种/妖精种各取一只做靶子
const MAXHP = 100; // 满血（hpFactor=0.6），覆盖血量调节因子
// 服务端 settled 按 battleId 全局幂等，battleId 必须跨运行唯一，否则重跑会命中 3003
const RUN_ID = Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);

(async () => {
  const R = [];
  const check = (name, cond, detail) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, detail ? '| ' + detail : ''); };

  // 每个组合用独立账号，避免存档膨胀/幂等互相干扰
  async function freshAccount(tag) {
    const uname = '球种矩阵_' + tag + '_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
    const login = await post('/api/auth/login', { username: uname, legacy: true });
    if (login.code !== 0) throw new Error('登录失败 ' + JSON.stringify(login));
    const token = login.data.token;
    const save = {
      meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
      profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
      resources: { coins: 1000, gems: 0 },
      team: [{ id: 'm_anchor', species: 1, race: 'beast', level: 5, exp: 0, iv: [8,8,8,8], skills: ['tackle'], hp: 100, maxHp: 100, gender: 'male', nature: '勇敢' }],
      storage: [],
      bag: { ball: 200, ball_good: 200, ball_best: 200, fairy_ball: 200, fairy_ball_good: 200, fairy_ball_best: 200, herb: 10 },
      progress: { map: 'qingya', flags: [] },
      pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
    };
    const init = await post('/api/player/save', { version: 0, data: save }, token);
    if (init.code !== 0) throw new Error('初始存档失败 ' + JSON.stringify(init));
    return token;
  }

  const ballIds = Object.keys(BALLS);
  // 每个球都测两种族（对症 + 错配），共 6×2=12 组合
  const fullCombos = [];
  for (const ballId of ballIds) {
    for (const race of ['beast', 'fairy']) {
      const species = race === 'beast' ? BEAST_SPECIES : FAIRY_SPECIES;
      fullCombos.push({ ballId, race, species, matched: BALLS[ballId].race === race });
    }
  }

  console.log('样本数 N=' + N + '，组合数 ' + fullCombos.length + '，共 ' + (N * fullCombos.length) + ' 次捕获判定\n');

  let allConsistent = true;
  const rateTable = [];
  for (let ci = 0; ci < fullCombos.length; ci++) {
    const combo = fullCombos[ci];
    const token = await freshAccount('c' + ci);
    const expectedRate = captureRate(MAXHP, MAXHP, combo.ballId, combo.race);
    let matchCount = 0;
    for (let i = 0; i < N; i++) {
      // 哈希分散 seed：线性同余随机数对相近 seed 的首个输出有强相关， hashed seed 让实测分布更接近理论
      const seed = (Math.imul(ci + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0;
      const dto = {
        battleId: 'cap_' + RUN_ID + '_c' + ci + '_' + i,
        ballId: combo.ballId, enemySpecies: combo.species, enemyRace: combo.race,
        enemyLevel: 5, enemyHp: MAXHP, enemyMaxHp: MAXHP, allyIndex: 0,
        seed, clientChecksum: ''
      };
      dto.clientChecksum = checksum(capturePayload(dto));
      // 本地权威复算：与服务端应逐条一致
      const expected = seededRandom(seed + 707)() < expectedRate;
      const res = await post('/api/game/capture', dto, token);
      const actual = res.code === 0 && !!res.data.caught;
      if (res.code !== 0) {
        allConsistent = false;
        console.log('  非零响应 ball=' + combo.ballId + ' race=' + combo.race + ' seed=' + seed +
          ' code=' + res.code + ' msg=' + res.message);
      } else if (actual !== expected) {
        allConsistent = false;
        console.log('  判定不符 ball=' + combo.ballId + ' race=' + combo.race + ' seed=' + seed +
          ' expected=' + expected + ' actual=' + actual + ' rate=' + expectedRate);
      }
      if (actual) matchCount++;
    }
    const observed = matchCount / N;
    rateTable.push({ ball: combo.ballId, race: combo.race, matched: combo.matched, expected: expectedRate, observed });
    console.log('  ' + combo.ballId.padEnd(16) + (combo.race === 'fairy' ? '妖精种' : '灵兽种') +
      ' ' + (combo.matched ? '对症' : '错配') + ' 理论=' + expectedRate.toFixed(3) + ' 实测=' + observed.toFixed(3));
  }

  check('6球×2种族 捕获结果逐条与公式一致', allConsistent);
  // 理论概率梯度断言
  const rate = (ball, race) => rateTable.find(x => x.ball === ball && x.race === race).expected;
  check('普通灵兽球：对症灵兽0.3 / 错配妖精0.18（满血×0.6）',
    Math.abs(rate('ball','beast') - 0.30) < 1e-9 && Math.abs(rate('ball','fairy') - 0.18) < 1e-9);
  check('高级球：对症0.42 / 错配0.252',
    Math.abs(rate('ball_good','beast') - 0.42) < 1e-9 && Math.abs(rate('ball_good','fairy') - 0.252) < 1e-9);
  check('顶级灵兽球：对症灵兽100%保底 / 错配妖精0.36',
    rate('ball_best','beast') === 1 && Math.abs(rate('ball_best','fairy') - 0.36) < 1e-9);
  check('妖精球系对称：顶级妖精球抓妖精100% / 抓灵兽0.36',
    rate('fairy_ball_best','fairy') === 1 && Math.abs(rate('fairy_ball_best','beast') - 0.36) < 1e-9);
  check('对症概率恒高于错配（同档）',
    rateTable.filter(x => x.matched).every(x => x.expected > rateTable.find(y => y.ball === x.ball && y.race !== x.race).expected));

  // —— 防作弊专项 ——
  const token = await freshAccount('cheat');
  const baseDto = (over) => {
    const d = {
      battleId: 'cheat_' + Date.now() + '_' + Math.random().toString(36).slice(2),
      ballId: 'ball_best', enemySpecies: FAIRY_SPECIES, enemyRace: 'fairy',
      enemyLevel: 5, enemyHp: MAXHP, enemyMaxHp: MAXHP, allyIndex: 0,
      seed: 424242, clientChecksum: ''
    };
    Object.assign(d, over || {});
    d.clientChecksum = checksum(capturePayload(d));
    return d;
  };
  // 种族复核：物种19是妖精，却上报 beast
  const wrongRace = baseDto({ enemyRace: 'beast' });
  const rr = await post('/api/game/capture', wrongRace, token);
  check('种族复核：错报 enemyRace 被拒(3001)', rr.code === 3001, 'code=' + rr.code);
  // 校验和篡改
  const badSum = baseDto(); badSum.clientChecksum = 'deadbeef';
  const bs = await post('/api/game/capture', badSum, token);
  check('校验和篡改被拒(3002)', bs.code === 3002, 'code=' + bs.code);
  // 球种白名单
  const badBall = baseDto({ ballId: 'super_ball_hack' });
  const bb = await post('/api/game/capture', badBall, token);
  check('伪造球种被拒(3001)', bb.code === 3001, 'code=' + bb.code);
  // 扣对应球：顶级妖精球抓妖精必中，验证 bag.fairy_ball_best 减 1，其它球不变
  const before = (await get('/api/player/save', token)).data.data.bag;
  const hit = baseDto({ ballId: 'fairy_ball_best', enemySpecies: FAIRY_SPECIES, enemyRace: 'fairy' });
  const hr = await post('/api/game/capture', hit, token);
  const after = (await get('/api/player/save', token)).data.data.bag;
  check('顶级妖精球抓妖精必中', hr.code === 0 && hr.data.caught === true, 'code=' + hr.code + ' caught=' + (hr.data && hr.data.caught));
  check('仅扣除投出的那一种球', after.fairy_ball_best === before.fairy_ball_best - 1 && after.ball_best === before.ball_best,
    'fairy_ball_best ' + before.fairy_ball_best + '->' + after.fairy_ball_best + ', ball_best ' + before.ball_best + '->' + after.ball_best);
  // 捕获到的精灵带 race=fairy
  const caughtRace = hr.data && hr.data.caughtMonster && hr.data.caughtMonster.race;
  check('捕获精灵 race 由服务端按物种生成', caughtRace === 'fairy', 'race=' + caughtRace);

  const passed = R.filter(x => x.pass).length;
  console.log('\n=== BALL MATRIX E2E ' + passed + '/' + R.length + ' PASS ===');
  process.exit(passed === R.length ? 0 : 1);
})().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
