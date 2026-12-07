/* 命中率系统 E2E（纯逻辑，esbuild 转译 shared/rules 后直接断言，无需服务端）
 * 验证：技能 acc 配置完整性 / hitChance 基础值与上限 / 速度差修正 / 连续未命中保底 /
 *       rollHit 概率分布与确定性 / 必中技能不受影响 / 伤害公式未受影响
 * 运行：node docs/_e2e_accuracy_logic.js
 */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

function loadShared() {
  const result = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'shared', 'rules.ts')],
    bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
  });
  const code = result.outputFiles[0].text;
  const m = new Module('shared_rules_accuracy', module);
  m.filename = path.join(__dirname, '_shared_rules_accuracy.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(code, m.filename);
  return m.exports;
}

const rules = loadShared();
const gd = require('esbuild').buildSync({
  entryPoints: [path.join(__dirname, '..', 'shared', 'gamedata.ts')],
  bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
});
const gm = new Module('shared_gamedata_accuracy', module);
gm.filename = path.join(__dirname, '_shared_gamedata_accuracy.cjs');
gm.paths = Module._nodeModulePaths(path.dirname(gm.filename));
gm._compile(gd.outputFiles[0].text, gm.filename);
const { SKILLS } = gm.exports;

// 只带命中判定需要的字段（species/level/iv/nature）
const mon = (species, level, spdIv = 0, nature = '') => ({ species, level, iv: [0, 0, 0, spdIv], nature });

const ids = Object.keys(SKILLS);
check('技能总数 21', ids.length === 21, { n: ids.length });
check('全部技能 acc 在 55~100 之间', ids.every(id => SKILLS[id].acc >= 55 && SKILLS[id].acc <= 100),
  { bad: ids.filter(id => !(SKILLS[id].acc >= 55 && SKILLS[id].acc <= 100)) });
check('高威力技能命中率更低（>=85 威力均 < 100 acc）',
  ids.filter(id => SKILLS[id].kind === 'dmg' && SKILLS[id].power >= 85).every(id => SKILLS[id].acc < 100));

// hitChance：基础值
const a = mon(1, 50, 0);   // 焰苗兽
const b = mon(4, 50, 0);   // 潮泡兽（同速 IV，速度差来自物种基础值）
check('必中技能命中率为 100', rules.hitChance(a, b, 'tackle') === 100);
check('普通技能命中率等于配置 acc（同速差修正后仍 >= 55）',
  (() => { const c = rules.hitChance(mon(1, 50), mon(1, 50), 'inferno'); return c === 80; })(),
  { inferno: rules.hitChance(mon(1, 50), mon(1, 50), 'inferno') });
check('命中率下限 55', rules.hitChance(mon(1, 1), mon(1, 100), 'inferno') >= 55);
check('命中率上限 100', rules.hitChance(mon(1, 100), mon(1, 1), 'inferno') <= 100);

// 速度差修正：同物种同等级只改速度 IV
const fast = mon(1, 50, 60), slow = mon(1, 50, 0);
check('攻方更快时命中率更高', rules.hitChance(fast, slow, 'inferno') > rules.hitChance(slow, fast, 'inferno'),
  { fast: rules.hitChance(fast, slow, 'inferno'), slow: rules.hitChance(slow, fast, 'inferno') });

// 保底：连续两次未命中后必中
check('连续 2 次未命中后必中', rules.hitChance(a, b, 'inferno', 2) === 100);
check('连续 1 次未命中尚未保底', rules.hitChance(a, b, 'inferno', 1) < 100);

// rollHit：概率分布（等速、blaze acc 85 → 约 85%）
let hits = 0;
const N = 6000;
for (let i = 0; i < N; i++) if (rules.rollHit(mon(1, 50), mon(1, 50), 'blaze', Math.random).hit) hits++;
const rate = hits / N;
check('acc 85 实测命中率 0.81~0.89', rate > 0.81 && rate < 0.89, { rate: +rate.toFixed(3) });

// rollHit：确定性（同种子同结果）
const s1 = rules.seededRandom(12345), s2 = rules.seededRandom(12345);
const r1 = rules.rollHit(mon(1, 50), mon(1, 50), 'blaze', s1);
const r2 = rules.rollHit(mon(1, 50), mon(1, 50), 'blaze', s2);
check('同种子命中判定一致', r1.hit === r2.hit && r1.chance === r2.chance, { r1, r2 });

// 保底链路：rng 恒失败时，前两次未命中、第三次必中
const alwaysMiss = () => 0.999999;
const m1 = rules.rollHit(mon(1, 50), mon(1, 50), 'inferno', alwaysMiss, 0);
const m2 = rules.rollHit(mon(1, 50), mon(1, 50), 'inferno', alwaysMiss, 1);
const m3 = rules.rollHit(mon(1, 50), mon(1, 50), 'inferno', alwaysMiss, 2);
check('rng 恒失败时前两次 MISS', !m1.hit && !m2.hit, { m1, m2 });
check('第三次被保底命中', m3.hit && m3.chance === 100, { m3 });

// 必中技能在 rng 极值时仍命中
const mustHit = rules.rollHit(mon(1, 50), mon(1, 50), 'tackle', alwaysMiss, 0);
check('acc 100 技能在 rng 极值下仍命中', mustHit.hit);

// 伤害公式未受影响
const atk = { species: 1, level: 50, iv: [0, 0, 0, 0], nature: '', hp: 100, maxHp: 100, status: null };
const def = { species: 4, level: 50, iv: [0, 0, 0, 0], nature: '', hp: 100, maxHp: 100, status: null };
const dmg = rules.calcDamage(atk, def, 'ember', () => 0.5);
check('calcDamage 仍返回 >=1 伤害与倍率', dmg.dmg >= 1 && typeof dmg.mult === 'number', dmg);

const pass = R.filter(r => r.pass).length;
console.log(`\n=== ACCURACY LOGIC E2E ${pass}/${R.length} ===`);
process.exit(pass === R.length ? 0 : 1);
