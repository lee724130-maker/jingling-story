/* 将 local JSON 存档一次性迁移到独立 MySQL 库（默认 jingling_story）
 * 特性：
 *   - 绝不写入 ai_anime / mysql / information_schema / performance_schema / sys
 *   - 目标库与表不存在时创建，结构与 server/src/common/store.ts 的 MysqlStore 一致
 *   - 默认跳过已存在 uid（--force 可覆盖），保留 uid/version/updatedAt
 *   - 迁移后逐条比对 version 与存档内容（规范化 JSON 后比较）
 *
 * 运行：node tools/migrate_local_to_mysql.js [--dry-run] [--force]
 *       MYSQL_HOST/PORT/USER/PASSWORD/DATABASE 与 DATA_FILE 可覆盖默认值
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const force = args.includes('--force');
const mysqlHost = process.env.MYSQL_HOST || '127.0.0.1';
const mysqlPort = Number(process.env.MYSQL_PORT || 3306);
const mysqlUser = process.env.MYSQL_USER || 'root';
const mysqlPassword = process.env.MYSQL_PASSWORD || '';
const database = process.env.MYSQL_DATABASE || 'jingling_story';
const source = path.resolve(process.env.DATA_FILE || path.join(__dirname, '..', 'server', 'data', 'local-store.json'));

const FORBIDDEN = new Set(['ai_anime', 'mysql', 'information_schema', 'performance_schema', 'sys']);
if (!/^[A-Za-z0-9_]+$/.test(database) || FORBIDDEN.has(database)) {
  console.error(`拒绝迁移到数据库 "${database}"：仅允许独立的业务库，禁止覆盖 ai_anime 或系统库。`);
  process.exit(2);
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

(async () => {
  if (!fs.existsSync(source)) throw new Error(`找不到源存档文件：${source}`);
  const src = JSON.parse(fs.readFileSync(source, 'utf8'));
  if (!Array.isArray(src.users) || !Array.isArray(src.saves)) throw new Error('源存档结构不合法（缺少 users/saves 数组）');
  console.log(`源：${source}`);
  console.log(`源数据：users=${src.users.length} saves=${src.saves.length} seq=${src.seq}`);
  console.log(`目标：${mysqlUser}@${mysqlHost}:${mysqlPort}/${database} ${dryRun ? '[DRY RUN]' : ''} ${force ? '[FORCE 覆盖]' : ''}`);

  const conn = await mysql.createConnection({ host: mysqlHost, port: mysqlPort, user: mysqlUser, password: mysqlPassword, multipleStatements: false });
  try {
    const [dbRows] = await conn.query('SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA');
    console.log('现有数据库：' + dbRows.map(r => r.SCHEMA_NAME).filter(n => !FORBIDDEN.has(n) || n === 'ai_anime').join(', '));
    if (dryRun) { console.log('仅预演：未创建数据库、未写入任何数据。'); return; }
    {
      await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    }
    await conn.query(`USE \`${database}\``);
    if (!dryRun) {
      await conn.query(`
        CREATE TABLE IF NOT EXISTS users (
          uid INT AUTO_INCREMENT PRIMARY KEY,
          username VARCHAR(64) UNIQUE NOT NULL,
          password VARCHAR(128) NOT NULL DEFAULT '',
          nickname VARCHAR(64) NOT NULL,
          unionid VARCHAR(64) UNIQUE NULL,
          created_at BIGINT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
      await conn.query(`
        CREATE TABLE IF NOT EXISTS saves (
          uid INT PRIMARY KEY,
          version BIGINT NOT NULL,
          data JSON NOT NULL,
          updated_at BIGINT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
    }

    let userInserted = 0, userSkipped = 0, saveInserted = 0, saveSkipped = 0;
    const skippedSaveUids = new Set();
    for (const u of src.users) {
      if (dryRun) { userInserted++; continue; }
      const sql = `INSERT ${force ? '' : 'IGNORE '}INTO users (uid,username,password,nickname,unionid,created_at) VALUES (?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE username=VALUES(username),password=VALUES(password),nickname=VALUES(nickname),unionid=VALUES(unionid),created_at=VALUES(created_at)`;
      // IGNORE 与 ON DUPLICATE 同时存在时语义为忽略冲突，因此 --force 才走覆盖分支
      const [res] = force
        ? await conn.query(sql, [u.uid, u.username, u.password || '', u.nickname, u.unionid ?? null, u.createdAt])
        : await conn.query('INSERT IGNORE INTO users (uid,username,password,nickname,unionid,created_at) VALUES (?,?,?,?,?,?)',
            [u.uid, u.username, u.password || '', u.nickname, u.unionid ?? null, u.createdAt]);
      if (force ? res.affectedRows > 0 : res.affectedRows === 1) userInserted++; else userSkipped++;
    }
    for (const s of src.saves) {
      if (dryRun) { saveInserted++; continue; }
      const json = JSON.stringify(s.data);
      if (force) {
        const [res] = await conn.query(
          `INSERT INTO saves (uid,version,data,updated_at) VALUES (?,?,?,?)
           ON DUPLICATE KEY UPDATE version=VALUES(version),data=VALUES(data),updated_at=VALUES(updated_at)`,
          [s.uid, s.version, json, s.updatedAt]
        );
        if (res.affectedRows > 0) saveInserted++; else saveSkipped++;
      } else {
        const [res] = await conn.query('INSERT IGNORE INTO saves (uid,version,data,updated_at) VALUES (?,?,?,?)',
          [s.uid, s.version, json, s.updatedAt]);
        if (res.affectedRows === 1) saveInserted++;
        else { saveSkipped++; skippedSaveUids.add(Number(s.uid)); }
      }
    }
    console.log(`写入结果：users 新增/覆盖 ${userInserted}、跳过 ${userSkipped}；saves 新增/覆盖 ${saveInserted}、跳过 ${saveSkipped}`);

    if (!dryRun) {
      const [dbSaves] = await conn.query('SELECT uid,version,data,updated_at FROM saves');
      const byUid = new Map(dbSaves.map(r => [Number(r.uid), r]));
      let mismatch = 0, missing = 0, versionMismatch = 0, dataMismatch = 0, advanced = 0;
      for (const s of src.saves) {
        const row = byUid.get(Number(s.uid));
        if (!row) { missing++; continue; }
        if (Number(row.version) !== Number(s.version)) {
          // 重复执行时，跳过的行可能已在 MySQL 上继续游玩而领先于源文件，这是正常增量
          if (skippedSaveUids.has(Number(s.uid)) && Number(row.version) > Number(s.version)) advanced++;
          else versionMismatch++;
          continue;
        }
        const dbData = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
        if (canonical(dbData) !== canonical(s.data)) { dataMismatch++; continue; }
        if (Number(row.updated_at) !== Number(s.updatedAt)) mismatch++;
      }
      console.log(`一致性比对：${src.saves.length - missing - versionMismatch - dataMismatch - mismatch - advanced}/${src.saves.length} 与源文件完全一致`);
      console.log(`  缺失 ${missing} / version 倒退或异常 ${versionMismatch} / 内容不同 ${dataMismatch} / updatedAt 不同 ${mismatch} / 已有更新跳过 ${advanced}`);
      if (missing || versionMismatch || dataMismatch) process.exitCode = 1;
    }
    const [check] = await conn.query('SELECT COUNT(*) AS n FROM saves');
    console.log(`目标库 saves 总数：${check[0].n}`);
    console.log('迁移完成（ai_anime 未做任何写入）。');
  } finally {
    await conn.end();
  }
})().catch(e => { console.error('迁移失败：', e); process.exit(1); });
