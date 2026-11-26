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

// 1) 物种：30 只（灵兽 18 + 妖精 9 + 道馆世代 3），id 连续
const speciesIds = [...gd.matchAll(/^\s*(\d+):\s*\{\s*id:\s*\d+/gm)].map(m => Number(m[1]));
check('物种定义 30 只', speciesIds.length === 30, { count: speciesIds.length });
check('物种 id 为 1-30 连续', speciesIds.every((v, i) => v === i + 1));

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
const badCell = cells.filter(c => c.col > 2 || c.row > (c.sheet === 2 ? 2 : c.sheet === 3 ? 0 : 1) || c.sheet > 3);
check('图集格子在各自布局范围内（sheet0/1=3x2，sheet2=3x3，sheet3=3x1）', badCell.length === 0, { badCell });
check('四张图集均有物种使用', [0, 1, 2, 3].every(s => cells.some(c => c.sheet === s)));
const sheet1Cells = cells.filter(c => c.sheet === 1);
const sheet1Keys = sheet1Cells.map(c => c.col + ',' + c.row);
check('第二世代 6 只各占独立格子', sheet1Cells.length === 6 && new Set(sheet1Keys).size === 6, { sheet1Keys });
const sheet2Cells = cells.filter(c => c.sheet === 2);
const sheet2Keys = sheet2Cells.map(c => c.col + ',' + c.row);
check('妖精族 9 只各占独立格子（3x3）', sheet2Cells.length === 9 && new Set(sheet2Keys).size === 9, { sheet2Keys });
check('SPIRIT_LAYOUT 含 4 张且第三张为 3x3、第四张为 3x1', /\{\s*cols:\s*3,\s*rows:\s*3\s*\}/.test(gd) && /\{\s*cols:\s*3,\s*rows:\s*1\s*\}/.test(gd) && (gd.match(/\{ cols: 3, rows: 2 \}/g) || []).length >= 2);

// 5) 副本：7 个（含妖精秘境、雷霆道馆），id 唯一，概率和为 1，遭遇物种存在，解锁标记引用真实任务
const dungeonIds = [...dg.matchAll(/^\s{2}(\w+):\s*\{\s*id:\s*'\1'/gm)].map(m => m[1]);
check('副本数量 7 个', dungeonIds.length === 7, { dungeonIds, count: dungeonIds.length });
check('副本 id 唯一', new Set(dungeonIds).size === dungeonIds.length);
const encSpecies = [...dg.matchAll(/\{\s*species:\s*(\d+),\s*w:\s*\d+\s*\}/g)].map(m => Number(m[1]));
const badEnc = [...new Set(encSpecies.filter(s => !speciesIds.includes(s)))];
check('副本遭遇物种均存在', badEnc.length === 0, { badEnc });
const rates = [...dg.matchAll(/rates:\s*\{\s*monster:\s*([\d.]+),\s*item:\s*([\d.]+),\s*nothing:\s*([\d.]+)\s*\}/g)]
  .map(m => Number(m[1]) + Number(m[2]) + Number(m[3]));
check('全部副本概率和为 1', rates.length === 7 && rates.every(r => Math.abs(r - 1) < 1e-9), { rates });
// 解锁标记必须指向 quests.ts 中存在的任务 id
const questIds = [...qs.matchAll(/id:\s*'([^']+)',\s*stage:/g)].map(m => m[1]);
const unlockFlags = [...dg.matchAll(/unlockFlag:\s*'quest:([^:]+):claimed'/g)].map(m => m[1]);
const badFlags = unlockFlags.filter(f => !questIds.includes(f));
check('副本解锁标记均指向真实任务', badFlags.length === 0, { unlockFlags, badFlags, questIds });
check('cavern 解锁标记已修复为 veteran', /id: 'cavern'[\s\S]*?unlockFlag: 'quest:veteran:claimed'/.test(dg));

// 6) 图鉴任务目标已提升
check('图鉴大师目标提升到 12', /id: 'collector'[\s\S]*?goal: 12/.test(qs));

// 7) 主线剧情：8 章，id/stage 唯一连续，每章有多段台词、奖励、解锁条件，服务端接口接通
const st = read('shared/story.ts');
const chapterIds = [...st.matchAll(/id:\s*'([^']+)',\s*stage:\s*(\d+)/g)].map(m => ({ id: m[1], stage: Number(m[2]) }));
check('主线章节 8 章', chapterIds.length === 8, { count: chapterIds.length, ids: chapterIds.map(c => c.id) });
check('章节 id 唯一', new Set(chapterIds.map(c => c.id)).size === chapterIds.length);
check('章节 stage 为 1-8 连续', chapterIds.map(c => c.stage).sort((a,b)=>a-b).every((v, i) => v === i + 1));
const lineCounts = [...st.matchAll(/lines:\s*\[([\s\S]*?)\],\s*\n\s*require:/g)].map(m => (m[1].match(/'/g) || []).length / 2);
check('每章至少 3 段对话台词', lineCounts.length === 8 && lineCounts.every(n => n >= 3), { lineCounts });
check('每章都有解锁条件与奖励', (st.match(/require:\s*\{/g) || []).length === 8 && (st.match(/reward:\s*\{/g) || []).length === 8);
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
check('技能机定义 12 种且教会技能', /SKILL_MACHINES/.test(gd) && /isSkillMachineId/.test(gd) && (gd.match(/skill:\s*'(ember|bubble|vine|spark|rockfall|gust|blaze|surge|bolt|heal|thunderstorm|quake)'/g) || []).length === 12);
check('技能机商店上架', (maps.match(/tm_\w+:\s*\{\s*name:\s*'技能机/g) || []).length === 12);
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
check('顶部栏移除且品牌介绍移到窗口下方', !/className="topbar"/.test(appSource)
  && !/存档 v\{version\}/.test(appSource) && /className="game-intro"/.test(appSource)
  && /\.game-intro\{/.test(appStyles));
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
  && /typeMultiplier\(sk\.type/.test(statusUI) && /CURE_ORDER/.test(statusUI));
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
check('引擎建立 BOSS 血量倍率与一阶段技能池', /startBattle\(speciesId: number, level: number, bossId\?: string\)/.test(bossEngine)
  && /normalHp \* boss\.hpMult/.test(bossEngine) && /boss\.phase1Skills/.test(bossEngine));
check('引擎半血切换二阶段技能池且仅触发一次', /maybeBossPhase2\(/.test(bossEngine)
  && /boss\.phase !== 1/.test(bossEngine) && /enemy\.skills = \[\.\.\.boss\.phase2Skills\]/.test(bossEngine));
check('前后端探索→战斗传递 bossId', /bossId: res\.encounter\.bossId/.test(bossApp) && /startBattle\(enc\.species, enc\.level, enc\.bossId\)/.test(bossApp));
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
  && /密码（至少 4 位）/.test(titleSrc) && /type="password"/.test(titleSrc)
  && /account-mode/.test(titleSrc) && /注册/.test(titleSrc) && /登录/.test(titleSrc));
check('登录后才出现角色选择与新建', /选择角色/.test(titleSrc) && /新建角色/.test(titleSrc)
  && /切换账号/.test(titleSrc) && /onAccountSubmit/.test(titleSrc)
  && /handleAccountSubmit/.test(appSrc) && /handleCreateCharacter/.test(appSrc));
check('刷新总是进入开始页并清除登录态（autostart 仅测试用）', /setStage\('title'\)/.test(appSrc)
  && /has\('autostart'\)/.test(appSrc) && /api\.logout\(\)/.test(appSrc)
  && /刷新回开始页并清除登录态/.test(charE2e));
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
check('账号/角色入口视觉层次落地', /account-head/.test(titleSrc) && /field-tag/.test(titleSrc)
  && /role-create-grid/.test(titleSrc) && /preview-halo/.test(titleSrc)
  && /select-head/.test(titleSrc) && /char-order/.test(titleSrc)
  && /\.account-mode/.test(appStyles) && /\.role-create-grid/.test(appStyles)
  && /\.char-card/.test(appStyles));

console.log('\n=== CONTENT CHECK ' + R.filter(x => x.pass).length + '/' + R.length + ' PASS ===');
process.exit(R.every(x => x.pass) ? 0 : 1);
