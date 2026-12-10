/* 每周挑战纯逻辑 E2E（esbuild 转译 shared，无需服务）
 * 验证：5 个挑战配置 / 周键（UTC+8 周一）/ 跨周清零 / 进度裁剪 / 领取视图 /
 *       红点计数 / 周结束时间与倒计时 / 白名单。
 * 运行：node docs/_e2e_weekly_logic.js
 */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const R = [];
function check(name, cond, extra) {
  R.push({ name, pass: !!cond });
  console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : '');
}
function loadBundle(entry) {
  const result = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'shared', entry)], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent' });
  const m = new Module(entry + '_bundle', module);
  m.filename = path.join(__dirname, '_' + entry + '_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(result.outputFiles[0].text, m.filename);
  return m.exports;
}

/** 构造「游戏时区（UTC+8）某天某时」的时间戳，与测试机本地时区无关 */
function at(y, mo, d, hour = 12) {
  return Date.UTC(y, mo - 1, d, hour - 8, 0, 0, 0);
}

function baseSave(patch = {}) {
  return Object.assign({
    meta: { configVersion: 1, createdAt: 0, playSeconds: 0 },
    profile: { name: 't', gender: 'male', steps: 0, battles: 0, wins: 0 },
    resources: { coins: 0, gems: 0 }, team: [], storage: [], bag: {},
    progress: { map: 'qingya', flags: [] }, pokedex: { seen: [], caught: [] },
    lastHeal: { x: 0, y: 0 }
  }, patch);
}

function main() {
  console.log('==== WEEKLY LOGIC E2E ====');
  const wk = loadBundle('weekly.ts');
  const { WEEKLY_CHALLENGES, WEEKLY_COUNTERS, isWeeklyCounter, weeklyKey, weeklyEndAt, weeklyRemainMs,
    ensureWeekly, weeklyCount, weeklyView, allWeeklyViews, weeklyClaimableCount } = wk;

  // ---- 1. 配置 ----
  check('每周挑战 5 项', WEEKLY_CHALLENGES.length === 5, WEEKLY_CHALLENGES.map(c => c.id));
  check('挑战 id 唯一', new Set(WEEKLY_CHALLENGES.map(c => c.id)).size === 5);
  check('每项含标题/描述/目标/奖励',
    WEEKLY_CHALLENGES.every(c => c.title && c.desc && c.goal > 0 && c.reward && Object.keys(c.reward).length > 0));
  check('计数器均在白名单内',
    WEEKLY_CHALLENGES.every(c => isWeeklyCounter(c.counter)), WEEKLY_CHALLENGES.map(c => c.counter));
  check('白名单含 7 个计数器', WEEKLY_COUNTERS.length === 7, WEEKLY_COUNTERS);
  check('白名单拒绝非周计数器（如 bond_feed）',
    !isWeeklyCounter('bond_feed') && !isWeeklyCounter('foo') && !isWeeklyCounter(undefined));
  check('奖励总额合理（每周 1500~2500 灵石）', (() => {
    const total = WEEKLY_CHALLENGES.reduce((a, c) => a + (c.reward.coins || 0), 0);
    return total >= 1500 && total <= 2500;
  })(), WEEKLY_CHALLENGES.reduce((a, c) => a + (c.reward.coins || 0), 0));

  // ---- 2. 周键（UTC+8 周一）----
  check('周中取周一日期', weeklyKey(at(2026, 12, 10)) === '2026-12-07', weeklyKey(at(2026, 12, 10)));
  check('周一当天取自身', weeklyKey(at(2026, 12, 7)) === '2026-12-07', weeklyKey(at(2026, 12, 7)));
  check('周日归属上一个周一', weeklyKey(at(2026, 12, 13)) === '2026-12-07', weeklyKey(at(2026, 12, 13)));
  check('下周一进入新周', weeklyKey(at(2026, 12, 14)) === '2026-12-14', weeklyKey(at(2026, 12, 14)));
  // 跨零点：UTC 周日 16:30 = 北京周一 00:30
  check('UTC 周日 16:30 已算新周（UTC+8 周一）',
    weeklyKey(Date.UTC(2026, 11, 13, 16, 30)) === '2026-12-14', weeklyKey(Date.UTC(2026, 11, 13, 16, 30)));
  check('同一周内任意时刻周键一致',
    weeklyKey(at(2026, 12, 8, 1)) === weeklyKey(at(2026, 12, 13, 23)));

  // ---- 3. 周结束与倒计时 ----
  const end = weeklyEndAt(at(2026, 12, 10));
  check('周结束为下周一 00:00（UTC+8）',
    new Date(end + 8 * 3600_000).toISOString().slice(0, 16) === '2026-12-14T00:00', new Date(end + 8 * 3600_000).toISOString());
  check('周剩余时间在 (0, 7 天] 内', (() => {
    const ms = weeklyRemainMs(at(2026, 12, 10));
    return ms > 0 && ms <= 7 * 86400_000;
  })(), weeklyRemainMs(at(2026, 12, 10)));
  check('周一的剩余时间接近 7 天', weeklyRemainMs(at(2026, 12, 7, 0)) === 7 * 86400_000);

  // ---- 4. ensureWeekly ----
  const s1 = baseSave();
  ensureWeekly(s1, at(2026, 12, 10));
  check('旧档补齐 weekly 结构',
    !!s1.weekly && s1.weekly.week === '2026-12-07' && Array.isArray(s1.weekly.claimed) && !!s1.weekly.counters, s1.weekly);

  s1.weekly.counters.win = 9;
  s1.weekly.claimed.push('weekly_win');
  ensureWeekly(s1, at(2026, 12, 11));
  check('同周不重置', s1.weekly.counters.win === 9 && s1.weekly.claimed.length === 1, s1.weekly);

  ensureWeekly(s1, at(2026, 12, 15));
  check('跨周清零 counters 与 claimed',
    s1.weekly.counters.win === undefined && s1.weekly.claimed.length === 0 && s1.weekly.week === '2026-12-14', s1.weekly);

  // ---- 5. 进度与视图 ----
  const s2 = baseSave();
  ensureWeekly(s2, at(2026, 12, 10));
  s2.weekly.counters.win = 12;
  s2.weekly.counters.boss = 1;
  const views = allWeeklyViews(s2, at(2026, 12, 10));
  check('视图数量与定义一致', views.length === WEEKLY_CHALLENGES.length);
  const winView = views.find(v => v.id === 'weekly_win');
  check('达标任务标记完成', winView.complete === true && winView.progress === 12, winView);
  check('未达标任务未完成', views.find(v => v.id === 'weekly_boss').complete === false);
  check('进度裁剪不超过目标', weeklyView(WEEKLY_CHALLENGES[0], (() => {
    const s = baseSave(); ensureWeekly(s, at(2026, 12, 10)); s.weekly.counters.win = 999; return s;
  })(), at(2026, 12, 10)).progress === 12);
  check('可领取数量正确（仅达标未领）', weeklyClaimableCount(s2, at(2026, 12, 10)) === 1, weeklyClaimableCount(s2, at(2026, 12, 10)));

  // 领取后不可再领
  s2.weekly.claimed.push('weekly_win');
  check('领取后 claimed 生效', weeklyView(WEEKLY_CHALLENGES[0], s2, at(2026, 12, 10)).claimed === true);
  check('领取后红点减少', weeklyClaimableCount(s2, at(2026, 12, 10)) === 0);

  // ---- 6. 跨周视图防残留 ----
  const s3 = baseSave();
  ensureWeekly(s3, at(2026, 12, 10));
  s3.weekly.counters.win = 12;
  s3.weekly.claimed.push('weekly_win');
  // 不调用 ensureWeekly，直接用新周时间读视图
  const stale = allWeeklyViews(s3, at(2026, 12, 20));
  check('旧周进度不会显示在新周', stale.every(v => v.progress === 0 && !v.claimed), stale.map(v => v.progress));
  check('旧周数据读取归零', weeklyCount(s3, 'win', at(2026, 12, 20)) === 0);

  // ---- 7. 异常数据安全 ----
  const s4 = baseSave({ weekly: { week: weeklyKey(at(2026, 12, 10)), counters: { win: -5, catch: NaN }, claimed: null } });
  ensureWeekly(s4, at(2026, 12, 10));
  check('负数/NaN 计数安全归零',
    weeklyCount(s4, 'win', at(2026, 12, 10)) === 0 && weeklyCount(s4, 'catch', at(2026, 12, 10)) === 0);
  check('非法 claimed 修复为数组', Array.isArray(s4.weekly.claimed));

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== WEEKLY LOGIC ${pass}/${R.length} PASS ===`);
  if (pass !== R.length) process.exit(1);
}

main();
