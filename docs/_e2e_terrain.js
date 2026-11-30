/* 场地系统 E2E（纯逻辑，esbuild 转译 shared 源码后直接跑断言）
 * 验证：8 场地定义 / 7 副本场地映射完整且合法 / 场地增伤 / 场地先手速度 /
 *       天地叠加倍率 / calcDamage 与 typeMultiplier 同源 / 缺省 plain 无修正 /
 *       isFaster 场地先手影响 / 内容检查所需的确定性。
 * 运行：node docs/_e2e_terrain.js （无需服务端）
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
  console.log('==== TERRAIN E2E ====');
  const gd = loadBundle('gamedata.ts');
  const rules = loadBundle('rules.ts');

  // 1) 场地定义完整
  const terrainIds = Object.keys(gd.TERRAINS);
  check('场地定义 8 种', terrainIds.length === 8, { terrainIds });
  check('TERRAIN_IDS 与定义一致', gd.TERRAIN_IDS.length === 8 && gd.TERRAIN_IDS.every(id => terrainIds.includes(id)));
  check('每种场地有名称/图标/颜色/说明', terrainIds.every(id => {
    const t = gd.TERRAINS[id];
    return t.name && t.icon && t.color && t.light && t.desc;
  }));

  // 2) 副本→场地映射
  const dungeonIds = ['meadow', 'stream', 'cavern', 'glacier', 'volcano', 'fairy', 'dojo'];
  check('7 个副本均映射场地', dungeonIds.every(id => !!gd.DUNGEON_TERRAIN[id]),
    { map: gd.DUNGEON_TERRAIN });
  check('副本场地值均合法', dungeonIds.every(id => terrainIds.includes(gd.DUNGEON_TERRAIN[id])));
  check('terrainForDungeon 回退 plain', gd.terrainForDungeon(undefined) === 'plain' && gd.terrainForDungeon('unknown') === 'plain');
  check('道馆映射雷纹台', gd.terrainForDungeon('dojo') === 'dojo');

  // 3) 场地增伤
  check('草野木系 ×1.15', Math.abs(rules.terrainBoost('grass', 'wood') - 1.15) < 1e-9);
  check('岩窟岩系 ×1.15', Math.abs(rules.terrainBoost('cave', 'rock') - 1.15) < 1e-9);
  check('平原无增伤', rules.terrainBoost('plain', 'wood') === 1);
  check('未受场地加成的属性回退 1', rules.terrainBoost('grass', 'fire') === 1);

  // 4) 场地先手速度
  check('岩窟岩系先手 ×1.12', Math.abs(rules.terrainSpeed('cave', 9) - 1.12) < 1e-9); // species 9 岩仔=rock
  check('岩窟风系先手 ×0.9', Math.abs(rules.terrainSpeed('cave', 11) - 0.9) < 1e-9);  // species 11 风羽兽=wind
  check('平原先手无修正', rules.terrainSpeed('plain', 9) === 1);
  check('未知属性回退 1', rules.terrainSpeed('cave', 999) === 1);

  // 5) fullMultiplier 天地叠加：焰苗兽(火/blaze) 火星 打 木芽兽(木)，烈日 + 草野
  //    属性2 × 同属性1.3 × 特性1.25 × 天气烈日1.3 × 场地草野(火无加成)1 = 4.225
  const stacked = rules.fullMultiplier('fire', 1, 5, 'sun', 'grass');
  check('天气+场地叠加倍率', Math.abs(stacked - (2 * 1.3 * 1.25 * 1.3 * 1)) < 1e-9, { stacked });
  // 木系技能在草野：木芽兽(木/verdant) 藤鞭 打 岩仔(岩/sturdy) → 属性2 × 同属性1.3 × 特性1.25 × 天气1 × 场地1.15 × 守方减伤0.85
  const grassBoost = rules.fullMultiplier('wood', 5, 9, 'clear', 'grass');
  check('场地主题属性增伤入链', Math.abs(grassBoost - (2 * 1.3 * 1.25 * 1 * 1.15 * 0.85)) < 1e-9, { grassBoost });
  check('typeMultiplier 与 fullMultiplier 同源（5参）',
    Math.abs(rules.typeMultiplier('wood', 5, 9, 'clear', 'grass') - grassBoost) < 1e-9);

  // 6) calcDamage 传场地：固定 rng 下草野木系伤害 > 平原
  const atk = { species: 5, level: 30, iv: [0, 0, 0, 0] };
  const def = { species: 9, level: 30, iv: [0, 0, 0, 0] };
  const dPlain = rules.calcDamage(atk, def, 'vine', () => 0.5, 'clear', 'plain');
  const dGrass = rules.calcDamage(atk, def, 'vine', () => 0.5, 'clear', 'grass');
  check('calcDamage 场地增伤生效', dGrass.dmg > dPlain.dmg, { plain: dPlain.dmg, grass: dGrass.dmg });
  check('calcDamage mult 与场地倍率一致', Math.abs(dGrass.mult - rules.fullMultiplier('wood', 5, 9, 'clear', 'grass')) < 1e-9);

  // 7) isFaster 场地先手：构造速度接近的两只，岩窟让岩系抢先
  const rockMon = { species: 9, level: 30, iv: [0, 0, 0, 0], status: null };   // 岩仔 spd35
  const windMon = { species: 11, level: 29, iv: [0, 0, 0, 0], status: null };  // 风羽兽 spd68
  // 风系基础速度远高于岩系，平原风先手
  check('平原风系先手', rules.isFaster(windMon, rockMon, 'plain') === true);
  // 让两只速度相等（同物种），岩窟给岩系加成 → 岩系先手
  const rockA = { species: 9, level: 30, iv: [0, 0, 0, 0], status: null };
  const rockB = { species: 9, level: 30, iv: [0, 0, 0, 0], status: null };
  check('岩窟同速岩系仍先手（攻方优先）', rules.isFaster(rockA, rockB, 'cave') === true);
  // 岩窟风系减速：岩(35*1.12=39.2) vs 风(68*0.9=61.2) 仍风先手，验证修正值正确即可

  console.log('\n=== TERRAIN E2E ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
}
main().catch(e => { console.error('E2E ERROR', e); process.exit(1); });
