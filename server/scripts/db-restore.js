#!/usr/bin/env node
/* MySQL 回滚/恢复脚本（无第三方依赖）
 * ---------------------------------------------------------------
 * 用法：
 *   node server/scripts/db-restore.js --file server/backups/jingling_story_20261207_030000.sql --yes
 *   node server/scripts/db-restore.js --file ... --dry-run     # 只校验文件与校验和
 *
 * 安全约定：
 *  - 必须显式 --yes 才真正写库；否则只做检查并退出 1，避免误触。
 *  - 恢复前先校验同名 .sha256；不一致直接拒绝（防止拿到半截/损坏的备份）。
 *  - 恢复前自动做一次「回滚前快照」（调用 db-backup），恢复失败还能再回到现状。
 *  - SQL 通过 stdin 灌入 mysql 客户端，密码走 MYSQL_PWD，不出现在命令行。
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const backup = require('./db-backup');

function parseArgs(argv) {
  const out = { file: '', yes: false, dryRun: false, skipSnapshot: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--file') out.file = argv[++i] || '';
    else if (a === '--yes') out.yes = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--skip-snapshot') out.skipSnapshot = true;
  }
  return out;
}

/** 校验备份文件与 sha256 旁注文件；返回 {ok, error, size} */
function verifyBackup(file) {
  if (!file || !fs.existsSync(file)) return { ok: false, error: '备份文件不存在' };
  const size = fs.statSync(file).size;
  if (size <= 0) return { ok: false, error: '备份文件为空' };
  const shaFile = file + '.sha256';
  if (!fs.existsSync(shaFile)) return { ok: false, error: '缺少 .sha256 校验文件，拒绝恢复' };
  const expect = fs.readFileSync(shaFile, 'utf8').trim();
  const actual = backup.sha256File(file);
  if (expect !== actual) return { ok: false, error: '校验和不符，备份可能损坏' };
  // 粗检：mysqldump 产物应包含建表语句
  const head = fs.readFileSync(file, { encoding: 'utf8', flag: 'r' }).slice(0, 4096);
  if (!/CREATE TABLE|MySQL dump/i.test(head)) return { ok: false, error: '文件内容不像 mysqldump 产物' };
  return { ok: true, size };
}

function runRestore(opts = {}) {
  const cfg = opts.config || backup.envConfig();
  const file = opts.file;
  const check = verifyBackup(file);
  if (!check.ok) return { ok: false, error: check.error };

  const args = backup.buildRestoreArgs(cfg);
  if (opts.dryRun) {
    console.log(`[dry-run] mysql ${args.join(' ')} < ${file}`);
    return { ok: true, dryRun: true, args, file };
  }
  if (!opts.yes) {
    return { ok: false, error: '缺少 --yes，已拒绝写库（先确认目标库与备份文件）' };
  }

  // 回滚前快照：失败可再回到恢复前状态
  let snapshot = null;
  if (!opts.skipSnapshot) {
    snapshot = backup.runBackup({ config: cfg, keep: opts.keep || 7, outDir: opts.outDir });
    if (!snapshot.ok) return { ok: false, error: '回滚前快照失败，已中止恢复：' + snapshot.error };
  }

  const r = spawnSync('mysql', args, {
    env: { ...process.env, MYSQL_PWD: cfg.password },
    stdio: [fs.openSync(file, 'r'), 'ignore', 'pipe'],
  });
  if (r.error || r.status !== 0) {
    return { ok: false, error: (r.error && r.error.message) || String(r.stderr || '').trim() || 'mysql 恢复失败', snapshot };
  }
  return { ok: true, file, snapshot };
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.file) {
    console.error('用法：node server/scripts/db-restore.js --file <备份.sql> [--yes] [--dry-run]');
    process.exit(1);
  }
  const r = runRestore(opts);
  if (!r.ok) {
    console.error('恢复失败：' + r.error);
    process.exit(1);
  }
  console.log(r.dryRun ? '校验通过（dry-run，未写库）' : `恢复完成：${r.file}`);
  if (r.snapshot && r.snapshot.file) console.log(`回滚前快照：${r.snapshot.file}`);
}

module.exports = { parseArgs, verifyBackup, runRestore };
