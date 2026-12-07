#!/usr/bin/env node
/* MySQL 备份脚本（无第三方依赖）
 * ---------------------------------------------------------------
 * 用法：
 *   node server/scripts/db-backup.js                # 立即备份一次
 *   node server/scripts/db-backup.js --dry-run      # 只打印将执行的命令，不落盘
 *   node server/scripts/db-backup.js --keep 14      # 保留最近 14 份（默认 7）
 *   node server/scripts/db-backup.js --out D:/bak   # 指定输出目录（默认 server/backups）
 *
 * 安全约定：
 *  - 数据库密码通过环境变量 MYSQL_PWD 传给 mysqldump，**不出现在命令行参数**里，
 *    避免 ps / 任务管理器 / 日志泄露。
 *  - 备份文件写完立即计算 sha256 并写入同名 .sha256，恢复前必须校验。
 *  - 备份失败（mysqldump 不存在 / 连接失败）返回非 0，便于定时任务告警。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

/** 从环境变量读取连接配置（与 server/.env 同名） */
function envConfig(env = process.env) {
  return {
    host: env.MYSQL_HOST || '127.0.0.1',
    port: String(env.MYSQL_PORT || '3306'),
    user: env.MYSQL_USER || 'root',
    password: env.MYSQL_PASSWORD || '',
    database: env.MYSQL_DATABASE || 'jingling_story',
  };
}

/** 备份文件名：库名_YYYYMMDD_HHmmss.sql（本地时间，便于人工排查） */
function backupFileName(database, date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  return `${database}_${stamp}.sql`;
}

/** mysqldump 参数：单事务一致性快照 + utf8mb4，含存储过程/事件 */
function buildDumpArgs(cfg) {
  return [
    '--single-transaction', '--quick', '--routines', '--events',
    '--default-character-set=utf8mb4',
    '-h', cfg.host, '-P', cfg.port, '-u', cfg.user,
    cfg.database,
  ];
}

/** 恢复参数（mysql 客户端，SQL 从 stdin 灌入，避免 shell 重定向差异） */
function buildRestoreArgs(cfg) {
  return ['-h', cfg.host, '-P', cfg.port, '-u', cfg.user, '--default-character-set=utf8mb4', cfg.database];
}

function sha256File(file) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(file));
  return h.digest('hex');
}

/** 只保留最近 keep 份 .sql（按文件名时间戳排序），返回被删除的文件 */
function pruneBackups(dir, keep = 7) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir)
    .filter(f => f.endsWith('.sql'))
    .sort();                      // 文件名含 YYYYMMDD_HHmmss，字典序即时间序
  const extra = files.slice(0, Math.max(0, files.length - keep));
  for (const f of extra) {
    for (const p of [path.join(dir, f), path.join(dir, f + '.sha256')]) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  }
  return extra;
}

function parseArgs(argv) {
  const out = { dryRun: false, keep: 7, outDir: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--keep') out.keep = Math.max(1, parseInt(argv[++i], 10) || 7);
    else if (a === '--out') out.outDir = argv[++i] || '';
  }
  return out;
}

function runBackup(opts = {}) {
  const cfg = opts.config || envConfig();
  const dryRun = !!opts.dryRun;
  const keep = opts.keep || 7;
  const outDir = opts.outDir || path.join(__dirname, '..', 'backups');
  const file = path.join(outDir, backupFileName(cfg.database, opts.date));
  const args = buildDumpArgs(cfg);

  if (dryRun) {
    console.log(`[dry-run] mysqldump ${args.join(' ')} > ${file}`);
    return { ok: true, dryRun: true, file, args };
  }

  fs.mkdirSync(outDir, { recursive: true });
  const fd = fs.openSync(file, 'w');
  const r = spawnSync('mysqldump', args, {
    env: { ...process.env, MYSQL_PWD: cfg.password },
    stdio: ['ignore', fd, 'pipe'],
  });
  fs.closeSync(fd);

  if (r.error || r.status !== 0) {
    const msg = r.error ? r.error.message : String(r.stderr || '').trim();
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return { ok: false, error: msg || 'mysqldump 执行失败', file };
  }

  const size = fs.statSync(file).size;
  const hash = sha256File(file);
  fs.writeFileSync(file + '.sha256', hash + '\n');
  const pruned = pruneBackups(outDir, keep);
  return { ok: true, file, size, hash, pruned };
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  const r = runBackup(opts);
  if (!r.ok) {
    console.error('备份失败：' + r.error);
    process.exit(1);
  }
  if (r.dryRun) process.exit(0);
  console.log(`备份完成：${r.file}（${(r.size / 1024).toFixed(1)} KB，sha256 ${r.hash.slice(0, 12)}…）`);
  if (r.pruned.length) console.log(`已清理旧备份 ${r.pruned.length} 份（保留最近 ${opts.keep} 份）`);
}

module.exports = { envConfig, backupFileName, buildDumpArgs, buildRestoreArgs, sha256File, pruneBackups, parseArgs, runBackup };
