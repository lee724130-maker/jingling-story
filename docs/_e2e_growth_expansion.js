/* 方向C 养成扩充 E2E（纯逻辑 + 服务端权威 HTTP）
 * 纯逻辑：个体特性覆盖 / 羁绊伤害减伤 / 洗练锁定确定性 / 特性速度先手。
 * HTTP：洗练成功与防篡改 / 特性胶囊白名单与库存 / 技能回忆 / 战斗胜利羁绊增长 /
 *       商店上架 / 旧存档字段补齐。
 * 运行：node docs/_e2e_growth_expansion.js（需服务端 3001 已用最新代码启动）
 */
const http = require('http');
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const HOST = 'localhost', PORT = 3001;
function post(p, body, token) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) };
    if (token) headers.Authorization = 'Bearer ' + token;
    const req = http.request({ host: HOST, port: PORT, path: p, method: 'POST', headers }, res => {
      let buf = ''; res.on('data', c => buf += c); res.on('end', () => { try { resolve(JSON.parse(buf)); } catch { resolve(buf); } });
    });
    req.on('error', reject); req.write(data); req.end();
  });
}
function get(p, token) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: HOST, port: PORT, path: p, method: 'GET', headers: { Authorization: 'Bearer ' + token } }, res => {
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
function loadShared() {
  const result = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'shared', 'rules.ts')],
    bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
  });
  const m = new Module('growth_rules_bundle', module);
  m.filename = path.join(__dirname, '_growth_rules_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(result.outputFiles[0].text, m.filename);
  return m.exports;
}

function mkMon(id, patch) {
  return Object.assign({
    id, species: 1, race: 'beast', level: 20, exp: 0, iv: [3, 4, 5, 6],
    skills: ['tackle', 'ember'], pp: [45, 25], hp: 140, maxHp: 140,
    gender: 'male', nature: '勇敢', bond: 0, abilityOverride: null
  }, patch || {});
}
let seq = 0;
async function accountWith(patch) {
  const uname = '养成E2E_' + Date.now() + '_' + (++seq);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) throw new Error('登录失败');
  const token = login.data.token;
  const save = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 1000, gems: 0 },
    team: [mkMon('m_growth')], storage: [],
    bag: { ball: 0, herb: 0, reroll_stone: 2, ability_capsule: 2, forget_stone: 2 },
    progress: { map: 'qingya', flags: ['balance:pp_v2'] },
    pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  Object.assign(save, patch || {});
  const init = await post('/api/player/save', { version: 0, data: save }, token);
  if (init.code !== 0) throw new Error('初始存档失败: ' + init.message);
  return token;
}
function rerollDto(monsterId, lock, seed, checksumOverride) {
  const dto = { monsterId, lock, seed, clientChecksum: checksumOverride === undefined
    ? checksum([monsterId, lock.join(','), seed].join('|')) : checksumOverride };
  return dto;
}

(async () => {
  const R = [];
  const check = (name, cond, extra) => { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); };
  const rules = loadShared();

  console.log('==== GROWTH EXPANSION E2E ====');

  // ---------- 纯逻辑 ----------
  check('个体特性覆盖优先于物种特性', rules.monsterAbility({ species: 1, abilityOverride: 'clarity' }) === 'clarity'
    && rules.monsterAbility({ species: 1, abilityOverride: null }) === 'blaze');
  const immune = { species: 1, abilityOverride: 'clarity' };
  check('覆盖为澄明之心后免疫异常', rules.isStatusImmune(immune) === true
    && rules.applyStatus(Object.assign({}, immune), 'poison') === false);
  check('羁绊满级伤害 +10% / 受伤 ×0.92', Math.abs(rules.bondAttackMult({ bond: 100 }) - 1.1) < 1e-9
    && Math.abs(rules.bondGuardMult({ bond: 100 }) - 0.92) < 1e-9);
  const before = [3, 4, 5, 6], lock = [0, 2], seed = 4242;
  const after = rules.rerollIv(seed, lock, before);
  check('洗练锁定项保持原值且未锁定项变化', after[0] === before[0] && after[2] === before[2]
    && (after[1] !== before[1] || after[3] !== before[3]), { before, after });
  check('洗练同种子结果确定', JSON.stringify(after) === JSON.stringify(rules.rerollIv(seed, lock, before)));
  check('洗练 IV 均在 0-15', after.every(v => Number.isInteger(v) && v >= 0 && v <= 15), after);
  const swift = { species: 9, level: 30, iv: [0,0,0,0], abilityOverride: 'swift' };
  const plain = { species: 9, level: 30, iv: [0,0,0,0] };
  check('疾风特性覆盖影响先手', rules.isFaster(swift, plain, 'plain') === true);
  const bondAtk = mkMon('m_atk', { bond: 100 }), bondZero = mkMon('m_zero', { bond: 0 });
  const dHigh = rules.calcDamage(bondAtk, bondZero, 'ember', () => 0.5, 'clear');
  const dLow = rules.calcDamage(bondZero, bondZero, 'ember', () => 0.5, 'clear');
  check('羁绊加成真正作用于伤害计算', dHigh.dmg > dLow.dmg, { high: dHigh.dmg, low: dLow.dmg });

  // ---------- 商店 ----------
  {
    const token = await accountWith({ resources: { coins: 1000, gems: 0 } });
    const r = await post('/api/game/shop/buy', { item: 'reroll_stone', count: 2 }, token);
    check('商店购买洗练石（单价 180）', r.code === 0 && r.data.cost === 360 && r.data.data.bag.reroll_stone === 4,
      { code: r.code, cost: r.data && r.data.cost });
  }

  // ---------- 个体洗练 ----------
  {
    const token = await accountWith();
    const beforeSave = (await get('/api/player/save', token)).data;
    const beforeMon = beforeSave.data.team[0];
    const dto = rerollDto('m_growth', lock, seed);
    const r = await post('/api/game/growth/reroll', dto, token);
    check('洗练成功（服务端权威重算）', r.code === 0, 'code=' + r.code + ' ' + r.message);
    const m = r.data.data.team[0];
    check('锁定槽位不变，未锁定槽位变化', m.iv[0] === beforeMon.iv[0] && m.iv[2] === beforeMon.iv[2]
      && (m.iv[1] !== beforeMon.iv[1] || m.iv[3] !== beforeMon.iv[3]), { before: beforeMon.iv, after: m.iv });
    check('洗练结果与共享规则一致', JSON.stringify(m.iv) === JSON.stringify(after), { expected: after, actual: m.iv });
    check('最大生命随 IV 重算', m.maxHp !== beforeMon.maxHp || JSON.stringify(m.iv) === JSON.stringify(beforeMon.iv),
      { before: beforeMon.maxHp, after: m.maxHp });
    check('洗练石扣除 1 个', r.data.data.bag.reroll_stone === 1, r.data.data.bag.reroll_stone);
    check('洗练后 version 递增', r.data.version === beforeSave.version + 1);
  }
  {
    const token = await accountWith();
    const r = await post('/api/game/growth/reroll', rerollDto('m_growth', [1], 99, 'deadbeef'), token);
    check('洗练校验和篡改拒绝（3002）', r.code === 3002, 'code=' + r.code);
  }
  {
    const token = await accountWith();
    const r = await post('/api/game/growth/reroll', rerollDto('m_growth', [0,1,2,3], 99), token);
    check('四项全锁拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }
  {
    const token = await accountWith();
    const r = await post('/api/game/growth/reroll', rerollDto('fake_id', [1], 99), token);
    check('假精灵 id 拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }
  {
    const token = await accountWith({ bag: { ball: 0, herb: 0 } });
    const r = await post('/api/game/growth/reroll', rerollDto('m_growth', [1], 99), token);
    check('无洗练石拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }

  // ---------- 特性胶囊 ----------
  {
    const token = await accountWith();
    const r = await post('/api/game/growth/ability', { monsterId: 'm_growth', ability: 'clarity' }, token);
    check('特性胶囊切换成功', r.code === 0 && r.data.data.team[0].abilityOverride === 'clarity', 'code=' + r.code);
    check('胶囊库存扣除 1 个', r.data.data.bag.ability_capsule === 1);
    const r2 = await post('/api/game/growth/ability', { monsterId: 'm_growth', ability: 'clarity' }, token);
    check('重复切换为同一特性拒绝（3001）', r2.code === 3001, 'code=' + r2.code);
  }
  {
    const token = await accountWith({ team: [mkMon('m_clarity', { species: 21, race: 'fairy' })] });
    const r = await post('/api/game/growth/ability', { monsterId: 'm_clarity', ability: 'clarity' }, token);
    check('物种固有特性不浪费胶囊（3001）', r.code === 3001, 'code=' + r.code);
  }
  {
    const token = await accountWith();
    const r = await post('/api/game/growth/ability', { monsterId: 'm_growth', ability: 'fake_ability' }, token);
    check('非法特性 id 拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }
  {
    const token = await accountWith({ bag: { ball: 0, herb: 0 } });
    const r = await post('/api/game/growth/ability', { monsterId: 'm_growth', ability: 'sturdy' }, token);
    check('无胶囊拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }

  // ---------- 技能遗忘/回忆 ----------
  {
    const token = await accountWith({ team: [mkMon('m_reset', { skills: ['tackle', 'bolt'], pp: [10, 1] })] });
    const r = await post('/api/game/growth/reset', { monsterId: 'm_reset' }, token);
    check('技能回忆成功', r.code === 0 && JSON.stringify(r.data.skills) === JSON.stringify(['tackle', 'ember']), r.data && r.data.skills);
    check('回忆后 PP 全满', JSON.stringify(r.data.data.team[0].pp) === JSON.stringify([45, 25]), r.data.data.team[0].pp);
    check('遗忘石扣除 1 个', r.data.data.bag.forget_stone === 1);
    const fake = await post('/api/game/growth/reset', { monsterId: 'fake_id' }, token);
    check('假精灵 id 拒绝（3001）', fake.code === 3001, 'code=' + fake.code);
  }
  {
    const token = await accountWith({ bag: { ball: 0, herb: 0 } });
    const r = await post('/api/game/growth/reset', { monsterId: 'm_growth' }, token);
    check('无遗忘石拒绝（3001）', r.code === 3001, 'code=' + r.code);
  }

  // ---------- 战斗胜利羁绊增长 ----------
  {
    const token = await accountWith({ team: [mkMon('m_bond', { bond: 12 })] });
    const d = {
      battleId: 'bond_e2e_' + Date.now(), result: 'win', enemySpecies: 5, enemyLevel: 10,
      allyIndex: 0, rounds: 4, herbsUsed: 0, ppUsed: [1, 1], allyStatus: null, allyStatusTurns: 0,
      seed: 12345, clientChecksum: ''
    };
    d.clientChecksum = checksum(settlePayload(d));
    const r = await post('/api/game/battle/settle', d, token);
    check('战斗胜利结算成功', r.code === 0, 'code=' + r.code + ' ' + r.message);
    check('出战精灵羁绊 +8（12→20）', r.data.data.team[0].bond === 20, r.data.data.team[0].bond);
    check('羁绊增长不改变金币/经验结算', r.data.coinsGained > 0 && r.data.expGained === 120,
      { coins: r.data.coinsGained, exp: r.data.expGained });
  }

  // ---------- 旧存档兼容 ----------
  {
    const legacyMon = mkMon('m_legacy');
    delete legacyMon.bond; delete legacyMon.abilityOverride;
    const token = await accountWith({ team: [legacyMon] });
    const r = await get('/api/player/save', token);
    const m = r.data.data.team[0];
    check('旧存档读取补齐 bond=0 / abilityOverride=null', m.bond === 0 && m.abilityOverride === null,
      { bond: m.bond, abilityOverride: m.abilityOverride });
  }

  const pass = R.filter(x => x.pass).length;
  console.log('\n=== GROWTH EXPANSION E2E ' + pass + '/' + R.length + ' PASS ===');
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
