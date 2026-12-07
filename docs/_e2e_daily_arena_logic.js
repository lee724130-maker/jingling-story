/* 每日任务 + 竞技场纯逻辑 E2E（esbuild 转译 shared，无需服务）
 * 验证：每日任务定义/进度推导/可领取数 / dateKey 格式 / 竞技场对手白名单 /
 *       11 流派覆盖 / 积分规则递增 / 商店白名单 / 剩余次数推导 / 老档缺省安全。
 * 运行：node docs/_e2e_daily_arena_logic.js
 */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

function loadBundle(entry) {
  const result = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'shared', entry)],
    bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
  });
  const m = new Module(entry + '_bundle', module);
  m.filename = path.join(__dirname, '_' + entry + '_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(result.outputFiles[0].text, m.filename);
  return m.exports;
}

function main() {
  console.log('==== DAILY / ARENA LOGIC E2E ====');
  const dailies = loadBundle('dailies.ts');
  const arena = loadBundle('arena.ts');

  // 存档桩：只含 daily/arena 字段
  const today = dailies.dateKey();
  const emptySave = { daily: { date: today, counters: {}, claimed: [] }, arena: { points: 0, wins: 0, losses: 0, challenges: 0, date: today } };

  check('每日任务定义 5 条', dailies.DAILIES.length === 5, { n: dailies.DAILIES.length });
  check('每日任务 id 唯一', new Set(dailies.DAILIES.map(d => d.id)).size === 5);
  check('每日任务 counter 合法', dailies.DAILIES.every(d => ['explore', 'win', 'catch', 'arena', 'train'].includes(d.counter)));
  check('每日任务均有目标与奖励', dailies.DAILIES.every(d => d.goal > 0 && d.reward && Object.keys(d.reward).length > 0));
  check('dateKey 格式 YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/.test(today), { today });
  check('空档每日视图全部未完成', dailies.allDailyViews(emptySave).every(v => !v.complete));
  check('空档可领取数为 0', dailies.dailyClaimableCount(emptySave) === 0);

  const doneSave = { daily: { date: today, counters: { explore: 5, win: 2, catch: 1, arena: 3, train: 2 }, claimed: ['daily_explore'] }, arena: emptySave.arena };
  const views = dailies.allDailyViews(doneSave);
  check('满计数每日任务全部达标', views.every(v => v.complete), views.map(v => v.progress + '/' + v.goal));
  check('已领取任务被标记', views.find(v => v.id === 'daily_explore').claimed === true);
  check('可领取数排除已领取', dailies.dailyClaimableCount(doneSave) === 4, { n: dailies.dailyClaimableCount(doneSave) });
  check('进度按目标截断', views.every(v => v.progress <= v.goal));
  // 老档缺省安全
  check('老档无 daily 字段安全归零', dailies.allDailyViews({}).every(v => v.progress === 0 && !v.claimed));
  check('非法计数安全归零', dailies.dailyCount({ daily: { counters: { explore: -5 } } }, 'explore') === 0);

  // 竞技场
  check('竞技场 AI 对手 11 位', arena.ARENA_OPPONENTS.length === 11, { n: arena.ARENA_OPPONENTS.length });
  check('对手 id 唯一', new Set(arena.ARENA_OPPONENTS.map(o => o.id)).size === 11);
  check('对手物种在 1-33 范围', arena.ARENA_OPPONENTS.every(o => o.species >= 1 && o.species <= 33));
  check('对手等级合法 1-50', arena.ARENA_OPPONENTS.every(o => o.level >= 1 && o.level <= 50));
  check('三档难度齐全', new Set(arena.ARENA_OPPONENTS.map(o => o.tier)).size === 3);
  check('胜利积分 > 落败积分', arena.ARENA_OPPONENTS.every(o => o.winPoints > o.losePoints && o.losePoints > 0));
  check('难度越高积分越高', (() => {
    const w = o => o.winPoints;
    const nov = arena.ARENA_OPPONENTS.filter(o => o.tier === 'novice').map(w);
    const ade = arena.ARENA_OPPONENTS.filter(o => o.tier === 'adept').map(w);
    const mas = arena.ARENA_OPPONENTS.filter(o => o.tier === 'master').map(w);
    return Math.max(...nov) < Math.min(...ade) && Math.max(...ade) < Math.min(...mas);
  })());
  check('白名单查询命中', !!arena.arenaOpponent('leaf_scout') && !!arena.arenaOpponent('flame_emperor'));
  check('白名单查询拒绝非法 id', !arena.arenaOpponent('not_exist'));
  check('每日挑战上限 5', arena.ARENA_DAILY_LIMIT === 5);
  check('空档剩余 5 次', arena.arenaRemaining(emptySave) === 5);
  check('已用 3 次剩余 2 次', arena.arenaRemaining({ arena: { challenges: 3 } }) === 2);
  check('超额次数不为负', arena.arenaRemaining({ arena: { challenges: 99 } }) === 0);
  check('老档无 arena 字段安全', arena.arenaRemaining({}) === 5);

  check('商店 6 件商品（含星辉蛋）', arena.ARENA_SHOP.length === 6, { n: arena.ARENA_SHOP.length });
  check('商品 id 唯一', new Set(arena.ARENA_SHOP.map(i => i.id)).size === 6);
  check('商品均有价格与奖励', arena.ARENA_SHOP.every(i => i.cost > 0 && Object.keys(i.reward).length > 0));
  check('商店白名单命中', !!arena.arenaShopItem('shop_ball') && !arena.arenaShopItem('nope'));
  const av = arena.arenaView(emptySave);
  check('竞技场视图字段完整', av.points === 0 && av.remaining === 5 && av.limit === 5 && av.opponents.length === 11 && av.shop.length === 6);
  check('视图非法字段安全归零', (() => { const v = arena.arenaView({ arena: { points: -9, wins: -1, losses: -2 } }); return v.points === 0 && v.wins === 0 && v.losses === 0; })());

  const pass = R.filter(r => r.pass).length;
  console.log(`\nDAILY/ARENA LOGIC E2E: ${pass}/${R.length}`);
  process.exit(pass === R.length ? 0 : 1);
}
main().catch(e => { console.error('FATAL', e); process.exit(1); });
