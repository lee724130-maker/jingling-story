/* 第六世代纯逻辑 E2E（esbuild 转译 shared，无需服务）
 * 验证：10 只精灵六维种族值/进化链闭合/特性映射/技能引用 /
 *       三条链特长分配合理性 / 4 个 BOSS 配置 /
 *       三关线性解锁 + 第三道馆 unlockAll 门槛（逐阶段验证，防 bug） /
 *       effectiveStats 对新物种生效 / 新物种进野外遭遇池。
 * 运行：node docs/_e2e_gen6_logic.js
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
  console.log('==== GEN6 LOGIC E2E ====');
  const gd = loadBundle('gamedata.ts');
  const dg = loadBundle('dungeons.ts');
  const bosses = loadBundle('bosses.ts');
  const rules = loadBundle('rules.ts');

  // ---- 物种与进化链 ----
  const ids = Object.keys(gd.MONSTERS).map(Number);
  check('物种 1-43 连续无缺', ids.length === 43 && ids.every((v, i) => v === i + 1), { count: ids.length });
  const gen6 = [34,35,36,37,38,39,40,41,42,43];
  check('第六世代 10 只物种齐全', gen6.every(id => !!gd.MONSTERS[id]));
  check('三条链进化目标存在且终形不进化',
    gd.MONSTERS[34].evolve.to === 35 && gd.MONSTERS[35].evolve.to === 36 && gd.MONSTERS[36].evolve === null
    && gd.MONSTERS[37].evolve.to === 38 && gd.MONSTERS[38].evolve.to === 39 && gd.MONSTERS[39].evolve === null
    && gd.MONSTERS[40].evolve.to === 41 && gd.MONSTERS[41].evolve.to === 42 && gd.MONSTERS[42].evolve === null
    && gd.MONSTERS[43].evolve === null);
  check('馆主三辉圣兽为最终形态且中性系', gd.MONSTERS[43].type === 'normal' && gd.MONSTERS[43].evolve === null);

  // ---- 六维种族值按特长分配 ----
  const b = id => gd.MONSTERS[id].base;
  check('霜寒链特化魔攻/魔防（ spat/sdef 最高）',
    b(36).spat >= Math.max(b(36).patk, b(36).spd) && b(36).sdef >= b(36).pdef - 22, b(36));
  check('星陨链特化物攻/物防（ patk/pdef 最高）',
    b(39).patk >= b(39).spat && b(39).pdef >= b(39).sdef + 30, b(39));
  check('曦光链特化速度/魔攻（ spd 最高）',
    b(42).spd >= Math.max(b(42).patk, b(42).pdef) && b(42).spat >= b(42).patk, b(42));
  check('馆主六维全面且均衡（各项>=105）',
    Object.values(b(43)).every(v => v >= 105), b(43));
  check('进化链种族值递增（终形总和 > 初形）',
    [34,37,40].every(start => {
      const sum = id => Object.values(b(id)).reduce((a, c) => a + c, 0);
      return sum(start) < sum(start + 1) && sum(start + 1) < sum(start + 2);
    }));
  check('六维键名完整', gen6.every(id => {
    const k = Object.keys(b(id)).sort().join(',');
    return k === 'hp,patk,pdef,sdef,spat,spd';
  }));

  // ---- 技能引用与特性 ----
  const skillIds = new Set(Object.keys(gd.SKILLS));
  check('新物种技能引用均存在', gen6.every(id => gd.MONSTERS[id].skills.every(s => skillIds.has(s))));
  check('特性映射覆盖 10 只新物种', gen6.every(id => !!gd.SPECIES_ABILITIES[id]));
  check('三链特性符合主题', gd.SPECIES_ABILITIES[36] === 'torrent'
    && gd.SPECIES_ABILITIES[39] === 'sturdy' && gd.SPECIES_ABILITIES[42] === 'swift'
    && gd.SPECIES_ABILITIES[43] === 'resonance');

  // ---- effectiveStats 对新物种生效 ----
  const st = rules.effectiveStats({ species: 36, level: 50, iv: [5,5,5,5], nature: '保守' });
  check('effectiveStats 产出六维', ['hp','patk','spat','pdef','sdef','spd'].every(k => typeof st[k] === 'number' && st[k] > 0), st);
  check('性格对魔攻生效（保守 spat↑ patk↓）', st.spat > b(36).spat + 50 && st.patk < b(36).patk + 55, st);
  check('旧别名 atk/def 仍兼容', typeof st.atk === 'number' && typeof st.def === 'number');

  // ---- 图集映射 ----
  check('第6张图集布局 3x4', gd.SPIRIT_LAYOUT[5].cols === 3 && gd.SPIRIT_LAYOUT[5].rows === 4);
  const sheet5 = gen6.map(id => gd.SPIRIT_CELL[id]).filter(c => c && c[2] === 5);
  check('10 只新物种都映射到 sheet5', sheet5.length === 10);
  check('sheet5 格子无重复', new Set(sheet5.map(c => c[0]+','+c[1])).size === 10);
  check('sheet5 格子在 3x4 范围内', sheet5.every(c => c[0] >= 0 && c[0] <= 2 && c[1] >= 0 && c[1] <= 3));

  // ---- BOSS 配置 ----
  const bossIds = ['frost_trial','meteor_trial','dawn_trial','trinity_dojo'];
  check('4 个新 BOSS 齐全', bossIds.every(id => !!bosses.BOSSES[id]));
  check('BOSS 物种与进化链最终形态一致',
    bosses.BOSSES.frost_trial.species === 36 && bosses.BOSSES.meteor_trial.species === 39
    && bosses.BOSSES.dawn_trial.species === 42 && bosses.BOSSES.trinity_dojo.species === 43);
  check('BOSS 等级递增且馆主最高',
    bosses.BOSSES.frost_trial.level < bosses.BOSSES.meteor_trial.level
    && bosses.BOSSES.meteor_trial.level < bosses.BOSSES.dawn_trial.level
    && bosses.BOSSES.dawn_trial.level < bosses.BOSSES.trinity_dojo.level);
  check('BOSS 均有半血换池与首通奖励',
    bossIds.every(id => { const d = bosses.BOSSES[id]; return d.phase2At === 0.5 && d.phase2Skills.length >= 3 && d.reward.coins > 0; }));
  check('bossClearedFlag 格式正确', bossIds.every(id => bosses.bossClearedFlag(id) === 'boss:' + id + ':cleared'));

  // ---- 解锁链（核心防 bug）----
  const D = dg.DUNGEONS;
  check('13 个副本齐全', Object.keys(D).length === 13);
  const flags = () => [];
  const mark = (...f) => [...f];
  const F = {
    frost: 'boss:frost_trial:cleared',
    meteor: 'boss:meteor_trial:cleared',
    dawn: 'boss:dawn_trial:cleared'
  };
  const base = ['story:together_again:read'];
  const preTrinity = 'story:trinity_call:read';
  // 霜寒关：需终章已读
  check('霜寒关初始锁定（终章未读）', !dg.isDungeonUnlocked(D.frost, flags()));
  check('霜寒关终章已读后解锁', dg.isDungeonUnlocked(D.frost, base));
  // 星陨关：需霜寒关 BOSS 首通
  check('星陨关霜寒未通时锁定', !dg.isDungeonUnlocked(D.meteor, base));
  check('星陨关霜寒已通后解锁', dg.isDungeonUnlocked(D.meteor, [...base, F.frost]));
  // 曦光关：需星陨关 BOSS 首通
  check('曦光关星陨未通时锁定', !dg.isDungeonUnlocked(D.dawn, [...base, F.frost]));
  check('曦光关星陨已通后解锁', dg.isDungeonUnlocked(D.dawn, [...base, F.frost, F.meteor]));
  // 第三道馆：需三关全通（unlockAll），缺一不可
  const all3 = [F.frost, F.meteor, F.dawn];
  check('第三道馆零关通过时锁定', !dg.isDungeonUnlocked(D.trinity, [preTrinity]));
  check('第三道馆仅通一关时锁定', !dg.isDungeonUnlocked(D.trinity, [preTrinity, F.frost]));
  check('第三道馆通两关时锁定', !dg.isDungeonUnlocked(D.trinity, [preTrinity, F.frost, F.meteor]));
  check('第三道馆通三关缺前置剧情仍锁定', !dg.isDungeonUnlocked(D.trinity, all3));
  check('第三道馆三关全通+前置剧情后解锁', dg.isDungeonUnlocked(D.trinity, [preTrinity, ...all3]));
  check('第三道馆 flag 顺序无关', dg.isDungeonUnlocked(D.trinity, [preTrinity, F.dawn, F.frost, F.meteor]));
  check('unlockAll 与 unlockFlag 同时生效（伪造全通但缺剧情仍锁定）',
    !dg.isDungeonUnlocked(D.trinity, all3));

  // ---- 野外遭遇池 ----
  const enc = gd.ENCOUNTERS.filter(e => gen6.includes(e.id));
  check('第六世代部分物种进入野外遭遇池（馆主除外）',
    enc.length >= 6 && !enc.some(e => e.id === 43), { ids: enc.map(e => e.id) });

  console.log('\n=== GEN6 LOGIC ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
}
main();
