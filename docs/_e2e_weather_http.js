/* 世界天气时段 E2E（服务端权威，纯 HTTP）
 * 验证：未登录拒绝 / 字段完整 / 服务端天气与共享规则一致 / 周期倒计时自洽 /
 *       命中修正与增伤表同源 / 客户端传参无法篡改天气 / 同周期内重复调用稳定。
 * 运行：node docs/_e2e_weather_http.js （需 3001 已用最新代码启动）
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
function req(path, method, body, token) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const headers = {};
    if (data) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(data); }
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = http.request({ host: HOST, port: PORT, path, method, headers }, res => {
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

async function newToken() {
  const uname = '天气E2E_' + Date.now() + '_' + Math.floor(Math.random() * 1e4);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  if (login.code !== 0) throw new Error('登录失败: ' + login.message);
  const save = {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name: uname, gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 100, gems: 0 },
    team: [{ id: 'm1', species: 1, race: 'beast', level: 10, exp: 0, iv: [8, 8, 8, 8], skills: ['tackle'], pp: [45], hp: 60, maxHp: 60, gender: 'male', nature: '勇敢' }],
    storage: [], bag: { ball: 3, herb: 1 }, progress: { map: 'qingya', flags: [] },
    pokedex: { seen: [1], caught: [1] }, lastHeal: { x: 0, y: 0 }
  };
  const init = await post('/api/player/save', { version: 0, data: save }, login.data.token);
  if (init.code !== 0) throw new Error('初始存档失败: ' + init.message);
  return login.data.token;
}

async function main() {
  console.log('==== WEATHER HTTP E2E ====');
  const gd = loadBundle('gamedata.ts');
  const rules = loadBundle('rules.ts');
  const { WEATHERS, WEATHER_IDS, DAY_PHASES, DAY_PHASE_IDS, WORLD_CONFIG } = gd;

  // 1) 未登录拒绝
  const anon = await get('/api/game/world');
  check('未登录访问被拒绝', anon.statusCode === 401 || anon.code !== 0, anon);

  const token = await newToken();
  const r1 = await get('/api/game/world', token);
  check('登录后可获取世界状态', r1.code === 0 && !!r1.data, r1.code);
  const w = r1.data || {};

  // 2) 字段完整性
  const fields = ['ts', 'phase', 'phaseName', 'phaseIcon', 'phaseDesc', 'weather', 'weatherName',
    'weatherIcon', 'weatherDesc', 'weatherTip', 'periodMin', 'periodStartAt', 'nextChangeAt', 'remainMs', 'hitMult', 'boost'];
  const missing = fields.filter(f => w[f] === undefined);
  check('返回字段完整', missing.length === 0, missing);

  // 3) 与共享规则同源
  check('时段取值合法', DAY_PHASE_IDS.includes(w.phase), w.phase);
  check('天气取值合法', WEATHER_IDS.includes(w.weather), w.weather);
  check('服务端天气与共享规则 worldWeatherAt 一致', w.weather === rules.worldWeatherAt(w.ts), { server: w.weather, local: rules.worldWeatherAt(w.ts) });
  check('服务端时段与共享规则 dayPhaseAt 一致', w.phase === rules.dayPhaseAt(w.ts), { server: w.phase, local: rules.dayPhaseAt(w.ts) });
  check('时段名称/图标/描述取自数据表',
    w.phaseName === DAY_PHASES[w.phase].name && w.phaseIcon === DAY_PHASES[w.phase].icon && w.phaseDesc === DAY_PHASES[w.phase].desc);
  check('天气名称/图标/描述取自数据表',
    w.weatherName === WEATHERS[w.weather].name && w.weatherIcon === WEATHERS[w.weather].icon && w.weatherDesc === WEATHERS[w.weather].desc);

  // 4) 周期与倒计时自洽
  check('周期长度为 180 分钟', w.periodMin === WORLD_CONFIG.weatherPeriodMin, w.periodMin);
  check('下次切换 = 周期起点 + 一个周期',
    w.nextChangeAt - w.periodStartAt === w.periodMin * 60000, { diff: w.nextChangeAt - w.periodStartAt });
  check('剩余时间落在 (0, 周期] 内', w.remainMs > 0 && w.remainMs <= w.periodMin * 60000, w.remainMs);
  check('服务端时间戳接近本机时间', Math.abs(w.ts - Date.now()) < 120000, { diff: w.ts - Date.now() });

  // 5) 修正表同源
  check('命中修正与服务端天气匹配', w.hitMult === rules.weatherHitMult(w.weather), { hitMult: w.hitMult });
  const expectBoost = WEATHERS[w.weather].boost || {};
  const boostKeys = Object.keys(w.boost || {}).sort().join(',');
  check('增伤表与天气定义一致', boostKeys === Object.keys(expectBoost).sort().join(',')
    && Object.entries(expectBoost).every(([k, v]) => w.boost[k] === v), { server: w.boost, expect: expectBoost });

  // 6) 客户端传参无法篡改（服务端只按自己时间算）
  const fake = await get('/api/game/world?weather=sun&phase=night&ts=0', token);
  check('伪造 query 不影响服务端结果',
    fake.code === 0 && fake.data.weather === rules.worldWeatherAt(fake.data.ts) && fake.data.ts > 0,
    { weather: fake.data && fake.data.weather, phase: fake.data && fake.data.phase });

  // 7) 同周期内重复调用稳定
  const r2 = await get('/api/game/world', token);
  if (r2.data && r2.data.periodStartAt === w.periodStartAt) {
    check('同一周期内两次调用天气一致', r2.data.weather === w.weather, { a: w.weather, b: r2.data.weather });
  } else {
    check('同一周期内两次调用天气一致（已跨周期，按规则复算）',
      r2.data.weather === rules.worldWeatherAt(r2.data.ts));
  }

  // 8) 接口不写存档（纯查询）
  const before = await get('/api/player/save', token);
  await get('/api/game/world', token);
  const after = await get('/api/player/save', token);
  check('世界状态查询不改动存档', before.data.data.version === after.data.data.version,
    { before: before.data.data.version, after: after.data.data.version });

  const pass = R.filter(x => x.pass).length;
  console.log(`\n=== WEATHER HTTP ${pass}/${R.length} PASS ===`);
  if (pass !== R.length) process.exit(1);
}

main().catch(e => { console.error('E2E 异常:', e); process.exit(1); });
