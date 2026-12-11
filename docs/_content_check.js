/* 静态数据一致性校验（无需浏览器/编译，纯读源文件正则断言）
 * 运行：node docs/_content_check.js
 * 校验：物种数/进化链闭合/技能引用/图集映射/副本配置/图鉴目标 */
const fs = require('fs');
const path = require('path');
const R = [];
function check(name, cond, extra) {
  R.push({ name, pass: !!cond });
  console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined ? JSON.stringify(extra) : '');
}
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const gd = read('shared/gamedata.ts');
const dg = read('shared/dungeons.ts');
const qs = read('shared/quests.ts');
const bondRules = read('shared/rules.ts');
const bondTypes = read('shared/types.ts');
const bondCtrl = read('server/src/game/game.controller.ts');
const bondSvc = read('server/src/game/game.service.ts');
const cli = read('web/src/api/client.ts');
const app = read('web/src/App.tsx');
const panel = read('web/src/components/Panel.tsx');
const css = read('web/src/styles.css');

// 1) 物种：30 只（灵兽 18 + 妖精 9 + 道馆世代 3），id 连续
const speciesIds = [...gd.matchAll(/^\s*(\d+):\s*\{\s*id:\s*\d+/gm)].map(m => Number(m[1]));
check('物种定义 43 只', speciesIds.length === 43, { count: speciesIds.length });
check('物种 id 为 1-43 连续', speciesIds.every((v, i) => v === i + 1));

// 2) 技能引用：所有 species 的 skills 都在 SKILLS 中定义
const skillDefs = new Set([...gd.matchAll(/^\s*(\w+):\s*\{\s*name:/gm)].map(m => m[1]));
const skillRefs = [...gd.matchAll(/skills:\s*\[([^\]]+)\]/g)].flatMap(m =>
  [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]));
const missingSkills = [...new Set(skillRefs.filter(s => !skillDefs.has(s)))];
check('全部技能引用均已定义', missingSkills.length === 0, { missingSkills });

// 3) 进化链目标都存在
const evoTargets = [...gd.matchAll(/evolve:\s*\{\s*lv:\s*\d+,\s*to:\s*(\d+)\s*\}/g)].map(m => Number(m[1]));
const badEvo = evoTargets.filter(t => !speciesIds.includes(t));
check('进化链目标物种均存在', badEvo.length === 0, { evoTargets, badEvo });

// 4) 图集映射覆盖全部物种：sheet0/1 为 3x2、sheet2(妖精) 为 3x3
const cells = [...gd.matchAll(/\b(\d+):\s*\[(\d+),\s*(\d+)(?:,\s*(\d+))?\]/g)].map(m => ({
  id: Number(m[1]), col: Number(m[2]), row: Number(m[3]), sheet: m[4] ? Number(m[4]) : 0
}));
const missingCells = speciesIds.filter(id => !cells.some(c => c.id === id));
check('图集映射覆盖全部物种', missingCells.length === 0, { missingCells });
const badCell = cells.filter(c => c.col > 2 || c.row > (c.sheet === 2 ? 2 : (c.sheet === 3 || c.sheet === 4) ? 0 : c.sheet === 5 ? 3 : 1) || c.sheet > 5);
check('图集格子在各自布局范围内（sheet0/1=3x2，sheet2=3x3，sheet3/4=3x1，sheet5=3x4）', badCell.length === 0, { badCell });
check('六张图集均有物种使用', [0, 1, 2, 3, 4, 5].every(s => cells.some(c => c.sheet === s)));
const sheet1Cells = cells.filter(c => c.sheet === 1);
const sheet1Keys = sheet1Cells.map(c => c.col + ',' + c.row);
check('第二世代 6 只各占独立格子', sheet1Cells.length === 6 && new Set(sheet1Keys).size === 6, { sheet1Keys });
const sheet2Cells = cells.filter(c => c.sheet === 2);
const sheet2Keys = sheet2Cells.map(c => c.col + ',' + c.row);
check('妖精族 9 只各占独立格子（3x3）', sheet2Cells.length === 9 && new Set(sheet2Keys).size === 9, { sheet2Keys });
check('SPIRIT_LAYOUT 含 5 张且第三张为 3x3、第四/五张为 3x1', /\{\s*cols:\s*3,\s*rows:\s*3\s*\}/.test(gd) && (gd.match(/\{ cols: 3, rows: 1 \}/g) || []).length >= 2 && (gd.match(/\{ cols: 3, rows: 2 \}/g) || []).length >= 2);
check('第五世代图集 3 只各占独立格（sheet4 3x1）', (() => {
  const s4 = cells.filter(c => c.sheet === 4);
  return s4.length === 3 && new Set(s4.map(c => c.col + ',' + c.row)).size === 3;
})());

// 5) 副本：9 个（含妖精秘境、雷霆道馆、熔火深渊/熔火道馆），id 唯一，概率和为 1，遭遇物种存在，解锁标记引用真实任务
const dungeonIds = [...dg.matchAll(/^\s{2}(\w+):\s*\{\s*id:\s*'\1'/gm)].map(m => m[1]);
check('副本数量 13 个', dungeonIds.length === 13, { dungeonIds, count: dungeonIds.length });
check('副本 id 唯一', new Set(dungeonIds).size === dungeonIds.length);
const encSpecies = [...dg.matchAll(/\{\s*species:\s*(\d+),\s*w:\s*\d+\s*\}/g)].map(m => Number(m[1]));
const badEnc = [...new Set(encSpecies.filter(s => !speciesIds.includes(s)))];
check('副本遭遇物种均存在', badEnc.length === 0, { badEnc });
const rates = [...dg.matchAll(/rates:\s*\{\s*monster:\s*([\d.]+),\s*item:\s*([\d.]+),\s*nothing:\s*([\d.]+)\s*\}/g)]
  .map(m => Number(m[1]) + Number(m[2]) + Number(m[3]));
check('全部副本概率和为 1', rates.length === 13 && rates.every(r => Math.abs(r - 1) < 1e-9), { rates });
// 解锁标记必须指向 quests.ts 中存在的任务 id
const questIds = [...qs.matchAll(/id:\s*'([^']+)',\s*stage:/g)].map(m => m[1]);
const unlockFlags = [...dg.matchAll(/unlockFlag:\s*'quest:([^:]+):claimed'/g)].map(m => m[1]);
const badFlags = unlockFlags.filter(f => !questIds.includes(f));
check('副本解锁标记均指向真实任务', badFlags.length === 0, { unlockFlags, badFlags, questIds });
check('cavern 解锁标记已修复为 veteran', /id: 'cavern'[\s\S]*?unlockFlag: 'quest:veteran:claimed'/.test(dg));

// 6) 图鉴任务目标已提升
check('图鉴大师目标提升到 12', /id: 'collector'[\s\S]*?goal: 12/.test(qs));

// 7) 主线剧情：14 章，id/stage 唯一连续，每章有多段台词、奖励、解锁条件，服务端接口接通
const st = read('shared/story.ts');
const chapterIds = [...st.matchAll(/id:\s*'([^']+)',\s*stage:\s*(\d+)/g)].map(m => ({ id: m[1], stage: Number(m[2]) }));
check('主线章节 18 章', chapterIds.length === 18, { count: chapterIds.length, ids: chapterIds.map(c => c.id) });
check('章节 id 唯一', new Set(chapterIds.map(c => c.id)).size === chapterIds.length);
check('章节 stage 为 1-18 连续', chapterIds.map(c => c.stage).sort((a,b)=>a-b).every((v, i) => v === i + 1));
const lineCounts = [...st.matchAll(/lines:\s*\[([\s\S]*?)\],\s*\n\s*require:/g)].map(m => (m[1].match(/'/g) || []).length / 2);
check('每章至少 3 段对话台词', lineCounts.length === 18 && lineCounts.every(n => n >= 3), { lineCounts });
check('每章都有解锁条件与奖励', (st.match(/require:\s*\{/g) || []).length === 18 && (st.match(/reward:\s*\{/g) || []).length === 18);
check('剧情已读标记格式为 story:<id>:read', /story:\$\{id\}:read/.test(st));
const svc = read('server/src/game/game.service.ts');
const ctrl = read('server/src/game/game.controller.ts');
check('服务端 advanceStory 已接入', /async advanceStory/.test(svc) && /STORY_CHAPTERS\.find/.test(svc));
check('剧情推进路由 story/advance 已注册', /@Post\('story\/advance'\)/.test(ctrl));

// 8) 队伍管理 / 道具使用（P2-Web）：四个权威接口都已实现并注册路由
check('队伍管理服务端方法齐全',
  /async reorderTeam/.test(svc) && /async storeTeam/.test(svc) &&
  /async releaseMonster/.test(svc) && /async useItem/.test(svc));
check('队伍管理路由已注册',
  /@Post\('team\/reorder'\)/.test(ctrl) && /@Post\('team\/store'\)/.test(ctrl) &&
  /@Post\('team\/release'\)/.test(ctrl) && /@Post\('item\/use'\)/.test(ctrl));
check('队伍管理防作弊：队伍保留1只/仓库放生/满血拒用',
  /队伍至少保留 1 只/.test(svc) && /只能放生仓库中的精灵/.test(svc) && /生命值已满/.test(svc));
const panelSrc = read('web/src/components/Panel.tsx');
check('前端队伍UI含设为出战/存取/放生/道具使用',
  /设为出战/.test(panelSrc) && /移入仓库/.test(panelSrc) && /调入队伍/.test(panelSrc) &&
  /放生/.test(panelSrc) && /onUseItem/.test(panelSrc));

// 9) 捕捉失败可继续投球（bug 回归）：捕获失败不得置 settled，投球须用独立幂等键
const eng = read('web/src/game/engine.ts');
check('投球使用独立 captureId 避免幂等冲突',
  /captureId\s*=\s*this\.battleId\s*\+\s*'_c'/.test(eng) && /battleId:\s*captureId/.test(eng));
check('投球使用独立 seed 保证每次重新判定', /captureSeed\s*=/.test(eng) && /seed:\s*captureSeed/.test(eng));
check('捕获失败不置 settled（仅成功才置）',
  /if \(authoritative\.caught\)[\s\S]{0,120}this\.settled = true/.test(eng) &&
  !/挣脱了[\s\S]{0,80}this\.settled = true/.test(eng));
check('捕获失败有"再掷一颗"反馈文案', /再掷一颗/.test(eng));

// 10) 妖精族扩展：6 球种 + 种族 + 9 妖精 + 新概率公式 + 新副本 + 商店 + 前端分区
const rules = read('shared/rules.ts');
const types = read('shared/types.ts');
const maps = read('shared/maps.ts');
const shop = read('web/src/components/ShopPanel.tsx');
const dungeonSelect = read('web/src/components/DungeonSelect.tsx');
const battleUI = read('web/src/components/BattleUI.tsx');
const ballIds = [...gd.matchAll(/^\s*(ball|ball_good|ball_best|fairy_ball|fairy_ball_good|fairy_ball_best):\s*\{/gm)].map(m => m[1]);
check('BALLS 定义 6 种球', new Set(ballIds).size === 6, { ballIds });
check('三档基准率 0.5/0.7/1.0 对称', (gd.match(/rate:\s*(0\.50|0\.70|1\.00)/g) || []).length === 6);
check('错配系数 MISMATCH_FACTOR=0.6', /MISMATCH_FACTOR\s*=\s*0\.6/.test(gd));
// 9 只妖精物种行都带 race:'fairy'（BALLS 里另有 3 处 race:'fairy' as const，故只统计物种行）
const fairySpeciesLines = [...gd.matchAll(/^\s*\d+:\s*\{[^\n]*race:\s*'fairy'/gm)];
check('妖精族 9 只显式标注 race=fairy', fairySpeciesLines.length === 9, { count: fairySpeciesLines.length });
check('speciesRace 默认 beast', /speciesRace[\s\S]{0,120}\|\|\s*'beast'/.test(gd));
check('类型层新增 Race/BallId 与 Monster.race', /type Race = 'beast' \| 'fairy'/.test(types) && /type BallId =/.test(types) && /race:\s*Race/.test(types));
check('CaptureSettleDto 含 ballId/enemyRace', /ballId:\s*BallId/.test(types) && /enemyRace:\s*Race/.test(types));
check('captureRate 按球种+种族+血量三因素', /captureRate\(hp: number, maxHp: number, ballId\?: string, targetRace\?: 'beast' \| 'fairy'\)/.test(rules) && /base \* raceFactor \* hpFactor/.test(rules));
check('顶级球对症保底 100%', /base >= 1 && ball\.race === targetRace\) return 1/.test(rules));
check('服务端结算复核种族+扣对应球', /speciesRace\(dto\.enemySpecies\)/.test(svc) && /save\.bag\[dto\.ballId\]--/.test(svc));
check('服务端校验和含 ballId/enemyRace', /d\.ballId, d\.enemySpecies, d\.enemyRace/.test(svc));
check('妖精秘境副本存在且掉落妖精球', /id: 'fairy'/.test(dg) && /item: 'fairy_ball'/.test(dg));
check('商店上架 6 种球', ['ball','ball_good','ball_best','fairy_ball','fairy_ball_good','fairy_ball_best'].every(id => new RegExp(id + ":\\s*\\{\\s*name").test(maps)));
check('探索掉落通用发放覆盖新球', /save\.bag\[reward\.item\]/.test(svc));
check('战斗选球 UI 显示对症概率', /captureRate\(battle\.enemy\.hp, battle\.enemy\.maxHp, id, enemyRace\)/.test(battleUI) && /ball-opt/.test(battleUI));
check('图鉴按灵兽/妖精分区', /dex-section-title fairy/.test(read('web/src/components/Panel.tsx')));
check('副本选择数据驱动（自动含妖精秘境）', /DUNGEON_LIST\.map/.test(dungeonSelect));
check('裁切层按图集布局动态算行列', /SPIRIT_LAYOUT\[sheet\]/.test(read('web/src/components/SpiritArt.tsx')) && /SPIRIT_LAYOUT\[sheet\]/.test(read('web/src/game/spiritCanvas.ts')));

// ---- 成就系统（长期里程碑）----
const ach = read('shared/achievements.ts');
const achCtrl = read('server/src/game/game.controller.ts');
const achClient = read('web/src/api/client.ts');
const achPanel = read('web/src/components/AchievementPanel.tsx');
const achIds = [...ach.matchAll(/^\s*id: '([a-z0-9_]+)', title:/gm)].map(m => m[1]);
check('成就定义 19 项', achIds.length === 19, { count: achIds.length });
check('成就 id 唯一', new Set(achIds).size === achIds.length);
check('成就覆盖六类', ['collect','battle','growth','explore','story','ball'].every(c => ach.includes("category: '" + c + "'")));
check('成就分三阶（金/银/铜）', ['bronze','silver','gold'].every(t => ach.includes("tier: '" + t + "'")));
check('成就进度从存档推导（定义含 progress 字段）', (ach.match(/progress:\s*(\(s\)|topLevel|caughtFairyCount|caughtBeastCount)/g) || []).length >= 19);
check('成就 flag 前缀 unique', /achievement:\$\{id\}:claimed/.test(ach));
check('奖励白名单含 6 球+灵石+活力草', ['ball','ball_good','ball_best','fairy_ball','fairy_ball_good','fairy_ball_best','coins','herb'].every(k => new RegExp('\\b' + k + '\\?: number').test(ach)));
check('服务端成就领奖接口接通', /achievement\/claim/.test(achCtrl) && /claimAchievement/.test(svc));
check('服务端复核完成条件+防重复', /def\.progress\(save\) < def\.goal/.test(svc) && /achievementFlag\(def\.id\)/.test(svc));
check('前端成就 API+面板+暂停入口接通', /claimAchievement/.test(achClient) && /ach-card/.test(achPanel) && /achievement/.test(read('web/src/components/PauseMenu.tsx')));

// ---- 养成深化（性格修正 / 全 IV / 速度先手 / 技能机）----
const growthRules = read('shared/rules.ts');
const growthPanel = read('web/src/components/Panel.tsx');
const growthEngine = read('web/src/game/engine.ts');
check('性格修正表 8 性格各双向修正', (gd.match(/^\s*(勇敢|冷静|活泼|内向|贪吃|耐心|急躁|温柔):\s*\{/gm) || []).length === 8 && /NATURE_MODS/.test(gd));
check('effectiveStats 全 IV+性格生效', /effectiveStats\(/.test(growthRules) && /(iv\[0\]|iv\[2\]|iv\[3\])/.test(growthRules) && /mod\[key\]/.test(growthRules));
check('伤害按物/魔分别用有效攻防',
  /skillCategory\(skillId\) === 'special'/.test(growthRules)
  && /stA\.spat : stA\.patk/.test(growthRules) && /stD\.sdef : stD\.pdef/.test(growthRules));

/* ---- 阶段 8 · 六维种族值 / 性格 / 雷达图 ---- */
check('33 只精灵六维种族值已固化',
  /base: \{ hp: \d+, patk: \d+, spat: \d+, pdef: \d+, sdef: \d+, spd: \d+ \}/.test(gd)
  && (gd.match(/base: \{ hp: \d+, patk:/g) || []).length >= 33);
check('20 性格含固执（物攻↑魔攻↓）且覆盖六维',
  /固执: \{ patk: 1\.1, spat: 0\.9 \}/.test(gd) && /export type StatKey6/.test(gd)
  && /STAT_KEYS: StatKey6\[\]/.test(gd));
check('技能物魔分类与详情展示已接线',
  /category\?: 'physical' \| 'special'/.test(gd) && /skillCategory\(id/.test(gd)
  && /skillCategory\(sid\)/.test(growthPanel));
check('六边形雷达图已渲染',
  /className="stat-radar"/.test(growthPanel) && /radar-area/.test(growthPanel)
  && /\.stat-radar\{/.test(read('web/src/styles.css')));
check('精灵详情去掉精灵球底座只显示精灵本体',
  /\.mon-detail-ball\{[^}]*background:none/.test(read('web/src/styles.css'))
  && /\.mon-detail-ball::after\{ content:none/.test(read('web/src/styles.css')));
check('回合制先手顺序：先制度 + 有效速度',
  /isFaster/.test(growthRules) && /turnOrder/.test(growthRules) && /skillPriority/.test(growthRules)
  && /beginTurn/.test(growthEngine) && /resolveTurnAction/.test(growthEngine) && /finishTurn/.test(growthEngine)
  && !/maybeEnemyFirst/.test(growthEngine));
check('升级 maxHp 带 IV/性格', /maxHpFor\(m\.species, m\.level, m\.iv, m\.nature\)/.test(growthRules));
check('技能机定义 14 种且教会技能', /SKILL_MACHINES/.test(gd) && /isSkillMachineId/.test(gd) && (gd.match(/skill:\s*'(ember|bubble|vine|spark|rockfall|gust|blaze|surge|bolt|heal|thunderstorm|quake|solarflare|fireblade)'/g) || []).length === 14);
check('技能机商店上架', (maps.match(/tm_\w+:\s*\{\s*name:\s*'技能机/g) || []).length === 14);
check('服务端技能机学习接口+防作弊', /skill\/learn/.test(achCtrl) && /learnSkill/.test(svc) && /isSkillMachineId\(dto\.tmId\)/.test(svc) && /dto\.slot >= m\.skills\.length/.test(svc));
check('详情面板显示有效属性+技能机学习', /effective-stats/.test(growthPanel) && /tm-toggle/.test(growthPanel) && /onLearnSkill\?\.\(m\.id/.test(growthPanel));

// ---- PP 技能次数 + 三档活力草/精力草 + 战斗布局 ----
const itemTypes = read('shared/types.ts');
const itemRules = read('shared/rules.ts');
const itemSvc = read('server/src/game/game.service.ts');
const itemStore = read('server/src/common/store.ts');
const itemModel = read('web/src/game/model.ts');
const itemEngine = read('web/src/game/engine.ts');
const itemBattle = read('web/src/components/BattleUI.tsx');
const itemPanel = read('web/src/components/Panel.tsx');
const itemStyles = read('web/src/styles.css');
check('类型层 Monster.pp 与结算 ppUsed', /pp:\s*number\[\]/.test(itemTypes) && /ppUsed:\s*number\[\]/.test(itemTypes) && /ppRestored:\s*number/.test(itemTypes));
check('技能 PP 档位：40 威力 45 次 / 95 威力 5 次', /power:\s*40[^\n]*pp:\s*45/.test(gd) && (gd.match(/power:\s*95[^\n]*pp:\s*5/g) || []).length >= 3);
check('PP 工具函数 ppMax/refillPp/restorePp', ['ppMax(', 'refillPp(', 'restorePp('].every(k => itemRules.includes(k)));
check('6 种新道具定义（活力草/精力草各三档）', ['herb_small','herb_medium','herb_large','energy_small','energy_medium','energy_large'].every(id => gd.includes(id + ': { id:')));
check('回复/补充数值 50/100/200 与 5/10/20', /HEAL_ITEMS[\s\S]*?herb_small: 50[\s\S]*?herb_medium: 100[\s\S]*?herb_large: 200/.test(gd) && /ENERGY_ITEMS[\s\S]*?energy_small: 5[\s\S]*?energy_medium: 10[\s\S]*?energy_large: 20/.test(gd));
check('商店上架 6 种新道具', ['herb_small','herb_medium','herb_large','energy_small','energy_medium','energy_large'].every(id => maps.includes(id + ': { name:')));
check('前后端存档迁移补齐 PP', /refillPp\(m\)/.test(itemModel) && /ensureSaveShape\(/.test(itemStore));
check('服务端结算权威扣 PP（校验和含 ppUsed）', /dto\.ppUsed\[i\]/.test(itemSvc) && /\(d\.ppUsed \|\| \[\]\)\.join/.test(itemSvc));
check('服务端 useItem 支持新活力草/精力草', /isHealItem\(item\)/.test(itemSvc) && /isEnergyItem\(item\)/.test(itemSvc) && /restorePp\(/.test(itemSvc));
check('技能机学习后补满该槽 PP', /m\.pp\[dto\.slot\] = ppMax\(tm\.skill\)/.test(itemSvc));
check('引擎技能扣 PP、用尽拒绝并上报', /b\.ally\.pp\[idx\]/.test(itemEngine) && /使用次数已用尽/.test(itemEngine) && /ppUsed\[idx\]/.test(itemEngine) && /ppUsed,/.test(itemEngine));
check('引擎战斗内使用道具（服务端权威）', /useBattleItem\(item: string\)/.test(itemEngine) && /api\.useItem\(/.test(itemEngine));
check('战斗中 PP 不被自动存档提前回写', /saveForSubmit\(\): SaveData/.test(itemEngine) && /eng\.saveForSubmit\(\)/.test(read('web/src/App.tsx')));
check('道具使用同步当前 PP/HP 且服务端只接受消耗', /dto\.pp!\[i\]/.test(itemSvc) && /dto\.hp/.test(itemSvc) && /this\.ppUsed = \[\]/.test(itemEngine));
check('战斗主面板直接展示 4 技能与 PP', /skillbar-grid/.test(itemBattle) && /PP \{cur\}\/\{max\}/.test(itemBattle) && /pp-empty/.test(itemBattle));
check('右侧竖栏含换精灵/精灵球/道具/逃跑', ['rail-switch','rail-ball','rail-item','rail-run'].every(k => itemBattle.includes(k)));
check('选球与道具均为独立弹窗', /BallScreen/.test(itemBattle) && /ItemScreen/.test(itemBattle) && /choice-groups/.test(itemBattle));
check('背包按活力草系/精力草系分组并支持战斗外使用', /活力草系（回复生命）/.test(itemPanel) && /精力草系（全技能补次数）/.test(itemPanel) && /setUseItemMode\(id\)/.test(itemPanel));
check('新布局样式落地', ['.battle-layout', '.skillbar-grid', '.battle-rail', '.choice-pick'].every(k => itemStyles.includes(k)));

// 12) 移动端响应式（≤560px）
const mobileStyles = read('web/src/styles.css');
const mobileScript = fs.existsSync(path.join(__dirname, '_visual_mobile.js'))
  ? fs.readFileSync(path.join(__dirname, '_visual_mobile.js'), 'utf8') : '';
check('移动端媒体查询与战斗纵排布局', /@media \(max-width:560px\)/.test(mobileStyles)
  && /\.battle-layout\{ flex-direction:column/.test(mobileStyles)
  && /grid-template-columns:repeat\(4,1fr\)/.test(mobileStyles));
check('移动端弹窗脱离画框全屏显示', /\.switch-screen\{ position:fixed/.test(mobileStyles)
  && /\.overlay\.panel,\.pause-overlay\{ position:fixed/.test(mobileStyles));
check('移动端视觉验收脚本存在且含 375px 视口', /width: 375/.test(mobileScript)
  && /_mobile_battle\.png/.test(mobileScript) && /MOBILE CHECK/.test(mobileScript));
check('宽屏大窗口分级等比放大（zoom）', /@media \(min-width:980px\)\{ #app\{ zoom:1\.3/.test(mobileStyles)
  && /min-width:1280px\)\{ #app\{ zoom:1\.55/.test(mobileStyles)
  && /min-width:1600px\)\{ #app\{ zoom:1\.8/.test(mobileStyles));
check('宽屏大窗口视觉验收脚本存在', fs.existsSync(path.join(__dirname, '_visual_large.js')));
const appSource = read('web/src/App.tsx');
const appStyles = read('web/src/styles.css');
check('顶部栏与画框外页脚已移除（空间全给游戏）', !/className="topbar"/.test(appSource)
  && !/存档 v\{version\}/.test(appSource) && !/className="game-intro"/.test(appSource)
  && !/className="controls-help"/.test(appSource)
  && /玩法说明与品牌页脚已移除/.test(appSource));
const viewportMeta = read('web/index.html');
check('viewport 含 viewport-fit=cover 与 Apple 状态栏配置', /viewport-fit=cover/.test(viewportMeta)
  && /apple-mobile-web-app-capable/.test(viewportMeta));
check('iOS 安全区域 / 防缩放 / 防点击高亮', /env\(safe-area-inset-left\)/.test(appStyles)
  && /-webkit-tap-highlight-color:transparent/.test(appStyles)
  && /font-size:16px/.test(appStyles) && /-webkit-text-size-adjust/.test(appStyles));
check('平板区间与矮屏横屏断点', /@media \(min-width:561px\) and \(max-width:979px\)/.test(appStyles)
  && /@media \(max-height:500px\) and \(orientation:landscape\)/.test(appStyles));
check('canvas 按 devicePixelRatio 适配高分屏', /devicePixelRatio/.test(appSource)
  && /ctx\.setTransform\(dpr/.test(appSource));
check('多设备验收脚本覆盖 PC/Mac/iOS/Android/平板/横屏', (() => {
  const s = fs.existsSync(path.join(__dirname, '_visual_devices.js'))
    ? fs.readFileSync(path.join(__dirname, '_visual_devices.js'), 'utf8') : '';
  return ['pc1920','mac1440','ipad_portrait','ipad_landscape','ios','android','phone_landscape'].every(k => s.includes(k));
})());

// 13) 异常状态 + 属性相克可视化
const statusTypes = read('shared/types.ts');
const statusGd = read('shared/gamedata.ts');
const statusRules = read('shared/rules.ts');
const statusSvc = read('server/src/game/game.service.ts');
const statusEngine = read('web/src/game/engine.ts');
const statusUI = read('web/src/components/BattleUI.tsx');
const statusStyles = read('web/src/styles.css');
check('StatusId 类型与 Monster.status 字段', /export type StatusId = 'poison' \| 'paralysis' \| 'sleep'/.test(statusTypes)
  && /status\?: StatusId \| null/.test(statusTypes) && /statusTurns\?: number/.test(statusTypes));
check('三种异常状态定义（中毒/麻痹/睡眠）', ['poison:', 'paralysis:', 'sleep:'].every(k => statusGd.includes(k))
  && /STATUS_DEFS/.test(statusGd) && /STATUS_IDS/.test(statusGd));
check('技能配置化状态命中概率', (statusGd.match(/status: '(poison|paralysis|sleep)'/g) || []).length >= 8
  && (statusGd.match(/statusRate: 0\./g) || []).length >= 8);
check('状态规则：施加/清除/回合结算/行动阻断/速度', ['applyStatus(', 'clearStatus(', 'tickStatus(', 'statusBlocksAction(', 'speedFactor('].every(k => statusRules.includes(k)));
check('属性倍率可视化工具', /export function typeMultiplier\(/.test(statusRules) && /export function multiplierText\(/.test(statusRules));
check('解除道具三种与定义', ['cure_poison', 'cure_paralysis', 'cure_sleep'].every(id => gd.includes(id + ': { id:'))
  && /CURE_ITEMS/.test(statusGd) && /isCureItem/.test(statusGd));
check('商店上架三种解除道具', ['cure_poison', 'cure_paralysis', 'cure_sleep'].every(id => maps.includes(id + ': { name:')));
check('结算校验和纳入 allyStatus/allyStatusTurns', /d\.allyStatus \|\| 'none'/.test(statusSvc)
  && /d\.allyStatusTurns \|\| 0/.test(statusSvc) && /dto\.allyStatus \|\| 'none'/.test(statusEngine));
check('服务端权威写状态 + 解除道具', /applyStatus|isStatusId\(dto\.allyStatus\)/.test(statusSvc)
  && /cureTarget/.test(statusSvc) && /STATUS_DEFS\[cureTarget\]/.test(statusSvc));
check('引擎技能附加状态/回合结算/行动阻断', /tryInflictStatus\(/.test(statusEngine)
  && /tickStatus\(b\.enemy/.test(statusEngine) && /blockedByStatus\(/.test(statusEngine));
check('战斗 UI 状态徽章 + 技能倍率提示', /status-badge/.test(statusUI) && /skill-eff/.test(statusUI)
  && /monsterTypeMultiplier\(sk\.type/.test(statusUI) && /CURE_ORDER/.test(statusUI));
check('状态样式落地', ['.status-badge', '.skill-eff', 'status-paralysis'].every(k => statusStyles.includes(k)));

// ---- 道馆 BOSS 战（第四世代精灵 + 半血阶段切换 + 服务端权威首通奖励）----
const bossDef = read('shared/bosses.ts');
const bossGd = read('shared/gamedata.ts');
const bossDg = read('shared/dungeons.ts');
const bossTypes = read('shared/types.ts');
const bossSvc = read('server/src/game/game.service.ts');
const bossEngine = read('web/src/game/engine.ts');
const bossUI = read('web/src/components/BattleUI.tsx');
const bossApp = read('web/src/App.tsx');
const bossStyles = read('web/src/styles.css');
const bossIds = [...bossDef.matchAll(/^\s{2}(\w+):\s*\{\s*id:\s*'\1'/gm)].map(m => m[1]);
check('BOSS 配置定义且 id 唯一', bossIds.length >= 1 && new Set(bossIds).size === bossIds.length, { bossIds });
check('BOSS 物种/技能机/球均在白名单', /species:\s*30/.test(bossDef)
  && /tm_thunderstorm/.test(bossDef) && /ball_good/.test(bossDef)
  && /tm_thunderstorm:\s*\{/.test(bossGd) && /ball_good:\s*\{/.test(bossGd));
check('BOSS 半血阶段切换配置（hpMult/phase2At/phase2Skills）',
  /hpMult:\s*[\d.]+/.test(bossDef) && /phase2At:\s*0\.5/.test(bossDef) && /phase2Skills:/.test(bossDef)
  && /thunderstorm/.test(bossDef));
check('道馆副本存在且绑定 BOSS', /id: 'dojo'/.test(bossDg) && /bossId: 'thunder_dojo'/.test(bossDg) && /bossRate:/.test(bossDg));
check('道馆副本有独立场景图与解锁条件', /sceneDojo/.test(bossDg) && /unlockFlag: 'story:growth:read'/.test(bossDg));
check('类型层 BattleSettleDto 含 bossId、ExploreResult 携带 bossId、SettleResult 含 bossReward',
  /bossId\?: string/.test(bossTypes) && /bossReward\?:/.test(bossTypes) && /bossId\?: string/.test(bossTypes.split('ExploreResult')[1] || bossTypes));
check('BOSS 首通标记格式 boss:<id>:cleared', /boss:\$\{id\}:cleared/.test(bossDef) && /bossClearedFlag/.test(bossSvc));
check('服务端结算校验 BOSS 白名单与物种/等级', /isBossId\(dto\.bossId\)/.test(bossSvc)
  && /BOSS 身份不符/.test(bossSvc) && /bossDef\.species/.test(bossSvc));
check('服务端按 flag 发首通稀有奖励并防重复', /progress\.flags\.includes\(bossClearedFlag/.test(bossSvc)
  && /flags\.push\(bossClearedFlag/.test(bossSvc) && /isSkillMachineId\(rw\.tm\)/.test(bossSvc));
check('服务端探索按 bossRate 触发 BOSS 遭遇且物种由配置决定', /def\.bossId && isBossId/.test(bossSvc)
  && /rng\(\) < \(def\.bossRate/.test(bossSvc) && /bossDef \? \{ species: bossDef\.species \}/.test(bossSvc));
check('结算校验和仅 BOSS 战附加字段（兼容旧 E2E）', /d\.bossId \? base \+ '\|boss:'/.test(bossSvc)
  && /dto\.bossId \? base \+ '\|boss:'/.test(bossEngine));
check('引擎建立 BOSS 血量倍率与一阶段技能池', /startBattle\(speciesId: number, level: number, bossId\?: string, dungeonId\?: DungeonId\)/.test(bossEngine)
  && /normalHp \* boss\.hpMult/.test(bossEngine) && /boss\.phase1Skills/.test(bossEngine));
check('引擎半血切换二阶段技能池且仅触发一次', /maybeBossPhase2\(/.test(bossEngine)
  && /boss\.phase !== 1/.test(bossEngine) && /enemy\.skills = \[\.\.\.boss\.phase2Skills\]/.test(bossEngine));
check('前后端探索→战斗传递 bossId', /bossId: res\.encounter\.bossId/.test(bossApp) && /startBattle\(enc\.species, enc\.level, enc\.bossId, enc\.dungeonId\)/.test(bossApp));
check('战斗 UI 显示 BOSS 徽章/阶段与登场横幅', /boss-phase-tag/.test(bossUI) && /boss-intro/.test(bossUI) && /InfoBox m=\{enemy\} side="enemy" boss=/.test(bossUI));
check('BOSS 视觉样式落地', ['.battle-info.is-boss', '.boss-rage', '.boss-phase-tag', '.boss-intro'].every(k => bossStyles.includes(k)));
check('道馆图集映射 3 只独立格（sheet3 3x1）', (() => {
  const s3 = [...bossGd.matchAll(/\b(\d+):\s*\[(\d+),\s*(\d+),\s*3\]/g)].map(m => m[1]);
  return s3.length === 3 && ['28','29','30'].every(id => s3.includes(id));
})());

// MySQL 迁移 + 原子乐观锁（2026-11-25）
const mig = read('tools/migrate_local_to_mysql.js');
const mysqlE2e = read('docs/_e2e_mysql.js');
const storeSrc = read('server/src/common/store.ts');
const playerSrc = read('server/src/player/player.service.ts');
const envExample = read('server/.env.example');
check('迁移脚本拒绝覆盖 ai_anime 与系统库', /FORBIDDEN/.test(mig) && /ai_anime/.test(mig) && /CREATE DATABASE IF NOT EXISTS/.test(mig));
check('迁移脚本保留 uid/version/updatedAt 并做一致性比对', /updated_at/.test(mig) && /一致性比对/.test(mig) && /canonical\(/.test(mig));
check('存储层实现原子乐观锁 putSaveIfVersion', /putSaveIfVersion\(/.test(storeSrc) && /WHERE uid=\? AND version=\?/.test(storeSrc));
check('存档提交走原子锁且冲突返回 2001', /putSaveIfVersion\(uid, dto\.version/.test(playerSrc) && /ERR\.SAVE_CONFLICT/.test(playerSrc));
check('MySQL 专项 E2E 覆盖迁移/隔离/并发冲突', /ai_anime/.test(mysqlE2e) && /同版本并发只有一个写入成功/.test(mysqlE2e) && /2001/.test(mysqlE2e));
check('MySQL 配置模板指向独立业务库', /MYSQL_DATABASE=jingling_story/.test(envExample));

// 暂停菜单图标（2026-11-25）
const pauseMenu = read('web/src/components/PauseMenu.tsx');
const pauseIcons = read('web/src/components/PauseIcons.tsx');
const pauseStyles = read('web/src/styles.css');
check('暂停菜单使用语义化 SVG 图标组件', /PauseIcon/.test(pauseMenu) && /<svg/.test(pauseIcons)
  && /viewBox="0 0 24 24"/.test(pauseIcons));
check('暂停入口图标与功能一一对应', ['profile', 'team', 'bag', 'dex', 'story', 'quest', 'achievement', 'shop', 'save', 'help']
  .every(k => new RegExp(`icon:\\s*'${k}'`).test(pauseMenu)));
check('设置/关闭/退出/标题图标均已替换', /name=\{muted \? 'audioOff' : 'audioOn'\}/.test(pauseMenu)
  && /name="volume"/.test(pauseMenu) && /name="close"/.test(pauseMenu)
  && /name="exit"/.test(pauseMenu) && /name="pause"/.test(pauseMenu));
check('旧几何符号入口图标已移除', !/icon:\s*'[◈✦✚▤❖⚑★◉▣?]'/.test(pauseMenu));
check('SVG 图标样式落地', /\.pe-icon svg/.test(pauseStyles) && /\.ps-icon svg/.test(pauseStyles)
  && /\.pause-exit svg/.test(pauseStyles));
check('暂停入口图标无红色背景底', /\.pe-icon\{[^}]*background:transparent/.test(pauseStyles)
  && !/\.pe-icon\{[^}]*background:#fff0f0/.test(pauseStyles));
const pauseVisual = read('docs/_visual_pause.js');
check('暂停菜单图标视觉验收脚本存在', /entrySvgs/.test(pauseVisual) && /_pause_desktop\.png/.test(pauseVisual));

// 全局配色：靛蓝 + 青绿 + 冷米白（替代原红白精灵球风）
const themeHtml = read('web/index.html');
check('主题变量改为靛蓝/青绿', /--accent:#4f63c8/.test(pauseStyles) && /--accent2:#2f9e8f/.test(pauseStyles)
  && /冷米白底/.test(pauseStyles));
check('旧红白品牌色已从样式表移除', !/#e5484d|#ee5b5f|#cf3a40|#d94247|#b23a3f|#fff0f0|rgba\(229,72,77/.test(pauseStyles));
check('移动端主题色同步更新', /theme-color" content="#f3f5fa"/.test(themeHtml));

// 账号密码 + 账号下多角色隔离 + 左侧出战徽框（2026-11-25）
const appSrc = read('web/src/App.tsx');
const titleSrc = read('web/src/components/TitleScreen.tsx');
const railSrc = read('web/src/components/TeamRail.tsx');
const homeSrc = read('web/src/components/HomePanel.tsx');
const charE2e = read('docs/_e2e_characters.js');
const authCtrl = read('server/src/auth/auth.controller.ts');
const authSvc = read('server/src/auth/auth.service.ts');
const apiClient = read('web/src/api/client.ts');
const sharedTypes = read('shared/types.ts');
check('开始页只有一个开始游戏入口', /开始游戏/.test(titleSrc)
  && /!intro\.text\.includes\('新建角色'\)|!intro/.test(charE2e)
  && /setView\('account'\)/.test(titleSrc));
check('账号页必须账号密码登录或注册', /账号登录 \/ 注册/.test(titleSrc)
  && /请输入密码（至少 4 位）/.test(titleSrc) && /type="password"/.test(titleSrc)
  && /account-mode/.test(titleSrc) && /注册/.test(titleSrc) && /登录/.test(titleSrc));
check('登录后才出现角色选择与新建', /选择角色/.test(titleSrc) && /新建角色/.test(titleSrc)
  && /切换账号/.test(titleSrc) && /onAccountSubmit/.test(titleSrc)
  && /handleAccountSubmit/.test(appSrc) && /handleCreateCharacter/.test(appSrc));
check('刷新总是进入开始页并清除登录态（autostart 仅测试用）', /setStage\('title'\)/.test(appSrc)
  && /has\('autostart'\)/.test(appSrc) && /api\.logout\(\)/.test(appSrc)
  && /切换账号后刷新回开始页且无登录态/.test(charE2e));
check('角色归属改为服务端账号维度', !/jingling_characters/.test(appSrc)
  && !/from '\.\/game\/characters'/.test(appSrc) && /AccountCharacter/.test(appSrc)
  && /accountToken/.test(authSvc) && /ownerOf\(/.test(authSvc));
check('左上角出战徽框只显示当前精灵与顺序', /save\.team\[0\]/.test(railSrc)
  && /className="tr-order"/.test(railSrc) && !/tr-slot/.test(railSrc) && /<TeamRail/.test(appSrc));
check('场景欢迎语与三枚信息组件已删除', !/scene-greeting/.test(homeSrc) && !/scene-status/.test(homeSrc)
  && !/点击场景中的物件开始冒险/.test(homeSrc));
check('存储层区分账号与角色', /parentUid/.test(storeSrc) && /roleName/.test(storeSrc)
  && /listCharacters\(ownerUid/.test(storeSrc) && /findCharacter\(ownerUid/.test(storeSrc)
  && /deleteCharacter\(ownerUid/.test(storeSrc));
check('服务端提供注册/密码登录/角色隔离接口', /@Post\('register'\)/.test(authCtrl)
  && /@Get\('characters'\)/.test(authCtrl) && /@Post\('characters'\)/.test(authCtrl)
  && /@Post\('characters\/select'\)/.test(authCtrl) && /@Delete\('characters'\)/.test(authCtrl)
  && /passwordHash\(/.test(authSvc) && /dto\.legacy/.test(authSvc));
check('前端 API 覆盖账号与角色全链路', /register\(/.test(apiClient) && /accountLogin\(/.test(apiClient)
  && /listCharacters\(/.test(apiClient) && /createCharacter\(/.test(apiClient)
  && /selectCharacter\(/.test(apiClient) && /deleteCharacter\(/.test(apiClient)
  && /ACCOUNT_TOKEN_KEY/.test(apiClient));
check('共享类型定义账号角色模型', /RegisterDto/.test(sharedTypes) && /AccountCharacter/.test(sharedTypes)
  && /UserTokenPayload/.test(sharedTypes) && /legacy\?: boolean/.test(sharedTypes));
check('账号角色 E2E 覆盖隔离/错密码/刷新', /账号B只能看到自己的角色/.test(charE2e)
  && /错误密码无法登录/.test(charE2e) && /密码登录恢复账号A的角色列表/.test(charE2e)
  && /CHARACTER E2E/.test(charE2e));
check('账号/角色入口视觉层次落地', /account-head/.test(titleSrc) && /login-input/.test(titleSrc)
  && /role-create-grid/.test(titleSrc) && /preview-halo/.test(titleSrc)
  && /select-head/.test(titleSrc) && /char-order/.test(titleSrc)
  && /\.account-mode/.test(appStyles) && /\.role-create-grid/.test(appStyles)
  && /\.char-card/.test(appStyles));

// ---- 战斗系统深化：特性 / 天气（2026-11-30）----
const abilityGd = read('shared/gamedata.ts');
const abilityRules = read('shared/rules.ts');
const abilityEngine = read('web/src/game/engine.ts');
const abilityUI = read('web/src/components/BattleUI.tsx');
const abilityStyles = read('web/src/styles.css');
const abilityIds = [...abilityGd.matchAll(/^\s*(blaze|torrent|verdant|thunder|sturdy|swift|clarity|resonance):\s*\{\s*id:\s*'\1'/gm)].map(m => m[1]);
check('特性定义 8 种', abilityIds.length === 8, { count: abilityIds.length, ids: abilityIds });
const spAbBlock = (abilityGd.match(/SPECIES_ABILITIES[^=]*=\s*\{([\s\S]*?)\};/) || [])[1] || '';
const speciesAbilityLines = [...spAbBlock.matchAll(/\d+:\s*'(blaze|torrent|verdant|thunder|sturdy|swift|clarity|resonance)'/g)].map(m => m[1]);
check('SPECIES_ABILITIES 覆盖全部 43 只物种', speciesAbilityLines.length === 43, { count: speciesAbilityLines.length });
check('物种特性值均在 8 种定义内', speciesAbilityLines.every(a => abilityIds.includes(a)));
check('speciesAbility 缺省回退 resonance', /speciesAbility\(species[\s\S]{0,100}\|\|\s*'resonance'/.test(abilityGd));
const weatherIds = [...abilityGd.matchAll(/^\s*(clear|sun|rain|storm|sand|wind):\s*\{\s*id:\s*'\1'/gm)].map(m => m[1]);
check('天气定义 6 种（晴朗 + 5 修正）', weatherIds.length === 6, { count: weatherIds.length, ids: weatherIds });
check('天气增/减伤表存在（sun/rain/storm/sand/wind）',
  ['fire: 1.3', 'water: 1.3', 'thunder: 1.3', 'rock: 1.3', 'wind: 1.3'].every(s => abilityGd.includes(s)));
check('规则层有特性/天气倍率与种子选天气',
  /export function abilityBoost\(/.test(abilityRules) && /export function weatherBoost\(/.test(abilityRules)
  && /export function weatherForSeed\(/.test(abilityRules) && /export function guardMult\(/.test(abilityRules)
  && /export function fullMultiplier\(/.test(abilityRules));
check('calcDamage 与 typeMultiplier 共用 fullMultiplier',
  /fullMultiplier\(sk\.type, attacker\.species, defender\.species, weather/.test(abilityRules)
  && /export function typeMultiplier[\s\S]{0,200}fullMultiplier\(/.test(abilityRules));
check('澄明之心免疫异常状态', /isStatusImmune/.test(abilityRules) && /immuneStatus/.test(abilityGd)
  && /isStatusImmune\(target\)/.test(abilityEngine));
check('引擎演出统一走共享 calcDamage', /calcDamage\(attacker, defender, skillId, Math\.random, b\?\.weather, b\?\.terrain\)/.test(abilityEngine)
  && !/const atk = effectiveStats\(attacker\)\.atk/.test(abilityEngine));
check('战斗视图带 weather 且两处入口取世界天气', /weather: WeatherId/.test(abilityEngine)
  && (abilityEngine.match(/weather: worldWeatherAt\(Date\.now\(\)\)/g) || []).length === 2
  && !/weatherForSeed\(this\.battleSeed\)/.test(abilityEngine));
check('UI 显示特性信息与天气条', /(ability-line|info-ability)/.test(abilityUI) && /monsterAbility\(m\)/.test(abilityUI)
  && /weather-chip/.test(abilityUI) && /WEATHERS\[battle\.weather\]/.test(abilityUI));
check('技能卡倍率提示传入天气', /monsterTypeMultiplier\(sk\.type, ally, enemy, battle\.weather(, battle\.terrain)?\)/.test(abilityUI));
check('特性/天气样式落地（靛蓝青绿主题）', /\.ability-line/.test(abilityStyles) && /\.weather-chip/.test(abilityStyles)
  && /\.weather-chip\.weather-active/.test(abilityStyles));
const abAbTest = read('docs/_e2e_ability.js');
const abVisTest = read('docs/_visual_ability.js');
check('特性天气专项 E2E 与视觉脚本存在', /ABILITY WEATHER E2E/.test(abAbTest) && /ABILITY WEATHER VISUAL/.test(abVisTest));

// ---- 场地系统（2026-12-01）----
const terrainGd = read('shared/gamedata.ts');
const terrainRules = read('shared/rules.ts');
const terrainEngine = read('web/src/game/engine.ts');
const terrainUI = read('web/src/components/BattleUI.tsx');
const terrainDg = read('shared/dungeons.ts');
const terrainApp = read('web/src/App.tsx');
const terrainStyles = read('web/src/styles.css');
const terrainDefs = [...terrainGd.matchAll(/^\s*(plain|grass|shore|cave|frost|magma|bloom|dojo):\s*\{\s*id:\s*'\1'/gm)].map(m => m[1]);
check('场地定义 8 种', terrainDefs.length === 8, { count: terrainDefs.length, ids: terrainDefs });
const dungeonTerrainBlock = (terrainGd.match(/DUNGEON_TERRAIN[^=]*=\s*\{([\s\S]*?)\};/) || [])[1] || '';
const dungeonTerrainPairs = [...dungeonTerrainBlock.matchAll(/(\w+):\s*'(plain|grass|shore|cave|frost|magma|bloom|dojo)'/g)].map(m => m[1]);
check('13 副本场地映射', dungeonTerrainPairs.length === 13, { count: dungeonTerrainPairs.length, pairs: dungeonTerrainPairs });
check('terrainForDungeon 回退 plain', /terrainForDungeon[\s\S]{0,120}\|\|\s*'plain'/.test(terrainGd));
check('副本定义含 terrain 字段且 13 个都填', /terrain:\s*import\('\.\/gamedata'\)\.TerrainId/.test(terrainDg)
  && (terrainDg.match(/terrain:\s*'(plain|grass|shore|cave|frost|magma|bloom|dojo)'/g) || []).length === 13);
check('规则层场地增伤与先手函数', /export function terrainBoost\(/.test(terrainRules) && /export function terrainSpeed\(/.test(terrainRules));
check('fullMultiplier 含场地因子', /terrainBoost\(terrain, skillType\)/.test(terrainRules));
check('calcDamage/typeMultiplier 透传 terrain',
  /fullMultiplier\(sk\.type, attacker\.species, defender\.species, weather, terrain, attacker, defender\)/.test(terrainRules)
  && /export function typeMultiplier[\s\S]{0,400}attacker\?: Monster, defender\?: Monster/.test(terrainRules));
check('isFaster 纳入场地先手', /export function isFaster[\s\S]{0,240}terrainSpeed\(terrain, a\.species\)/.test(terrainRules));
check('战斗视图带 terrain 且两处入口设置', /terrain: TerrainId/.test(terrainEngine)
  && (terrainEngine.match(/terrain: terrainForDungeon\(/g) || []).length === 2);
check('引擎伤害与先手传入场地', /b\?\.weather, b\?\.terrain\)/.test(terrainEngine) && /turnOrder\(b\.ally, allySkillId \|\| 'tackle', b\.enemy, enemySkillId, b\.terrain\)/.test(terrainEngine));
check('startBattle 接 dungeonId', /startBattle\(speciesId: number, level: number, bossId\?: string, dungeonId\?: DungeonId\)/.test(terrainEngine));
check('App 探索传 dungeonId 到战斗', /dungeonId: currentDungeon\.current/.test(terrainApp) && /enc\.dungeonId\)/.test(terrainApp));
check('UI 显示场地条', /terrain-chip/.test(terrainUI) && /TERRAINS\[battle\.terrain\]/.test(terrainUI));
check('技能卡倍率提示传入场地', /monsterTypeMultiplier\(sk\.type, ally, enemy, battle\.weather, battle\.terrain\)/.test(terrainUI));
check('场地样式落地（靛蓝青绿主题）', /\.env-chip-stack/.test(terrainStyles) && /\.terrain-chip\.terrain-active/.test(terrainStyles));
const terrainE2e = read('docs/_e2e_terrain.js');
const terrainVis = read('docs/_visual_terrain.js');
check('场地专项 E2E 与视觉脚本存在', /TERRAIN E2E/.test(terrainE2e) && /TERRAIN VISUAL/.test(terrainVis));

// ---- 第五世代 + 熔火道馆（方向A，2026-11-30）----
const flameBosses = read('shared/bosses.ts');
const flameMaps = read('shared/maps.ts');
check('第五世代 3 只物种定义（31-33 炎凤链）', /31:\s*\{[^}]*name: '火苗灵'/.test(gd)
  && /32:\s*\{[^}]*name: '烈羽兽'/.test(gd) && /33:\s*\{[^}]*name: '焚天炎帝'/.test(gd));
check('第五世代进化链闭合（28→Lv28→29→Lv42→30 之外新链）',
  /31:[\s\S]{0,200}evolve: \{ lv: 28, to: 32 \}/.test(gd) && /32:[\s\S]{0,220}evolve: \{ lv: 42, to: 33 \}/.test(gd));
check('焰系高阶技能 solarflare/fireblade 已定义', /solarflare:\s*\{[^}]*power: 120/.test(gd) && /fireblade:\s*\{[^}]*power: 95/.test(gd));
check('第五世代技能机 2 种并上架商店',
  /tm_solarflare:\s*\{[^}]*skill: 'solarflare'/.test(gd) && /tm_fireblade:\s*\{[^}]*skill: 'fireblade'/.test(gd)
  && /tm_solarflare:\s*\{ name: '技能机·烈日/.test(flameMaps) && /tm_fireblade:\s*\{ name: '技能机·炎刃/.test(flameMaps));
check('第五世代图集 sheet4 + 场景图接入',
  /\/art\/spirits_flame\.png/.test(gd) && /sceneFlame:\s*'\/art\/scene_flame\.png'/.test(gd)
  && /31: \[0,0,4\], 32: \[1,0,4\], 33: \[2,0,4\]/.test(gd));
check('熔火道馆 BOSS 配置（Lv50/血3.4/半血换池/首通奖励）',
  /flame_dojo:\s*\{/.test(flameBosses) && /species: 33,\s*level: 50/.test(flameBosses)
  && /hpMult: 3\.4/.test(flameBosses) && /phase2At: 0\.5/.test(flameBosses)
  && /tm_solarflare/.test(flameBosses) && /ball: 'ball_best'/.test(flameBosses));
check('2 个新副本 ember/flame 存在，flame 挂 BOSS',
  /id: 'ember'/.test(dg) && /id: 'flame'/.test(dg) && /bossId: 'flame_dojo'/.test(dg));
check('剧情续章 ember_call/flame_triumph（stage 9/10）',
  /id: 'ember_call', stage: 9/.test(st) && /id: 'flame_triumph', stage: 10/.test(st)
  && /boss:flame_dojo:cleared/.test(st));
check('熔火素材生成脚本存在', /spirits_flame\.png/.test(read('docs/_gen_flame.js'))
  && /scene_flame\.png/.test(read('docs/_gen_flame.js')));

// ---- 方向B 战斗场景升级：伤害飘字 / 克制演出 / 镜头震动（2026-11-30）----
const engFx = read('web/src/game/engine.ts');
const fxFx = read('web/src/game/battleFx.ts');
const uiFx = read('web/src/components/BattleUI.tsx');
const appFx = read('web/src/App.tsx');
const cssFx = read('web/src/styles.css');
const visFx = read('docs/_visual_battle_fx.js');
check('BattleView 带 damageFx/shakeFx 字段', /damageFx:\s*\{[^}]*side:[^}]*kind:[^}]*eff:/.test(engFx)
  && /shakeFx:\s*\{[^}]*power:/.test(engFx));
check('引擎 spawnHitFx 按倍率判 eff 并触发震动', /const eff[^=]*= mult >= 2 \? 'super' : mult <= 0\.5 \? 'weak' : 'normal'/.test(engFx)
  && /mult >= 2 \? 1 : 0\.5/.test(engFx));
check('命中/治疗/敌方伤害三处均接入飘字', (engFx.match(/spawnHitFx\(/g) || []).length >= 4);
check('SkillFx 携带 mult 且拔群强化爆裂', /mult:\s*number/.test(fxFx) && /superHit = mult >= 2/.test(fxFx)
  && /const n = superHit \? 26 : 16/.test(fxFx));
check('spawnSkillFx 透传 monsterTypeMultiplier 结果', /monsterTypeMultiplier\(sk\.type, attacker, defender, b\.weather, b\.terrain\)/.test(engFx));
check('画布按 shakeFx 时间衰减做镜头震动', /b\.shakeFx/.test(appFx) && /const damp = \(1 - el \/ dur\)/.test(appFx)
  && /ctx\.translate\(shakeX, shakeY\)/.test(appFx));
check('BattleUI 渲染飘字与拔群/不佳徽章', /function DamageFloat/.test(uiFx) && /dmg-eff-super/.test(uiFx)
  && /dmg-eff-weak/.test(uiFx) && /<DamageFloat battle=\{battle\} \/>/.test(uiFx));
check('飘字样式落地（含移动端缩小）', /@keyframes dmgFloat/.test(cssFx) && /\.dmg-super \.dmg-num\{ font-size:40px/.test(cssFx)
  && /\.dmg-num\{ font-size:24px/.test(cssFx));
check('战斗演出视觉 E2E 脚本存在', /BATTLE FX VISUAL/.test(visFx));

// ---- 方向B 主界面场景升级：氛围层 + 地标精修（2026-11-30）----
const homeFx = read('web/src/components/HomePanel.tsx');
const ambFx = read('web/src/components/SceneAmbience.tsx');
const visHome = read('docs/_visual_home_scene.js');
check('SceneAmbience 组件存在且不吞点击', /aria-hidden="true"/.test(ambFx) && /const MOTES = \[/.test(ambFx)
  && /amb-sunbeam/.test(ambFx) && /amb-cloud/.test(ambFx) && /amb-mote/.test(ambFx));
check('HomePanel 接入氛围层且地标带 data-key', /import SceneAmbience/.test(homeFx) && /<SceneAmbience \/>/.test(homeFx)
  && /data-key=\{s\.key\}/.test(homeFx) && /animationDelay/.test(homeFx));
check('氛围动画与地标入场样式落地', /@keyframes ambFloat/.test(cssFx) && /@keyframes ambBeam/.test(cssFx)
  && /@keyframes ambCloudA/.test(cssFx) && /@keyframes spotEnter/.test(cssFx)
  && /\.scene-ambience\{[^}]*pointer-events:none/.test(cssFx));
check('已删顶部/底部信息组件未复活', !/\.scene-status\{/.test(cssFx) && !/\.scene-greeting\{/.test(cssFx)
  && !/scene-status|scene-greeting/.test(homeFx));
check('主界面场景视觉 E2E 脚本存在', /HOME SCENE VISUAL/.test(visHome));

// ---- 方向C 养成玩法扩充：羁绊 / 洗练 / 特性胶囊 / 技能回忆（2026-12-02）----
const cTypes = read('shared/types.ts');
const cRules = read('shared/rules.ts');
const cGd = read('shared/gamedata.ts');
const cMaps = read('shared/maps.ts');
const cStore = read('server/src/common/store.ts');
const cService = read('server/src/game/game.service.ts');
const cController = read('server/src/game/game.controller.ts');
const cApi = read('web/src/api/client.ts');
const cPanel = read('web/src/components/Panel.tsx');
const cApp = read('web/src/App.tsx');
const cModel = read('web/src/game/model.ts');
const cE2e = read('docs/_e2e_growth_expansion.js');
const cVis = read('docs/_visual_growth_expansion.js');
check('Monster 新增 bond / abilityOverride 字段', /bond\?: number/.test(cTypes)
  && /abilityOverride\?: import\('\.\/gamedata'\)\.AbilityId \| null/.test(cTypes));
check('方向C 三个权威 DTO 已定义', ['GrowthRerollDto','GrowthRerollResult','GrowthAbilityDto','GrowthAbilityResult','GrowthResetDto','GrowthResetResult']
  .every(t => new RegExp('interface ' + t).test(cTypes)));
check('成长道具与参数在共享数据层定义', ['reroll_stone','ability_capsule','forget_stone'].every(id => cGd.includes(id + ': { id:'))
  && /GROWTH_CONFIG = \{/.test(cGd) && /bondWinGain: 8/.test(cGd) && /export function isAbilityId/.test(cGd));
check('成长道具上架商店（服务端权威定价）', ['reroll_stone','ability_capsule','forget_stone']
  .every(id => new RegExp(id + ': \\{ name:').test(cMaps)));
check('规则层支持个体特性覆盖与羁绊加成', /export function monsterAbility/.test(cRules)
  && /export function bondAttackMult/.test(cRules) && /export function bondGuardMult/.test(cRules)
  && /export function gainBond/.test(cRules) && /export function rerollIv/.test(cRules)
  && /attacker\?: Monster, defender\?: Monster/.test(cRules));
check('先手判定纳入特性速度，异常免疫支持覆盖', /abilitySpeed\(a\)/.test(cRules)
  && /isStatusImmune\(m\)/.test(cRules));
check('存档读取兼容层补齐新字段', /function ensureSaveShape/.test(cStore)
  && /m\.abilityOverride = isAbilityId/.test(cStore) && /m\.bond = Number\.isFinite/.test(cStore)
  && /ensureSaveShape\(row\.data\)/.test(cStore));
check('前端 migrateSave 同步补齐新字段', /GROWTH_CONFIG, isAbilityId/.test(cModel)
  && /m\.abilityOverride = isAbilityId/.test(cModel));
check('服务端三大成长接口与战斗羁绊增长落地', /async rerollGrowth/.test(cService)
  && /async setGrowthAbility/.test(cService) && /async resetGrowthSkills/.test(cService)
  && /gainBond\(ally\)/.test(cService));
check('成长接口防篡改：洗练校验和 + 道具白名单扣除', /rerollPayload/.test(cService)
  && /checksum\(this\.rerollPayload\(dto\)\)/.test(cService)
  && (cService.match(/save\.bag\.(reroll_stone|ability_capsule|forget_stone) =/g) || []).length === 3);
check('控制器暴露 growth/reroll|ability|reset', ['growth/reroll','growth/ability','growth/reset']
  .every(route => cController.includes("@Post('" + route + "')")));
check('API 客户端接入三个成长请求', ['rerollGrowth(dto','setGrowthAbility(dto','resetGrowthSkills(dto']
  .every(s => cApi.includes(s)));
check('详情面板展示羁绊、特性、洗练锁定与技能回忆', /bond-row/.test(cPanel) && /bond-hearts/.test(cPanel)
  && /ability-override-badge/.test(cPanel) && /iv-lock/.test(cPanel)
  && /growth-btn/.test(cPanel) && /onResetSkills\?\.\(m\.id\)/.test(cPanel));
check('App 生成洗练种子与校验和并同步权威存档', /handleRerollGrowth/.test(cApp)
  && /checksum\(\[dto\.monsterId, lock\.join\(','\), dto\.seed\]\.join\('\|'\)\)/.test(cApp)
  && /onSetAbility=\{handleSetAbility\}/.test(cApp));
check('成长面板样式落地（含移动端触摸目标）', /\.bond-row\{/.test(cssFx) && /\.growth-btn\{/.test(cssFx)
  && /\.ability-pick-grid\{/.test(cssFx) && /\.iv-lock input\{/.test(cssFx)
  && /\.growth-btn\{ min-height:40px/.test(cssFx));
check('方向C 专项 E2E 与视觉脚本存在', /GROWTH EXPANSION E2E/.test(cE2e)
  && /GROWTH EXPANSION VISUAL/.test(cVis));

/* ===== 对战界面 3.0：技能表 / 2×2 指令栏 / 施法动画 ===== */
const ui3UI = read('web/src/components/BattleUI.tsx');
const ui3Css = read('web/src/styles.css');
const ui3Vis = read('docs/_visual_battle_ui3.js');
check('对战布局3.0：技能表与指令栏共用等高控制区', /className="battle-controls"/.test(ui3UI)
  && /battle-skillbar battle-actions/.test(ui3UI) && /<aside className={'battle-rail'/.test(ui3UI)
  && /\.battle-controls\{ flex:none; display:grid;/.test(ui3Css) && /align-items:stretch/.test(ui3Css));
check('指令栏改为 2×2 紧凑键且保留图标/全称/角标', /grid-template-columns:repeat\(2,minmax\(0,1fr\)\); grid-template-rows:repeat\(2,minmax\(0,1fr\)\)/.test(ui3Css)
  && /battle-rail \.rail-btn/.test(ui3Css) && /rail-ico/.test(ui3UI) && /rail-label/.test(ui3UI) && /rail-count/.test(ui3UI)
  && ['rail-switch', 'rail-ball', 'rail-item', 'rail-run'].every(c => ui3UI.includes(c)));
check('施法动画：场景脉冲 + 技能键描边高亮', /scene-casting/.test(ui3UI) && /skill-casting/.test(ui3UI)
  && /@keyframes sceneCastPulse/.test(ui3Css) && /@keyframes skillCastGlow/.test(ui3Css));
check('移动端指令栏四键横排且触摸目标达标', /grid-template-columns:repeat\(4,1fr\)/.test(ui3Css)
  && /min-height:54px/.test(ui3Css));
check('按钮质感升级：属性徽标/PP条/高光层/描边爆字', /data-type=\{t\.name\}/.test(ui3UI)
  && /--pp-pct/.test(ui3UI) && /data-type=\{bannerType\.name\}/.test(ui3UI)
  && /\.skill-nums::after/.test(ui3Css) && /battle-rail \.rail-btn::before/.test(ui3Css)
  && /skill-banner::after/.test(ui3Css) && /@keyframes dmgCrit/.test(ui3Css));
check('对战界面3.0专项视觉E2E已落地', /BATTLE UI 3.0 VISUAL/.test(ui3Vis)
  && /属性徽标文字/.test(ui3Vis) && /PP 进度变量/.test(ui3Vis)
  && /玻璃高光层/.test(ui3Vis) && /属性角标/.test(ui3Vis));

/* ===== 入口页：Agnes 背景 + 沉浸布局 ===== */
const titleUI = read('web/src/App.tsx');
const titleCss = read('web/src/styles.css');
const titleVis = read('docs/_visual_title.js');
check('入口页沉浸布局与 Agnes 背景图落地', /title-stage/.test(titleUI) && /title-frame/.test(titleUI)
  && /url\('\/art\/title_bg\.png'\)/.test(titleCss) && /\.frame\.title-frame/.test(titleCss));
check('登录注册卡片与按钮样式精修', /backdrop-filter:blur\(12px\)/.test(titleCss)
  && /\.login-input:focus/.test(titleCss) && /\.bigbtn\.primary:hover/.test(titleCss));
check('入口页专项视觉 E2E 已落地', /TITLE VISUAL/.test(titleVis));

/* ===== 方向D：剧情扩充 + 世界志 + 对话表现 ===== */
const dStory = read('shared/story.ts');
const dLore = read('shared/lore.ts');
const dWorld = read('web/src/components/WorldPanel.tsx');
const dDialog = read('web/src/components/Dialog.tsx');
const dApp2 = read('web/src/App.tsx');
const dAch = read('shared/achievements.ts');
const dStoryE2e = read('docs/_e2e_story.js');
const dStoryVis = read('docs/_visual_story.js');
const dWorldVis = read('docs/_visual_world.js');
const dVisCss = read('web/src/styles.css');
check('剧情 11/12 章（妖精秘境 + 终章）落地',
  /id: 'fairy_call', stage: 11/.test(dStory) && /id: 'starlight_vow', stage: 12/.test(dStory)
  && /story:fairy_call:read/.test(dStory) && /story:flame_triumph:read/.test(dStory)
  && /fairy_ball_good: 4/.test(dStory) && /fairy_ball_best: 5/.test(dStory));
check('剧情 13/14 章（孵化 + 竞技场终章）落地',
  /id: 'new_life', stage: 13/.test(dStory) && /id: 'together_again', stage: 14/.test(dStory)
  && /story:starlight_vow:read/.test(dStory) && /egg:hatched/.test(dStory)
  && /story:new_life:read/.test(dStory) && /s\.arena\?\.wins \|\| 0\) >= 10/.test(dStory)
  && /ball_best: 5/.test(dStory));
check('孵化写入 egg:hatched 剧情标记',
  /progress\.flags\.includes\('egg:hatched'\)/.test(cService));
check('剧情章节支持 NPC 立绘与场景字段',
  /portrait\?: string/.test(dStory) && /scene\?: string/.test(dStory)
  && /npc_fairy_elder\.png/.test(dStory) && /scene_fairy\.png/.test(dStory)
  && /portrait: def\.portrait, scene: def\.scene/.test(dStory));
check('服务端剧情发奖白名单含妖精球',
  /if \(r\.fairy_ball_good\)/.test(cService) && /if \(r\.fairy_ball_best\)/.test(cService));
check('剧情成就目标跟随章节总数', /goal: STORY_CHAPTERS\.length/.test(dAch) && /读完全部 \$\{STORY_CHAPTERS\.length\} 章/.test(dAch));
check('奖励文案覆盖三种妖精球',
  /高级妖球/.test(read('web/src/components/StoryPanel.tsx'))
  && /顶级妖球/.test(read('web/src/components/StoryPanel.tsx'))
  && /顶级妖球/.test(dApp2));
check('世界志数据 12 条四分类且解锁从存档推导',
  /LORE_ENTRIES: LoreEntry\[\]/.test(dLore) && /loreViews\(save: SaveData\)/.test(dLore)
  && /LORE_CATEGORIES/.test(dLore)
  && (dLore.match(/^\s*id: '[a-z_]+', category:/gm) || []).length >= 12);
check('世界志面板接入导航与暂停菜单',
  /<WorldPanel/.test(dApp2) && /n === 'world'/.test(dApp2)
  && /icon: 'world'/.test(read('web/src/components/PauseMenu.tsx'))
  && /case 'world'/.test(read('web/src/components/PauseIcons.tsx')));
check('对话支持 NPC 头像与章节场景背景',
  /scene\?: string/.test(dDialog) && /dialog-scene/.test(dDialog)
  && /dialogSceneIn/.test(dVisCss) && /dialogLineIn/.test(dVisCss)
  && /setDialogPortrait\(chapter\.portrait\)/.test(dApp2));
check('方向D专项 E2E 与视觉验收已落地',
  /STORY 14 CHAPTERS E2E/.test(dStoryE2e) && /WORLD LORE VISUAL/.test(dWorldVis)
  && /剧情对话/.test(dStoryVis));

/* ===== 全项目大检查：布局巡检 + 一致性修复 ===== */
const auditVis = read('docs/_visual_layout_audit.js');
const integrityE2e = read('docs/_e2e_integrity.js');
const auditCss = read('web/src/styles.css');
const auditApp = read('web/src/App.tsx');
check('剧情场景铺满整个画框且对话时隐藏暂停键',
  /\.dialog-scened\{ top:0; min-height:100%/.test(auditCss)
  && /\.frame\.dialog-active \.menu-in-frame\{ display:none/.test(auditCss)
  && /dialog\.length > 0 \? ' dialog-active'/.test(auditApp));
check('14 章全部配置场景插画', (dStory.match(/scene: '\/art\/scene_/g) || []).length >= 14);
check('进化后 PP 同步重置', /进化后技能池变化/.test(cRules) && /refillPp\(m\)/.test(cRules));
check('图鉴成就目标与物种总数同源', /SPECIES_TOTAL/.test(read('shared/achievements.ts'))
  && /goal: SPECIES_TOTAL/.test(read('shared/achievements.ts')));
check('进化终点表从物种表动态推导', /EVOLVE_TARGETS/.test(read('shared/achievements.ts')));
check('剧情失败分支清空 reading 防按钮锁死',
  /setReading\(null\); showToast\(r\.message/.test(auditApp));
check('任务/剧情奖励类型统一 QuestReward',
  /reward: import\('\.\/quests'\)\.QuestReward/.test(cTypes));
check('布局巡检与一致性专项 E2E 已落地',
  /LAYOUT AUDIT/.test(auditVis) && /INTEGRITY E2E/.test(integrityE2e));

/* ===== 首页纯净布局：无标题卡 + 副本横幅 + Toast 下沉 ===== */
const homeComp = read('web/src/components/HomePanel.tsx');
const dsComp = read('web/src/components/DungeonSelect.tsx');
const toastComp = read('web/src/components/Toast.tsx');
const homeTitleVis = read('docs/_visual_home_title.js');
check('首页已移除冒险标题卡，回归纯场景+热点',
  !/adventure-card/.test(homeComp) && !/adv-seal|adv-goal|adv-portrait/.test(homeComp)
  && !/\.adventure-card\{/.test(auditCss) && /scene-spot/.test(homeComp));
check('手机首页改方屏', /\.frame\.home\{ aspect-ratio:1\/1/.test(auditCss));
check('副本选择页换天空横幅且移除 HUD/队伍徽章挤压',
  /ART\.sceneSky/.test(dsComp) && /className="ds-seal"/.test(dsComp)
  && /\(stage === 'home' \|\| stage === 'dungeon'\)/.test(auditApp)
  && /stage === 'dungeon' && !inBattle/.test(auditApp));
check('面板打开时 Toast 下沉不遮挡标题',
  /docked \? ' toast-docked'/.test(toastComp) && /toast\.toast-docked\{ top:auto; bottom:12px/.test(auditCss)
  && /docked=\{!!\(panel \|\| questOpen/.test(auditApp));
check('首屏标题专项视觉 E2E 已落地', /HOME TITLE VISUAL/.test(homeTitleVis));

/* ===== 视觉 2.0 · 墨海手记统一设计系统 ===== */
const v2Css = read('web/src/styles.css');
const v2App = read('web/src/App.tsx');
const v2Panel = read('web/src/components/Panel.tsx');
const hasArt = f => fs.existsSync(path.join(__dirname, '..', 'web', 'public', 'art', f));
check('Agnes 生成的水墨入口图与战斗背景已落地',
  hasArt('title_bg_ink.png') && (hasArt('battle_bg_ink.png') || hasArt('battle_bg_anime.png'))
  && /title_bg_ink\.png/.test(v2Css) && /(?:battle_bg_ink|battle_bg_anime)\.png/.test(v2App));
check('墨海手记设计系统覆盖全局与全部页面',
  /视觉 2\.0 · 墨海手记/.test(v2Css) && /--font-kai/.test(v2Css)
  && /\.panel-head::before\{ content:'灵'/.test(v2Css)
  && /\.ds-card-shade/.test(v2Css) && /\.battle-rail\{/.test(v2Css)
  && /\.pause-grid \.pause-entry:nth-child/.test(v2Css));
check('队伍空状态改为绘本引导卡', /team-empty-hint/.test(v2Panel) && /\.team-empty-hint\{/.test(v2Css));
check('素材生成脚本走 Agnes 平台模型',
  /_agnes_dual/.test(read('docs/_gen_visual2.js')) && /agnes-image-2\.5-flash/.test(read('docs/_agnes_dual.js')));

/* ===== 单屏适配：全页面无需滚动 ===== */
const v3Css = read('web/src/styles.css');
const v3Title = read('web/src/components/TitleScreen.tsx');
const v3NoScroll = read('docs/_visual_noscroll.js');
const v3HomeTitle = read('docs/_visual_home_title.js');
check('视口缩放变量与 zoom 倍率同源',
  /:root\{ --vs:1; \}/.test(v3Css) && /min-width:1600px\)\{ :root\{ --vs:1\.8/.test(v3Css)
  && /#app\{ height:calc\(100dvh \/ var\(--vs\)\)/.test(v3Css));
check('页面禁止滚动且画框用 flex 占满剩余空间',
  /html,body\{ height:100%; overflow:hidden; \}/.test(v3Css)
  && /\.frame,\.frame\.home,\.frame\.dungeons,\.frame\.battle-bg-wrap,\.frame\.title-frame\{/.test(v3Css));
check('入口页重做为横排品牌与诗意引入',
  /className="title-brand"/.test(v3Title) && /className="title-divider"/.test(v3Title)
  && /className="title-lead"/.test(v3Title) && /\.title-brand\{/.test(v3Css));
check('单屏无滚动专项与旧断言已同步',
  /NO-SCROLL CHECK/.test(v3NoScroll) && /移动端首页占满视口且无需滚动/.test(v3HomeTitle));

/* ===== 男女主立绘：晴空绘本 · 日系手绘便装冒险家 ===== */
const inkData = read('shared/gamedata.ts');
const inkE2e = read('docs/_e2e_portrait.js');
const inkGen = read('docs/_gen_trainers_sky.js');
check('晴空绘本男女主立绘素材已落地',
  hasArt('trainer_male_sky.png') && hasArt('trainer_female_sky.png'));
check('ART 映射已切换到晴空绘本立绘',
  /trainerMaleAnime: '\/art\/trainer_male_sky\.png'/.test(inkData)
  && /trainerFemaleAnime: '\/art\/trainer_female_sky\.png'/.test(inkData));
check('立绘生成脚本走 Agnes 平台模型',
  /_agnes_dual/.test(inkGen) && /agnes-image-2\.5-flash/.test(read('docs/_agnes_dual.js')));
check('立绘 E2E 断言已同步到新素材',
  // 阶段 4 B 方案把立绘换成 anime_b 版，E2E 断言已同步为兼容 sky/anime_b 的匹配
  /trainer_male_\(anime_b\|sky\)/.test(inkE2e)
  && /trainer_female_\(anime_b\|sky\)/.test(inkE2e)
  && /trainer_female_\(b_portrait\|sky\)/.test(inkE2e));

/* ===== 视觉 3.0 · 晴空绘本：与吉卜力场景/萌系精灵统一 ===== */
const skyCss = read('web/src/styles.css');
const skyApp = read('web/src/App.tsx');
const skyGen = read('docs/_gen_sky_visual.js');
const skyTitleVis = read('docs/_visual_title.js');
const skyHomeVis = read('docs/_visual_home_title.js');
check('晴空绘本入口与对战素材已落地',
  hasArt('title_bg_sky.png') && (hasArt('battle_bg_sky.png') || hasArt('battle_bg_anime.png'))
  && /title_bg_sky\.png/.test(skyCss) && /(?:battle_bg_sky|battle_bg_anime)\.png/.test(skyCss));
check('晴空绘本覆盖层落地且置于视觉2.0之后',
  /视觉 3\.0 · 晴空绘本/.test(skyCss) && /--font-story/.test(skyCss)
  && skyCss.indexOf('视觉 3.0 · 晴空绘本') > skyCss.indexOf('视觉 2.0 · 墨海手记')
  && /\.panel-head::before\{ content:'精'/.test(skyCss)
  && /\.battle-bg\{ background-image:url\('\/art\/(?:battle_bg_sky|battle_bg_anime)\.png'\)/.test(skyCss));
check('晴空绘本素材走 Agnes 平台模型',
  /_agnes_dual/.test(skyGen) && /agnes-image-2\.5-flash/.test(read('docs/_agnes_dual.js')));
check('视觉断言已同步到晴空绘本风格',
  /title_bg\(\?:_ink\|_sky\)\?/.test(skyTitleVis)
  && /首页不再渲染冒险标题卡/.test(skyHomeVis));

/* ===== 入口面板优化：无气泡 / 记住登录 / 删除角色按钮 ===== */
const entrySrc = read('web/src/components/TitleScreen.tsx');
const entryApp = read('web/src/App.tsx');
const entryApi = read('web/src/api/client.ts');
const entryCss = read('web/src/styles.css');
check('登录注册页已删除三个功能气泡',
  !/account-perks/.test(entrySrc) && !/独立角色/.test(entrySrc)
  && !/云端存档/.test(entrySrc) && !/多端同步/.test(entrySrc));
check('记住登录态：启动用账号token恢复并直达选角',
  /accountMe\(\)/.test(entryApi) && /api\.accountMe\(\)/.test(entryApp)
  && /getAccountToken\(\)/.test(entryApp) && !/if \(!auto\) api\.logout\(\)/.test(entryApp)
  && /登录后自动记住/.test(entrySrc));
check('角色选择页有醒目删除按钮与二次确认',
  /char-del-confirm/.test(entrySrc) && /确认删除/.test(entrySrc)
  && /删除角色/.test(entrySrc) && /char-del\{/.test(entryCss)
  && /onDelete\(c\.name\)/.test(entrySrc));
check('登录面板已删除账号名/密码红色气泡标签',
  !/<span className="field-tag">/.test(entrySrc)
  && /placeholder="请输入账号名"/.test(entrySrc)
  && /placeholder="请输入密码（至少 4 位）"/.test(entrySrc));

/* ===== 全设备适配：矮屏压缩 / 不可滚动画框 / 跨视口探针 ===== */
const adaptCss = read('web/src/styles.css');
const adaptProbe = read('docs/_visual_adaptive_all.js');
check('入口卡片矮屏可滚动兜底且不再裁切按钮',
  /全设备自适应加固/.test(adaptCss)
  && /\.title-card\{ max-height:calc\(100% - 20px\) !important; overflow-x:hidden !important; overflow-y:auto !important/.test(adaptCss));
check('装饰伪元素不再制造可滚动区域（clip 而非 hidden）',
  /\.title-screen\{ overflow:hidden !important; overflow:clip !important; \}/.test(adaptCss)
  && /\.frame\.title-frame\{ overflow:hidden !important; overflow:clip !important; \}/.test(adaptCss));
check('按 zoom 倍率分档的矮屏间距压缩已落地',
  /max-height:864px\) and \(min-width:1600px\)/.test(adaptCss)
  && /max-height:744px\) and \(min-width:1280px\)/.test(adaptCss)
  && /max-height:500px\) and \(max-width:979px\)/.test(adaptCss)
  && /max-height:430px\) and \(max-width:979px\)/.test(adaptCss));
check('全设备适配探针覆盖多视口多页面态',
  /ADAPTIVE AUDIT/.test(adaptProbe)
  && /横屏手机812x375/.test(adaptProbe) && /小手机375x667/.test(adaptProbe)
  && /选角页/.test(adaptProbe) && /卡片内容被裁/.test(adaptProbe));

/* ===== 对战场景双精灵对峙立绘 + 技能面板压缩 ===== */
const fightSrc = read('web/src/components/BattleUI.tsx');
const fightCss = read('web/src/styles.css');
const fightVis = read('docs/_visual_battle_fighters.js');
check('教程内置到暂停菜单说明面板',
  /key: 'help'/.test(read('web/src/components/PauseMenu.tsx'))
  && /name === 'help'/.test(read('web/src/components/Panel.tsx'))
  && /玩法说明/.test(read('web/src/components/Panel.tsx')));
check('战斗场景已渲染敌我双方精灵立绘',
  /battle-fighters/.test(fightSrc) && /fighter-enemy/.test(fightSrc) && /fighter-ally/.test(fightSrc)
  && /SpiritArt species=\{enemy\.species\}/.test(fightSrc) && /SpiritArt species=\{ally\.species\}/.test(fightSrc));
check('立绘带施法/受击朝向动画与平台阴影',
  /fighterCast/.test(fightCss) && /fighterHit/.test(fightCss)
  && /fighter-platform/.test(fightCss) && /info-ability/.test(fightSrc));
check('信息框紧凑化：移除重复头像、特性改图标',
  /className="info-name"/.test(fightSrc) && !/SpiritArt species=\{m\.species\} size=\{30\}/.test(fightSrc)
  && /\.info-ability/.test(fightCss));
check('技能面板压缩且双精灵视觉 E2E 已固化',
  /skillbar-tip\{ display:none/.test(fightCss) && /BATTLE FIGHTERS VISUAL/.test(fightVis)
  && /双方精灵立绘已渲染/.test(fightVis) && /场景主导于技能面板/.test(fightVis));
check('canvas 不再绘制旧精灵（避免双份精灵与被消息框压住）',
  !/drawBattleSpirit/.test(appSource) && /fighterAt\('\.fighter-ally'/.test(appSource)
  && /fighterAt\('\.fighter-enemy'/.test(appSource));
check('技能特效带显式施法方并对齐 DOM 立绘',
  /caster:\s*'ally'\s*\|\s*'enemy'/.test(read('web/src/game/battleFx.ts'))
  && /power: sk\.power, caster/.test(read('web/src/game/engine.ts'))
  && /fx\.caster === 'ally'/.test(appSource));
check('精灵遮挡审计已固化为 E2E（7 视口 × 5 断言）',
  /BATTLE OVERLAP AUDIT/.test(read('docs/_battle_overlap.js'))
  && /精灵图集元素恰好 3 个/.test(read('docs/_battle_overlap.js'))
  && /精灵与信息框\/消息框\/技能面板\/图标无遮挡/.test(read('docs/_battle_overlap.js')));

/* ---- 每日任务 + 天空竞技场（内容扩充 2026-12-04）---- */
const dailiesSrc = read('shared/dailies.ts');
const arenaSrc = read('shared/arena.ts');
const dailyPanelSrc = read('web/src/components/DailyPanel.tsx');
const arenaPanelSrc = read('web/src/components/ArenaPanel.tsx');
const dailyGameSrc = read('web/src/game/engine.ts');
const pauseSrc = read('web/src/components/PauseMenu.tsx');
const dailyLogicE2E = read('docs/_e2e_daily_arena_logic.js');
const dailyHttpE2E = read('docs/_e2e_daily_arena.js');
check('每日任务数据层定义完整',
  /DAILIES: DailyDef\[\]/.test(dailiesSrc) && /dateKey/.test(dailiesSrc)
  && /DailyCounter/.test(dailiesSrc) && /dailyClaimableCount/.test(dailiesSrc));
check('竞技场 AI 阵容与积分规则定义完整',
  /ARENA_OPPONENTS/.test(arenaSrc) && /ARENA_SHOP/.test(arenaSrc)
  && /ARENA_DAILY_LIMIT/.test(arenaSrc) && /arenaOpponent/.test(arenaSrc));
check('存档新增 daily/arena 字段且跨天重置',
  /daily\?: \{/.test(read('shared/types.ts')) && /arena\?: \{/.test(read('shared/types.ts'))
  && /dateKey\(\)/.test(read('server/src/common/store.ts')) && /跨天清零/.test(read('server/src/common/store.ts')));
check('服务端权威埋点与竞技场接口落地',
  /bumpDaily\(save, 'win'\)/.test(read('server/src/game/game.service.ts'))
  && /bumpDaily\(save, 'explore'\)/.test(read('server/src/game/game.service.ts'))
  && /claimDaily/.test(read('server/src/game/game.service.ts'))
  && /challengeArena/.test(read('server/src/game/game.service.ts'))
  && /exchangeArena/.test(read('server/src/game/game.service.ts')));
check('暂停菜单含每日任务/竞技场入口',
  /key: 'daily'/.test(pauseSrc) && /key: 'arena'/.test(pauseSrc)
  && /dailyClaimable/.test(pauseSrc));
check('每日任务/竞技场面板已实现',
  /allDailyViews/.test(dailyPanelSrc) && /dailyTimeLeft/.test(dailyPanelSrc)
  && /arenaView/.test(arenaPanelSrc) && /arena-challenge/.test(arenaPanelSrc)
  && /arena-shop/.test(arenaPanelSrc));
check('竞技场战斗走独立结算避免刷资源',
  /startArenaBattle/.test(dailyGameSrc) && /onArenaResult/.test(dailyGameSrc)
  && /竞技场挑战不可逃跑/.test(dailyGameSrc));
check('每日任务竞技场专项 E2E 已固化',
  /DAILY \/ ARENA LOGIC E2E/.test(dailyLogicE2E) && /DAILY ARENA E2E/.test(dailyHttpE2E)
  && /竞技积分按胜利累计/.test(dailyHttpE2E) && /第 5 次挑战被限次拒绝/.test(dailyHttpE2E)
  && /真实UI竞技场挑战后本地与服务端积分一致/.test(dailyHttpE2E));
check('存档提交冲突时整体同步权威存档（防结算结果被覆盖）',
  /r\.conflict && r\.result/.test(appSource)
  && /eng\.applySave\(r\.result\.data, r\.result\.version\)/.test(appSource));

/* ---- 命中率系统（2026-12-07）---- */
const rulesSrc = read('shared/rules.ts');
const engineSrc = read('web/src/game/engine.ts');
const battleUISrc = read('web/src/components/BattleUI.tsx');
const cssSrc = read('web/src/styles.css');
const accLogicPath = path.join(__dirname, '_e2e_accuracy_logic.js');
const accUiPath = path.join(__dirname, '_e2e_accuracy_ui.js');
check('命中判定函数已实现（hitChance / rollHit）',
  /export function hitChance/.test(rulesSrc) && /export function rollHit/.test(rulesSrc));
check('命中率下限 55 / 上限 100 / acc>=100 必中',
  /Math\.max\(55, Math\.min\(100/.test(rulesSrc) && /sk\.acc >= 100\) return 100/.test(rulesSrc));
check('连续两次未命中后保底必中',
  /missStreak >= 2\) return 100/.test(rulesSrc));
check('引擎双方出手均接入命中判定',
  /resolveHit\(b\.ally, b\.enemy, sid, 'ally'\)/.test(engineSrc)
  && /resolveHit\(b\.enemy, b\.ally, sid, 'enemy'\)/.test(engineSrc));
check('MISS 分支不结算伤害且消耗回合',
  /this\.showMiss\('enemy'\)/.test(engineSrc) && /this\.showMiss\('ally'\)/.test(engineSrc)
  && /没有命中/.test(engineSrc));
check('MISS 飘字 UI 与样式已实现',
  /MissFloat/.test(battleUISrc) && /miss-float/.test(battleUISrc) && /\.miss-float/.test(cssSrc));
check('帮助面板说明命中率与保底',
  /命中率/.test(panelSrc) && /连续两次未命中后，第三次必定命中/.test(panelSrc));
check('命中率专项 E2E 已固化',
  fs.existsSync(accLogicPath) && fs.existsSync(accUiPath)
  && /ACCURACY LOGIC E2E/.test(fs.readFileSync(accLogicPath, 'utf8'))
  && /ACCURACY UI E2E/.test(fs.readFileSync(accUiPath, 'utf8')));

/* ---- 精灵蛋孵化（2026-12-07 · 内容扩充）---- */
const eggsSrc = read('shared/eggs.ts');
const typesSrc = read('shared/types.ts');
const ctrlSrc = read('server/src/game/game.controller.ts');
const eggPanelSrc = read('web/src/components/EggPanel.tsx');
const eggLogicPath = path.join(__dirname, '_e2e_egg_logic.js');
const eggHttpPath = path.join(__dirname, '_e2e_egg.js');
const eggUiPath = path.join(__dirname, '_e2e_egg_ui.js');
check('精灵蛋数据层定义 4 种蛋',
  (eggsSrc.match(/^\s{2}\w+_egg:\s*\{/gm) || []).length === 4
  && /MAX_EGGS = 6/.test(eggsSrc) && /EGG_DROP_RATE = 0\.08/.test(eggsSrc));
check('蛋池物种均在图鉴内且步数合理',
  /need: 8/.test(eggsSrc) && /need: 14/.test(eggsSrc) && /pool: \[21, 24, 27, 31\]/.test(eggsSrc));
check('存档结构含 eggs 与孵化 DTO',
  /eggs\?: EggItem\[\]/.test(typesSrc) && /interface EggHatchDto/.test(typesSrc) && /interface EggHatchResult/.test(typesSrc));
check('存档读取补齐并裁剪精灵蛋',
  /isEggId\(e\.egg\)/.test(storeSrc) && /slice\(0, MAX_EGGS\)/.test(storeSrc));
check('探索推进步数并可按种子掉蛋',
  /tickEggs\(save\)/.test(read('server/src/game/game.service.ts'))
  && /maybeDropEgg\(save, dto\.seed\)/.test(read('server/src/game/game.service.ts')));
check('服务端孵化接口与路由已接通',
  /async hatchEgg/.test(read('server/src/game/game.service.ts')) && /@Post\('egg\/hatch'\)/.test(ctrlSrc));
check('孵化工坊面板与暂停菜单入口已实现',
  /EGGS\[e\.egg\]/.test(eggPanelSrc) && /key: 'egg'/.test(pauseSrc) && /eggReady/.test(pauseSrc));
check('帮助面板说明精灵蛋玩法',
  /精灵蛋/.test(panelSrc) && /孵化/.test(panelSrc));
check('精灵蛋专项 E2E 已固化',
  fs.existsSync(eggLogicPath) && fs.existsSync(eggHttpPath) && fs.existsSync(eggUiPath)
  && /EGG LOGIC E2E/.test(fs.readFileSync(eggLogicPath, 'utf8'))
  && /EGG E2E/.test(fs.readFileSync(eggHttpPath, 'utf8'))
  && /EGG UI E2E/.test(fs.readFileSync(eggUiPath, 'utf8')));

/* ---- MySQL 备份 / 回滚预案（2026-12-07 · 运维）---- */
const bakPath = path.join(__dirname, '..', 'server', 'scripts', 'db-backup.js');
const resPath = path.join(__dirname, '..', 'server', 'scripts', 'db-restore.js');
const bakDoc = path.join(__dirname, 'MySQL备份回滚预案.md');
const bakTest = path.join(__dirname, '_e2e_db_backup.js');
const bakSrc = fs.existsSync(bakPath) ? fs.readFileSync(bakPath, 'utf8') : '';
const resSrc = fs.existsSync(resPath) ? fs.readFileSync(resPath, 'utf8') : '';
check('备份脚本存在且使用一致性快照', /--single-transaction/.test(bakSrc) && /--routines/.test(bakSrc));
check('备份脚本密码走 MYSQL_PWD 而非命令行', /MYSQL_PWD/.test(bakSrc) && !/--password=/.test(bakSrc));
check('恢复脚本要求显式 --yes 且校验 sha256', /--yes/.test(resSrc) && /verifyBackup/.test(resSrc) && /校验和不符/.test(resSrc));
check('备份产物目录已加入 .gitignore', /server\/backups\//.test(read('.gitignore')));
check('备份回滚预案文档完整（演练/决策表/自检）',
  fs.existsSync(bakDoc) && /演练步骤/.test(fs.readFileSync(bakDoc, 'utf8'))
  && /回滚决策表/.test(fs.readFileSync(bakDoc, 'utf8')) && /RPO/.test(fs.readFileSync(bakDoc, 'utf8')));
check('备份预案专项 E2E 已固化',
  fs.existsSync(bakTest) && /DB BACKUP E2E/.test(fs.readFileSync(bakTest, 'utf8')));

/* ---- 战斗体验打磨（2026-12-07 · 包1）---- */
const battleUxSrc = read('web/src/components/BattleUI.tsx');
const battleUxE2E = path.join(__dirname, '_e2e_battle_ux.js');
check('技能卡显示当前命中率与保底必中',
  /hitChance\(ally, enemy, sid, battle\.allyMissStreak, battle\.weather\)/.test(battleUxSrc)
  && /skill-acc/.test(battleUxSrc) && /guaranteed \? '必中'/.test(battleUxSrc));
check('连续落空保底提示已渲染',
  /pity-hint/.test(battleUxSrc) && /下一击必中/.test(battleUxSrc));
check('演出速度切换与跳过按钮已接线',
  /fx-speed-btn/.test(battleUxSrc) && /fx-skip-btn/.test(battleUxSrc)
  && /toggleFxSpeed/.test(engineSrc) && /skipFx/.test(engineSrc));
check('引擎定时器统一走速度控制器',
  /private later\(/.test(engineSrc) && /this\.later\(/.test(engineSrc));
check('战斗体验专项 E2E 已固化',
  fs.existsSync(battleUxE2E) && /BATTLE UX E2E/.test(fs.readFileSync(battleUxE2E, 'utf8')));

/* ---- 精灵蛋稀有度（2026-12-07 · 包2a）---- */
const eggRaritySrc = read('shared/eggs.ts');
check('四种蛋均配置稀有度 1~3',
  (eggRaritySrc.match(/rarity: [123], need:/g) || []).length === 4
  && /rarity: 1 \| 2 \| 3/.test(eggRaritySrc));
check('稀有度星级工具函数已提供', /export function eggStars/.test(eggRaritySrc));
check('蛋卡展示稀有度星级',
  /eggStars\(def\.rarity\)/.test(eggPanelSrc) && /egg-rarity rarity-/.test(eggPanelSrc)
  && /\.egg-rarity\.rarity-3/.test(read('web/src/styles.css')));

/* ---- 暖石孵化加速（2026-12-07 · 包2b）---- */
const warmSvc = read('server/src/game/game.service.ts');
const warmCtrl = read('server/src/game/game.controller.ts');
const warmClient = read('web/src/api/client.ts');
check('暖石道具已定义并上架商店',
  /warm_stone:\s*\{ id: 'warm_stone'/.test(read('shared/gamedata.ts'))
  && /warm_stone:\s*\{ name: '暖石/.test(read('shared/maps.ts')));
check('暖石 DTO 与权威接口已定义',
  /EggWarmDto/.test(read('shared/types.ts')) && /async warmEgg/.test(warmSvc)
  && /@Post\('egg\/warm'\)/.test(warmCtrl));
check('暖石服务端权威校验（库存/完成/伪造）',
  /applyWarmStone\(egg\)/.test(warmSvc) && /WARM_STONE_ID\] \|\| 0\) < 1/.test(warmSvc)
  && /eggReady\(egg\)/.test(warmSvc));
check('暖石前端接线完成',
  /async warmEgg/.test(warmClient) && /onWarm=\{handleWarmEgg\}/.test(read('web/src/App.tsx'))
  && /egg-warm/.test(eggPanelSrc));
check('暖石与稀有度专项 E2E 已固化',
  /EGG WARM LOGIC E2E/.test(read('docs/_e2e_egg_warm_logic.js'))
  && /EGG WARM E2E/.test(read('docs/_e2e_egg_warm.js'))
  && /EGG WARM UI E2E/.test(read('docs/_e2e_egg_warm_ui.js')));

/* ---- 竞技场赛季与周榜（2026-12-07 · 包2d）---- */
const seasonArena = read('shared/arena.ts');
const seasonSvc = read('server/src/game/game.service.ts');
const seasonStore = read('server/src/common/store.ts');
check('赛季周键与里程碑定义',
  /export function seasonWeekKey/.test(seasonArena) && /SEASON_MILESTONES/.test(seasonArena)
  && /export function seasonMilestone/.test(seasonArena));
check('周榜与名次函数已定义',
  /export function leaderboard/.test(seasonArena) && /export function playerRank/.test(seasonArena)
  && /leaderboard: leaderboard\(save\)/.test(seasonArena));
check('赛季存档字段与跨周清零',
  /season\?: \{/.test(read('shared/types.ts')) && /seasonWeekKey\(\)/.test(seasonStore)
  && /sp\.week !== week/.test(seasonStore));
check('挑战累计赛季积分与里程碑权威领奖',
  /save\.arena\.season\.points \+= pointsGained/.test(seasonSvc)
  && /async claimSeasonReward/.test(seasonSvc)
  && /@Post\('arena\/season\/claim'\)/.test(warmCtrl));
check('赛季 UI 标签页与周榜渲染',
  /arena-tabs/.test(read('web/src/components/ArenaPanel.tsx'))
  && /leaderboard/.test(read('web/src/components/ArenaPanel.tsx'))
  && /\.leader-row/.test(read('web/src/styles.css')));
check('赛季专项 E2E 已固化',
  /ARENA SEASON LOGIC E2E/.test(read('docs/_e2e_arena_season_logic.js'))
  && /ARENA SEASON E2E/.test(read('docs/_e2e_arena_season.js'))
  && /ARENA SEASON UI E2E/.test(read('docs/_e2e_arena_season_ui.js')));

/* ===== 视觉收尾 · 二次元精灵图集 + 战斗背景统一 ===== */
check('二次元精灵图集 5 张已落地且保留原文件名',
  ['spirits.png','spirits2.png','spirits_fairy.png','spirits_dojo.png','spirits_flame.png']
    .every(f => hasArt(f)));
check('精灵图集生成脚本与拼图脚本已固化',
  /SPRITE CELLS DONE/.test(read('docs/_gen_spirit_cells.js'))
  && /agnes-image-2\.5-flash|agnes-image/.test(read('docs/_agnes_dual.js'))
  && /purifyWhite/.test(read('docs/_assemble_spirit_sheets.js'))
  && /subjectBBox/.test(read('docs/_assemble_spirit_sheets.js')));
check('二次元战斗背景已落地并替换 CSS 引用',
  hasArt('battle_bg_anime.png')
  && /battle_bg_anime\.png/.test(read('web/src/styles.css'))
  && /battle_bg_anime\.png/.test(read('web/src/App.tsx')));
check('SPIRIT_CELL 网格布局未变（图集裁切契约）',
  /export const SPIRIT_LAYOUT/.test(gd)
  && /\{ cols: 3, rows: 2 \}/.test(gd) && /\{ cols: 3, rows: 3 \}/.test(gd)
  && /33: \[2,0,4\]/.test(gd));

/* ===== 视觉 6.0 · 透明底精灵融入场景（去圆框/白底） ===== */
check('透明底精灵图集脚本已固化',
  /function toAlpha/.test(read('docs/_make_spirit_alpha.js'))
  && /edge.*flood|flood-fill|边缘连通/.test(read('docs/_make_spirit_alpha.js'))
  && /transparent/.test(read('web/src/components/SpiritArt.tsx')));
check('战斗精灵去圆框白底、融入场景',
  /\.fighter-art\{[^}]*border-radius:0/.test(read('web/src/styles.css'))
  && /\.fighter-art\{[^}]*background-color:transparent/.test(read('web/src/styles.css'))
  && /\.fighter-platform\{[^}]*radial-gradient/.test(read('web/src/styles.css')));

/* ===== 视觉 6.2 · 战斗技能按钮重排版 + 状态栏队伍精灵球 ===== */
check('技能按钮三行分区排版（防溢出）',
  /\.skill-main \.skill-name\{[^}]*text-overflow:ellipsis/.test(read('web/src/styles.css'))
  && /\.skill-nums \.skill-acc\{[^}]*flex:none/.test(read('web/src/styles.css'))
  && /\.skill-eff\{[^}]*text-overflow:ellipsis/.test(read('web/src/styles.css'))
  && /--cols/.test(battleUxSrc));
check('技能数值图例（威力·次数·命中率）已渲染',
  /skillbar-legend/.test(battleUxSrc) && /\.skillbar-legend\{/.test(read('web/src/styles.css')));
check('技能栏标题为白字蓝紫胶囊（与面板协调）',
  /\.skillbar-title\{ color:#fff !important/.test(read('web/src/styles.css'))
  && !/\.skillbar-title\{ color:#3a8b5a/.test(read('web/src/styles.css')));
check('状态栏移除精灵球伪元素 + 右下角队伍球',
  /\.battle-info::after,\s*\n\.battle-info\.is-boss::after\{ content:none/.test(read('web/src/styles.css'))
  && /function TeamBalls\(/.test(battleUxSrc)
  && /team=\{save\.team\} currentId=\{ally\.id\}/.test(battleUxSrc)
  && /tb-down/.test(battleUxSrc));

/* ---- 阶段 9 · 第六世代三链 + 第三道馆三关 + 馆主战（2026-12-09）---- */
const dg6 = read('shared/dungeons.ts');
const boss6 = read('shared/bosses.ts');
const gd6 = gd;
check('第六世代 10 只精灵定义（34-43，三链+馆主）',
  /34:\s*\{[^}]*name: '霜晶兽'/.test(gd6) && /36:\s*\{[^}]*name: '极光皇'/.test(gd6)
  && /39:\s*\{[^}]*name: '星陨巨兽'/.test(gd6) && /42:\s*\{[^}]*name: '曦光天马'/.test(gd6)
  && /43:\s*\{[^}]*name: '三辉圣兽'/.test(gd6));
check('第六世代三条进化链闭合（30/44 级）',
  /34:[\s\S]{0,220}evolve: \{ lv: 30, to: 35 \}/.test(gd6)
  && /35:[\s\S]{0,220}evolve: \{ lv: 44, to: 36 \}/.test(gd6)
  && /37:[\s\S]{0,220}evolve: \{ lv: 30, to: 38 \}/.test(gd6)
  && /40:[\s\S]{0,220}evolve: \{ lv: 30, to: 41 \}/.test(gd6));
check('第六世代六维种族值 + 特性映射齐全',
  (gd6.match(/base: \{ hp: \d+, patk:/g) || []).length >= 43
  && /43: 'resonance'/.test(gd6) && /40: 'swift'/.test(gd6) && /37: 'sturdy'/.test(gd6));
check('第 6 张图集 3x4 与 sheet5 映射齐全',
  /\{ cols: 3, rows: 4 \}/.test(gd6) && /spirits_astral\.png/.test(gd6)
  && /34: \[0,0,5\], 35: \[0,1,5\], 36: \[0,2,5\]/.test(gd6)
  && /43: \[0,3,5\]/.test(gd6)
  && fs.existsSync('web/public/art/spirits_astral.png'));
check('三关副本线性解锁 + 第三道馆三关全通门槛',
  /id: 'frost'/.test(dg6) && /id: 'meteor'/.test(dg6) && /id: 'dawn'/.test(dg6)
  && /unlockFlag: 'boss:frost_trial:cleared'/.test(dg6)
  && /unlockFlag: 'boss:meteor_trial:cleared'/.test(dg6)
  && /id: 'trinity'/.test(dg6)
  && /unlockAll: \['boss:frost_trial:cleared', 'boss:meteor_trial:cleared', 'boss:dawn_trial:cleared'\]/.test(dg6));
check('isDungeonUnlocked 支持 unlockAll 全条件',
  /unlockAll\?: string\[\]/.test(dg6)
  && /def\.unlockAll\.every\(f => flags\.includes\(f\)\)/.test(dg6));
check('4 个新 BOSS 配置（三关关底 + 馆主 Lv65/血3.6）',
  /frost_trial:\s*\{/.test(boss6) && /meteor_trial:\s*\{/.test(boss6) && /dawn_trial:\s*\{/.test(boss6)
  && /trinity_dojo:\s*\{/.test(boss6) && /species: 43,\s*level: 65/.test(boss6)
  && /hpMult: 3\.6/.test(boss6) && /phase2At: 0\.5/.test(boss6));
check('第三道馆四张场景图接入',
  /sceneFrost:\s*'\/art\/scene_frost\.png'/.test(gd6)
  && /sceneMeteor:\s*'\/art\/scene_meteor\.png'/.test(gd6)
  && /sceneDawn:\s*'\/art\/scene_dawn\.png'/.test(gd6)
  && /sceneTrinity:\s*'\/art\/scene_trinity\.png'/.test(gd6)
  && ['frost','meteor','dawn','trinity'].every(n => fs.existsSync('web/public/art/scene_' + n + '.png')));
check('第三道馆剧情续章 stage 15-18',
  /id: 'trinity_call', stage: 15/.test(st) && /id: 'frost_triumph', stage: 16/.test(st)
  && /id: 'star_dawn', stage: 17/.test(st) && /id: 'trinity_crown', stage: 18/.test(st));

/* ---- 阶段 10 · 精灵亲密度互动（2026-12-09）---- */
check('三种互动配置齐全（喂食+12/抚摸+5/玩耍+8，每日 2/3/2）',
  /feed:\s*\{\s*id: 'feed'[\s\S]{0,80}gain: 12,\s*dailyLimit: 2,\s*item: 'bond_snack'/.test(gd)
  && /pet:\s*\{\s*id: 'pet'[\s\S]{0,80}gain: 5,\s*dailyLimit: 3/.test(gd)
  && /play:\s*\{\s*id: 'play'[\s\S]{0,80}gain: 8,\s*dailyLimit: 2/.test(gd)
  && /export const BOND_ACTION_IDS/.test(gd));
check('精灵零食道具与商店购买已接入',
  /bond_snack:\s*\{ id: 'bond_snack', name: '精灵零食'/.test(gd)
  && /bond_snack:\s*\{ name: '精灵零食（喂食羁绊\+12）', price: 60 \}/.test(read('shared/maps.ts')));
check('互动白名单 / 每日余次 / 阻挡原因 / 反馈台词纯逻辑齐全',
  /export function isBondAction/.test(bondRules) && /export function bondDailyUsed/.test(bondRules)
  && /export function bondDailyLeft/.test(bondRules) && /export function bondBlockReason/.test(bondRules)
  && /export function bondLine/.test(bondRules));
check('互动请求与返回 DTO 已定义',
  /export interface BondInteractDto/.test(bondTypes) && /export interface BondInteractResult/.test(bondTypes)
  && /gained: number/.test(bondTypes) && /dailyLeft: number/.test(bondTypes) && /line: string/.test(bondTypes));
check('服务端权威互动：白名单+道具扣除+每日计数+上限裁剪',
  /@Post\('bond\/interact'\)/.test(bondCtrl)
  && /async interactBond\(uid: number, dto: BondInteractDto\)/.test(bondSvc)
  && /isBondAction\(dto\.action\)/.test(bondSvc)
  && /const gained = gainBond\(m, def\.gain\);/.test(bondSvc)
  && !/gainBond\(m, def\.gain\) - before/.test(bondSvc)
  && /save\.bag\[def\.item\] = \(save\.bag\[def\.item\] \|\| 0\) - 1/.test(bondSvc)
  && /this\.bumpDaily\(save, bondCounterKey\(dto\.action\)\)/.test(bondSvc));
check('客户端只提交 monsterId+action，不信任伪造字段',
  /body: JSON\.stringify\(dto\)/.test(cli)
  && /api\.interactBond\(\{ monsterId, action \}\)/.test(app));
check('详情面板三按钮 + 今日余次 + 反馈台词 + 移动端适配',
  /BOND_ACTION_IDS\.map/.test(panel) && /className="bond-act"/.test(panel)
  && /bondDailyLeft\(save\.daily\?\.counters/.test(panel) && /className="bond-fx"/.test(panel)
  && /\.bond-interact\{/.test(css) && /\.bond-fx\{/.test(css)
  && /\.bond-act\{ min-width:60px/.test(css));
check('亲密度互动三层测试脚本齐全（逻辑/HTTP/UI）',
  ['_e2e_bond_logic.js','_e2e_bond_http.js','_visual_bond.js'].every(f => fs.existsSync(path.join(__dirname, f))));

/* ---- 阶段 10.5 · 精灵图集内部白底精修（2026-12-09）---- */
check('内部白块二次精修脚本已固化',
  /module\.exports = \{ polishCell, SHEETS \}/.test(read('docs/_polish_spirit_alpha.js'))
  && /region\.length < MIN_AREA/.test(read('docs/_polish_spirit_alpha.js'))
  && /require\('\.\/_polish_spirit_alpha'\)/.test(read('docs/_make_spirit_alpha.js'))
  && /require\('\.\/_polish_spirit_alpha'\)/.test(read('docs/_make_gen6_alpha.js')));
check('白底诊断与视觉审计工具齐备',
  ['_diag_spirit_alpha.js','_analyze_inner_white.js','_spirit_white_mark.js','_spirit_alpha_zoom.js'].every(f => fs.existsSync(path.join(__dirname, f))));

/* ---- 阶段 11 · 天气时段轮换（2026-12-10）---- */
const w11Gd = read('shared/gamedata.ts');
const w11Rules = read('shared/rules.ts');
const w11Engine = read('web/src/game/engine.ts');
const w11Battle = read('web/src/components/BattleUI.tsx');
const w11Svc = read('server/src/game/game.service.ts');
const w11Ctrl = read('server/src/game/game.controller.ts');
const w11Client = read('web/src/api/client.ts');
const w11Widget = read('web/src/components/WorldWeather.tsx');
const w11Amb = read('web/src/components/SceneAmbience.tsx');

check('四时段定义齐全（清晨/白昼/黄昏/夜晚）',
  /id: 'dawn', name: '清晨'/.test(w11Gd) && /id: 'day', name: '白昼'/.test(w11Gd)
  && /id: 'dusk', name: '黄昏'/.test(w11Gd) && /id: 'night', name: '夜晚'/.test(w11Gd)
  && /DAY_PHASE_IDS: DayPhaseId\[\] = \['dawn', 'day', 'dusk', 'night'\]/.test(w11Gd));
check('每个时段带天气权重（昼夜天气性格不同）',
  (w11Gd.match(/weatherBias: \{/g) || []).length === 4);
check('天气轮换周期为 3 小时', /weatherPeriodMin: 180/.test(w11Gd));
check('天气带命中修正与专属提示',
  /hit\?: number/.test(w11Gd) && /tip\?: string/.test(w11Gd)
  && (w11Gd.match(/hit: 0\.9[05]?/g) || []).length >= 4);
check('规则层世界天气纯函数齐全',
  /export function dayPhaseAt\(/.test(w11Rules) && /export function worldWeatherAt\(/.test(w11Rules)
  && /export function weatherPeriodIndex\(/.test(w11Rules) && /export function weatherPeriodStart\(/.test(w11Rules)
  && /export function weatherNextChangeAt\(/.test(w11Rules) && /export function weatherRemainMs\(/.test(w11Rules)
  && /export function weatherHitMult\(/.test(w11Rules));
check('命中判定接入天气修正（必中技能不受影响）',
  /weather\?: WeatherId\s*$/m.test(w11Rules) && /sk\.acc >= 100\) return 100/.test(w11Rules)
  && /base \* weatherHitMult\(weather\)/.test(w11Rules)
  && /missStreak = 0, weather\?: WeatherId/.test(w11Rules));
check('引擎命中掷骰透传天气',
  /rollHit\(attacker, defender, skillId, Math\.random, streak, b\?\.weather\)/.test(w11Engine));
check('服务端提供世界状态权威接口',
  /@Get\('world'\)/.test(w11Ctrl) && /worldState\(\): WorldStateResult/.test(w11Svc)
  && /worldWeatherAt\(ts\)/.test(w11Svc) && /remainMs: weatherRemainMs\(ts\)/.test(w11Svc)
  && /hitMult: weatherHitMult\(weatherId\)/.test(w11Svc));
check('前端 API 封装世界状态（只读不传参）',
  /async worldState\(\): Promise<WorldStateResult \| null>/.test(w11Client)
  && /request<WorldStateResult>\('\/api\/game\/world'\)/.test(w11Client));
check('天气徽章组件（时段+天气+倒计时+详情浮层）',
  /const phaseId: DayPhaseId = dayPhaseAt\(ts\)/.test(w11Widget) && /DAY_PHASES\[phaseId\]/.test(w11Widget)
  && /weatherRemainMs\(ts\)/.test(w11Widget) && /api\.worldState\(\)/.test(w11Widget)
  && /className=\{'ww-chip'/.test(w11Widget) && /className="ww-pop"/.test(w11Widget));
check('主页挂载天气徽章', /<WorldWeather \/>/.test(app));
check('战斗天气条带时段角标',
  /className="weather-phase"/.test(w11Battle)
  && /DAY_PHASES\[dayPhaseAt\(Date\.now\(\)\)\]/.test(w11Battle)
  && /hitChance\(ally, enemy, sid, battle\.allyMissStreak, battle\.weather\)/.test(w11Battle));
check('场景氛围跟随时段与天气',
  /data-phase=\{phase\}/.test(w11Amb) && /data-weather=\{weather\}/.test(w11Amb)
  && /amb-rain/.test(w11Amb) && /amb-star/.test(w11Amb)
  && /amb-sand/.test(w11Amb) && /amb-windline/.test(w11Amb));
check('时段与天气样式落地',
  /\.world-weather\{/.test(css) && /\.ww-chip\{/.test(css) && /\.ww-pop\{/.test(css)
  && /\.scene-ambience\[data-phase="night"\]::after/.test(css)
  && /@keyframes ambRainFall/.test(css) && /@keyframes ambSandDrift/.test(css)
  && /@keyframes ambWindLine/.test(css) && /@keyframes ambTwinkle/.test(css));
check('天气时段三层测试脚本齐全（逻辑/HTTP/UI）',
  ['_e2e_weather_logic.js', '_e2e_weather_http.js', '_visual_weather.js'].every(f => fs.existsSync(path.join(__dirname, f))));

/* ---- 阶段 12 · 每周挑战（2026-12-10）---- */
const w12Src = read('shared/weekly.ts');
const w12Svc = read('server/src/game/game.service.ts');
const w12Ctrl = read('server/src/game/game.controller.ts');
const w12Client = read('web/src/api/client.ts');
const w12Panel = read('web/src/components/DailyPanel.tsx');
const w12App = read('web/src/App.tsx');
const w12Pause = read('web/src/components/PauseMenu.tsx');
const w12Css = read('web/src/styles.css');
const w12Types = read('shared/types.ts');

check('每周挑战数据层配置齐全',
  /WEEKLY_CHALLENGES: WeeklyDef\[\]/.test(w12Src) && /WEEKLY_COUNTERS/.test(w12Src)
  && (w12Src.match(/counter: '/g) || []).length >= 5);
check('周键与倒计时按 UTC+8 计算（含跨零点）',
  /GAME_TZ_OFFSET_MS = 8 \* 3600_000/.test(w12Src) && /getUTCDay\(\)/.test(w12Src)
  && /weeklyEndAt/.test(w12Src) && /weeklyRemainMs/.test(w12Src));
check('跨周清零与旧档补齐',
  /export function ensureWeekly/.test(w12Src) && /save\.weekly\.week !== week/.test(w12Src)
  && /counters = \{\}/.test(w12Src) && /claimed = \[\]/.test(w12Src));
check('存档新增 weekly 字段与领取 DTO',
  /weekly\?: \{/.test(w12Types) && /export interface WeeklyClaimDto/.test(w12Types)
  && /export interface WeeklyClaimResult/.test(w12Types));
check('服务端计数共用事件源且只认白名单',
  /this\.bumpWeekly\(save, counter, n\)/.test(w12Svc) && /isWeeklyCounter\(counter\)/.test(w12Svc)
  && /if \(bossDef\) this\.bumpWeekly\(save, 'boss'\)/.test(w12Svc)
  && /this\.bumpWeekly\(save, 'bond'\)/.test(w12Svc));
check('服务端领取权威校验（每周一次 + 进度达标）',
  /async claimWeekly\(uid: number, dto: WeeklyClaimDto\)/.test(w12Svc)
  && /ensureWeekly\(save\)/.test(w12Svc)
  && /save\.weekly!\.claimed\.includes\(def\.id\)/.test(w12Svc)
  && /< def\.goal/.test(w12Svc) && /grantReward\(save, def\.reward\)/.test(w12Svc));
check('周挑战领取路由已注册', /@Post\('weekly\/claim'\)/.test(w12Ctrl));
check('前端 API 接线周挑战', /claimWeekly\(dto: WeeklyClaimDto\)/.test(w12Client)
  && /'\/api\/game\/weekly\/claim'/.test(w12Client));
check('任务面板双页签（每日 / 每周）',
  /task-tab/.test(w12Panel) && /allWeeklyViews/.test(w12Panel)
  && /weeklyRemainMs/.test(w12Panel) && /onClaimWeekly/.test(w12Panel));
check('App 接线领取与红点',
  /handleClaimWeekly/.test(w12App) && /onClaimWeekly=\{handleClaimWeekly\}/.test(w12App)
  && /weeklyClaimableCount\(engSave\)/.test(w12App));
check('暂停菜单红点含每周挑战', /weeklyClaimable/.test(w12Pause)
  && /dailyClaimable \+ weeklyClaimable/.test(w12Pause));
check('页签样式落地', /\.task-tabs\{/.test(w12Css) && /\.task-tab\.active/.test(w12Css)
  && /\.task-dot\{/.test(w12Css));
check('每周挑战三层测试脚本齐全（逻辑/HTTP/UI）',
  ['_e2e_weekly_logic.js', '_e2e_weekly_http.js', '_visual_weekly.js'].every(f => fs.existsSync(path.join(__dirname, f))));

// 阶段13：全局面板分栏布局与响应式适配
const w13Css = css;
const w13Panel = panel;
const w13Read = f => read(f);
const w13Panels = [
  'web/src/components/DailyPanel.tsx', 'web/src/components/QuestPanel.tsx',
  'web/src/components/ShopPanel.tsx', 'web/src/components/WorldPanel.tsx',
  'web/src/components/StoryPanel.tsx', 'web/src/components/AchievementPanel.tsx',
  'web/src/components/EggPanel.tsx', 'web/src/components/ArenaPanel.tsx'
].map(w13Read);
check('分栏比例：两栏 30/70、三栏 20/60/20',
  /\.panel-split\.ps-two\{ grid-template-columns:30% minmax\(0,1fr\); \}/.test(w13Css)
  && /\.panel-split\.ps-three\{ grid-template-columns:20% minmax\(0,1fr\) 20%; \}/.test(w13Css));
check('面板宽度分级：compact 76% / spacious 92%',
  /\.panel-box\.compact\{ width:76%; \}/.test(w13Css)
  && /\.panel-box\.spacious\{ width:92%; \}/.test(w13Css));
check('分栏面板使用确定高度并让各列独立滚动',
  /\.panel-box:has\(\.panel-split\)\{ height:min\(90%, 640px\); \}/.test(w13Css)
  && /\.ps-col\.ps-scroll\{ overflow-y:auto; overflow-x:hidden/.test(w13Css)
  && /\.panel-box:has\(\.panel-split\) \.panel-split\{ flex:1; min-height:0; \}/.test(w13Css));
check('移动端分栏折叠为单列且改为整块滚动',
  /\.panel-split\.ps-two,\.panel-split\.ps-three\{ grid-template-columns:1fr/.test(w13Css)
  && /\.panel-box:has\(\.panel-split\) \.panel-body\{ overflow:auto; display:block; \}/.test(w13Css));
check('精灵详情三栏：档案 / 雷达技能 / 个体养成',
  /detail-split/.test(w13Panel) && /ps-detail-left/.test(w13Panel)
  && /ps-detail-mid/.test(w13Panel) && /ps-detail-right/.test(w13Panel));
check('队伍三栏：总览 / 出战 / 仓库',
  /team-split/.test(w13Panel) && /ps-team-left/.test(w13Panel)
  && /ps-team-mid/.test(w13Panel) && /ps-team-right/.test(w13Panel));
check('背包三栏：概览 / 球系消耗品 / 技能机养成',
  /bag-split/.test(w13Panel) && /ps-bag-left/.test(w13Panel)
  && /ps-bag-mid/.test(w13Panel) && /ps-bag-right/.test(w13Panel));
check('图鉴三栏：统计 / 灵兽族 / 妖精族',
  /dex-split/.test(w13Panel) && /ps-dex-left/.test(w13Panel)
  && /ps-dex-mid/.test(w13Panel) && /ps-dex-right/.test(w13Panel));
check('八个内容面板均改为两栏布局',
  w13Panels.every(s => /panel-split ps-two/.test(s)));
check('竞技场缩略图不再溢出裁切',
  /size=\{52\}/.test(w13Read('web/src/components/ArenaPanel.tsx'))
  && /\.arena-split \.arena-opp-art \.spirit-art\{ width:52px !important/.test(w13Css));
check('队伍缩略图星标不再越界',
  /\.lead-star\{ position:absolute; bottom:0; right:0;/.test(w13Css));
check('暂停菜单任务入口文案不再重复',
  /label: '主线任务'/.test(w13Read('web/src/components/PauseMenu.tsx'))
  && /label: '每日任务'/.test(w13Read('web/src/components/PauseMenu.tsx'))
  && !/label: '任务', sub: '每日/.test(w13Read('web/src/components/PauseMenu.tsx')));
check('多分辨率布局审计脚本就位', fs.existsSync(path.join(__dirname, '_panel_layout_audit.js')));

/* ===== 阶段 14：完整回合制对战 + 昨日检测遗留布局修复 ===== */
const w14Engine = w13Read('web/src/game/engine.ts');
const w14UI = w13Read('web/src/components/BattleUI.tsx');
const w14Css = w13Read('web/src/styles.css');
const w14Rules = w13Read('shared/rules.ts');
const w14Gd = w13Read('shared/gamedata.ts');
check('回合阶段状态机落地：select/resolve/fx/nextRound',
  /'select' \| 'resolve' \| 'fx' \| 'nextRound' \| 'end'/.test(w14Engine)
  && /b\.phase = 'resolve'/.test(w14Engine) && /b\.phase = 'select'/.test(w14Engine)
  && /this\.rounds\+\+/.test(w14Engine));
check('出手顺序按先制度 + 有效速度决定',
  /export function turnOrder/.test(w14Rules) && /export function skillPriority/.test(w14Rules)
  && /priority\?: number/.test(w14Gd) && /spark:.*priority: 1/.test(w14Gd)
  && /turnOrder\(b\.ally/.test(w14Engine));
check('连点防护：进入回合即锁定，UI 同步禁用全部技能',
  /b\.locked \|\| b\.ballFx \|\| \(b\.phase \|\| 'select'\) !== 'select'\) return/.test(w14Engine)
  && /unusable = empty \|\| railDisabled/.test(w14UI)
  && /disabled=\{unusable\}/.test(w14UI));
check('双方技能全部释放完才进入下一回合',
  /resolveTurnAction\(i \+ 1, allySkillId, enemySkillId\)/.test(w14Engine)
  && /i >= order\.length.*finishTurn\(\)/.test(w14Engine)
  && /b\.enemySkill = SKILLS\[enemySkillId\]/.test(w14Engine));
check('技能释放有可加速/跳过的回合延迟',
  /this\.later\(\(\) => this\.resolveTurnAction\(0/.test(w14Engine)
  && /b\.phase = 'fx'/.test(w14Engine)
  && /toggleFxSpeed/.test(w14Engine) && /skipFx/.test(w14Engine));
check('敌方 PP 与玩家统一扣减',
  /b\.enemy\.pp\[slot\] = Math\.max\(0, \(b\.enemy\.pp\[slot\] \|\| 0\) - 1\)/.test(w14Engine));
check('UI 展示回合数与对手本回合技能',
  /round-chip/.test(w14UI) && /enemy-move/.test(w14UI) && /battle\.round \|\| 1/.test(w14UI));
check('五类布局边界问题已修复',
  /\.battle-left \.msg-avatar \.spirit-art\{ width:100% !important/.test(w14Css)
  && /@media \(max-height:520px\)/.test(w14Css)
  && /\.b-hub-panel\{ overflow-y:auto/.test(w14Css)
  && /\.b-hero-zone\{ left:0/.test(w14Css)
  && /\.home-scene-b\{ overflow:hidden/.test(w14Css));

console.log('\n=== CONTENT CHECK ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
process.exit(R.every(x => x.pass) ? 0 : 1);
