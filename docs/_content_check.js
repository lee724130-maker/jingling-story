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

// 1) 物种：27 只（灵兽 18 + 妖精 9），id 连续
const speciesIds = [...gd.matchAll(/^\s*(\d+):\s*\{\s*id:\s*\d+/gm)].map(m => Number(m[1]));
check('物种定义 27 只', speciesIds.length === 27, { count: speciesIds.length });
check('物种 id 为 1-27 连续', speciesIds.every((v, i) => v === i + 1));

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
const badCell = cells.filter(c => c.col > 2 || c.row > (c.sheet === 2 ? 2 : 1) || c.sheet > 2);
check('图集格子在各自布局范围内（sheet0/1=3x2，sheet2=3x3）', badCell.length === 0, { badCell });
check('三张图集均有物种使用', [0, 1, 2].every(s => cells.some(c => c.sheet === s)));
const sheet1Cells = cells.filter(c => c.sheet === 1);
const sheet1Keys = sheet1Cells.map(c => c.col + ',' + c.row);
check('第二世代 6 只各占独立格子', sheet1Cells.length === 6 && new Set(sheet1Keys).size === 6, { sheet1Keys });
const sheet2Cells = cells.filter(c => c.sheet === 2);
const sheet2Keys = sheet2Cells.map(c => c.col + ',' + c.row);
check('妖精族 9 只各占独立格子（3x3）', sheet2Cells.length === 9 && new Set(sheet2Keys).size === 9, { sheet2Keys });
check('SPIRIT_LAYOUT 含 3 张且第三张为 3x3', /\{\s*cols:\s*3,\s*rows:\s*3\s*\}/.test(gd) && (gd.match(/\{ cols: 3, rows: 2 \}/g) || []).length >= 2);

// 5) 副本：6 个（含妖精秘境），id 唯一，概率和为 1，遭遇物种存在，解锁标记引用真实任务
const dungeonIds = [...dg.matchAll(/^\s{2}(\w+):\s*\{\s*id:\s*'\1'/gm)].map(m => m[1]);
check('副本数量 6 个', dungeonIds.length === 6, { dungeonIds, count: dungeonIds.length });
check('副本 id 唯一', new Set(dungeonIds).size === dungeonIds.length);
const encSpecies = [...dg.matchAll(/\{\s*species:\s*(\d+),\s*w:\s*\d+\s*\}/g)].map(m => Number(m[1]));
const badEnc = [...new Set(encSpecies.filter(s => !speciesIds.includes(s)))];
check('副本遭遇物种均存在', badEnc.length === 0, { badEnc });
const rates = [...dg.matchAll(/rates:\s*\{\s*monster:\s*([\d.]+),\s*item:\s*([\d.]+),\s*nothing:\s*([\d.]+)\s*\}/g)]
  .map(m => Number(m[1]) + Number(m[2]) + Number(m[3]));
check('全部副本概率和为 1', rates.length === 6 && rates.every(r => Math.abs(r - 1) < 1e-9), { rates });
// 解锁标记必须指向 quests.ts 中存在的任务 id
const questIds = [...qs.matchAll(/id:\s*'([^']+)',\s*stage:/g)].map(m => m[1]);
const unlockFlags = [...dg.matchAll(/unlockFlag:\s*'quest:([^:]+):claimed'/g)].map(m => m[1]);
const badFlags = unlockFlags.filter(f => !questIds.includes(f));
check('副本解锁标记均指向真实任务', badFlags.length === 0, { unlockFlags, badFlags, questIds });
check('cavern 解锁标记已修复为 veteran', /id: 'cavern'[\s\S]*?unlockFlag: 'quest:veteran:claimed'/.test(dg));

// 6) 图鉴任务目标已提升
check('图鉴大师目标提升到 12', /id: 'collector'[\s\S]*?goal: 12/.test(qs));

// 7) 主线剧情：6 章，id/stage 唯一连续，每章有多段台词、奖励、解锁条件，服务端接口接通
const st = read('shared/story.ts');
const chapterIds = [...st.matchAll(/id:\s*'([^']+)',\s*stage:\s*(\d+)/g)].map(m => ({ id: m[1], stage: Number(m[2]) }));
check('主线章节 6 章', chapterIds.length === 6, { count: chapterIds.length, ids: chapterIds.map(c => c.id) });
check('章节 id 唯一', new Set(chapterIds.map(c => c.id)).size === chapterIds.length);
check('章节 stage 为 1-6 连续', chapterIds.map(c => c.stage).sort((a,b)=>a-b).every((v, i) => v === i + 1));
const lineCounts = [...st.matchAll(/lines:\s*\[([\s\S]*?)\],\s*\n\s*require:/g)].map(m => (m[1].match(/'/g) || []).length / 2);
check('每章至少 3 段对话台词', lineCounts.length === 6 && lineCounts.every(n => n >= 3), { lineCounts });
check('每章都有解锁条件与奖励', (st.match(/require:\s*\{/g) || []).length === 6 && (st.match(/reward:\s*\{/g) || []).length === 6);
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
check('伤害用有效攻防', /effectiveStats\(attacker\)\.atk/.test(growthRules) && /effectiveStats\(defender\)\.def/.test(growthRules));
check('速度先手判定存在', /isFaster/.test(growthRules) && /maybeEnemyFirst/.test(growthEngine) && /enemyTurn\(true\)/.test(growthEngine));
check('升级 maxHp 带 IV/性格', /maxHpFor\(m\.species, m\.level, m\.iv, m\.nature\)/.test(growthRules));
check('技能机定义 10 种且教会技能', /SKILL_MACHINES/.test(gd) && /isSkillMachineId/.test(gd) && (gd.match(/skill:\s*'(ember|bubble|vine|spark|rockfall|gust|blaze|surge|bolt|heal)'/g) || []).length === 10);
check('技能机商店上架', (maps.match(/tm_\w+:\s*\{\s*name:\s*'技能机/g) || []).length === 10);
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
check('技能 PP 档位：40 威力 45 次 / 95 威力 5 次', /power:\s*40[^\n]*pp:\s*45/.test(gd) && (gd.match(/power:\s*95[^\n]*pp:\s*5/g) || []).length === 3);
check('PP 工具函数 ppMax/refillPp/restorePp', ['ppMax(', 'refillPp(', 'restorePp('].every(k => itemRules.includes(k)));
check('6 种新道具定义（活力草/精力草各三档）', ['herb_small','herb_medium','herb_large','energy_small','energy_medium','energy_large'].every(id => gd.includes(id + ': { id:')));
check('回复/补充数值 50/100/200 与 5/10/20', /HEAL_ITEMS[\s\S]*?herb_small: 50[\s\S]*?herb_medium: 100[\s\S]*?herb_large: 200/.test(gd) && /ENERGY_ITEMS[\s\S]*?energy_small: 5[\s\S]*?energy_medium: 10[\s\S]*?energy_large: 20/.test(gd));
check('商店上架 6 种新道具', ['herb_small','herb_medium','herb_large','energy_small','energy_medium','energy_large'].every(id => maps.includes(id + ': { name:')));
check('前后端存档迁移补齐 PP', /refillPp\(m\)/.test(itemModel) && /ensurePp\(/.test(itemStore));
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

console.log('\n=== CONTENT CHECK ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
process.exit(R.every(x => x.pass) ? 0 : 1);
