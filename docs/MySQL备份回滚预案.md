# MySQL 备份与回滚预案

> 适用对象：`jingling_story` 库（`STORAGE_MODE=mysql`）。当前联调默认 `local`，切 MySQL 前必须先按本文完成一次演练。
> 脚本：`server/scripts/db-backup.js`（备份）、`server/scripts/db-restore.js`（恢复/回滚）。
> 自动化验收：`node docs/_e2e_db_backup.js`（23 项，无需 MySQL 运行）。

## 1. 目标与边界

| 项目 | 目标 | 说明 |
|---|---|---|
| RPO（可容忍丢失） | ≤ 24 小时 | 每日全量 1 次；重要版本发布前手动追加一次 |
| RTO（恢复耗时） | ≤ 15 分钟 | 单库数据量小（< 50 MB），恢复以分钟计 |
| 保留份数 | 最近 7 份 | `--keep 14` 可延长；旧份自动清理（含 `.sha256`） |
| 覆盖范围 | 表结构 + 数据 + 存储过程/事件 | `mysqldump --routines --events --single-transaction` |
| 不覆盖 | MySQL 账号/权限、服务器配置 | 属于运维配置，另行备份 `my.cnf` 与账号清单 |

## 2. 备份

```bash
# 立即备份（默认输出 server/backups/，保留 7 份）
node server/scripts/db-backup.js

# 指定目录 / 保留份数
node server/scripts/db-backup.js --out D:/backup/jingling --keep 14

# 只打印将执行的命令，不落盘（演练/排查用）
node server/scripts/db-backup.js --dry-run
```

产物：

```
server/backups/jingling_story_20261207_030000.sql
server/backups/jingling_story_20261207_030000.sql.sha256
```

约定：

- 密码从环境变量 `MYSQL_PWD` 传给 `mysqldump`，**不出现在命令行参数**，避免进程列表与日志泄露。
- 备份完成立即计算 `sha256`，写入同名 `.sha256`；恢复前必须校验。
- 失败（`mysqldump` 不存在 / 连不上库 / 磁盘满）返回非 0 并删除半截文件，便于定时任务告警。
- `server/backups/` 已在 `.gitignore`，备份文件不入库。

定时任务示例：

```powershell
# Windows 任务计划：每天 03:00
schtasks /create /tn "jingling-mysql-backup" /sc daily /st 03:00 ^
  /tr "node D:\jingling-story\server\scripts\db-backup.js --keep 14"
```

```cron
# Linux crontab
0 3 * * * cd /srv/jingling-story && /usr/bin/node server/scripts/db-backup.js --keep 14 >> /var/log/jingling-backup.log 2>&1
```

## 3. 回滚 / 恢复

```bash
# 1) 先演练校验（不写库）：文件存在、非空、sha256 一致、内容像 mysqldump 产物
node server/scripts/db-restore.js --file server/backups/jingling_story_20261207_030000.sql --dry-run

# 2) 真正恢复（必须显式 --yes）
node server/scripts/db-restore.js --file server/backups/jingling_story_20261207_030000.sql --yes
```

脚本行为：

1. 校验文件与 `.sha256`，任一不满足直接拒绝；
2. 未带 `--yes` 只做检查并退出 1，防止误触；
3. 恢复前**自动做一次回滚前快照**（同目录新备份），恢复失败还能回到现状；
4. SQL 通过 stdin 灌入 `mysql` 客户端，密码同样走 `MYSQL_PWD`；
5. 恢复完成后重启后端（连接池重建）：`npm run build && node server/dist/server/src/main.js`。

恢复后自检清单：

- [ ] `SELECT COUNT(*) FROM saves;` 行数与备份前预期一致
- [ ] 任一账号 `GET /api/player/save` 返回 200 且 version 正常
- [ ] 登录 → 进游戏 → 探索一次 → 战斗结算一次，均无 500
- [ ] `node docs/_e2e_settle.js`、`node docs/_e2e_explore.js` 全绿（需 3001 以 mysql 模式启动）

## 4. 回滚决策表

| 场景 | 处置 | 是否回滚 |
|---|---|---|
| 发布后接口 5xx，日志定位为代码问题 | 回退代码提交 + 重启 | 否（数据未损坏） |
| 迁移/脚本误删表或写错数据 | 停服 → 回滚备份 → 重启 | 是 |
| 存档版本号错乱导致大面积 409/冲突 | 先停写 → 回滚到最近备份 → 复算 version | 是 |
| 单账号存档被写坏 | 从备份导出该账号行，单行恢复 | 局部恢复 |
| 备份校验失败 | 换上一份备份（`--keep` 保留多份） | 视情况 |

判断原则：**能定位到具体行且影响面小 → 单行修复；影响面大或原因不明 → 整库回滚**。整库回滚会丢失备份点之后的所有写入，必须提前公告。

## 5. 演练步骤（切 MySQL 前必做一次）

1. 准备：确认 `server/.env` 的 `MYSQL_*` 指向演练库（建议 `jingling_story_drill`）。
2. 备份：`node server/scripts/db-backup.js --out D:/drill`，记录文件名与 sha256。
3. 破坏：手动改一条存档（如把 `coins` 改为 1），确认接口读到异常值。
4. 校验：`--dry-run` 通过。
5. 恢复：`--yes` 执行，确认自动生成回滚前快照。
6. 验证：金币恢复原值；跑 `_e2e_settle` / `_e2e_explore`。
7. 记录：把耗时、文件大小、异常写进本文末尾「演练记录」。

## 6. 故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| `mysqldump: command not found` | MySQL 客户端未装或不在 PATH | 安装 MySQL Client，或把 `bin` 加入 PATH |
| `Access denied` | `MYSQL_USER/PASSWORD` 不对 | 核对 `server/.env`；注意 `MYSQL_PWD` 会覆盖交互输入 |
| 备份文件 0 字节 | 磁盘满 / 权限不足 | 检查输出目录权限与剩余空间 |
| 恢复报 `ERROR 1044` | 账号无建库/写表权限 | 用具备 DDL 权限的账号，或先手工建库 |
| 恢复后 version 冲突 | 客户端缓存旧 version | 重新登录拉取权威存档 |

## 7. 验收记录

- `node docs/_e2e_db_backup.js` → **23/23 PASS**（参数/命名/保留策略/校验和/拒绝无 `--yes`/dry-run/CLI 退出码/密码不外泄）。
- **真实 dump/restore 演练已完成（2026-12-07）**，见下方记录；演练在独立库 `jingling_story_drill` 上进行，生产库 `jingling_story` 全程未改动。

### 演练记录

| 日期 | 库 | 备份文件 | 大小 | 备份耗时 | 恢复耗时 | 结果 |
|---|---|---|---|---|---|---|
| 2026-12-07 | jingling_story_drill | `jingling_story_drill_20261207_171232.sql` | 3.5 MB | 0.28s | 0.80s | 通过 |

**演练过程与结论（按第 5 节 7 步）**：

1. **准备**：`DROP/CREATE DATABASE jingling_story_drill`，从生产库 `mysqldump | mysql` 灌入同结构数据（users 2875 / saves 2634 行，与生产一致）。备份脚本用环境变量 `MYSQL_DATABASE=jingling_story_drill` 覆盖 `.env`，不碰生产库。
2. **备份**：`db-backup.js --out /tmp/jl-drill-bak` 生成 `.sql` + `.sha256`，3.5 MB / 0.28s，内容头为 `MySQL dump 10.13 Distrib 8.4.9`。
3. **破坏**：把 `saves.uid=1` 的 `coins` 从 100 改为 1，接口读到异常值确认破坏生效。
4. **校验**：`--dry-run` 三态全过——① 篡改 `.sha256` 后拒绝（exit 1，「校验和不符」）；② 无 `--yes` 拒绝写库（exit 1）；③ 正确 `.sha256` + `--dry-run` 通过（exit 0）。
5. **恢复**：`db-restore.js --file ... --yes`，0.80s 完成；自动生成回滚前快照 `server/backups/jingling_story_drill_20261207_171258.sql`（含 `.sha256`）。
6. **验证**：`coins` 从 1 恢复为 100；演练库行数仍 2875/2634；指向演练库的后端跑 `_e2e_settle`（pass=true、versionUp、coinsUp）与 `_e2e_explore`（19/19）全绿；生产库 `saves.uid=1` coins 仍为 100，确认未受影响。
7. **结论**：备份→校验→恢复链路完整可用，RPO ≤ 24h / RTO ≤ 15min 目标达成（实测恢复 0.8s，远小于 15min）。恢复后务必重启后端重建连接池；演练结束已切回生产库 `jingling_story`。

> 注意：演练依赖 MySQL 客户端在 PATH。本机客户端位于 `C:\Program Files\MySQL\MySQL Server 8.4\bin`，演练前需 `export PATH="$PATH:/c/Program Files/MySQL/MySQL Server 8.4/bin"`（Windows 则把该目录加入系统 PATH），否则 `mysqldump: command not found`（见第 6 节）。
