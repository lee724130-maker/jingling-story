/* E2E：竞技场赛季里程碑（服务端权威，纯 HTTP）
 * 验证：赛季初始为零 / 积分不足拒绝 / 伪造里程碑拒绝 / 挑战累计赛季积分与胜场 /
 *       达标领奖（服务器发奖）/ 防重复 / 跨周旧赛季被清零 / version 递增。
 * 运行：node docs/_e2e_arena_season.js （需服务端 3001 已用最新代码启动）
 */
const http = require('http');
const HOST = 'localhost', PORT = 3001;

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const headers = { 'Content-Type': 'application/json' };
    if (data) headers['Content-Length'] = Buffer.byteLength(data);
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = http.request({ host: HOST, port: PORT, path, method, headers }, res => {
      let buf = ''; res.on('data', c => buf += c); res.on('end', () => { try { resolve(JSON.parse(buf)); } catch { resolve(buf); } });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const post = (p, b, t) => req('POST', p, b, t);
const get = (p, t) => req('GET', p, null, t);
function checksum(payload) { let h = 5381; for (let i = 0; i < payload.length; i++) h = ((h << 5) + h + payload.charCodeAt(i)) >>> 0; return h.toString(16).padStart(8, '0'); }
function seasonWeekKey(ts = Date.now()) {
  const d = new Date(ts), day = d.getDay(), diff = (day === 0 ? -6 : 1 - day);
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-${String(m.getDate()).padStart(2, '0')}`;
}

(async () => {
  const uname = 'SEASON_e2e_' + Date.now();
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) { console.error('登录失败', login); process.exit(1); }
  const token = login.data.token;
  check('登录成功', !!token);

  const initSave = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 200, gems: 0 },
    team: [{ id: 'm_season', species: 1, race: 'beast', level: 20, exp: 0, iv: [8, 8, 8, 8],
      skills: ['tackle', 'ember'], pp: [45, 25], hp: 90, maxHp: 90, gender: 'male', nature: '勇敢' }],
    storage: [], bag: { ball: 0, herb: 0 },
    progress: { map: 'qingya', flags: ['story:starter_chosen', 'balance:pp_v2'] },
    pokedex: { seen: [], caught: [] }, lastHeal: { x: 0, y: 0 }
  };
  const init = await post('/api/player/save', { version: 0, data: initSave }, token);
  check('初始化存档成功', init.code === 0, { code: init.code });

  // ---- 1) 初始赛季为零 + 积分不足拒绝 ----
  const save0 = (await get('/api/player/save', token)).data.data;
  check('存档初始化赛季字段', !!save0.arena?.season && save0.arena.season.week === seasonWeekKey(), save0.arena?.season);
  check('赛季初始积分/胜场为零', save0.arena.season.points === 0 && save0.arena.season.wins === 0);
  const early = await post('/api/game/arena/season/claim', { milestoneId: 'season_60' }, token);
  check('积分不足时领奖被拒绝', early.code === 3001 && /不足/.test(early.message || ''), { code: early.code, msg: early.message });
  const bogus = await post('/api/game/arena/season/claim', { milestoneId: 'nope' }, token);
  check('伪造里程碑被拒绝', bogus.code === 3001, { code: bogus.code, msg: bogus.message });
  const noParam = await post('/api/game/arena/season/claim', {}, token);
  check('缺参数被拒绝', noParam.code === 3001, { code: noParam.code });

  // ---- 2) 5 次竞技场胜利累计赛季积分（leaf_scout 胜 +12 = 60）----
  let lastChallenge = null;
  for (let i = 0; i < 5; i++) {
    const cid = `season_ch_${Date.now()}_${i}`;
    const seed = 2000 + i;
    const payload = [cid, 'leaf_scout', 'win', seed].join('|');
    lastChallenge = await post('/api/game/arena/challenge', {
      challengeId: cid, opponentId: 'leaf_scout', result: 'win', seed, clientChecksum: checksum(payload)
    }, token);
    if (lastChallenge.code !== 0) break;
  }
  check('5 次竞技场挑战成功', lastChallenge.code === 0, { code: lastChallenge.code, msg: lastChallenge.message });
  const saveAfter = (await get('/api/player/save', token)).data.data;
  check('赛季积分累计到 60', saveAfter.arena.season.points === 60, saveAfter.arena.season);
  check('赛季胜场累计到 5', saveAfter.arena.season.wins === 5, saveAfter.arena.season);
  check('历史总积分同步累计', saveAfter.arena.points === 60, { points: saveAfter.arena.points });

  // ---- 3) 达标领奖 ----
  const coinsBefore = saveAfter.resources.coins;
  const goodBefore = saveAfter.bag.ball_good || 0;
  const claim = await post('/api/game/arena/season/claim', { milestoneId: 'season_60' }, token);
  check('达标领奖成功', claim.code === 0, { code: claim.code, msg: claim.message });
  check('赛季奖励发放优质球 ×3', claim.data?.data?.bag?.ball_good === goodBefore + 3, claim.data?.data?.bag);
  check('赛季奖励无额外金币', claim.data?.data?.resources?.coins === coinsBefore, { before: coinsBefore, after: claim.data?.data?.resources?.coins });
  check('领奖后 claimed 写入', (claim.data?.data?.arena?.season?.claimed || []).includes('season_60'), claim.data?.data?.arena?.season);
  check('领奖后 version 递增', (claim.data?.version || 0) > (saveAfter.version || 0));

  // ---- 4) 防重复 + 更高里程碑仍不足 ----
  const dup = await post('/api/game/arena/season/claim', { milestoneId: 'season_60' }, token);
  check('重复领奖被拒绝', dup.code === 3003, { code: dup.code, msg: dup.message });
  const high = await post('/api/game/arena/season/claim', { milestoneId: 'season_150' }, token);
  check('更高里程碑积分不足被拒绝', high.code === 3001, { code: high.code, msg: high.message });

  // ---- 5) 跨周旧赛季清零 ----
  const cur = await get('/api/player/save', token);
  const stale = JSON.parse(JSON.stringify(cur.data.data));
  stale.arena.season = { week: '2000-01-01', points: 999, wins: 99, claimed: ['season_60'] };
  const put = await post('/api/player/save', { version: cur.data.version, data: stale }, token);
  check('注入旧赛季存档成功', put.code === 0, { code: put.code });
  const afterReset = (await get('/api/player/save', token)).data.data;
  check('跨周赛季积分清零', afterReset.arena.season.points === 0 && afterReset.arena.season.wins === 0, afterReset.arena.season);
  check('跨周 claimed 清零', (afterReset.arena.season.claimed || []).length === 0, afterReset.arena.season);
  check('历史总积分不受赛季重置影响', afterReset.arena.points === 60, { points: afterReset.arena.points });

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== ARENA SEASON E2E ${pass}/${R.length} ===`);
  process.exit(pass === R.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
