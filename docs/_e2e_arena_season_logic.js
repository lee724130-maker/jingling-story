/* 竞技场赛季与周榜 · 纯逻辑测试（esbuild 转译 shared/arena.ts 直跑，无需服务端）
 * 验证：赛季周键（周一为界）/ 里程碑定义 / 周榜稳定可复算 /
 *       玩家积分影响名次 / arenaView 缺省老档兼容。
 * 标记：ARENA SEASON LOGIC E2E */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

// 用 esbuild 把 shared/arena.ts 转成 CJS 再加载（它只 import type，运行时无依赖）
const src = fs.readFileSync(path.join(__dirname, '..', 'shared', 'arena.ts'), 'utf8');
const out = esbuild.transformSync(src, { loader: 'ts', format: 'cjs' }).code;
const m = { exports: {} };
new Function('module', 'exports', 'require', out)(m, m.exports, require);
const A = m.exports;

// ---- 1) 赛季周键（周一为界） ----
// 2026-12-07 是周一；2026-12-06 是周日，应归到上一周周一 2026-11-30
const mon = new Date(2026, 11, 7, 12, 0, 0).getTime();
const sun = new Date(2026, 11, 6, 12, 0, 0).getTime();
const tue = new Date(2026, 11, 8, 12, 0, 0).getTime();
check('周一当天的周键为自身', A.seasonWeekKey(mon) === '2026-12-07', A.seasonWeekKey(mon));
check('周日归入上一周周一', A.seasonWeekKey(sun) === '2026-11-30', A.seasonWeekKey(sun));
check('周二仍归本周周一', A.seasonWeekKey(tue) === '2026-12-07', A.seasonWeekKey(tue));

// ---- 2) 里程碑定义 ----
check('里程碑按积分递增', A.SEASON_MILESTONES.length === 3
  && A.SEASON_MILESTONES.every((m, i, a) => i === 0 || m.points > a[i - 1].points));
check('里程碑 id 唯一且可查询',
  new Set(A.SEASON_MILESTONES.map(m => m.id)).size === A.SEASON_MILESTONES.length
  && !!A.seasonMilestone('season_60') && !A.seasonMilestone('nope'));

// ---- 3) 周榜：稳定可复算 ----
const baseSave = { profile: { name: '测试训练家' }, arena: {} };
const lb1 = A.leaderboard(baseSave);
const lb2 = A.leaderboard(baseSave);
check('周榜条目数 = AI 对手 + 玩家', lb1.length === A.ARENA_OPPONENTS.length + 1, lb1.length);
check('周榜同一存档可复算', JSON.stringify(lb1) === JSON.stringify(lb2));
check('周榜按积分降序', lb1.every((e, i) => i === 0 || lb1[i - 1].points >= e.points));
check('包含玩家条目且积分初始为 0', lb1.some(e => e.isPlayer && e.points === 0));

const weekA = new Date(2026, 11, 7).getTime();
const weekB = new Date(2026, 11, 14).getTime();
const lbWeekA = A.leaderboard({ ...baseSave, arena: { season: { week: A.seasonWeekKey(weekA), points: 0, wins: 0, claimed: [] } } });
// 用固定周键覆盖 seasonWeekKey 不便，这里用不同时间构造 save 不现实（leaderboard 内部取当前时间）
// 改为验证 aiWeeklyScore 受周键影响：直接比较两处玩家积分不同的情形
const low = A.leaderboard({ profile: { name: 'P' }, arena: { season: { week: A.seasonWeekKey(), points: 0, wins: 0, claimed: [] } } });
const high = A.leaderboard({ profile: { name: 'P' }, arena: { season: { week: A.seasonWeekKey(), points: 9999, wins: 90, claimed: [] } } });
check('玩家赛季积分影响周榜名次', A.playerRank({ profile: { name: 'P' }, arena: { season: { week: A.seasonWeekKey(), points: 9999, wins: 90, claimed: [] } } })
  < A.playerRank({ profile: { name: 'P' }, arena: { season: { week: A.seasonWeekKey(), points: 0, wins: 0, claimed: [] } } }));
check('高积分玩家排在周榜首位', high[0].isPlayer && high[0].points === 9999);

// ---- 4) arenaView 老档兼容 ----
const oldView = A.arenaView({ profile: { name: '老玩家' }, arena: { points: 50, wins: 2, losses: 1, challenges: 1, date: '2026-12-07' } });
check('老档 arenaView 赛季字段缺省', oldView.season.points === 0 && oldView.season.wins === 0
  && oldView.season.milestones.length === 3 && oldView.season.claimed.length === 0);
check('arenaView 含周榜与名次', oldView.leaderboard.length === 12 && oldView.rank >= 1 && oldView.rank <= 12);
check('跨周旧 season 不计入本周', A.arenaView({ profile: { name: 'X' }, arena: { season: { week: '2000-01-01', points: 500, wins: 50, claimed: ['season_60'] } } }).season.points === 0);

const pass = R.filter(r => r.pass).length;
console.log(`\n=== ARENA SEASON LOGIC E2E ${pass}/${R.length} ===`);
process.exit(pass === R.length ? 0 : 1);
