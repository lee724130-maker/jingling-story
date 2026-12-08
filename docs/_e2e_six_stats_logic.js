/* 六维种族值 / 性格 / 物魔伤害系统 E2E（纯逻辑，esbuild 转译 shared，无需服务）
 * 验证：33 只精灵六维配置 / 特长分配 / 20 性格双向修正 / 固执样例 /
 *       有效属性与旧 IV 兼容 / 物理魔法伤害分别取对应攻防 / 性格影响伤害
 * 运行：node docs/_e2e_six_stats_logic.js
 */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const R = [];
function check(name, cond, extra) { R.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }
function load(file, id) {
  const out = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', file)], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent' });
  const m = new Module(id, module);
  m.filename = path.join(__dirname, id + '.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(out.outputFiles[0].text, m.filename);
  return m.exports;
}
const rules = load('shared/rules.ts', '_shared_rules_sixstats');
const gd = load('shared/gamedata.ts', '_shared_gamedata_sixstats');
const { MONSTERS, NATURES, NATURE_MODS, SKILLS, STAT_KEYS, STAT_LABELS, skillCategory } = gd;

const KEYS = ['hp','patk','spat','pdef','sdef','spd'];
const ids = Object.keys(MONSTERS).map(Number).sort((a, b) => a - b);

/* ---- 1) 33 只精灵的六维种族值 ---- */
check('全部 33 只精灵均有六维种族值',
  ids.length === 33 && ids.every(id => KEYS.every(k => Number.isFinite(MONSTERS[id].base[k]) && MONSTERS[id].base[k] > 0)),
  { count: ids.length });
check('六维数值均在合理区间 20~130',
  ids.every(id => KEYS.every(k => { const v = MONSTERS[id].base[k]; return v >= 20 && v <= 130; })));
check('特长分配：岩石系物防最高 / 雷系速度突出 / 水系魔攻不低',
  MONSTERS[10].base.pdef === Math.max(...KEYS.map(k => MONSTERS[10].base[k]))
  && MONSTERS[27].base.spd >= 100
  && MONSTERS[16].base.spat >= MONSTERS[16].base.patk,
  { rock10: MONSTERS[10].base, thunder27: MONSTERS[27].base, water16: MONSTERS[16].base });
check('进化链数值递进（初代火系 1→2、岩系 9→10）',
  MONSTERS[2].base.spat > MONSTERS[1].base.spat && MONSTERS[10].base.pdef > MONSTERS[9].base.pdef);
check('六维标签与 STAT_KEYS 顺序一致',
  STAT_KEYS.join(',') === KEYS.join(',') && STAT_KEYS.every(k => !!STAT_LABELS[k]));

/* ---- 2) 技能物魔分类 ---- */
const dmgIds = Object.keys(SKILLS).filter(id => SKILLS[id].kind === 'dmg');
const phys = dmgIds.filter(id => skillCategory(id) === 'physical');
const spec = dmgIds.filter(id => skillCategory(id) === 'special');
check('20 个伤害技能全部标注物/魔分类且两类都存在',
  dmgIds.length === 20 && phys.length > 0 && spec.length > 0 && phys.length + spec.length === 20,
  { physical: phys.length, special: spec.length });
check('典型技能分类正确（冲撞/落石物理，火星/雷击魔法）',
  skillCategory('tackle') === 'physical' && skillCategory('rockfall') === 'physical'
  && skillCategory('ember') === 'special' && skillCategory('bolt') === 'special');

/* ---- 3) 20 个性格的双向修正 ---- */
check('性格表覆盖六维且每项恰为一增一减 ±10%',
  NATURES.length >= 20 && NATURES.every(n => {
    const m = NATURE_MODS[n];
    const vals = Object.values(m || {});
    return vals.length === 2 && vals.filter(v => v > 1).length === 1 && vals.filter(v => v < 1).length === 1
      && vals.some(v => Math.abs(v - 1.1) < 1e-9) && vals.some(v => Math.abs(v - 0.9) < 1e-9);
  }), { count: NATURES.length });
check('固执 = 物攻↑ 魔攻↓（用户指定样例）',
  NATURE_MODS['固执']?.patk === 1.1 && NATURE_MODS['固执']?.spat === 0.9
  && gd.natureDesc('固执') === '物攻↑ 魔攻↓', gd.natureDesc('固执'));
check('旧 8 性格保持兼容（勇敢物攻↑速度↓）',
  ['勇敢','冷静','活泼','内向','贪吃','耐心','急躁','温柔'].every(n => !!NATURE_MODS[n])
  && gd.natureDesc('勇敢') === '物攻↑ 速度↓');
check('六维每一轴都能被某个性格强化与削弱',
  KEYS.every(k => NATURES.some(n => NATURE_MODS[n][k] > 1) && NATURES.some(n => NATURE_MODS[n][k] < 1)));

/* ---- 4) 有效属性 ---- */
const mon = (species, level, nature, iv) => ({ id: 'x', species, level, nature, iv: iv || [0,0,0,0], hp: 1, maxHp: 1, skills: [], pp: [] });
const neutral = rules.effectiveStats(mon(1, 50, '', [0,0,0,0]));
const stubborn = rules.effectiveStats(mon(1, 50, '固执', [0,0,0,0]));
const modest = rules.effectiveStats(mon(1, 50, '保守', [0,0,0,0]));
check('effectiveStats 返回六维 + 旧 atk/def 别名',
  KEYS.every(k => Number.isFinite(neutral[k])) && neutral.atk === neutral.patk && neutral.def === neutral.pdef);
check('固执使物攻+10% / 魔攻-10%（向下取整）',
  stubborn.patk === Math.floor(neutral.patk * 1.1) && stubborn.spat === Math.floor(neutral.spat * 0.9),
  { neutral, stubborn });
check('保守使魔攻+10% / 物攻-10%',
  modest.spat === Math.floor(neutral.spat * 1.1) && modest.patk === Math.floor(neutral.patk * 0.9));
check('旧 4 位 IV 兼容：魔攻随 iv[1]、魔防随 iv[2]', (() => {
  const a = rules.effectiveStats(mon(1, 50, '', [0,0,0,0]));
  const b = rules.effectiveStats(mon(1, 50, '', [0,5,3,0]));
  return b.spat - a.spat === 5 && b.sdef - a.sdef === 3 && b.patk - a.patk === 5 && b.pdef - a.pdef === 3;
})());
check('maxHpFor 仍按 hp/等级/IV/性格计算',
  rules.maxHpFor(1, 50, [7,0,0,0], '') === Math.floor(MONSTERS[1].base.hp * 2 + 100 + 10 + 7));

/* ---- 5) 伤害取对应攻防 ---- */
const atk = mon(1, 50, '', [0,0,0,0]);
const def = mon(10, 50, '', [0,0,0,0]);
const expected = (skillId, attacker, defender) => {
  const sa = rules.effectiveStats(attacker), sd = rules.effectiveStats(defender);
  const special = skillCategory(skillId) === 'special';
  const a = special ? sa.spat : sa.patk, d = special ? sd.sdef : sd.pdef;
  const base = Math.floor(((2 * attacker.level / 5 + 2) * SKILLS[skillId].power * (a / d)) / 50 + 2);
  const mult = rules.fullMultiplier(SKILLS[skillId].type, attacker.species, defender.species, undefined, undefined, attacker, defender);
  return Math.max(1, Math.floor(base * mult * (0.85 + 0.5 * 0.3)));
};
check('物理技能伤害用物攻/物防',
  rules.calcDamage(atk, def, 'tackle', () => 0.5).dmg === expected('tackle', atk, def),
  { actual: rules.calcDamage(atk, def, 'tackle', () => 0.5).dmg, expected: expected('tackle', atk, def) });
check('魔法技能伤害用魔攻/魔防',
  rules.calcDamage(atk, def, 'ember', () => 0.5).dmg === expected('ember', atk, def),
  { actual: rules.calcDamage(atk, def, 'ember', () => 0.5).dmg, expected: expected('ember', atk, def) });
check('性格影响魔法伤害：保守 > 固执（同一火星技能）', (() => {
  const a = mon(1, 50, '固执', [0,0,0,0]), b = mon(1, 50, '保守', [0,0,0,0]);
  return rules.calcDamage(b, def, 'ember', () => 0.5).dmg > rules.calcDamage(a, def, 'ember', () => 0.5).dmg;
})());
check('性格影响物理伤害：固执 > 保守（同一冲撞技能）', (() => {
  const a = mon(1, 50, '固执', [0,0,0,0]), b = mon(1, 50, '保守', [0,0,0,0]);
  return rules.calcDamage(a, def, 'tackle', () => 0.5).dmg > rules.calcDamage(b, def, 'tackle', () => 0.5).dmg;
})());
check('旧存档（无 nature/iv）仍可计算', (() => {
  const legacy = { species: 1, level: 50, hp: 100, maxHp: 100 };
  const s = rules.effectiveStats(legacy);
  return KEYS.every(k => Number.isFinite(s[k])) && rules.calcDamage({ ...legacy, skills: [], pp: [] }, { ...def, skills: [], pp: [] }, 'tackle', () => 0.5).dmg >= 1;
})());

console.log('\n=== SIX STATS LOGIC ' + R.filter(Boolean).length + '/' + R.length + ' ===');
process.exit(R.every(Boolean) ? 0 : 1);
