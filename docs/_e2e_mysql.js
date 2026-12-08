/* MySQL 存储 + 迁移 + 乐观锁 E2E（HTTP + 直连数据库）
 * 验证：
 *   1. jingling_story 与 ai_anime 并存，业务库仅含 users/saves，不污染 ai_anime
 *   2. local-store.json 迁移样本 version/内容/updatedAt 与 MySQL 一致，且源文件未被服务改写
 *   3. 新账号首次保存 version 0 -> 1；旧版本提交返回 2001 冲突并带回权威存档
 *   4. 同一版本并发提交只有一个成功，另一个走原子乐观锁冲突
 *
 * 运行：node docs/_e2e_mysql.js （需服务端 3001 以 STORAGE_MODE=mysql 启动）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const HOST = 'localhost', PORT = 3001;
const DB = process.env.MYSQL_DATABASE || 'jingling_story';
const MYSQL = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: DB
};
const SOURCE = path.resolve(__dirname, '..', 'server', 'data', 'local-store.json');
const R = [];
function check(name, cond, extra) {
  R.push({ name, pass: !!cond });
  console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : '');
}
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
function request(method, route, body, token) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? '' : JSON.stringify(body);
    const headers = { 'Content-Type': 'application/json' };
    if (data) headers['Content-Length'] = Buffer.byteLength(data);
    if (token) headers.Authorization = 'Bearer ' + token;
    const req = http.request({ host: HOST, port: PORT, path: route, method, headers }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => { try { resolve(JSON.parse(buf)); } catch { resolve(buf); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const post = (route, body, token) => request('POST', route, body, token);
const get = (route, token) => request('GET', route, undefined, token);

(async () => {
  const sourceText = fs.readFileSync(SOURCE, 'utf8');
  const src = JSON.parse(sourceText);

  const conn = await mysql.createConnection(MYSQL);
  try {
    // 1) 库隔离与结构
    const [dbs] = await conn.query('SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME IN (?,?)', [DB, 'ai_anime']);
    const names = dbs.map(r => r.SCHEMA_NAME);
    check('jingling_story 与 ai_anime 两个库并存', names.includes(DB) && names.includes('ai_anime'), names);
    const [tables] = await conn.query('SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=?', [DB]);
    const tableNames = tables.map(r => r.TABLE_NAME);
    check('业务库仅含 users/saves 两张表', ['users', 'saves'].every(t => tableNames.includes(t)) && tableNames.length === 2, tableNames);
    const [pollution] = await conn.query('SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN (?,?)', ['ai_anime', 'users', 'saves']);
    // ai_anime 原本就有自己的 users 表，这里只确认没有精灵物语的 saves 表混入
    check('ai_anime 未被写入精灵物语 saves 表', !pollution.map(r => r.TABLE_NAME).includes('saves'), pollution.map(r => r.TABLE_NAME));

    // 2) 迁移一致性
    const sample = src.saves.find(s => s && s.data && Array.isArray(s.data.team) && s.data.team.length);
    const [rows] = await conn.query('SELECT version,data,updated_at FROM saves WHERE uid=?', [sample.uid]);
    check('迁移样本存在于 MySQL', rows.length === 1, { uid: sample.uid });
    if (rows.length) {
      check('迁移样本 version 一致', Number(rows[0].version) === Number(sample.version), { db: rows[0].version, local: sample.version });
      const dbData = typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data;
      check('迁移样本存档内容一致', canonical(dbData) === canonical(sample.data));
      check('迁移样本 updatedAt 一致', Number(rows[0].updated_at) === Number(sample.updatedAt));
    }
    const [counts] = await conn.query('SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM saves) AS saves');
    check('迁移数据完整保留（库内数量不少于源文件）', Number(counts[0].users) >= src.users.length && Number(counts[0].saves) >= src.saves.length, counts[0]);
    const saveIds = src.saves.map(s => Number(s.uid));
    const [keptSaves] = await conn.query(`SELECT COUNT(*) AS n FROM saves WHERE uid IN (${saveIds.map(() => '?').join(',')})`, saveIds);
    check('源文件全部存档 uid 均已在 MySQL', Number(keptSaves[0].n) === src.saves.length, { expected: src.saves.length, actual: keptSaves[0].n });

    // 3) HTTP 注册 + 首次保存 + 冲突提示
    const uname = 'MYSQL' + Date.now() + Math.random().toString(36).slice(2, 5);
    const login = await post('/api/auth/login', { username: uname, legacy: true });
    check('MySQL 模式下可注册新账号', login.code === 0 && !!login.data?.token, { code: login.code, uid: login.data?.uid });
    const [aiCols] = await conn.query("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA='ai_anime' AND TABLE_NAME='users' AND COLUMN_NAME='username'");
    if (aiCols.length) {
      const [aiRows] = await conn.query('SELECT COUNT(*) AS n FROM `ai_anime`.`users` WHERE username=?', [uname]);
      check('测试账号未污染 ai_anime.users', Number(aiRows[0].n) === 0, aiRows[0].n);
    }
    const token = login.data.token;
    const initial = await get('/api/player/save', token);
    check('新账号初始版本为 0', initial.code === 0 && initial.data.version === 0, initial.data?.version);

    const data = JSON.parse(JSON.stringify(sample.data));
    // 与服务端 ensurePp 对齐：补 PP / 状态字段并打上平衡标记，避免读取时被服务端回填导致内容比对差异
    for (const m of [...(data.team || []), ...(data.storage || [])]) {
      if (!Array.isArray(m.pp) || m.pp.length !== m.skills.length) m.pp = m.skills.map(() => 20);
      if (m.status === undefined) m.status = null;
      if (typeof m.statusTurns !== 'number') m.statusTurns = 0;
      // 方向C 后 ensureSaveShape 会补齐羁绊/个体特性，夹具同步避免内容比对差异
      if (m.bond === undefined) m.bond = 0;
      if (m.abilityOverride === undefined) m.abilityOverride = null;
    }
    data.progress = { ...(data.progress || {}), flags: [...new Set([...(data.progress?.flags || []), 'balance:pp_v2', 'mysql:e2e'])] };
    const first = await post('/api/player/save', { version: 0, data }, token);
    check('首次保存成功写入 version 1', first.code === 0 && first.data.version === 1, { code: first.code, version: first.data?.version });

    const staleData = JSON.parse(JSON.stringify(data));
    staleData.profile = { ...staleData.profile, name: 'stale-device' };
    const stale = await post('/api/player/save', { version: 0, data: staleData }, token);
    check('旧版本提交被拒（多设备冲突码 2001）', stale.code === 2001, { code: stale.code, message: stale.message });
    check('冲突响应带回服务器权威存档版本', stale.data?.version === 1, stale.data?.version);
    const afterStale = await get('/api/player/save', token);
    // 服务端 ensureSaveShape 会在读取时补齐后加的模块（daily/arena/eggs，且 date 随当天变化），
    // 这些属于服务端派生字段，比较权威存档内容时剔除，避免夹具随版本迭代失真。
    const stripDerived = v => { const c = JSON.parse(JSON.stringify(v)); delete c.daily; delete c.arena; delete c.eggs; return c; };
    check('冲突后权威存档未被旧设备覆盖',
      canonical(stripDerived(afterStale.data.data)) === canonical(stripDerived(data)),
      { profileName: afterStale.data.data?.profile?.name });

    // 4) 并发同版本：原子条件写入只允许一个成功
    const a = JSON.parse(JSON.stringify(data)); a.profile = { ...a.profile, name: 'device-A' };
    const b = JSON.parse(JSON.stringify(data)); b.profile = { ...b.profile, name: 'device-B' };
    const [ra, rb] = await Promise.all([
      post('/api/player/save', { version: 1, data: a }, token),
      post('/api/player/save', { version: 1, data: b }, token)
    ]);
    const okCount = [ra, rb].filter(r => r.code === 0).length;
    const conflictCount = [ra, rb].filter(r => r.code === 2001).length;
    check('同版本并发只有一个写入成功', okCount === 1 && conflictCount === 1, { okCount, conflictCount });
    const finalGet = await get('/api/player/save', token);
    check('并发后版本只递增一次', finalGet.data.version === 2, finalGet.data.version);
    const finalProfile = finalGet.data.data.profile.name;
    check('最终存档来自胜出的那次提交', finalProfile === 'device-A' || finalProfile === 'device-B', finalProfile);

    const [finalRows] = await conn.query('SELECT version FROM saves WHERE uid=?', [login.data.uid]);
    check('MySQL 中版本与接口最终版本一致', Number(finalRows[0]?.version) === finalGet.data.version, finalRows[0]?.version);

    check('local-store.json 在 MySQL 运行期间未被改写', fs.readFileSync(SOURCE, 'utf8') === sourceText);
    const pass = R.filter(r => r.pass).length;
    console.log(`\n${pass}/${R.length} PASS`);
    if (pass !== R.length) process.exitCode = 1;
  } finally {
    await conn.end();
  }
})().catch(e => { console.error('MySQL E2E 失败：', e); process.exit(1); });
