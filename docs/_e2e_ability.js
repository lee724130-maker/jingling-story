/* 特性 / 天气战斗规则 E2E（纯逻辑，esbuild 转译 shared 源码后直接跑断言）
 * 验证：8 特性/6 天气定义完整 / 30 物种特性映射 / 属性增伤 / 天气增减伤 /
 *       磐石减伤 / 澄明免疫异常 / 种子选天气确定性 / calcDamage 倍率与 typeMultiplier 同源 /
 *       普通战斗倍率向后兼容（无特性加成物种不受影响）。
 * 运行：node docs/_e2e_ability.js （无需服务端）
 */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

// 把 shared/gamedata.ts + shared/rules.ts 打成一个 CJS 包并在内存里 require
function loadShared() {
  const result = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'shared', 'rules.ts')],
    bundle: true, platform: 'node', format: 'cjs', write: false,
    logLevel: 'silent'
  });
  const code = result.outputFiles[0].text;
  const m = new Module('shared_rules_bundle', module);
  m.filename = path.join(__dirname, '_shared_rules_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(code, m.filename);
  return m.exports;
}

function main() {
  const rules = loadShared();
  // gamedata 通过 rules 的 bundle 间接拿到：单独再打一个入口
  const gdBundle = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'shared', 'gamedata.ts')],
    bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
  });
  const gm = new Module('shared_gamedata_bundle', module);
  gm.filename = path.join(__dirname, '_shared_gamedata_bundle.cjs');
  gm.paths = Module._nodeModulePaths(path.dirname(gm.filename));
  gm._compile(gdBundle.outputFiles[0].text, gm.filename);
  const gd = gm.exports;

  console.log('==== ABILITY WEATHER E2E ====');

  // 1) 定义完整性
  const abilityIds = Object.keys(gd.ABILITIES);
  check('特性定义 8 种', abilityIds.length === 8, { abilityIds });
  check('天气定义 6 种', Object.keys(gd.WEATHERS).length === 6, { weatherIds: Object.keys(gd.WEATHERS) });
  check('SPECIES_ABILITIES 覆盖 1-30 连续', Array.from({ length: 30 }, (_, i) => i + 1).every(id => !!gd.SPECIES_ABILITIES[id]));
  check('所有物种特性值合法', Object.values(gd.SPECIES_ABILITIES).every(a => abilityIds.includes(a)));
  check('speciesAbility 缺省回退 resonance', gd.speciesAbility(999) === 'resonance');

  // 2) 特性增伤：焰苗兽(火/blaze) 用火星 对 木芽兽(木) — 属性 2 × 同属性 1.3 × 特性 1.25
  const fireVsWood = rules.typeMultiplier('fire', 1, 5, 'clear');
  check('烈焰之心对焰系技能增伤 1.25', Math.abs(fireVsWood - (2 * 1.3 * 1.25)) < 1e-9, { fireVsWood });
  // 无对应特性物种（月神/resonance 全增伤 1.1）用火系技能：2 × 1.1（无同属性）
  const noBoost = rules.typeMultiplier('fire', 24, 5, 'clear');
  check('无属性特性物种仅吃共鸣全增伤', Math.abs(noBoost - (2 * 1.1)) < 1e-9, { noBoost });

  // 3) 天气增减伤：烈日焰系 ×1.3 / 潮系 ×0.7
  const sunFire = rules.weatherBoost('sun', 'fire');
  const sunWater = rules.weatherBoost('sun', 'water');
  check('烈日焰系天气 ×1.3', Math.abs(sunFire - 1.3) < 1e-9, { sunFire });
  check('烈日潮系天气 ×0.7', Math.abs(sunWater - 0.7) < 1e-9, { sunWater });
  check('晴朗天气无修正', rules.weatherBoost('clear', 'fire') === 1);
  const stormThunder = rules.weatherBoost('storm', 'thunder');
  check('雷暴雷系天气 ×1.3', Math.abs(stormThunder - 1.3) < 1e-9, { stormThunder });
  check('未知天气回退 1', rules.weatherBoost(undefined, 'fire') === 1);

  // 4) 磐石之躯减伤 0.85（岩卫 species 10）
  check('磐石之躯受到伤害 ×0.85', Math.abs(rules.guardMult(10) - 0.85) < 1e-9, { guard: rules.guardMult(10) });
  check('无减伤特性物种 guard=1', rules.guardMult(1) === 1);

  // 5) 澄明之心免疫异常（花神 21 / 星神 27）
  check('澄明之心物种 21 免疫异常', rules.isStatusImmune(21) === true);
  check('澄明之心物种 27 免疫异常', rules.isStatusImmune(27) === true);
  check('普通物种不免疫异常', rules.isStatusImmune(1) === false);
  const immuneMon = { species: 21 };
  check('applyStatus 对免疫物种返回 false', rules.applyStatus(immuneMon, 'poison') === false && immuneMon.status == null);

  // 6) 种子选天气确定性 + 分布覆盖
  check('weatherForSeed 同种子结果一致', rules.weatherForSeed(12345) === rules.weatherForSeed(12345));
  const seen = new Set();
  for (let s = 0; s < 400; s++) seen.add(rules.weatherForSeed(s));
  check('400 种子覆盖 6 种天气', seen.size === 6, { seen: [...seen].sort() });
  check('天气值均为合法 id', [...seen].every(w => gd.WEATHER_IDS.includes(w)));

  // 7) fullMultiplier = 属性 × 同属性 × 特性 × 天气 × 减伤，与 calcDamage 同源
  const full = rules.fullMultiplier('thunder', 7, 9, 'storm'); // 电绒兽(雷/thunder) 对 岩仔(岩)，雷暴
  const expectFull = (0.5 /*雷打岩*/) * 1.3 /*同属性*/ * 1.25 /*雷霆之怒*/ * 1.3 /*雷暴*/ * 0.85 /*磐石减伤*/;
  check('fullMultiplier 合成五因素', Math.abs(full - expectFull) < 1e-9, { full, expectFull });
  check('typeMultiplier 与 fullMultiplier 同源', Math.abs(rules.typeMultiplier('thunder', 7, 9, 'storm') - full) < 1e-9);

  // 8) calcDamage 用 fullMultiplier：固定 rng 下，伤害随倍率单调
  const atk = { species: 1, level: 30, iv: [0, 0, 0, 0] };
  const def = { species: 5, level: 30, iv: [0, 0, 0, 0] };
  const dClear = rules.calcDamage(atk, def, 'ember', () => 0.5, 'clear');
  const dSun = rules.calcDamage(atk, def, 'ember', () => 0.5, 'sun');
  check('calcDamage 返回 mult 与 fullMultiplier 一致', Math.abs(dClear.mult - rules.fullMultiplier('fire', 1, 5, 'clear')) < 1e-9);
  check('烈日下实际伤害更高', dSun.dmg > dClear.dmg, { clear: dClear.dmg, sun: dSun.dmg });

  console.log('\n=== ABILITY WEATHER E2E ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
}
main().catch(e => { console.error('E2E ERROR', e); process.exit(1); });
