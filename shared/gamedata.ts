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

/* ---- 特性（战斗系统深化 2026-11-30；方向C 2026-12-02 起支持个体覆盖）----
 * 物种有固定特性（同种族值/属性，随进化改变）；特性胶囊可为单个精灵写入 abilityOverride，
 * 覆盖物种特性。旧存档缺省无覆盖，读取时补齐为 null。
 * 效果为纯数值修正：属性增伤 / 全伤害加成 / 受到伤害减免 / 速度加成 / 免疫异常。 */
export type AbilityId = 'blaze' | 'torrent' | 'verdant' | 'thunder' | 'sturdy' | 'swift' | 'clarity' | 'resonance';
export interface Ability {
  id: AbilityId; name: string; icon: string; color: string; desc: string;
  boostType?: ElementType;  // 该属性技能增伤
  boostMult?: number;       // 增伤倍率
  allMult?: number;         // 全技能伤害倍率
  guard?: number;           // 受到伤害倍率（<1 减伤）
  speed?: number;           // 先手速度倍率
  immuneStatus?: boolean;   // 免疫异常状态
}
export const ABILITIES: Record<AbilityId, Ability> = {
  blaze:     { id: 'blaze',     name: '烈焰之心', icon: '焰', color: '#e8663c', desc: '焰系技能威力 ×1.25', boostType: 'fire',    boostMult: 1.25 },
  torrent:   { id: 'torrent',   name: '潮汐之息', icon: '潮', color: '#3c8ce8', desc: '潮系技能威力 ×1.25', boostType: 'water',   boostMult: 1.25 },
  verdant:   { id: 'verdant',   name: '森野之灵', icon: '森', color: '#4fb05a', desc: '木系技能威力 ×1.25', boostType: 'wood',    boostMult: 1.25 },
  thunder:   { id: 'thunder',   name: '雷霆之怒', icon: '雷', color: '#d1a32b', desc: '雷系技能威力 ×1.25', boostType: 'thunder', boostMult: 1.25 },
  sturdy:    { id: 'sturdy',    name: '磐石之躯', icon: '岩', color: '#a08963', desc: '受到伤害 ×0.85', guard: 0.85 },
  swift:     { id: 'swift',     name: '疾风之翼', icon: '疾', color: '#63b6b0', desc: '速度 ×1.15，更容易先手', speed: 1.15 },
  clarity:   { id: 'clarity',   name: '澄明之心', icon: '净', color: '#b5478f', desc: '免疫异常状态', immuneStatus: true },
  resonance: { id: 'resonance', name: '共鸣之律', icon: '律', color: '#7d6cc9', desc: '全技能威力 ×1.1', allMult: 1.1 }
};
export const ABILITY_IDS = Object.keys(ABILITIES) as AbilityId[];
export function isAbilityId(v: unknown): v is AbilityId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ABILITIES, v);
}
/** 物种→特性映射（按物种固定，覆盖全部 33 只；缺省回退 resonance） */
export const SPECIES_ABILITIES: Record<number, AbilityId> = {
  1: 'blaze', 2: 'blaze', 3: 'torrent', 4: 'torrent', 5: 'verdant', 6: 'verdant',
  7: 'thunder', 8: 'swift', 9: 'sturdy', 10: 'sturdy', 11: 'swift', 12: 'swift',
  13: 'blaze', 14: 'blaze', 15: 'torrent', 16: 'sturdy', 17: 'verdant', 18: 'verdant',
  19: 'verdant', 20: 'verdant', 21: 'clarity', 22: 'torrent', 23: 'torrent', 24: 'resonance',
  25: 'thunder', 26: 'swift', 27: 'clarity', 28: 'sturdy', 29: 'sturdy', 30: 'sturdy',
  31: 'blaze', 32: 'blaze', 33: 'blaze',
  // 第六世代：霜寒链潮汐、星陨链磐石、曦光链疾风、馆主共鸣
  34: 'torrent', 35: 'torrent', 36: 'torrent',
  37: 'sturdy', 38: 'sturdy', 39: 'sturdy',
  40: 'swift', 41: 'swift', 42: 'swift',
  43: 'resonance'
};
export function speciesAbility(species: number): AbilityId {
  return SPECIES_ABILITIES[species] || 'resonance';
}

/* ---- 个体养成参数（方向C，前后端共用）----
 * 羁绊度：战斗胜利后出战精灵获得，满级 100；提供最多 +10% 伤害 / -8% 受伤。
 * 洗练石：服务端按种子重算 4 项 IV，锁定项保持不变；上限 15。 */
export const GROWTH_CONFIG = {
  bondMax: 100,
  bondWinGain: 8,
  bondAttackMax: 0.10,
  bondGuardMax: 0.08,
  ivMax: 15
} as const;

/* ---- 天气（战斗系统深化 2026-11-30）----
 * 每场战斗开始时按种子确定性选一种天气，双方技能与 UI 提示共用同一倍率表。 */
export type WeatherId = 'clear' | 'sun' | 'rain' | 'storm' | 'sand' | 'wind';
export interface Weather {
  id: WeatherId; name: string; icon: string; color: string; light: string; desc: string;
  boost?: Partial<Record<ElementType, number>>;
  /** 命中率乘算修正：恶劣天气削弱非必中技能（无值按 1 计，必中技能不受影响） */
  hit?: number;
  /** 天气专属提示（HUD / 战斗播报用） */
  tip?: string;
}
export const WEATHERS: Record<WeatherId, Weather> = {
  clear: { id: 'clear', name: '晴朗', icon: '○', color: '#7d8aa0', light: '#eef1f5', desc: '无天气修正', hit: 1, tip: '视野通透，命中稳定' },
  sun:   { id: 'sun',   name: '烈日', icon: '☀', color: '#e8663c', light: '#fff0e4', desc: '焰系 ×1.3 / 潮系 ×0.7', boost: { fire: 1.3, water: 0.7 }, hit: 1, tip: '烈日灼烧，焰系技能威力大涨' },
  rain:  { id: 'rain',  name: '阴雨', icon: '☂', color: '#3c8ce8', light: '#e8f2ff', desc: '潮系 ×1.3 / 焰系 ×0.7 · 命中 ×0.95', boost: { water: 1.3, fire: 0.7 }, hit: 0.95, tip: '雨幕遮挡视线，命中略降' },
  storm: { id: 'storm', name: '雷暴', icon: 'ϟ', color: '#d1a32b', light: '#fff8dc', desc: '雷系 ×1.3 / 岩系 ×0.7 · 命中 ×0.95', boost: { thunder: 1.3, rock: 0.7 }, hit: 0.95, tip: '雷光乱窜，招式不易锁敌' },
  sand:  { id: 'sand',  name: '沙暴', icon: '≋', color: '#a08963', light: '#f6f1e7', desc: '岩系 ×1.3 / 风系 ×0.7 · 命中 ×0.9', boost: { rock: 1.3, wind: 0.7 }, hit: 0.9, tip: '沙尘蔽目，命中明显下降' },
  wind:  { id: 'wind',  name: '劲风', icon: '≈', color: '#63b6b0', light: '#e8f8f6', desc: '风系 ×1.3 / 木系 ×0.7 · 命中 ×0.95', boost: { wind: 1.3, wood: 0.7 }, hit: 0.95, tip: '强风横吹，飞射招式容易偏离' }
};
export const WEATHER_IDS = Object.keys(WEATHERS) as WeatherId[];

/* ---- 世界时段（阶段 11 天气时段轮换 2026-12-10）----
 * 一天分四个时段，不同时段的天气权重不同：白天多烈日、夜晚多雷暴沙暴、
 * 黄昏多阴雨、清晨多劲风。世界天气按时段权重 + 周期索引确定性选取（见 rules.worldWeatherAt），
 * 同一周期内全球天气不变，前后端用同一函数算，服务端另有权威接口。 */
export type DayPhaseId = 'dawn' | 'day' | 'dusk' | 'night';
export interface DayPhase {
  id: DayPhaseId; name: string; icon: string;
  /** 起始小时（含）/ 结束小时（不含）；night 跨零点（20→5） */
  from: number; to: number;
  color: string; light: string; desc: string;
  /** 该时段的天气权重（未列出的天气按 1 计） */
  weatherBias: Partial<Record<WeatherId, number>>;
}
export const DAY_PHASES: Record<DayPhaseId, DayPhase> = {
  dawn: {
    id: 'dawn', name: '清晨', icon: '🌅', from: 5, to: 8, color: '#e8a06a', light: '#fff3e8',
    desc: '晨光微露 · 劲风活跃', weatherBias: { wind: 2.4, clear: 1.6, rain: 0.7, sun: 0.5 }
  },
  day: {
    id: 'day', name: '白昼', icon: '☀', from: 8, to: 17, color: '#e0a92e', light: '#fffbeb',
    desc: '日头正盛 · 烈日频发', weatherBias: { sun: 2.6, clear: 1.6, storm: 0.7, sand: 0.8 }
  },
  dusk: {
    id: 'dusk', name: '黄昏', icon: '🌇', from: 17, to: 20, color: '#d9704a', light: '#ffeadf',
    desc: '晚霞渐起 · 阴雨将至', weatherBias: { rain: 2.0, wind: 1.6, sun: 0.6, clear: 0.9 }
  },
  night: {
    id: 'night', name: '夜晚', icon: '🌙', from: 20, to: 5, color: '#5b6fc0', light: '#e9ecff',
    desc: '夜色深沉 · 雷暴沙暴易成形', weatherBias: { storm: 2.4, sand: 1.8, clear: 0.8, sun: 0.15 }
  }
};
export const DAY_PHASE_IDS: DayPhaseId[] = ['dawn', 'day', 'dusk', 'night'];

/** 世界轮换参数：天气每 3 小时换一次（一天 8 个周期），与四时段叠加产生昼夜天气性格。 */
export const WORLD_CONFIG = {
  weatherPeriodMin: 180
} as const;

/* ---- 场地（战斗系统深化 2026-12-01）----
 * 场地按副本固定（每个副本一种地形），与随机天气互补：
 *  - 天气影响属性伤害倍率（增/减伤）
 *  - 场地影响「先手速度」与「命中率」，并给该副本主题属性小幅增伤
 * 服务端仍按结果+种子发奖、不重算伤害，故场地只作用于客户端演出/提示。 */
export type TerrainId = 'plain' | 'grass' | 'shore' | 'cave' | 'frost' | 'magma' | 'bloom' | 'dojo';
export interface Terrain {
  id: TerrainId; name: string; icon: string; color: string; light: string; desc: string;
  /** 主题属性增伤（与天气叠加） */
  boost?: Partial<Record<ElementType, number>>;
  /** 先手速度修正（按出战精灵属性）：克制属性抢先、迟钝属性让先 */
  speed?: Partial<Record<ElementType, number>>;
}
export const TERRAINS: Record<TerrainId, Terrain> = {
  plain: { id: 'plain', name: '平原', icon: '▤', color: '#7d8aa0', light: '#eef1f5', desc: '开阔平地 · 无场地修正' },
  grass: { id: 'grass', name: '草野', icon: '❋', color: '#4fb05a', light: '#e8f7e9', desc: '木系 ×1.15 · 木/风系先手 +10%', boost: { wood: 1.15 }, speed: { wood: 1.1, wind: 1.1 } },
  shore: { id: 'shore', name: '浅滩', icon: '≈', color: '#3c8ce8', light: '#e8f2ff', desc: '潮系 ×1.15 · 潮系先手 +10%', boost: { water: 1.15 }, speed: { water: 1.1 } },
  cave:  { id: 'cave',  name: '岩窟', icon: '▦', color: '#a08963', light: '#f6f1e7', desc: '岩系 ×1.15 · 岩系先手 +12%，风系 -10%', boost: { rock: 1.15 }, speed: { rock: 1.12, wind: 0.9 } },
  frost: { id: 'frost', name: '霜原', icon: '❄', color: '#7dd8f5', light: '#eafaff', desc: '潮系 ×1.15 · 风系先手 -12%', boost: { water: 1.15 }, speed: { wind: 0.88 } },
  magma: { id: 'magma', name: '熔岩', icon: '▲', color: '#e8663c', light: '#ffefe6', desc: '焰系 ×1.15 · 焰系先手 +12%，潮系 -10%', boost: { fire: 1.15 }, speed: { fire: 1.12, water: 0.9 } },
  bloom: { id: 'bloom', name: '花海', icon: '✿', color: '#c79bff', light: '#f5edff', desc: '妖精场地 · 木系 ×1.12，木/妖精系先手 +8%', boost: { wood: 1.12 }, speed: { wood: 1.08 } },
  dojo:  { id: 'dojo',  name: '雷纹台', icon: 'ϟ', color: '#d1a32b', light: '#fff8dc', desc: '道馆试炼 · 雷系 ×1.15，雷系先手 +15%', boost: { thunder: 1.15 }, speed: { thunder: 1.15 } }
};
export const TERRAIN_IDS = Object.keys(TERRAINS) as TerrainId[];
/** 副本 id → 场地（固定映射；缺省回退 plain） */
export const DUNGEON_TERRAIN: Record<string, TerrainId> = {
  meadow: 'grass', stream: 'shore', cavern: 'cave', glacier: 'frost',
  volcano: 'magma', fairy: 'bloom', dojo: 'dojo', ember: 'magma', flame: 'magma',
  frost: 'frost', meteor: 'cave', dawn: 'magma', trinity: 'dojo'
};
export function terrainForDungeon(dungeonId: string | undefined): TerrainId {
  return (dungeonId && DUNGEON_TERRAIN[dungeonId]) || 'plain';
}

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
  /** 伤害类型：physical 用物攻/物防，special 用魔攻/魔防；未标注默认物理（兼容旧数据） */
  category?: 'physical' | 'special';
  /** 命中后附加的异常状态与概率（0-1，缺省为无附加状态） */
  status?: StatusId; statusRate?: number;
  /** 先制度：数值大的技能优先出手；缺省 0。与有效速度共同决定回合内行动顺序 */
  priority?: number;
}
/** 技能伤害类型（详情面板与伤害公式共用；缺省按物理处理） */
export function skillCategory(id: string): 'physical' | 'special' {
  return SKILLS[id]?.category === 'special' ? 'special' : 'physical';
}
export const SKILLS: Record<string, Skill> = {
  tackle:   { name: '冲撞', type: 'normal',  power: 40, acc: 100, pp: 45, kind:'dmg', category:'physical' },
  ember:    { name: '火星', type: 'fire',    power: 55, acc: 95,  pp: 25, kind:'dmg', category:'special', status: 'poison',    statusRate: 0.10 },
  blaze:    { name: '烈焰', type: 'fire',    power: 85, acc: 85,  pp: 10, kind:'dmg', category:'special', status: 'poison',    statusRate: 0.20 },
  bubble:   { name: '水泡', type: 'water',   power: 55, acc: 95,  pp: 25, kind:'dmg', category:'special' },
  surge:    { name: '洪流', type: 'water',   power: 85, acc: 85,  pp: 10, kind:'dmg', category:'special' },
  vine:     { name: '藤鞭', type: 'wood',    power: 55, acc: 95,  pp: 25, kind:'dmg', category:'physical', status: 'paralysis', statusRate: 0.20 },
  crush:    { name: '木碎', type: 'wood',    power: 85, acc: 85,  pp: 10, kind:'dmg', category:'physical', status: 'paralysis', statusRate: 0.30 },
  spark:    { name: '电光', type: 'thunder', power: 55, acc: 95,  pp: 25, kind:'dmg', category:'special', status: 'paralysis', statusRate: 0.20, priority: 1 },
  bolt:     { name: '雷击', type: 'thunder', power: 85, acc: 85,  pp: 10, kind:'dmg', category:'special', status: 'paralysis', statusRate: 0.30 },
  rockfall: { name: '落石', type: 'rock',    power: 55, acc: 95,  pp: 25, kind:'dmg', category:'physical' },
  avalanche:{ name: '岩崩', type: 'rock',    power: 85, acc: 85,  pp: 10, kind:'dmg', category:'physical' },
  gust:     { name: '风刃', type: 'wind',    power: 55, acc: 95,  pp: 25, kind:'dmg', category:'physical', status: 'sleep',     statusRate: 0.15 },
  storm:    { name: '风暴', type: 'wind',    power: 85, acc: 85,  pp: 10, kind:'dmg', category:'special', status: 'sleep',     statusRate: 0.25 },
  // 高阶技能（内容扩充：新精灵链）
  inferno:  { name: '炼狱', type: 'fire',    power: 95, acc: 80,  pp: 5,  kind:'dmg', category:'special', status: 'poison',    statusRate: 0.30 },
  torrent:  { name: '怒涛', type: 'water',   power: 95, acc: 80,  pp: 5,  kind:'dmg', category:'special' },
  verdant:  { name: '森罗', type: 'wood',    power: 95, acc: 80,  pp: 5,  kind:'dmg', category:'special', status: 'paralysis', statusRate: 0.30 },
  heal:     { name: '回春', type: 'normal',  power: 0,  acc: 100, pp: 10, kind: 'heal', value: 0.5 },
  // 道馆 BOSS 专属高阶技能（雷霆试炼）
  thunderstorm:{ name:'雷暴', type:'thunder', power: 120, acc: 75, pp: 5, kind:'dmg', category:'special', status:'paralysis', statusRate: 0.40 },
  quake:    { name:'地动', type:'rock',     power: 95, acc: 85, pp: 5,  kind:'dmg', category:'physical', status:'paralysis', statusRate: 0.20 },
  // 熔火道馆专属高阶技能（第五世代 · 炎凤链）
  solarflare:{ name:'烈日', type:'fire',   power: 120, acc: 75, pp: 5, kind:'dmg', category:'special', status:'poison', statusRate: 0.40 },
  fireblade: { name:'炎刃', type:'fire',   power: 95, acc: 85, pp: 5, kind:'dmg', category:'physical', status:'poison', statusRate: 0.20 }
};

export interface Species {
  id: number; name: string; type: ElementType;
  race?: import('./types').Race;  // 灵兽种 / 妖精种（决定哪种球对症）；省略默认 beast（现有 18 只）
  /** 六维种族值：生命 / 物理攻击 / 魔法攻击 / 物理防御 / 魔法防御 / 速度 */
  base: { hp: number; patk: number; spat: number; pdef: number; sdef: number; spd: number };
  skills: string[]; evolve: { lv: number; to: number } | null; shape: string; desc: string;
}
export const MONSTERS: Record<number, Species> = {
  1:  { id: 1,  name: '焰苗兽', type: 'fire',    base: { hp: 45, patk: 56, spat: 48, pdef: 42, sdef: 38, spd: 55 }, skills: ['tackle','ember'],              evolve: { lv: 16, to: 2 },  shape: 'flame',   desc: '额头的小火苗会随情绪摇曳。' },
  2:  { id: 2,  name: '焰鬃兽', type: 'fire',    base: { hp: 68, patk: 70, spat: 94, pdef: 56, sdef: 64, spd: 78 }, skills: ['ember','blaze','tackle'],     evolve: null,               shape: 'flame',   desc: '鬃毛燃烧着永不熄灭的火焰。' },
  3:  { id: 3,  name: '潮泡兽', type: 'water',   base: { hp: 50, patk: 44, spat: 46, pdef: 46, sdef: 50, spd: 48 }, skills: ['tackle','bubble'],            evolve: { lv: 16, to: 4 },  shape: 'bubble',  desc: '背上驮着一颗装满泉水的泡泡。' },
  4:  { id: 4,  name: '潮涛兽', type: 'water',   base: { hp: 78, patk: 62, spat: 78, pdef: 70, sdef: 80, spd: 62 }, skills: ['bubble','surge','tackle'],    evolve: null,               shape: 'bubble',  desc: '能掀起足以吞没小船的巨浪。' },
  5:  { id: 5,  name: '木芽兽', type: 'wood',    base: { hp: 48, patk: 58, spat: 42, pdef: 60, sdef: 44, spd: 45 }, skills: ['tackle','vine'],              evolve: { lv: 18, to: 6 },  shape: 'leaf',    desc: '头顶的嫩芽晒足阳光会舒展。' },
  6:  { id: 6,  name: '木角兽', type: 'wood',    base: { hp: 74, patk: 90, spat: 66, pdef: 96, sdef: 68, spd: 55 }, skills: ['vine','crush','tackle'],      evolve: null,               shape: 'leaf',    desc: '树般的巨角能撞碎岩石。' },
  7:  { id: 7,  name: '电绒兽', type: 'thunder', base: { hp: 42, patk: 46, spat: 64, pdef: 36, sdef: 40, spd: 70 }, skills: ['tackle','spark'],            evolve: { lv: 18, to: 8 },  shape: 'spark',   desc: '绒毛摩擦时会发出细密的电光。' },
  8:  { id: 8,  name: '雷纹兽', type: 'thunder', base: { hp: 66, patk: 74, spat: 102, pdef: 52, sdef: 64, spd: 96 }, skills: ['spark','bolt','tackle'],     evolve: null,               shape: 'spark',   desc: '奔跑时身后留下闪电般的纹路。' },
  9:  { id: 9,  name: '岩仔',   type: 'rock',    base: { hp: 55, patk: 56, spat: 40, pdef: 74, sdef: 50, spd: 35 }, skills: ['tackle','rockfall'],         evolve: { lv: 20, to: 10 }, shape: 'rock',    desc: '喜欢蜷在石堆里睡一整天。' },
  10: { id: 10, name: '岩卫',   type: 'rock',    base: { hp: 85, patk: 84, spat: 60, pdef: 118, sdef: 82, spd: 45 }, skills: ['rockfall','avalanche','tackle'], evolve: null,          shape: 'rock',    desc: '坚硬身躯是同伴最可靠的屏障。' },
  11: { id: 11, name: '风羽兽', type: 'wind',    base: { hp: 46, patk: 62, spat: 46, pdef: 46, sdef: 38, spd: 68 }, skills: ['tackle','gust'],            evolve: { lv: 20, to: 12 }, shape: 'wind',    desc: '羽翼轻盈，能借风滑翔很远。' },
  12: { id: 12, name: '风翔兽', type: 'wind',    base: { hp: 70, patk: 88, spat: 72, pdef: 60, sdef: 64, spd: 100 }, skills: ['gust','storm','tackle'],     evolve: null,               shape: 'wind',    desc: '展翅时气流会卷起地上的花瓣。' },
  // —— 第二世代（内容扩充：冰原 / 火山副本专属链）——
  13: { id: 13, name: '焰尾兽', type: 'fire',    base: { hp: 48, patk: 58, spat: 56, pdef: 46, sdef: 42, spd: 58 }, skills: ['tackle','ember'],            evolve: { lv: 22, to: 14 }, shape: 'flame',   desc: '尾尖的火苗能照亮整条山道。' },
  14: { id: 14, name: '烈焰狮', type: 'fire',    base: { hp: 74, patk: 74, spat: 110, pdef: 62, sdef: 70, spd: 82 }, skills: ['ember','inferno','blaze','tackle'], evolve: null, shape: 'flame', desc: '鬃毛化作流动的熔岩，威严无比。' },
  15: { id: 15, name: '冰晶兽', type: 'water',   base: { hp: 52, patk: 42, spat: 50, pdef: 56, sdef: 54, spd: 44 }, skills: ['tackle','bubble'],           evolve: { lv: 22, to: 16 }, shape: 'bubble',  desc: '体内流淌着永不结冰的寒泉。' },
  16: { id: 16, name: '冰川兽', type: 'water',   base: { hp: 88, patk: 66, spat: 78, pdef: 108, sdef: 88, spd: 50 }, skills: ['bubble','torrent','surge','tackle'], evolve: null, shape: 'bubble', desc: '背脊耸立着万年不化的冰脊。' },
  17: { id: 17, name: '影叶兽', type: 'wood',    base: { hp: 46, patk: 62, spat: 44, pdef: 48, sdef: 42, spd: 62 }, skills: ['tackle','vine'],             evolve: { lv: 24, to: 18 }, shape: 'leaf',    desc: '藏在树影里，只露出一双亮眼。' },
  18: { id: 18, name: '古树兽', type: 'wood',    base: { hp: 80, patk: 94, spat: 78, pdef: 98, sdef: 78, spd: 58 }, skills: ['vine','verdant','crush','tackle'], evolve: null, shape: 'leaf', desc: '据说是森林守护者亲手种下的。' },
  // —— 妖精族（拟人化三形态，妖精秘境专属；race=fairy，需妖精球对症）——
  19: { id: 19, name: '花苞仙', type: 'wood', race: 'fairy', base: { hp: 44, patk: 54, spat: 42, pdef: 46, sdef: 38, spd: 56 }, skills: ['tackle','vine'],                evolve: { lv: 18, to: 20 }, shape: 'fairy_flower', desc: '莲花苞帽还未绽放，害羞地躲在花瓣后。' },
  20: { id: 20, name: '花冠仙', type: 'wood', race: 'fairy', base: { hp: 66, patk: 86, spat: 66, pdef: 78, sdef: 58, spd: 74 }, skills: ['vine','crush','tackle'],         evolve: { lv: 30, to: 21 }, shape: 'fairy_flower', desc: '花环随步伐轻摇，花瓣裙散发着春日芬芳。' },
  21: { id: 21, name: '花神',   type: 'wood', race: 'fairy', base: { hp: 92, patk: 106, spat: 86, pdef: 102, sdef: 86, spd: 88 }, skills: ['crush','verdant','vine','tackle'], evolve: null, shape: 'fairy_flower', desc: '盛开的莲花冠与层叠花瓣裙，森林花之女神。' },
  22: { id: 22, name: '月露灵', type: 'water', race: 'fairy', base: { hp: 42, patk: 40, spat: 52, pdef: 42, sdef: 50, spd: 50 }, skills: ['tackle','bubble'],              evolve: { lv: 18, to: 23 }, shape: 'fairy_moon', desc: '水滴裙映着月色，脚步轻盈如露珠滚动。' },
  23: { id: 23, name: '月华灵', type: 'water', race: 'fairy', base: { hp: 64, patk: 62, spat: 82, pdef: 68, sdef: 76, spd: 70 }, skills: ['bubble','surge','tackle'],       evolve: { lv: 30, to: 24 }, shape: 'fairy_moon', desc: '月牙发饰在夜色中泛着温柔的银光。' },
  24: { id: 24, name: '月神',   type: 'water', race: 'fairy', base: { hp: 90, patk: 80, spat: 100, pdef: 94, sdef: 106, spd: 84 }, skills: ['surge','torrent','bubble','tackle'], evolve: null, shape: 'fairy_moon', desc: '满月光环加冕，银发礼服流淌着星辉的月之女神。' },
  25: { id: 25, name: '星砂童', type: 'thunder', race: 'fairy', base: { hp: 40, patk: 42, spat: 58, pdef: 38, sdef: 42, spd: 62 }, skills: ['tackle','spark'],              evolve: { lv: 18, to: 26 }, shape: 'fairy_star', desc: '星星帽洒落细碎星砂，好奇地眨着大眼。' },
  26: { id: 26, name: '星辉仙', type: 'thunder', race: 'fairy', base: { hp: 62, patk: 70, spat: 90, pdef: 60, sdef: 68, spd: 88 }, skills: ['spark','bolt','tackle'],       evolve: { lv: 30, to: 27 }, shape: 'fairy_star', desc: '璀璨星冠与星空裙装，举手投足星光流转。' },
  27: { id: 27, name: '星神',   type: 'thunder', race: 'fairy', base: { hp: 86, patk: 90, spat: 110, pdef: 84, sdef: 92, spd: 104 }, skills: ['bolt','storm','spark','tackle'], evolve: null, shape: 'fairy_star', desc: '银河拖尾长裙旋动时，仿佛整片星空都在闪耀。' },
  // —— 第四世代（道馆主题：岩雷守护者三形态，灵兽种；最终形态为雷霆道馆 BOSS）——
  28: { id: 28, name: '磐石童', type: 'rock',    base: { hp: 56, patk: 60, spat: 44, pdef: 82, sdef: 54, spd: 38 }, skills: ['tackle','rockfall'],                 evolve: { lv: 28, to: 29 }, shape: 'rock',    desc: '把小石块当作蛋抱着睡，梦里都在练习翻滚。' },
  29: { id: 29, name: '岩雷卫', type: 'rock',    base: { hp: 78, patk: 90, spat: 66, pdef: 114, sdef: 78, spd: 58 }, skills: ['rockfall','quake','spark','tackle'],   evolve: { lv: 42, to: 30 }, shape: 'rock',    desc: '岩甲缝隙间流淌着淡蓝的电纹，越愤怒越亮。' },
  30: { id: 30, name: '霆岳王', type: 'thunder', base: { hp: 118, patk: 100, spat: 116, pdef: 112, sdef: 96, spd: 92 }, skills: ['thunderstorm','bolt','quake','avalanche'], evolve: null, shape: 'rock', desc: '雷霆道馆的守护神，半血时雷云缠身进入狂暴形态。' },
  // —— 第五世代（熔火主题：炎凤三形态，灵兽种；最终形态为熔火道馆 BOSS）——
  31: { id: 31, name: '火苗灵', type: 'fire', base: { hp: 54, patk: 50, spat: 66, pdef: 42, sdef: 42, spd: 64 }, skills: ['tackle','ember'], evolve: { lv: 28, to: 32 }, shape: 'flame', desc: '头顶的火苗会随着心情摇曳，开心时窜得老高。' },
  32: { id: 32, name: '烈羽兽', type: 'fire', base: { hp: 78, patk: 90, spat: 82, pdef: 58, sdef: 66, spd: 96 }, skills: ['ember','fireblade','gust','tackle'], evolve: { lv: 42, to: 33 }, shape: 'flame', desc: '展开双翼时，层叠的焰羽会拖出一道炽热的弧光。' },
  33: { id: 33, name: '焚天炎帝', type: 'fire', base: { hp: 116, patk: 106, spat: 118, pdef: 104, sdef: 96, spd: 104 }, skills: ['solarflare','fireblade','inferno','gust'], evolve: null, shape: 'flame', desc: '熔火道馆的守护神，展翼时如烈焰遮蔽半空，半血时进入焚天形态。' },
  // —— 第六世代·霜寒极光链（三关之一；水/风系，最终形态「极光皇」为霜寒之境关底 BOSS）——
  34: { id: 34, name: '霜晶兽', type: 'water', base: { hp: 52, patk: 44, spat: 60, pdef: 50, sdef: 62, spd: 52 }, skills: ['tackle','bubble'], evolve: { lv: 30, to: 35 }, shape: 'frost', desc: '体内流淌着极寒的霜泉，呼气会在空中凝出细小的冰晶。' },
  35: { id: 35, name: '冰凌兽', type: 'water', base: { hp: 74, patk: 60, spat: 88, pdef: 74, sdef: 90, spd: 68 }, skills: ['bubble','surge','gust','tackle'], evolve: { lv: 44, to: 36 }, shape: 'frost', desc: '背脊耸立着冰棱，跑动时会留下一道寒霜的轨迹。' },
  36: { id: 36, name: '极光皇', type: 'water', base: { hp: 96, patk: 76, spat: 112, pdef: 92, sdef: 114, spd: 88 }, skills: ['surge','torrent','storm','bubble'], evolve: null, shape: 'frost', desc: '霜寒之境的守护者，周身环绕着流转的极光，半血时冰冕迸发进入极昼形态。' },
  // —— 第六世代·幽夜星陨链（三关之一；岩/雷系，最终形态「星陨巨兽」为星陨遗迹关底 BOSS）——
  37: { id: 37, name: '陨石兽', type: 'rock', base: { hp: 56, patk: 60, spat: 42, pdef: 74, sdef: 52, spd: 38 }, skills: ['tackle','rockfall'], evolve: { lv: 30, to: 38 }, shape: 'meteor', desc: '像一块坠落的星石，身上布满会发光的细小矿脉。' },
  38: { id: 38, name: '星陨卫', type: 'rock', base: { hp: 80, patk: 90, spat: 64, pdef: 108, sdef: 78, spd: 56 }, skills: ['rockfall','quake','spark','tackle'], evolve: { lv: 44, to: 39 }, shape: 'meteor', desc: '岩甲缝隙间嵌着陨铁，能引动天外坠星的力量。' },
  39: { id: 39, name: '星陨巨兽', type: 'rock', base: { hp: 112, patk: 116, spat: 74, pdef: 128, sdef: 92, spd: 68 }, skills: ['avalanche','quake','bolt','thunderstorm'], evolve: null, shape: 'meteor', desc: '星陨遗迹的守护者，巨躯如山，半血时陨星加身进入坠星形态。' },
  // —— 第六世代·曦光圣羽链（三关之一；火/风系，最终形态「曦光天马」为曦光神殿关底 BOSS）——
  40: { id: 40, name: '曦光雏', type: 'fire', base: { hp: 50, patk: 56, spat: 58, pdef: 44, sdef: 46, spd: 70 }, skills: ['tackle','ember'], evolve: { lv: 30, to: 41 }, shape: 'dawn', desc: '翅尖燃着晨曦般的暖焰，拍打时会洒落金色的光羽。' },
  41: { id: 41, name: '云翎兽', type: 'fire', base: { hp: 76, patk: 84, spat: 90, pdef: 66, sdef: 70, spd: 98 }, skills: ['ember','fireblade','gust','tackle'], evolve: { lv: 44, to: 42 }, shape: 'dawn', desc: '展翼时能乘风而上，云翎在阳光下泛着圣洁的光泽。' },
  42: { id: 42, name: '曦光天马', type: 'fire', base: { hp: 98, patk: 104, spat: 118, pdef: 84, sdef: 90, spd: 112 }, skills: ['solarflare','fireblade','storm','gust'], evolve: null, shape: 'dawn', desc: '曦光神殿的守护者，鬃毛如日轮燃烧，半血时展翼进入曜日形态。' },
  // —— 第六世代·第三道馆馆主专属「三辉圣兽」（融合霜寒/星陨/曦光三系力量）——
  43: { id: 43, name: '三辉圣兽', type: 'normal', base: { hp: 124, patk: 118, spat: 118, pdef: 116, sdef: 116, spd: 108 }, skills: ['thunderstorm','solarflare','torrent','quake'], evolve: null, shape: 'trinity', desc: '第三道馆馆主的伙伴，集霜寒、星陨、曦光三辉于一体，半血时三辉共鸣进入统御形态。' }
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
  { cols: 3, rows: 1 }, // sheet 3 道馆世代（3 只一横排）
  { cols: 3, rows: 1 }, // sheet 4 熔火世代（3 只一横排）
  { cols: 3, rows: 4 }  // sheet 5 第六世代：前 3 行 = 霜寒/星陨/曦光链，第 4 行 = 馆主三辉圣兽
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
  tm_quake:     { id: 'tm_quake',     name: '技能机·地动',   skill: 'quake',     tier: 3, desc: '教会岩系秘传「地动」' },
  tm_solarflare:{ id: 'tm_solarflare', name: '技能机·烈日', skill: 'solarflare', tier: 3, desc: '教会焰系秘传「烈日」（BOSS 稀有掉落）' },
  tm_fireblade: { id: 'tm_fireblade',  name: '技能机·炎刃', skill: 'fireblade',  tier: 3, desc: '教会焰系秘传「炎刃」' }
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
  tm_quake: { id: 'tm_quake', name: '技能机·地动', desc: '让精灵学会地动' },
  tm_solarflare: { id: 'tm_solarflare', name: '技能机·烈日', desc: '让精灵学会烈日（稀有）' },
  tm_fireblade: { id: 'tm_fireblade', name: '技能机·炎刃', desc: '让精灵学会炎刃' },
  reroll_stone: { id: 'reroll_stone', name: '洗练石', desc: '重算个体值 IV，可锁定不想改变的项目' },
  ability_capsule: { id: 'ability_capsule', name: '特性胶囊', desc: '把精灵特性切换为指定的 8 种特性之一' },
  forget_stone: { id: 'forget_stone', name: '遗忘石', desc: '遗忘所学技能，回忆物种初始技能并补满 PP' },
  warm_stone: { id: 'warm_stone', name: '暖石', desc: '让一枚培育中的精灵蛋立即推进 3 步孵化进度' },
  bond_snack: { id: 'bond_snack', name: '精灵零食', desc: '喂食精灵，羁绊 +12（每日最多 2 次）' }
};

/** 精灵亲密度互动配置（服务端权威执行，客户端只传 monsterId + 互动类型）。
 *  feed 消耗零食有每日上限；pet/play 免费但每日次数有限，跨天由 daily 框架清零。 */
export type BondAction = 'feed' | 'pet' | 'play';
export const BOND_ACTIONS: Record<BondAction, {
  id: BondAction; name: string; icon: string; gain: number;
  dailyLimit: number; item?: string; lines: string[];
}> = {
  feed: { id: 'feed', name: '喂食', icon: '🍖', gain: 12, dailyLimit: 2, item: 'bond_snack',
    lines: ['津津有味地吃了起来，开心地蹭了蹭你。', '摇着尾巴把零食吃得干干净净。', '吃完还意犹未尽地抬头看你。'] },
  pet:  { id: 'pet',  name: '抚摸', icon: '🤚', gain: 5,  dailyLimit: 3,
    lines: ['舒服地眯起眼睛，发出轻轻的叫声。', '把头蹭进你的手心，十分乖巧。', '安静地靠着你，像是撒娇。'] },
  play: { id: 'play', name: '玩耍', icon: '🎾', gain: 8,  dailyLimit: 2,
    lines: ['追着光球跑了好几圈，玩得不亦乐乎。', '兴奋地跳来跳去，尾巴摇个不停。', '玩累了，满足地趴在你脚边。'] }
};
export const BOND_ACTION_IDS = Object.keys(BOND_ACTIONS) as BondAction[];
/** 每日互动计数键（写入 save.daily.counters，跨天自动清零） */
export const bondCounterKey = (action: BondAction) => 'bond_' + action;

/** 方向C 成长道具白名单（服务端权威消费，前端背包/商店分组） */
export const GROWTH_ITEM_IDS = ['reroll_stone', 'ability_capsule', 'forget_stone'] as const;
export type GrowthItemId = typeof GROWTH_ITEM_IDS[number];
export function isGrowthItem(id: string): id is GrowthItemId {
  return (GROWTH_ITEM_IDS as readonly string[]).includes(id);
}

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
  { id: 28, min: 26, max: 34, w: 2 }, { id: 29, min: 34, max: 42, w: 1 },
  // 第六世代：三关专属链在野外的低权重遭遇（馆主 43 为专属 BOSS，不进野外池）
  { id: 34, min: 26, max: 34, w: 2 }, { id: 37, min: 26, max: 34, w: 2 }, { id: 40, min: 26, max: 34, w: 2 },
  { id: 35, min: 34, max: 42, w: 1 }, { id: 38, min: 34, max: 42, w: 1 }, { id: 41, min: 34, max: 42, w: 1 }
];

export type StatKey6 = 'hp' | 'patk' | 'spat' | 'pdef' | 'sdef' | 'spd';

/** 性格：每项强化一项六维属性(+10%)、削弱另一项(-10%)。
 *  保留原 8 性格的语义（旧存档无需迁移），并扩充魔攻/魔防相关性格，
 *  如「固执」= 物攻↑ 魔攻↓。 */
export const NATURES = [
  '勇敢','冷静','活泼','内向','贪吃','耐心','急躁','温柔',
  '固执','保守','胆小','淘气','慎重','温和','乐天','悠闲','自大','沉着','莽撞','隐忍'
];

export const NATURE_MODS: Record<string, Partial<Record<StatKey6, number>>> = {
  // 旧 8 性格：语义保持，atk→patk、def→pdef，避免老存档强度突变
  勇敢: { patk: 1.1, spd: 0.9 },    // 物攻↑ 速度↓
  急躁: { spd: 1.1, pdef: 0.9 },    // 速度↑ 物防↓
  温柔: { hp: 1.1,  patk: 0.9 },    // 生命↑ 物攻↓
  冷静: { pdef: 1.1, spd: 0.9 },    // 物防↑ 速度↓
  活泼: { spd: 1.1, patk: 0.9 },    // 速度↑ 物攻↓
  内向: { pdef: 1.1, patk: 0.9 },   // 物防↑ 物攻↓
  贪吃: { hp: 1.1,  pdef: 0.9 },    // 生命↑ 物防↓
  耐心: { patk: 1.1, pdef: 0.9 },   // 物攻↑ 物防↓
  // 新增：魔攻 / 魔防 / 生命向性格
  固执: { patk: 1.1, spat: 0.9 },   // 物攻↑ 魔攻↓
  保守: { spat: 1.1, patk: 0.9 },   // 魔攻↑ 物攻↓
  胆小: { spd: 1.1, spat: 0.9 },    // 速度↑ 魔攻↓
  淘气: { pdef: 1.1, spat: 0.9 },   // 物防↑ 魔攻↓
  慎重: { sdef: 1.1, spat: 0.9 },   // 魔防↑ 魔攻↓
  温和: { sdef: 1.1, patk: 0.9 },   // 魔防↑ 物攻↓
  乐天: { hp: 1.1,  sdef: 0.9 },    // 生命↑ 魔防↓
  悠闲: { hp: 1.1,  spd: 0.9 },     // 生命↑ 速度↓
  自大: { spat: 1.1, sdef: 0.9 },   // 魔攻↑ 魔防↓
  沉着: { sdef: 1.1, spd: 0.9 },    // 魔防↑ 速度↓
  莽撞: { patk: 1.1, hp: 0.9 },     // 物攻↑ 生命↓
  隐忍: { sdef: 1.1, hp: 0.9 }      // 魔防↑ 生命↓
};

/** 六维属性中文短名（详情面板 / 雷达图 / 性格描述共用） */
export const STAT_LABELS: Record<StatKey6, string> = {
  hp: '生命', patk: '物攻', spat: '魔攻', pdef: '物防', sdef: '魔防', spd: '速度'
};
export const STAT_KEYS: StatKey6[] = ['hp','patk','spat','pdef','sdef','spd'];

/** 性格修正的可读描述（详情面板/战斗提示用） */
export function natureDesc(nature: string): string {
  const mod = NATURE_MODS[nature];
  if (!mod) return '无修正';
  const up = Object.entries(mod).filter(([, v]) => (v as number) > 1).map(([k]) => STAT_LABELS[k as StatKey6] + '↑');
  const down = Object.entries(mod).filter(([, v]) => (v as number) < 1).map(([k]) => STAT_LABELS[k as StatKey6] + '↓');
  return [...up, ...down].join(' ');
}

export const ART = {
  trainerMale: '/art/trainer_male.png',
  trainerFemale: '/art/trainer_female.png',
  trainerMaleHd: '/art/trainer_male_hd.png',
  trainerFemaleHd: '/art/trainer_female_hd.png',
  // 二次元默认立绘（无球男主 v2 + 女主），标题/对话/选宠/名片统一使用
  trainerMaleAnime: '/art/trainer_male_sky.png',
  trainerFemaleAnime: '/art/trainer_female_sky.png',
  // 视觉4.0 二次元主视觉立绘（透明底全身）/伙伴精灵/主页背景
  trainerMaleB: '/art/trainer_male_anime_b.png',
  trainerFemaleB: '/art/trainer_female_anime_b.png',
  trainerMaleBPortrait: '/art/trainer_male_b_portrait.png',
  trainerFemaleBPortrait: '/art/trainer_female_b_portrait.png',
  companionFoxB: '/art/companion_fox_b.png',
  bgHomeB: '/art/bg_home_b.png',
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
  sceneDojo: '/art/scene_dojo.png',
  sceneFlame: '/art/scene_flame.png',
  // 第六世代：霜寒/星陨/曦光三关场景 + 第三道馆场景
  sceneFrost: '/art/scene_frost.png',
  sceneMeteor: '/art/scene_meteor.png',
  sceneDawn: '/art/scene_dawn.png',
  sceneTrinity: '/art/scene_trinity.png'
};
/** 精灵群像图集：sheet 0 = 初代 12 只(3×2)，sheet 1 = 第二世代 6 只(3×2)，
 *  sheet 2 = 妖精族 9 只(3×3)，sheet 3 = 道馆世代 3 只(3×1)。
 *  布局差异见 SPIRIT_LAYOUT，AGNES 生成后覆盖同名文件即可。 */
export const SPIRIT_SHEETS = [ART.spirits, '/art/spirits2.png', '/art/spirits_fairy.png', '/art/spirits_dojo.png', '/art/spirits_flame.png', '/art/spirits_astral.png'];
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
  28: [0,0,3], 29: [1,0,3], 30: [2,0,3],
  // 熔火世代：spirits_flame.png 的 3×1 格（火苗灵 / 烈羽兽 / 焚天炎帝）
  31: [0,0,4], 32: [1,0,4], 33: [2,0,4],
  // 第六世代：spirits_astral.png 的 3×4 格（每列一条链，行0/1/2 = 一/二/三形态，行3 = 馆主）
  34: [0,0,5], 35: [0,1,5], 36: [0,2,5],
  37: [1,0,5], 38: [1,1,5], 39: [1,2,5],
  40: [2,0,5], 41: [2,1,5], 42: [2,2,5],
  43: [0,3,5]
};

export const TILE = 32;
export const START_PARTNER = 1;
export const START_BALLS = 5;          // 普通灵兽球（灵兽种对症）
export const START_FAIRY_BALLS = 3;    // 普通妖精球（妖精种对症）
export const START_HERBS = 3;
