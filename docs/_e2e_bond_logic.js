/* 精灵亲密度互动纯逻辑 E2E（esbuild 转译 shared，无需服务）
 * 验证：三种互动配置/白名单/每日次数/道具校验/羁绊增量与上限/反馈文案/商店零食。
 * 运行：node docs/_e2e_bond_logic.js
 */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }
function loadBundle(entry) {
  const result = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'shared', entry)], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent' });
  const m = new Module(entry + '_bundle', module);
  m.filename = path.join(__dirname, '_' + entry + '_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(result.outputFiles[0].text, m.filename);
  return m.exports;
}

function main() {
  console.log('==== BOND LOGIC E2E ====');
  const gd = loadBundle('gamedata.ts');
  const rules = loadBundle('rules.ts');
  const { BOND_ACTIONS, BOND_ACTION_IDS, bondCounterKey, SHOP } = { BOND_ACTIONS: gd.BOND_ACTIONS, BOND_ACTION_IDS: gd.BOND_ACTION_IDS, bondCounterKey: gd.bondCounterKey, SHOP: null };

  // 配置完整性
  check('三种互动配置齐全', BOND_ACTION_IDS.join(',') === 'feed,pet,play', BOND_ACTION_IDS);
  check('喂食消耗零食 +12 / 每日2次', BOND_ACTIONS.feed.gain === 12 && BOND_ACTIONS.feed.dailyLimit === 2 && BOND_ACTIONS.feed.item === 'bond_snack');
  check('抚摸免费 +5 / 每日3次', BOND_ACTIONS.pet.gain === 5 && BOND_ACTIONS.pet.dailyLimit === 3 && !BOND_ACTIONS.pet.item);
  check('玩耍免费 +8 / 每日2次', BOND_ACTIONS.play.gain === 8 && BOND_ACTIONS.play.dailyLimit === 2 && !BOND_ACTIONS.play.item);
  check('每种互动都有反馈台词', BOND_ACTION_IDS.every(a => BOND_ACTIONS[a].lines.length >= 3));
  check('互动白名单校验', rules.isBondAction('feed') && rules.isBondAction('pet') && rules.isBondAction('play')
    && !rules.isBondAction('steal') && !rules.isBondAction('') && !rules.isBondAction(123));
  check('每日计数键格式 bond_<action>', bondCounterKey('feed') === 'bond_feed' && bondCounterKey('play') === 'bond_play');

  // 每日次数
  const counters = { bond_feed: 1, bond_pet: 3, bond_play: 0 };
  check('已用次数读取', rules.bondDailyUsed(counters, 'feed') === 1 && rules.bondDailyUsed(counters, 'pet') === 3);
  check('剩余次数计算', rules.bondDailyLeft(counters, 'feed') === 1 && rules.bondDailyLeft(counters, 'pet') === 0 && rules.bondDailyLeft(counters, 'play') === 2);
  check('老档/非法计数安全归零', rules.bondDailyUsed(undefined, 'feed') === 0 && rules.bondDailyUsed({ bond_feed: -5 }, 'feed') === 0
    && rules.bondDailyUsed({ bond_feed: 'abc' }, 'feed') === 0);
  check('剩余次数不为负', rules.bondDailyLeft({ bond_feed: 99 }, 'feed') === 0);

  // 阻挡原因
  check('羁绊已满阻挡', rules.bondBlockReason(counters, {}, 'feed', 100) === '羁绊已满');
  check('次数用完阻挡', rules.bondBlockReason(counters, {}, 'pet', 20) === '今日互动次数已用完');
  check('缺零食阻挡', rules.bondBlockReason(counters, {}, 'feed', 20) === '道具不足');
  check('有零食可喂食', rules.bondBlockReason(counters, { bond_snack: 1 }, 'feed', 20) === null);
  check('抚摸玩耍无需道具', rules.bondBlockReason(counters, {}, 'play', 20) === null);

  // 羁绊增量与上限
  const m = { species: 1, bond: 0 };
  const g1 = rules.gainBond(m, BOND_ACTIONS.feed.gain);
  check('喂食增量正确', g1 === 12 && m.bond === 12);
  const g2 = rules.gainBond(m, BOND_ACTIONS.play.gain);
  check('玩耍累加', g2 === 8 && m.bond === 20);
  m.bond = 95;
  const g3 = rules.gainBond(m, BOND_ACTIONS.feed.gain);
  check('接近上限时只增到100', g3 === 5 && m.bond === 100);
  const g4 = rules.gainBond(m, BOND_ACTIONS.pet.gain);
  check('满级不再增长', g4 === 0 && m.bond === 100);
  check('负数增量被裁剪', (() => { const x = { bond: 50 }; return rules.gainBond(x, -10) === 0 && x.bond === 50; })());

  // 反馈文案
  check('互动台词按 action 返回且非空', BOND_ACTION_IDS.every(a => rules.bondLine(a, 1, 0).length > 0));
  check('台词索引取模不越界', rules.bondLine('feed', 1, 999).length > 0 && rules.bondLine('feed', 1, 0) === rules.bondLine('feed', 1, 3));

  // 战斗加成随羁绊生效
  check('羁绊加成函数随数值增长', (() => {
    const lo = rules.bondAttackMult({ bond: 0 }), hi = rules.bondAttackMult({ bond: 100 });
    const gl = rules.bondGuardMult({ bond: 0 }), gh = rules.bondGuardMult({ bond: 100 });
    return lo === 1 && Math.abs(hi - 1.1) < 1e-9 && gl === 1 && Math.abs(gh - 0.92) < 1e-9;
  })());

  // 商店零食
  const maps = loadBundle('maps.ts');
  check('商店有精灵零食且价格合理', !!maps.SHOP_ITEMS.bond_snack && maps.SHOP_ITEMS.bond_snack.price > 0 && maps.SHOP_ITEMS.bond_snack.price < 200);
  check('零食在 ITEMS 白名单且有描述', !!gd.ITEMS.bond_snack && gd.ITEMS.bond_snack.name.length > 0);

  console.log('\n=== BOND LOGIC ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
}
main();
