/* 暖石孵化加速 · 纯逻辑测试（esbuild 转译 shared/eggs.ts 直跑，无需服务端）
 * 验证：蛋定义稀有度 / 暖石常量 / applyWarmStone 推进、封顶、已完成拒绝、幂等。
 * 标记：EGG WARM LOGIC E2E */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

// 用 esbuild 把 shared/eggs.ts 转成 CJS 再加载
const src = fs.readFileSync(path.join(__dirname, '..', 'shared', 'eggs.ts'), 'utf8');
const out = esbuild.transformSync(src, { loader: 'ts', format: 'cjs' }).code;
const m = { exports: {} };
new Function('module', 'exports', 'require', out)(m, m.exports, require);
const E = m.exports;

// ---- 1) 蛋定义与稀有度 ----
check('四种蛋均配置稀有度', Object.values(E.EGGS).every(e => e.rarity >= 1 && e.rarity <= 3));
check('稀有度与掉落权重单调（星辉蛋最稀有）',
  E.EGGS.mystic_egg.rarity === 3 && E.EGGS.mystic_egg.dropWeight === Math.min(...Object.values(E.EGGS).map(e => e.dropWeight)));
check('稀有度星级文案正确',
  E.eggStars(1) === '★☆☆' && E.eggStars(2) === '★★☆' && E.eggStars(3) === '★★★',
  [E.eggStars(1), E.eggStars(2), E.eggStars(3)]);
check('暖石常量：id 与步数', E.WARM_STONE_ID === 'warm_stone' && E.WARM_STONE_STEPS === 3);

// ---- 2) applyWarmStone 基础推进 ----
const egg = (steps, need) => ({ uid: 'u1', egg: 'leaf_egg', steps, need });
let e1 = egg(0, 8);
let r1 = E.applyWarmStone(e1);
check('暖石推进 3 步', r1.ok && r1.steps === 3 && e1.steps === 3, { r: r1, steps: e1.steps });
check('未封顶时 capped=false 且未就绪', !r1.capped && !r1.ready);

// ---- 3) 临近完成：封顶 + 就绪 ----
let e2 = egg(6, 8);
let r2 = E.applyWarmStone(e2);
check('临近完成时按剩余步数封顶', r2.ok && r2.steps === 2 && e2.steps === 8, { r: r2, steps: e2.steps });
check('封顶标记 capped=true 且就绪', r2.capped && r2.ready, r2);

// ---- 4) 已完成蛋拒绝 ----
let e3 = egg(8, 8);
let r3 = E.applyWarmStone(e3);
check('已孵化完成的蛋拒绝加温', !r3.ok && r3.steps === 0 && e3.steps === 8, r3);

// ---- 5) 重复加温累计推进 ----
let e4 = egg(0, 10);
E.applyWarmStone(e4);
E.applyWarmStone(e4);
E.applyWarmStone(e4);
check('三颗暖石推进 9 步', e4.steps === 9 && !E.eggReady(e4), { steps: e4.steps });
E.applyWarmStone(e4);
check('第四颗封顶到 10 步并就绪', e4.steps === 10 && E.eggReady(e4), { steps: e4.steps });

// ---- 6) 边界：超大步数一次性封顶 ----
let e5 = egg(0, 8);
let r5 = E.applyWarmStone(e5, 99);
check('步数参数大于需求时封顶且不溢出', r5.steps === 8 && e5.steps === 8 && r5.capped, r5);

// ---- 7) 空值防御与 eggReady 一致性 ----
check('空蛋对象拒绝', !E.applyWarmStone(null).ok);
check('eggReady 与新蛋/满步蛋一致', !E.eggReady(egg(5, 8)) && E.eggReady(egg(8, 8)));

const pass = R.filter(r => r.pass).length;
console.log(`\n=== EGG WARM LOGIC E2E ${pass}/${R.length} ===`);
process.exit(pass === R.length ? 0 : 1);
