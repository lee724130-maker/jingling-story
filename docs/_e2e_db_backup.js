/* E2E：MySQL 备份 / 回滚预案（纯逻辑，无需 MySQL 运行）
 * 验证：备份命令参数与密码不外泄 / 文件命名与校验和 / 保留策略清理 / 恢复前校验 /
 *       缺 --yes 拒绝写库 / dry-run 不落盘 / CLI 退出码
 * 运行：node docs/_e2e_db_backup.js
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

const backup = require('../server/scripts/db-backup');
const restore = require('../server/scripts/db-restore');

const cfg = { host: '127.0.0.1', port: '3306', user: 'root', password: 'p@ss word', database: 'jingling_story' };

// ---- 1) 备份参数 ----
const dumpArgs = backup.buildDumpArgs(cfg);
check('mysqldump 使用单事务一致性快照', dumpArgs.includes('--single-transaction'));
check('导出包含存储过程与事件', dumpArgs.includes('--routines') && dumpArgs.includes('--events'));
check('字符集 utf8mb4', dumpArgs.includes('--default-character-set=utf8mb4') || dumpArgs.includes('utf8mb4'));
check('参数包含库名与连接信息', dumpArgs.includes('jingling_story') && dumpArgs.includes('127.0.0.1') && dumpArgs.includes('3306'));
check('命令行参数不含密码', !dumpArgs.some(a => /p@ss/.test(a)) && !dumpArgs.some(a => /^--password/.test(a)), dumpArgs);

// ---- 2) 文件命名 ----
const name = backup.backupFileName('jingling_story', new Date(2026, 11, 7, 3, 5, 9));
check('备份文件名含库名与时间戳', name === 'jingling_story_20261207_030509.sql', name);

// ---- 3) 保留策略 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jl-dbbak-'));
for (let i = 1; i <= 10; i++) {
  const f = path.join(tmp, `jingling_story_202612${String(i).padStart(2, '0')}_030000.sql`);
  fs.writeFileSync(f, 'MySQL dump');
  fs.writeFileSync(f + '.sha256', 'deadbeef');
}
const pruned = backup.pruneBackups(tmp, 7);
const left = fs.readdirSync(tmp).filter(f => f.endsWith('.sql')).sort();
check('保留最近 7 份、删除 3 份', pruned.length === 3 && left.length === 7, { pruned, left: left.length });
check('被删除的 .sha256 一并清理', fs.readdirSync(tmp).filter(f => f.endsWith('.sha256')).length === 7);
check('删除的是最旧的 3 份', !left.includes('jingling_story_20261201_030000.sql') && left.includes('jingling_story_20261210_030000.sql'));

// ---- 4) 校验和与恢复校验 ----
const dumpFile = path.join(tmp, 'valid.sql');
fs.writeFileSync(dumpFile, '-- MySQL dump 10.13\nCREATE TABLE t (id int);\n');
const h1 = backup.sha256File(dumpFile);
check('sha256 长度 64 且稳定', h1.length === 64 && backup.sha256File(dumpFile) === h1, h1.slice(0, 12));

const noSha = restore.verifyBackup(dumpFile);
check('缺少 .sha256 时拒绝恢复', !noSha.ok && /sha256/.test(noSha.error), noSha);

fs.writeFileSync(dumpFile + '.sha256', h1 + '\n');
const good = restore.verifyBackup(dumpFile);
check('校验通过可恢复', good.ok === true, good);

fs.writeFileSync(dumpFile, '-- MySQL dump\nCREATE TABLE t (id int);\n-- tampered\n');
const tampered = restore.verifyBackup(dumpFile);
check('内容被改动后校验失败', !tampered.ok && /校验和不符/.test(tampered.error), tampered);

const empty = path.join(tmp, 'empty.sql');
fs.writeFileSync(empty, '');
fs.writeFileSync(empty + '.sha256', 'x');
check('空备份拒绝恢复', !restore.verifyBackup(empty).ok);

// ---- 5) 恢复必须显式 --yes ----
fs.writeFileSync(dumpFile, '-- MySQL dump\nCREATE TABLE t (id int);\n');
fs.writeFileSync(dumpFile + '.sha256', backup.sha256File(dumpFile) + '\n');
const refused = restore.runRestore({ file: dumpFile, config: cfg });
check('缺少 --yes 时拒绝写库', refused.ok === false && /--yes/.test(refused.error), refused);

// ---- 6) dry-run 不落盘 ----
const dryOut = path.join(tmp, 'dry');
const dry = backup.runBackup({ config: cfg, dryRun: true, outDir: dryOut, date: new Date(2026, 11, 7, 3, 0, 0) });
check('备份 dry-run 返回命令', dry.ok && dry.dryRun && dry.args.includes('jingling_story'), { file: dry.file });
check('dry-run 不创建文件', !fs.existsSync(dryOut) || fs.readdirSync(dryOut).length === 0);
const restoreDry = restore.runRestore({ file: dumpFile, config: cfg, dryRun: true });
check('恢复 dry-run 通过且不写库', restoreDry.ok && restoreDry.dryRun);

// ---- 7) CLI 行为 ----
const cli = spawnSync(process.execPath, [path.join(__dirname, '..', 'server', 'scripts', 'db-backup.js'), '--dry-run'], { encoding: 'utf8' });
check('备份 CLI --dry-run 退出码 0', cli.status === 0, { status: cli.status, err: (cli.stderr || '').slice(0, 120) });
check('备份 CLI 输出 mysqldump 命令', /mysqldump/.test(cli.stdout || ''), (cli.stdout || '').slice(0, 120));

const cliRestore = spawnSync(process.execPath, [path.join(__dirname, '..', 'server', 'scripts', 'db-restore.js'), '--file', dumpFile], { encoding: 'utf8' });
check('恢复 CLI 未带 --yes 时退出码非 0', cliRestore.status !== 0, { status: cliRestore.status });
check('恢复 CLI 提示需要 --yes', /--yes/.test(cliRestore.stderr || ''), (cliRestore.stderr || '').slice(0, 120));

// ---- 8) 源码安全约定 ----
const srcBackup = fs.readFileSync(path.join(__dirname, '..', 'server', 'scripts', 'db-backup.js'), 'utf8');
check('密码走 MYSQL_PWD 环境变量', /MYSQL_PWD/.test(srcBackup) && !/--password=/.test(srcBackup));

// 清理临时目录
fs.rmSync(tmp, { recursive: true, force: true });

const pass = R.filter(r => r.pass).length;
console.log(`\n=== DB BACKUP E2E ${pass}/${R.length} ===`);
process.exit(pass === R.length ? 0 : 1);
