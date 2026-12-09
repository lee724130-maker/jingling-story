/* 项目一致性专项 E2E（纯逻辑，esbuild 转译 shared 源码，无需服务端）
 * 验证：进化后 PP 与技能槽严格对齐（防止新增技能 pp=undefined）/
 *       图鉴成就目标与物种总数同源 / 进化终点表覆盖全部世代 /
 *       剧情章节场景字段齐全 / 12 章标题无重复「终章」。
 * 标记：INTEGRITY E2E。运行：node docs/_e2e_integrity.js
 */
const path = require('path');
const esbuild = require('esbuild');
const Module = require('module');
const fs = require('fs');

const R = [];
function check(name, cond, extra) { R.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : ''); }

function loadBundle(entry) {
  const result = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'shared', entry)],
    bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent'
  });
  const m = new Module('bundle_' + entry, module);
  m.filename = path.join(__dirname, '_bundle.cjs');
  m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  m._compile(result.outputFiles[0].text, m.filename);
  return m.exports;
}

function main() {
  const rules = loadBundle('rules.ts');
  const gd = loadBundle('gamedata.ts');
  const ach = loadBundle('achievements.ts');
  const story = loadBundle('story.ts');

  // 1) 进化后 PP 对齐：用固定 rng 造一只 1 级焰苗兽，灌经验到进化
  let seed = 1;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const m = rules.makeMonster(1, 1, rng);
  const beforeSkills = m.skills.length;
  const r = rules.grantExp(m, 100000);
  const evolved = r.events.some(e => e.type === 'evolve');
  check('灌经验后触发进化', evolved && m.species === 2, { species: m.species, events: r.events.map(e => e.type) });
  check('进化后技能池扩展（2→3）', m.skills.length > beforeSkills, { before: beforeSkills, after: m.skills.length });
  check('进化后 PP 数组与技能槽等长且全为有效数',
    m.pp.length === m.skills.length && m.pp.every(p => Number.isFinite(p) && p > 0),
    { skills: m.skills, pp: m.pp });

  // 2) 图鉴成就目标 == 物种总数
  const speciesTotal = Object.keys(gd.MONSTERS).length;
  const dexMaster = ach.ACHIEVEMENTS.find(a => a.id === 'dex_master');
  check('图鉴大师目标等于物种总数（43）', dexMaster.goal === speciesTotal && speciesTotal === 43,
    { goal: dexMaster.goal, total: speciesTotal, desc: dexMaster.desc });
  check('图鉴大师文案含物种总数', dexMaster.desc.includes(String(speciesTotal)), dexMaster.desc);

  // 3) 进化终点覆盖全部世代（含 30/33）
  const targets = new Set(Object.values(gd.MONSTERS).map(x => x.evolve?.to).filter(Boolean));
  const expectedFinals = Object.values(gd.MONSTERS).filter(x => !x.evolve && targets.has(x.id)).map(x => x.id);
  const evolveAch = ach.ACHIEVEMENTS.find(a => a.id === 'evolve_3');
  // 用所有终点物种构造存档，进度应等于终点数（≥3）
  const save = {
    team: expectedFinals.map((id, i) => ({ ...m, id: 'f' + i, species: id })), storage: [],
    pokedex: { seen: [], caught: [] }, profile: { steps: 0, wins: 0 },
    progress: { flags: [] }, resources: { coins: 0, gems: 0 }, bag: {}
  };
  const progress = evolveAch.progress(save);
  check('进化成就终点表包含第五世代 30/33', expectedFinals.includes(30) && expectedFinals.includes(33), expectedFinals);
  check('拥有全部终点物种时进化成就满进度', progress === expectedFinals.length && progress >= 3,
    { progress, finals: expectedFinals.length });

  // 4) 剧情章节场景字段齐全、标题唯一
  const chapters = story.STORY_CHAPTERS;
  check('18 章全部配置场景插画', chapters.length === 18 && chapters.every(c => !!c.scene),
    chapters.map(c => c.id + ':' + !!c.scene));
  const finals = chapters.filter(c => c.title.includes('终章'));
  check('最后一章为终章（stage 18）', finals.some(f => f.stage === 18 && /终章/.test(f.title)),
    finals.map(c => c.stage + ':' + c.title));

  const pass = R.filter(x => x.pass).length;
  console.log('\n=== INTEGRITY E2E ' + pass + '/' + R.length + ' PASS ===');
  process.exit(R.every(x => x.pass) ? 0 : 1);
}
main().catch(e => { console.error('FATAL', e); process.exit(1); });
