/* 精灵蛋孵化 · 纯逻辑 E2E（esbuild 转译 shared，无需服务端）
 * 验证：蛋定义完整 / 蛋池物种合法 / 掉落权重与分布 / 步数推进与封顶 /
 *       孵化条件 / 物种抽取在池内且可复算 / 背包上限 / 竞技场商店蛋商品
 * 运行：node docs/_e2e_egg_logic.js
 */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

function load(entry, name) {
  const out = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', entry)],
    bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
  });
  const m = new Module(name, module);
  m.filename = path.join(__dirname, name + '.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(out.outputFiles[0].text, m.filename);
  return m.exports;
}

const eggs = load('shared/eggs.ts', 'shared_eggs');
const gd = load('shared/gamedata.ts', 'shared_gamedata_egg');
const arena = load('shared/arena.ts', 'shared_arena_egg');

const { EGGS, EGG_IDS, MAX_EGGS, EGG_DROP_RATE, eggReady, makeEgg, pickEggSpecies, rollEggDrop, tickEggs, readyEggCount, isEggId } = eggs;

check('蛋种类 4 种', EGG_IDS.length === 4, { ids: EGG_IDS });
check('全部蛋 id 可识别', EGG_IDS.every(id => isEggId(id)) && !isEggId('bad_egg'));
check('蛋定义字段完整（名称/描述/步数/池/配色）',
  EGG_IDS.every(id => {
    const e = EGGS[id];
    return !!e.name && !!e.desc && e.need > 0 && Array.isArray(e.pool) && e.pool.length > 0 && /^#/.test(e.color) && /^#/.test(e.light);
  }));
check('蛋池物种均存在于图鉴', EGG_IDS.every(id => EGGS[id].pool.every(s => !!gd.MONSTERS[s])),
  { bad: EGG_IDS.flatMap(id => EGGS[id].pool.filter(s => !gd.MONSTERS[s])) });
check('蛋池物种不重复且长度 >=3', EGG_IDS.every(id => {
  const p = EGGS[id].pool; return new Set(p).size === p.length && p.length >= 3;
}));
check('孵化步数 8~14 之间', EGG_IDS.every(id => EGGS[id].need >= 8 && EGGS[id].need <= 14),
  { needs: EGG_IDS.map(id => EGGS[id].need) });
check('掉落概率在 0~1 之间', EGG_DROP_RATE > 0 && EGG_DROP_RATE < 1, { EGG_DROP_RATE });
check('背包上限 6 枚', MAX_EGGS === 6);

// 掉落分布：按权重抽样 12000 次，各蛋占比与权重偏差 < 4%
const totalW = EGG_IDS.reduce((s, id) => s + EGGS[id].dropWeight, 0);
const cnt = {}; EGG_IDS.forEach(id => cnt[id] = 0);
for (let i = 0; i < 12000; i++) { const id = rollEggDrop(Math.random); cnt[id]++; }
const badDist = EGG_IDS.filter(id => Math.abs(cnt[id] / 12000 - EGGS[id].dropWeight / totalW) > 0.04);
check('掉落分布符合权重', badDist.length === 0, { cnt, badDist });

// makeEgg
const e1 = makeEgg('leaf_egg', 12345);
check('makeEgg 生成 uid 与 need', /^egg_/.test(e1.uid) && e1.need === EGGS.leaf_egg.need && e1.steps === 0, e1);

// 步数推进：+1 封顶，不越过 need；刚好满时计数
const save = { eggs: [{ uid: 'a', egg: 'leaf_egg', steps: 6, need: 8 }, { uid: 'b', egg: 'mystic_egg', steps: 14, need: 14 }] };
check('未满的蛋不是 ready', !eggReady(save.eggs[0]) && eggReady(save.eggs[1]));
const r1 = tickEggs(save);
check('推进一次 +1 步', save.eggs[0].steps === 7, save.eggs[0]);
check('已满的蛋不再变化且不重复计数', save.eggs[1].steps === 14 && r1 === 0, { r1 });
const r2 = tickEggs(save);
check('推进到 need 时计为可孵化', save.eggs[0].steps === 8 && r2 === 1 && eggReady(save.eggs[0]), { r2 });
tickEggs(save);
check('超过 need 不溢出', save.eggs[0].steps === 8);
check('readyEggCount 统计正确', readyEggCount(save) === 2);

// 物种抽取：同种子可复算、落在池内
const s1 = gd.seededRandom ? gd.seededRandom(999) : null;
const pick1 = pickEggSpecies('mystic_egg', (() => { let s = 999 >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })());
check('孵化物种在蛋池内', EGGS.mystic_egg.pool.includes(pick1), { pick1 });
const pick2 = pickEggSpecies('mystic_egg', (() => { let s = 999 >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })());
check('同种子孵化物种一致', pick1 === pick2, { pick1, pick2 });

// 竞技场商店：有蛋商品且价格合理
const eggItem = arena.ARENA_SHOP.find(i => i.reward && i.reward.egg);
check('竞技场商店上架精灵蛋', !!eggItem && eggItem.reward.egg === 'mystic_egg', eggItem);
check('精灵蛋定价 60 积分', !!eggItem && eggItem.cost === 60, eggItem && eggItem.cost);
check('商店蛋商品描述含孵化步数', !!eggItem && /14 步/.test(eggItem.desc));

const pass = R.filter(r => r.pass).length;
console.log(`\n=== EGG LOGIC E2E ${pass}/${R.length} ===`);
process.exit(pass === R.length ? 0 : 1);
