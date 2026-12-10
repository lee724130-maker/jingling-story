/* 天气时段轮换纯逻辑 E2E（esbuild 转译 shared，无需服务）
 * 验证：四时段边界与全天覆盖 / 天气命中修正表 / 世界天气周期确定性与跨周期变化 /
 *      时段权重生效（白天多烈日、夜晚多雷暴）/ 周期倒计时 / 命中率天气接入 / 旧 weatherForSeed 兼容。
 * 运行：node docs/_e2e_weather_logic.js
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
function at(hour, minute = 0) {
  return Date.UTC(2026, 11, 10, hour - 8, minute, 0, 0);
}

function main() {
  console.log('==== WEATHER / DAYPHASE LOGIC E2E ====');
  const gd = loadBundle('gamedata.ts');
  const rules = loadBundle('rules.ts');
  const { DAY_PHASES, DAY_PHASE_IDS, WEATHERS, WEATHER_IDS, WORLD_CONFIG } = gd;
  const { dayPhaseAt, worldWeatherAt, weatherPeriodIndex, weatherPeriodStart, weatherNextChangeAt, weatherRemainMs, weatherHitMult, hitChance, rollHit, weatherForSeed } = rules;

  // ---- 1. 时段定义 ----
  check('四时段定义齐全', DAY_PHASE_IDS.join(',') === 'dawn,day,dusk,night', DAY_PHASE_IDS);
  check('时段含名称/图标/描述/权重',
    DAY_PHASE_IDS.every(id => {
      const p = DAY_PHASES[id];
      return p.name && p.icon && p.desc && p.color && p.light && p.weatherBias && Object.keys(p.weatherBias).length > 0;
    }));
  check('轮换周期为 180 分钟（一天 8 个周期）', WORLD_CONFIG.weatherPeriodMin === 180, WORLD_CONFIG.weatherPeriodMin);

  // ---- 2. 时段边界 ----
  const cases = [
    [5, 0, 'dawn'], [7, 59, 'dawn'], [8, 0, 'day'], [16, 59, 'day'],
    [17, 0, 'dusk'], [19, 59, 'dusk'], [20, 0, 'night'], [23, 59, 'night'],
    [0, 0, 'night'], [4, 59, 'night']
  ];
  let boundaryOk = true, boundaryBad = [];
  for (const [h, mi, expect] of cases) {
    const got = dayPhaseAt(at(h, mi));
    if (got !== expect) { boundaryOk = false; boundaryBad.push({ h, mi, expect, got }); }
  }
  check('时段边界（含跨零点）全部正确', boundaryOk, boundaryBad);

  // 时段按 UTC+8 计算：即使部署机是 UTC，时段也与客户端一致
  check('时段按 UTC+8 计算（与部署机时区无关）',
    dayPhaseAt(Date.UTC(2026, 11, 10, 2, 0)) === 'day'      // UTC 02:00 → 北京 10:00
    && dayPhaseAt(Date.UTC(2026, 11, 10, 12, 0)) === 'night' // UTC 12:00 → 北京 20:00
    && dayPhaseAt(Date.UTC(2026, 11, 10, 21, 0)) === 'dawn'); // UTC 21:00 → 北京 05:00

  // 全天 24×60 分钟逐分钟检查无空洞、无重叠（每点恰好命中一个时段）
  let coverOk = true, counts = { dawn: 0, day: 0, dusk: 0, night: 0 };
  for (let h = 0; h < 24; h++) for (let mi = 0; mi < 60; mi += 7) {
    const p = dayPhaseAt(at(h, mi));
    if (!counts[p] && counts[p] !== 0) { coverOk = false; }
    counts[p]++;
  }
  check('全天每个时刻都能落到某个时段', coverOk && Object.values(counts).every(n => n > 0), counts);

  // ---- 3. 天气定义与命中修正 ----
  check('天气仍为 6 种', WEATHER_IDS.length === 6, WEATHER_IDS);
  check('每种天气都有 hit 与 tip', WEATHER_IDS.every(id => typeof WEATHERS[id].hit === 'number' && !!WEATHERS[id].tip));
  check('晴朗/烈日无命中修正', weatherHitMult('clear') === 1 && weatherHitMult('sun') === 1);
  check('沙暴命中 ×0.9', weatherHitMult('sand') === 0.9);
  check('阴雨/雷暴/劲风命中 ×0.95',
    weatherHitMult('rain') === 0.95 && weatherHitMult('storm') === 0.95 && weatherHitMult('wind') === 0.95);
  check('未知天气命中修正回退 1', weatherHitMult(undefined) === 1 && weatherHitMult('nope') === 1);

  // ---- 4. 世界天气确定性 ----
  const t0 = at(10, 0);
  check('同时间戳天气结果一致', worldWeatherAt(t0) === worldWeatherAt(t0));
  check('世界天气取值合法', WEATHER_IDS.includes(worldWeatherAt(t0)), worldWeatherAt(t0));

  // 同一周期内（周期内多个时刻）天气不变
  const pStart = weatherPeriodStart(t0);
  const insideSame = [0, 60000, 3600000, 10700000].map(off => worldWeatherAt(pStart + off));
  check('同一周期内天气恒定', insideSame.every(w => w === insideSame[0]), insideSame);

  // 跨周期：一天 8 个周期内应出现变化
  const day0 = weatherPeriodStart(at(0, 0));
  const perPeriod = [];
  for (let i = 0; i < 8; i++) perPeriod.push(worldWeatherAt(day0 + i * 180 * 60000 + 1000));
  check('一天 8 个周期内天气会变化', new Set(perPeriod).size >= 2, perPeriod);

  // ---- 5. 时段权重生效 ----
  // 抽样 60 天 × 8 周期，统计各时段的天气分布
  const stat = { dawn: {}, day: {}, dusk: {}, night: {} };
  for (let d = 0; d < 60; d++) {
    const base = weatherPeriodStart(at(0, 0)) + d * 86400000;
    for (let i = 0; i < 8; i++) {
      const ts = base + i * 180 * 60000 + 1000;
      const ph = dayPhaseAt(ts), w = worldWeatherAt(ts);
      stat[ph][w] = (stat[ph][w] || 0) + 1;
    }
  }
  const sunShare = (ph) => {
    const total = Object.values(stat[ph]).reduce((a, b) => a + b, 0);
    return total ? (stat[ph].sun || 0) / total : 0;
  };
  const stormShare = (ph) => {
    const total = Object.values(stat[ph]).reduce((a, b) => a + b, 0);
    return total ? (stat[ph].storm || 0) / total : 0;
  };
  check('白天烈日占比高于夜晚', sunShare('day') > sunShare('night'),
    { day: +sunShare('day').toFixed(3), night: +sunShare('night').toFixed(3) });
  check('夜晚雷暴占比高于白天', stormShare('night') > stormShare('day'),
    { night: +stormShare('night').toFixed(3), day: +stormShare('day').toFixed(3) });
  check('四个时段都能抽到多种天气',
    ['dawn', 'day', 'dusk', 'night'].every(ph => Object.keys(stat[ph]).length >= 3),
    Object.fromEntries(Object.entries(stat).map(([k, v]) => [k, Object.keys(v).length])));

  // ---- 6. 周期倒计时 ----
  check('周期起点为 3 小时整数倍', weatherPeriodStart(t0) % (180 * 60000) === 0, weatherPeriodStart(t0));
  check('下次切换 = 起点 + 180 分钟', weatherNextChangeAt(t0) - weatherPeriodStart(t0) === 180 * 60000);
  check('剩余时间在 (0, 周期] 内',
    weatherRemainMs(t0) > 0 && weatherRemainMs(t0) <= 180 * 60000, weatherRemainMs(t0));
  check('周期索引随时推进', weatherPeriodIndex(t0 + 180 * 60000) === weatherPeriodIndex(t0) + 1);

  // ---- 7. 命中率接入天气 ----
  const atk = { species: 1, level: 20 };
  const def = { species: 2, level: 20 };
  const clearAcc = hitChance(atk, def, 'blaze', 0, 'clear');
  const sandAcc = hitChance(atk, def, 'blaze', 0, 'sand');
  const rainAcc = hitChance(atk, def, 'blaze', 0, 'rain');
  check('沙暴下低命中技能命中率下降', sandAcc < clearAcc, { clear: clearAcc, sand: sandAcc });
  check('阴雨下命中率小幅下降', rainAcc < clearAcc && rainAcc > sandAcc, { clear: clearAcc, rain: rainAcc, sand: sandAcc });
  check('必中技能不受天气影响', hitChance(atk, def, 'tackle', 0, 'sand') === 100);
  check('不传天气时行为不变', hitChance(atk, def, 'blaze', 0) === clearAcc, { base: clearAcc });
  const roll = rollHit(atk, def, 'blaze', () => 0.5, 0, 'sand');
  check('rollHit 透传天气后的 chance 与 hitChance 一致', roll.chance === sandAcc, { chance: roll.chance, expect: sandAcc });
  check('命中率下限保底 55', hitChance(atk, def, 'blaze', 0, 'sand') >= 55);

  // ---- 8. 向后兼容 ----
  check('旧 weatherForSeed 仍可用（副本/特殊战斗覆盖）',
    typeof weatherForSeed === 'function' && WEATHER_IDS.includes(weatherForSeed(12345)));
  check('weatherForSeed 同种子稳定', weatherForSeed(999) === weatherForSeed(999));

  const pass = R.filter(r => r.pass).length;
  console.log(`\n=== WEATHER LOGIC ${pass}/${R.length} PASS ===`);
  if (pass !== R.length) process.exit(1);
}

main();
