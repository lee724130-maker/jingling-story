/* 精灵物语 · 前后端共享游戏数据（原创 IP）
 * 战斗/捕获/升级规则见 rules.ts。此文件只放静态配置，前端 config.ts 与后端结算共用，
 * 避免前后端数据漂移导致结算校验不一致。 */

export type ElementType = 'fire' | 'water' | 'wood' | 'thunder' | 'rock' | 'wind' | 'normal';

export const TYPES: Record<string, { name: string; color: string; light: string }> = {
  fire:    { name: '焰', color: '#e8663c', light: '#ffb08a' },
  water:   { name: '潮', color: '#3c8ce8', light: '#8ac0ff' },
  wood:    { name: '木', color: '#4fb05a', light: '#9be09b' },
  thunder: { name: '雷', color: '#d1a32b', light: '#ffe07a' },
  rock:    { name: '岩', color: '#a08963', light: '#cbb58a' },
  wind:    { name: '风', color: '#63b6b0', light: '#a7e2de' },
  normal:  { name: '常', color: '#9aa3ad', light: '#d5d9dc' }
};

export const TYPE_CHART: Record<string, Record<string, number>> = {
  fire:    { wood: 2, water: 0.5, rock: 0.5 },
  water:   { fire: 2, rock: 2, wood: 0.5, thunder: 0.5 },
  wood:    { water: 2, rock: 2, fire: 0.5, wind: 0.5 },
  thunder: { water: 2, wind: 2, wood: 0.5, rock: 0.5 },
  rock:    { fire: 2, thunder: 2, water: 0.5, wood: 0.5 },
  wind:    { wood: 2, thunder: 2, rock: 0.5 },
  normal:  {}
};

import type { StatusId } from './types';

/** 异常状态定义：中毒每回合扣血、麻痹降速且可能无法行动、睡眠无法行动。
 *  turns 是施加时的基础持续回合（同状态重复施加取较大值并刷新）。 */
export const STATUS_DEFS: Record<StatusId, { name: string; icon: string; color: string; light: string; turns: number; desc: string }> = {
  poison:    { name: '中毒', icon: '☠', color: '#8e44ad', light: '#f3e8fa', turns: 3, desc: '每回合结束损失 1/8 最大生命' },
  paralysis: { name: '麻痹', icon: '⚡', color: '#d68910', light: '#fdf2dc', turns: 4, desc: '速度减半，25% 概率无法行动' },
  sleep:     { name: '睡眠', icon: '☾', color: '#3c6ecf', light: '#e8f0fe', turns: 2, desc: '无法行动，持续 2 回合' }
};
export const STATUS_IDS = Object.keys(STATUS_DEFS) as StatusId[];
export function isStatusId(v: unknown): v is StatusId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(STATUS_DEFS, v);
}

export interface Skill {
  name: string; type: ElementType; power: number; acc: number; pp: number; kind: 'dmg' | 'heal'; value?: number;
  /** 命中后附加的异常状态与概率（0-1，缺省为无附加状态） */
  status?: StatusId; statusRate?: number;
}
export const SKILLS: Record<string, Skill> = {
  tackle:   { name: '冲撞', type: 'normal',  power: 40, acc: 100, pp: 45, kind: 'dmg' },
  ember:    { name: '火星', type: 'fire',    power: 55, acc: 95,  pp: 25, kind: 'dmg', status: 'poison',    statusRate: 0.10 },
  blaze:    { name: '烈焰', type: 'fire',    power: 85, acc: 85,  pp: 10, kind: 'dmg', status: 'poison',    statusRate: 0.20 },
  bubble:   { name: '水泡', type: 'water',   power: 55, acc: 95,  pp: 25, kind: 'dmg' },
  surge:    { name: '洪流', type: 'water',   power: 85, acc: 85,  pp: 10, kind: 'dmg' },
  vine:     { name: '藤鞭', type: 'wood',    power: 55, acc: 95,  pp: 25, kind: 'dmg', status: 'paralysis', statusRate: 0.20 },
  crush:    { name: '木碎', type: 'wood',    power: 85, acc: 85,  pp: 10, kind: 'dmg', status: 'paralysis', statusRate: 0.30 },
  spark:    { name: '电光', type: 'thunder', power: 55, acc: 95,  pp: 25, kind: 'dmg', status: 'paralysis', statusRate: 0.20 },
  bolt:     { name: '雷击', type: 'thunder', power: 85, acc: 85,  pp: 10, kind: 'dmg', status: 'paralysis', statusRate: 0.30 },
  rockfall: { name: '落石', type: 'rock',    power: 55, acc: 95,  pp: 25, kind: 'dmg' },
  avalanche:{ name: '岩崩', type: 'rock',    power: 85, acc: 85,  pp: 10, kind: 'dmg' },
  gust:     { name: '风刃', type: 'wind',    power: 55, acc: 95,  pp: 25, kind: 'dmg', status: 'sleep',     statusRate: 0.15 },
  storm:    { name: '风暴', type: 'wind',    power: 85, acc: 85,  pp: 10, kind: 'dmg', status: 'sleep',     statusRate: 0.25 },
  // 高阶技能（内容扩充：新精灵链）
  inferno:  { name: '炼狱', type: 'fire',    power: 95, acc: 80,  pp: 5,  kind: 'dmg', status: 'poison',    statusRate: 0.30 },
  torrent:  { name: '怒涛', type: 'water',   power: 95, acc: 80,  pp: 5,  kind: 'dmg' },
  verdant:  { name: '森罗', type: 'wood',    power: 95, acc: 80,  pp: 5,  kind: 'dmg', status: 'paralysis', statusRate: 0.30 },
  heal:     { name: '回春', type: 'normal',  power: 0,  acc: 100, pp: 10, kind: 'heal', value: 0.5 },
  // 道馆 BOSS 专属高阶技能（雷霆试炼）
  thunderstorm:{ name:'雷暴', type:'thunder', power: 120, acc: 75, pp: 5, kind:'dmg', status:'paralysis', statusRate: 0.40 },
  quake:    { name:'地动', type:'rock',     power: 95, acc: 85, pp: 5,  kind:'dmg', status:'paralysis', statusRate: 0.20 }
};

export interface Species {
  id: number; name: string; type: ElementType;
  race?: import('./types').Race;  // 灵兽种 / 妖精种（决定哪种球对症）；省略默认 beast（现有 18 只）
  base: { hp: number; atk: number; def: number; spd: number };
  skills: string[]; evolve: { lv: number; to: number } | null; shape: string; desc: string;
}
export const MONSTERS: Record<number, Species> = {
  1:  { id: 1,  name: '焰苗兽', type: 'fire',    base: { hp: 45, atk: 52, def: 40, spd: 55 }, skills: ['tackle','ember'],              evolve: { lv: 16, to: 2 },  shape: 'flame',   desc: '额头的小火苗会随情绪摇曳。' },
  2:  { id: 2,  name: '焰鬃兽', type: 'fire',    base: { hp: 68, atk: 82, def: 60, spd: 78 }, skills: ['ember','blaze','tackle'],     evolve: null,               shape: 'flame',   desc: '鬃毛燃烧着永不熄灭的火焰。' },
  3:  { id: 3,  name: '潮泡兽', type: 'water',   base: { hp: 50, atk: 45, def: 48, spd: 48 }, skills: ['tackle','bubble'],            evolve: { lv: 16, to: 4 },  shape: 'bubble',  desc: '背上驮着一颗装满泉水的泡泡。' },
  4:  { id: 4,  name: '潮涛兽', type: 'water',   base: { hp: 78, atk: 70, def: 75, spd: 62 }, skills: ['bubble','surge','tackle'],    evolve: null,               shape: 'bubble',  desc: '能掀起足以吞没小船的巨浪。' },
  5:  { id: 5,  name: '木芽兽', type: 'wood',    base: { hp: 48, atk: 50, def: 52, spd: 45 }, skills: ['tackle','vine'],              evolve: { lv: 18, to: 6 },  shape: 'leaf',    desc: '头顶的嫩芽晒足阳光会舒展。' },
  6:  { id: 6,  name: '木角兽', type: 'wood',    base: { hp: 74, atk: 78, def: 82, spd: 55 }, skills: ['vine','crush','tackle'],      evolve: null,               shape: 'leaf',    desc: '树般的巨角能撞碎岩石。' },
  7:  { id: 7,  name: '电绒兽', type: 'thunder', base: { hp: 42, atk: 55, def: 38, spd: 70 }, skills: ['tackle','spark'],            evolve: { lv: 18, to: 8 },  shape: 'spark',   desc: '绒毛摩擦时会发出细密的电光。' },
  8:  { id: 8,  name: '雷纹兽', type: 'thunder', base: { hp: 66, atk: 88, def: 58, spd: 96 }, skills: ['spark','bolt','tackle'],     evolve: null,               shape: 'spark',   desc: '奔跑时身后留下闪电般的纹路。' },
  9:  { id: 9,  name: '岩仔',   type: 'rock',    base: { hp: 55, atk: 48, def: 62, spd: 35 }, skills: ['tackle','rockfall'],         evolve: { lv: 20, to: 10 }, shape: 'rock',    desc: '喜欢蜷在石堆里睡一整天。' },
  10: { id: 10, name: '岩卫',   type: 'rock',    base: { hp: 85, atk: 72, def: 100,spd: 45 }, skills: ['rockfall','avalanche','tackle'], evolve: null,          shape: 'rock',    desc: '坚硬身躯是同伴最可靠的屏障。' },
  11: { id: 11, name: '风羽兽', type: 'wind',    base: { hp: 46, atk: 54, def: 42, spd: 68 }, skills: ['tackle','gust'],            evolve: { lv: 20, to: 12 }, shape: 'wind',    desc: '羽翼轻盈，能借风滑翔很远。' },
  12: { id: 12, name: '风翔兽', type: 'wind',    base: { hp: 70, atk: 80, def: 62, spd: 100}, skills: ['gust','storm','tackle'],     evolve: null,               shape: 'wind',    desc: '展翅时气流会卷起地上的花瓣。' },
  // —— 第二世代（内容扩充：冰原 / 火山副本专属链）——
  13: { id: 13, name: '焰尾兽', type: 'fire',    base: { hp: 48, atk: 57, def: 44, spd: 58 }, skills: ['tackle','ember'],            evolve: { lv: 22, to: 14 }, shape: 'flame',   desc: '尾尖的火苗能照亮整条山道。' },
  14: { id: 14, name: '烈焰狮', type: 'fire',    base: { hp: 74, atk: 92, def: 66, spd: 82 }, skills: ['ember','inferno','blaze','tackle'], evolve: null, shape: 'flame', desc: '鬃毛化作流动的熔岩，威严无比。' },
  15: { id: 15, name: '冰晶兽', type: 'water',   base: { hp: 52, atk: 46, def: 55, spd: 44 }, skills: ['tackle','bubble'],           evolve: { lv: 22, to: 16 }, shape: 'bubble',  desc: '体内流淌着永不结冰的寒泉。' },
  16: { id: 16, name: '冰川兽', type: 'water',   base: { hp: 88, atk: 72, def: 98, spd: 50 }, skills: ['bubble','torrent','surge','tackle'], evolve: null, shape: 'bubble', desc: '背脊耸立着万年不化的冰脊。' },
  17: { id: 17, name: '影叶兽', type: 'wood',    base: { hp: 46, atk: 53, def: 45, spd: 62 }, skills: ['tackle','vine'],             evolve: { lv: 24, to: 18 }, shape: 'leaf',    desc: '藏在树影里，只露出一双亮眼。' },
  18: { id: 18, name: '古树兽', type: 'wood',    base: { hp: 80, atk: 86, def: 88, spd: 58 }, skills: ['vine','verdant','crush','tackle'], evolve: null, shape: 'leaf', desc: '据说是森林守护者亲手种下的。' },
  // —— 妖精族（拟人化三形态，妖精秘境专属；race=fairy，需妖精球对症）——
  19: { id: 19, name: '花苞仙', type: 'wood', race: 'fairy', base: { hp: 44, atk: 48, def: 42, spd: 56 }, skills: ['tackle','vine'],                evolve: { lv: 18, to: 20 }, shape: 'fairy_flower', desc: '莲花苞帽还未绽放，害羞地躲在花瓣后。' },
  20: { id: 20, name: '花冠仙', type: 'wood', race: 'fairy', base: { hp: 66, atk: 76, def: 68, spd: 74 }, skills: ['vine','crush','tackle'],         evolve: { lv: 30, to: 21 }, shape: 'fairy_flower', desc: '花环随步伐轻摇，花瓣裙散发着春日芬芳。' },
  21: { id: 21, name: '花神',   type: 'wood', race: 'fairy', base: { hp: 92, atk: 96, def: 94, spd: 88 }, skills: ['crush','verdant','vine','tackle'], evolve: null, shape: 'fairy_flower', desc: '盛开的莲花冠与层叠花瓣裙，森林花之女神。' },
  22: { id: 22, name: '月露灵', type: 'water', race: 'fairy', base: { hp: 42, atk: 46, def: 46, spd: 50 }, skills: ['tackle','bubble'],              evolve: { lv: 18, to: 23 }, shape: 'fairy_moon', desc: '水滴裙映着月色，脚步轻盈如露珠滚动。' },
  23: { id: 23, name: '月华灵', type: 'water', race: 'fairy', base: { hp: 64, atk: 72, def: 72, spd: 70 }, skills: ['bubble','surge','tackle'],       evolve: { lv: 30, to: 24 }, shape: 'fairy_moon', desc: '月牙发饰在夜色中泛着温柔的银光。' },
  24: { id: 24, name: '月神',   type: 'water', race: 'fairy', base: { hp: 90, atk: 90, def: 100,spd: 84 }, skills: ['surge','torrent','bubble','tackle'], evolve: null, shape: 'fairy_moon', desc: '满月光环加冕，银发礼服流淌着星辉的月之女神。' },
  25: { id: 25, name: '星砂童', type: 'thunder', race: 'fairy', base: { hp: 40, atk: 50, def: 40, spd: 62 }, skills: ['tackle','spark'],              evolve: { lv: 18, to: 26 }, shape: 'fairy_star', desc: '星星帽洒落细碎星砂，好奇地眨着大眼。' },
  26: { id: 26, name: '星辉仙', type: 'thunder', race: 'fairy', base: { hp: 62, atk: 80, def: 64, spd: 88 }, skills: ['spark','bolt','tackle'],       evolve: { lv: 30, to: 27 }, shape: 'fairy_star', desc: '璀璨星冠与星空裙装，举手投足星光流转。' },
  27: { id: 27, name: '星神',   type: 'thunder', race: 'fairy', base: { hp: 86, atk: 100,def: 88, spd: 104}, skills: ['bolt','storm','spark','tackle'], evolve: null, shape: 'fairy_star', desc: '银河拖尾长裙旋动时，仿佛整片星空都在闪耀。' },
  // —— 第四世代（道馆主题：岩雷守护者三形态，灵兽种；最终形态为雷霆道馆 BOSS）——
  28: { id: 28, name: '磐石童', type: 'rock',    base: { hp: 56, atk: 52, def: 68, spd: 38 }, skills: ['tackle','rockfall'],                 evolve: { lv: 28, to: 29 }, shape: 'rock',    desc: '把小石块当作蛋抱着睡，梦里都在练习翻滚。' },
  29: { id: 29, name: '岩雷卫', type: 'rock',    base: { hp: 78, atk: 78, def: 96, spd: 58 }, skills: ['rockfall','quake','spark','tackle'],   evolve: { lv: 42, to: 30 }, shape: 'rock',    desc: '岩甲缝隙间流淌着淡蓝的电纹，越愤怒越亮。' },
  30: { id: 30, name: '霆岳王', type: 'thunder', base: { hp: 118, atk: 108, def: 104, spd: 92 }, skills: ['thunderstorm','bolt','quake','avalanche'], evolve: null, shape: 'rock', desc: '雷霆道馆的守护神，半血时雷云缠身进入狂暴形态。' }
};

/** 物种种族：省略 race 的默认为灵兽种（现有 18 只），妖精族显式标注 fairy */
export function speciesRace(species: number): import('./types').Race {
  return MONSTERS[species]?.race || 'beast';
}

/** 图集布局：普通图集(spirits/spirits2) 3列×2行，妖精图集 3列×3行，道馆世代 3列×1行 */
export const SPIRIT_LAYOUT: { cols: number; rows: number }[] = [
  { cols: 3, rows: 2 }, // sheet 0
  { cols: 3, rows: 2 }, // sheet 1
  { cols: 3, rows: 3 }, // sheet 2 妖精族
  { cols: 3, rows: 1 }  // sheet 3 道馆世代（3 只一横排）
];

/** 6 种球：灵兽球系抓灵兽种对症，妖精球系抓妖精种对症；错配按 0.6 系数衰减 */
export const BALLS = {
  ball:             { id: 'ball',             name: '普通灵兽球', short: '灵兽球', race: 'beast' as const, tier: 1, rate: 0.50, desc: '捕获灵兽种 50% · 妖精种 30%' },
  ball_good:        { id: 'ball_good',        name: '高级灵兽球', short: '高级灵球', race: 'beast' as const, tier: 2, rate: 0.70, desc: '捕获灵兽种 70% · 妖精种 42%' },
  ball_best:        { id: 'ball_best',        name: '顶级灵兽球', short: '顶级灵球', race: 'beast' as const, tier: 3, rate: 1.00, desc: '捕获灵兽种 100% · 妖精种 60%' },
  fairy_ball:       { id: 'fairy_ball',       name: '普通妖精球', short: '妖精球', race: 'fairy' as const, tier: 1, rate: 0.50, desc: '捕获妖精种 50% · 灵兽种 30%' },
  fairy_ball_good:  { id: 'fairy_ball_good',  name: '高级妖精球', short: '高级妖球', race: 'fairy' as const, tier: 2, rate: 0.70, desc: '捕获妖精种 70% · 灵兽种 42%' },
  fairy_ball_best:  { id: 'fairy_ball_best',  name: '顶级妖精球', short: '顶级妖球', race: 'fairy' as const, tier: 3, rate: 1.00, desc: '捕获妖精种 100% · 灵兽种 60%' }
};
export type BallKey = keyof typeof BALLS;
export function isBallId(v: string): v is BallKey { return Object.prototype.hasOwnProperty.call(BALLS, v); }
/** 错配系数：用错系列的球，概率 ×0.6 */
export const MISMATCH_FACTOR = 0.6;

/** 技能机（TM）：使用后让指定精灵学会一个技能，替换其某个技能槽。
 *  打破物种固定技能池——这是个体养成的核心：任何精灵都能学任何属性技能。
 *  tier 1=基础(威力55) / 2=进阶(威力85) / 3=秘传(威力95或治疗)。 */
export const SKILL_MACHINES: Record<string, { id: string; name: string; skill: string; tier: number; desc: string }> = {
  tm_ember:     { id: 'tm_ember',     name: '技能机·火星',   skill: 'ember',     tier: 1, desc: '教会焰系技能「火星」' },
  tm_bubble:    { id: 'tm_bubble',    name: '技能机·水泡',   skill: 'bubble',    tier: 1, desc: '教会潮系技能「水泡」' },
  tm_vine:      { id: 'tm_vine',      name: '技能机·藤鞭',   skill: 'vine',      tier: 1, desc: '教会木系技能「藤鞭」' },
  tm_spark:     { id: 'tm_spark',     name: '技能机·电光',   skill: 'spark',     tier: 1, desc: '教会雷系技能「电光」' },
  tm_rockfall:  { id: 'tm_rockfall',  name: '技能机·落石',   skill: 'rockfall',  tier: 1, desc: '教会岩系技能「落石」' },
  tm_gust:      { id: 'tm_gust',      name: '技能机·风刃',   skill: 'gust',      tier: 1, desc: '教会风系技能「风刃」' },
  tm_blaze:     { id: 'tm_blaze',     name: '技能机·烈焰',   skill: 'blaze',     tier: 2, desc: '教会焰系高阶「烈焰」' },
  tm_surge:     { id: 'tm_surge',     name: '技能机·洪流',   skill: 'surge',     tier: 2, desc: '教会潮系高阶「洪流」' },
  tm_bolt:      { id: 'tm_bolt',      name: '技能机·雷击',   skill: 'bolt',      tier: 2, desc: '教会雷系高阶「雷击」' },
  tm_heal:      { id: 'tm_heal',      name: '技能机·回春',   skill: 'heal',      tier: 3, desc: '教会回复技能「回春」' },
  tm_thunderstorm:{ id:'tm_thunderstorm', name:'技能机·雷暴', skill:'thunderstorm', tier:3, desc:'教会雷系秘传「雷暴」（BOSS 稀有掉落）' },
  tm_quake:     { id: 'tm_quake',     name: '技能机·地动',   skill: 'quake',     tier: 3, desc: '教会岩系秘传「地动」' }
};
export type SkillMachineId = keyof typeof SKILL_MACHINES;
export function isSkillMachineId(v: string): v is SkillMachineId { return Object.prototype.hasOwnProperty.call(SKILL_MACHINES, v); }
/** 技能机展示顺序 */
export const TM_ORDER = Object.keys(SKILL_MACHINES) as SkillMachineId[];

export const ITEMS = {
  ball: { id: 'ball', name: '普通灵兽球', desc: '捕获灵兽种 50%' },
  ball_good: { id: 'ball_good', name: '高级灵兽球', desc: '捕获灵兽种 70%' },
  ball_best: { id: 'ball_best', name: '顶级灵兽球', desc: '捕获灵兽种 100%' },
  fairy_ball: { id: 'fairy_ball', name: '普通妖精球', desc: '捕获妖精种 50%' },
  fairy_ball_good: { id: 'fairy_ball_good', name: '高级妖精球', desc: '捕获妖精种 70%' },
  fairy_ball_best: { id: 'fairy_ball_best', name: '顶级妖精球', desc: '捕获妖精种 100%' },
  herb: { id: 'herb', name: '活力草', desc: '回复 50% 生命（旧版，背包保留）' },
  herb_small: { id: 'herb_small', name: '小型活力草', desc: '回复 50 点生命' },
  herb_medium: { id: 'herb_medium', name: '中型活力草', desc: '回复 100 点生命' },
  herb_large: { id: 'herb_large', name: '大型活力草', desc: '回复 200 点生命' },
  energy_small: { id: 'energy_small', name: '小型精力草', desc: '全技能各补 5 次使用' },
  energy_medium: { id: 'energy_medium', name: '中型精力草', desc: '全技能各补 10 次使用' },
  energy_large: { id: 'energy_large', name: '大型精力草', desc: '全技能各补 20 次使用' },
  cure_poison: { id: 'cure_poison', name: '解毒草', desc: '解除精灵的中毒状态' },
  cure_paralysis: { id: 'cure_paralysis', name: '舒筋草', desc: '解除精灵的麻痹状态' },
  cure_sleep: { id: 'cure_sleep', name: '醒神草', desc: '解除精灵的睡眠状态' },
  tm_ember: { id: 'tm_ember', name: '技能机·火星', desc: '让精灵学会火星' },
  tm_bubble: { id: 'tm_bubble', name: '技能机·水泡', desc: '让精灵学会水泡' },
  tm_vine: { id: 'tm_vine', name: '技能机·藤鞭', desc: '让精灵学会藤鞭' },
  tm_spark: { id: 'tm_spark', name: '技能机·电光', desc: '让精灵学会电光' },
  tm_rockfall: { id: 'tm_rockfall', name: '技能机·落石', desc: '让精灵学会落石' },
  tm_gust: { id: 'tm_gust', name: '技能机·风刃', desc: '让精灵学会风刃' },
  tm_blaze: { id: 'tm_blaze', name: '技能机·烈焰', desc: '让精灵学会烈焰' },
  tm_surge: { id: 'tm_surge', name: '技能机·洪流', desc: '让精灵学会洪流' },
  tm_bolt: { id: 'tm_bolt', name: '技能机·雷击', desc: '让精灵学会雷击' },
  tm_heal: { id: 'tm_heal', name: '技能机·回春', desc: '让精灵学会回春' },
  tm_thunderstorm: { id: 'tm_thunderstorm', name: '技能机·雷暴', desc: '让精灵学会雷暴（稀有）' },
  tm_quake: { id: 'tm_quake', name: '技能机·地动', desc: '让精灵学会地动' }
};

/** 治疗类道具的固定回血量（旧 herb 为按 50% 比例，单独处理） */
export const HEAL_ITEMS: Record<string, number> = {
  herb_small: 50, herb_medium: 100, herb_large: 200
};
/** 精力草：全技能各补充的 PP 次数 */
export const ENERGY_ITEMS: Record<string, number> = {
  energy_small: 5, energy_medium: 10, energy_large: 20
};
/** 解除道具 → 对应异常状态 */
export const CURE_ITEMS: Record<string, StatusId> = {
  cure_poison: 'poison', cure_paralysis: 'paralysis', cure_sleep: 'sleep'
};
export const isHealItem = (id: string): id is keyof typeof HEAL_ITEMS => Object.prototype.hasOwnProperty.call(HEAL_ITEMS, id);
export const isEnergyItem = (id: string): id is keyof typeof ENERGY_ITEMS => Object.prototype.hasOwnProperty.call(ENERGY_ITEMS, id);
export const isCureItem = (id: string): id is keyof typeof CURE_ITEMS => Object.prototype.hasOwnProperty.call(CURE_ITEMS, id);

export const MAP = [
  '####################',
  '#......#####.......#',
  '#......#...#...~~..#',
  '#..==..#...#...~~..#',
  '#..==......#.......#',
  '#..==..#####...##..#',
  '#......#...#...##..#',
  '#..S...#...#.......#',
  '#......#...#..==...#',
  '#..~~..#...#..==...#',
  '#..~~......#..==...#',
  '#......#####.......#',
  '#................H.#',
  '####################'
];

export const ENCOUNTERS = [
  { id: 1, min: 3, max: 6, w: 18 }, { id: 3, min: 3, max: 6, w: 18 },
  { id: 5, min: 4, max: 7, w: 16 }, { id: 7, min: 4, max: 7, w: 14 },
  { id: 9, min: 5, max: 8, w: 12 }, { id: 11, min: 5, max: 8, w: 12 },
  { id: 2, min: 10, max: 13, w: 4 }, { id: 4, min: 10, max: 13, w: 3 }, { id: 8, min: 10, max: 13, w: 3 },
  { id: 13, min: 14, max: 20, w: 3 }, { id: 15, min: 14, max: 20, w: 3 }, { id: 17, min: 14, max: 20, w: 3 },
  { id: 14, min: 24, max: 30, w: 2 }, { id: 16, min: 24, max: 30, w: 2 }, { id: 18, min: 24, max: 30, w: 2 },
  { id: 28, min: 26, max: 34, w: 2 }, { id: 29, min: 34, max: 42, w: 1 }
];

export const NATURES = ['勇敢','冷静','活泼','内向','贪吃','耐心','急躁','温柔'];

/** 性格修正：每个性格强化一项属性(+10%)、削弱一项(-10%)，构成 4 组对称配对。
 *  atk=攻击 def=防御 spd=速度 hp=生命。无修正的项不列出。 */
export const NATURE_MODS: Record<string, Partial<Record<'hp'|'atk'|'def'|'spd', number>>> = {
  勇敢: { atk: 1.1, spd: 0.9 },    // 攻↑ 速↓
  急躁: { spd: 1.1, def: 0.9 },    // 速↑ 防↓
  温柔: { hp: 1.1,  atk: 0.9 },    // 血↑ 攻↓
  冷静: { def: 1.1, spd: 0.9 },    // 防↑ 速↓
  活泼: { spd: 1.1, atk: 0.9 },    // 速↑ 攻↓
  内向: { def: 1.1, atk: 0.9 },    // 防↑ 攻↓
  贪吃: { hp: 1.1,  def: 0.9 },    // 血↑ 防↓
  耐心: { atk: 1.1, def: 0.9 }     // 攻↑ 防↓
};

/** 性格修正的可读描述（详情面板/战斗提示用） */
export function natureDesc(nature: string): string {
  const mod = NATURE_MODS[nature];
  if (!mod) return '无修正';
  const label: Record<string, string> = { hp: '生命', atk: '攻击', def: '防御', spd: '速度' };
  const up = Object.entries(mod).filter(([, v]) => (v as number) > 1).map(([k]) => label[k] + '↑');
  const down = Object.entries(mod).filter(([, v]) => (v as number) < 1).map(([k]) => label[k] + '↓');
  return [...up, ...down].join(' ');
}

export const ART = {
  trainerMale: '/art/trainer_male.png',
  trainerFemale: '/art/trainer_female.png',
  trainerMaleHd: '/art/trainer_male_hd.png',
  trainerFemaleHd: '/art/trainer_female_hd.png',
  // 二次元默认立绘（无球男主 v2 + 女主），标题/对话/选宠/名片统一使用
  trainerMaleAnime: '/art/trainer_male_anime_v2.png',
  trainerFemaleAnime: '/art/trainer_female_anime.png',
  spirits: '/art/spirits.png',
  sceneGrass: '/art/scene_grass.png',
  sceneSky: '/art/scene_sky.png',
  sceneVillage: '/art/scene_village.png',
  sceneMeadow: '/art/scene_meadow.png',
  sceneStream: '/art/scene_stream.png',
  sceneCavern: '/art/scene_cavern.png',
  sceneGlacier: '/art/scene_glacier.png',
  sceneVolcano: '/art/scene_volcano.png',
  sceneFairy: '/art/scene_fairy.png',
  sceneDojo: '/art/scene_dojo.png'
};
/** 精灵群像图集：sheet 0 = 初代 12 只(3×2)，sheet 1 = 第二世代 6 只(3×2)，
 *  sheet 2 = 妖精族 9 只(3×3)，sheet 3 = 道馆世代 3 只(3×1)。
 *  布局差异见 SPIRIT_LAYOUT，AGNES 生成后覆盖同名文件即可。 */
export const SPIRIT_SHEETS = [ART.spirits, '/art/spirits2.png', '/art/spirits_fairy.png', '/art/spirits_dojo.png'];
/** [col, row, sheet]  sheet 省略默认 0（兼容旧写法） */
export const SPIRIT_CELL: Record<number, [number, number, number?]> = {
  1: [0,0,0], 2: [0,0,0],
  3: [1,0,0], 4: [1,0,0],
  5: [2,0,0], 6: [2,0,0],
  7: [0,1,0], 8: [0,1,0],
  9: [1,1,0], 10: [1,1,0],
  11: [2,1,0], 12: [2,1,0],
  // 第二世代：新群像 spirits2.png 的 3×2 格（上排基础形态 / 下排进化形态，各占一格）
  13: [0,0,1], 15: [1,0,1], 17: [2,0,1],
  14: [0,1,1], 16: [1,1,1], 18: [2,1,1],
  // 妖精族：spirits_fairy.png 的 3×3 格（每列一条链，上/中/下 = 一/二/三形态）
  19: [0,0,2], 20: [0,1,2], 21: [0,2,2],
  22: [1,0,2], 23: [1,1,2], 24: [1,2,2],
  25: [2,0,2], 26: [2,1,2], 27: [2,2,2],
  // 道馆世代：spirits_dojo.png 的 3×1 格（磐石童 / 岩雷卫 / 霆岳王）
  28: [0,0,3], 29: [1,0,3], 30: [2,0,3]
};

export const TILE = 32;
export const START_PARTNER = 1;
export const START_BALLS = 5;          // 普通灵兽球（灵兽种对症）
export const START_FAIRY_BALLS = 3;    // 普通妖精球（妖精种对症）
export const START_HERBS = 3;
