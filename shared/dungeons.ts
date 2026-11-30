/* 精灵物语 · 副本配置（前后端共用）
 * 手游式玩法：主面板 → 副本选择 → 副本场景点「探索」→ 概率判定（精灵/物品/空）。
 * 探索判定与物品发放由服务端按种子权威结算；遭遇精灵只返回种类/等级，进战斗后走原有结算。
 * 场景图：各副本独立 AI 主题图（scene_meadow/scene_stream/scene_cavern），与主面板村庄图风格统一。 */

export type DungeonId = 'meadow' | 'stream' | 'cavern' | 'glacier' | 'volcano' | 'fairy' | 'dojo' | 'ember' | 'flame';

export interface DungeonDef {
  id: DungeonId;
  name: string;
  subtitle: string;
  desc: string;
  /** 场景背景图（复用现有 AI 素材） */
  bg: string;
  /** 主题色，用于卡片与探索按钮 */
  accent: string;
  /** 遭遇精灵池：物种 id + 权重 */
  encounters: { species: number; w: number }[];
  /** 等级范围 */
  level: [number, number];
  /** 探索结果概率（三项之和应为 1） */
  rates: { monster: number; item: number; nothing: number };
  /** 物品池：可捡到的道具与权重（球种/草/技能机均为 ITEMS 白名单 id，coins 为灵石） */
  items: { item: string; min: number; max: number; w: number }[];
  /** 战斗场地（固定地形，影响先手/属性增伤；见 gamedata.TERRAINS） */
  terrain: import('./gamedata').TerrainId;
  /** 解锁所需主线标记（空=默认解锁） */
  unlockFlag?: string;
  /** 道馆 BOSS：命中怪物时按 bossRate 触发 BOSS 战，其余为普通遭遇 */
  bossId?: string;
  bossRate?: number;
}

import { ART } from './gamedata';

export const DUNGEONS: Record<DungeonId, DungeonDef> = {
  meadow: {
    id: 'meadow', name: '微风草原', subtitle: '新手区 · Lv.3-7',
    desc: '青芽村外的开阔草原，风里带着青草香。适合初出茅庐的训练师。',
    bg: ART.sceneMeadow, accent: '#5fd0a6', terrain: 'grass',
    encounters: [
      { species: 1, w: 18 }, { species: 3, w: 18 }, { species: 5, w: 16 },
      { species: 7, w: 14 }, { species: 9, w: 12 }, { species: 11, w: 12 },
      { species: 2, w: 4 }, { species: 4, w: 3 }, { species: 8, w: 3 }
    ],
    level: [3, 7],
    rates: { monster: 0.55, item: 0.30, nothing: 0.15 },
    items: [
      { item: 'coins', min: 8, max: 20, w: 40 },
      { item: 'herb', min: 1, max: 1, w: 35 },
      { item: 'ball', min: 1, max: 1, w: 25 }
    ]
  },
  stream: {
    id: 'stream', name: '潺潺溪谷', subtitle: '进阶区 · Lv.8-13',
    desc: '穿过草原的清澈溪流，水雾弥漫。栖息着更强韧的精灵。',
    bg: ART.sceneStream, accent: '#5aa9e6', terrain: 'shore',
    encounters: [
      { species: 3, w: 20 }, { species: 4, w: 14 }, { species: 5, w: 14 },
      { species: 6, w: 12 }, { species: 11, w: 12 }, { species: 12, w: 10 },
      { species: 7, w: 8 }, { species: 8, w: 6 }, { species: 10, w: 4 }
    ],
    level: [8, 13],
    rates: { monster: 0.58, item: 0.27, nothing: 0.15 },
    items: [
      { item: 'coins', min: 15, max: 32, w: 40 },
      { item: 'ball', min: 1, max: 2, w: 35 },
      { item: 'herb', min: 1, max: 2, w: 25 }
    ],
    unlockFlag: 'story:starter_chosen'
  },
  cavern: {
    id: 'cavern', name: '回声岩洞', subtitle: '挑战区 · Lv.14-20',
    desc: '幽深岩洞，回荡着奇怪的声响。只有经验丰富的训练师才敢深入。',
    bg: ART.sceneCavern, accent: '#b98bff', terrain: 'cave',
    encounters: [
      { species: 9, w: 20 }, { species: 10, w: 16 }, { species: 8, w: 16 },
      { species: 12, w: 14 }, { species: 2, w: 12 }, { species: 6, w: 10 },
      { species: 4, w: 8 }, { species: 11, w: 4 }
    ],
    level: [14, 20],
    rates: { monster: 0.62, item: 0.28, nothing: 0.10 },
    items: [
      { item: 'coins', min: 28, max: 55, w: 42 },
      { item: 'ball', min: 2, max: 3, w: 33 },
      { item: 'herb', min: 2, max: 3, w: 25 }
    ],
    unlockFlag: 'quest:veteran:claimed'
  },
  glacier: {
    id: 'glacier', name: '霜寒冰原', subtitle: '秘境区 · Lv.21-30',
    desc: '群山深处的永冻之地，冰晶折射出奇异的光。寒泉中栖息着罕见的冰晶兽。',
    bg: ART.sceneGlacier, accent: '#7dd8f5', terrain: 'frost',
    encounters: [
      { species: 15, w: 20 }, { species: 16, w: 14 }, { species: 3, w: 12 },
      { species: 4, w: 10 }, { species: 9, w: 10 }, { species: 10, w: 8 },
      { species: 12, w: 8 }, { species: 8, w: 8 }, { species: 11, w: 6 },
      { species: 14, w: 4 }
    ],
    level: [21, 30],
    rates: { monster: 0.60, item: 0.28, nothing: 0.12 },
    items: [
      { item: 'coins', min: 45, max: 85, w: 40 },
      { item: 'herb', min: 2, max: 4, w: 33 },
      { item: 'ball', min: 3, max: 5, w: 27 }
    ],
    unlockFlag: 'quest:trainer:claimed'
  },
  volcano: {
    id: 'volcano', name: '熔火山地', subtitle: '终极区 · Lv.31-40',
    desc: '沸腾的火山腹地，熔岩间游走着烈焰的身影。只有真正的训练师才能征服这里。',
    bg: ART.sceneVolcano, accent: '#ff7a4d', terrain: 'magma',
    encounters: [
      { species: 13, w: 20 }, { species: 14, w: 16 }, { species: 17, w: 12 },
      { species: 18, w: 10 }, { species: 2, w: 10 }, { species: 8, w: 8 },
      { species: 10, w: 8 }, { species: 12, w: 8 }, { species: 6, w: 8 }
    ],
    level: [31, 40],
    rates: { monster: 0.62, item: 0.27, nothing: 0.11 },
    items: [
      { item: 'coins', min: 70, max: 130, w: 42 },
      { item: 'ball', min: 4, max: 6, w: 33 },
      { item: 'herb', min: 3, max: 5, w: 25 }
    ],
    unlockFlag: 'quest:collector:claimed'
  },
  fairy: {
    id: 'fairy', name: '妖精秘境', subtitle: '妖精族专属 · Lv.18-40',
    desc: '月光笼罩的妖精森林，发光蘑菇与萤火交织。这里栖息着拟人化的妖精一族，唯有妖精球能高效捕获她们。',
    bg: ART.sceneFairy, accent: '#c79bff', terrain: 'bloom',
    encounters: [
      { species: 19, w: 14 }, { species: 22, w: 14 }, { species: 25, w: 14 },
      { species: 20, w: 11 }, { species: 23, w: 11 }, { species: 26, w: 11 },
      { species: 21, w: 6 }, { species: 24, w: 6 }, { species: 27, w: 6 }
    ],
    level: [18, 40],
    rates: { monster: 0.62, item: 0.28, nothing: 0.10 },
    items: [
      { item: 'coins', min: 40, max: 90, w: 34 },
      { item: 'fairy_ball', min: 2, max: 4, w: 26 },
      { item: 'fairy_ball_good', min: 1, max: 2, w: 22 },
      { item: 'herb', min: 2, max: 4, w: 18 }
    ],
    unlockFlag: 'story:first_win:read'
  },
  dojo: {
    id: 'dojo', name: '雷霆道馆', subtitle: '首领战 · Lv.42',
    desc: '雷云终年盘旋的古老道馆。守关者霆岳王会在半血时进入狂暴形态，击败它可获稀有技能机与高级灵兽球。',
    bg: ART.sceneDojo, accent: '#f0c14b', terrain: 'dojo',
    encounters: [
      { species: 28, w: 30 }, { species: 29, w: 26 }, { species: 30, w: 10 },
      { species: 10, w: 14 }, { species: 16, w: 12 }, { species: 8, w: 8 }
    ],
    level: [38, 46],
    rates: { monster: 0.68, item: 0.22, nothing: 0.10 },
    items: [
      { item: 'ball_good', min: 2, max: 4, w: 34 },
      { item: 'energy_medium', min: 1, max: 2, w: 28 },
      { item: 'herb_large', min: 1, max: 1, w: 22 },
      { item: 'coins', min: 120, max: 220, w: 16 }
    ],
    unlockFlag: 'story:growth:read',
    bossId: 'thunder_dojo', bossRate: 0.35
  },
  ember: {
    id: 'ember', name: '熔火深渊', subtitle: '秘境区 · Lv.41-50',
    desc: '位于南方火山深处的熔岩峡谷，焚天炎帝的火焰气息在此弥漫，栖息着第五世代的炎凤一族。',
    bg: ART.sceneVolcano, accent: '#ff6b3d', terrain: 'magma',
    encounters: [
      { species: 31, w: 20 }, { species: 32, w: 14 }, { species: 33, w: 6 },
      { species: 14, w: 12 }, { species: 2, w: 10 }, { species: 13, w: 10 },
      { species: 10, w: 8 }, { species: 8, w: 8 }, { species: 12, w: 6 }, { species: 6, w: 6 }
    ],
    level: [41, 50],
    rates: { monster: 0.64, item: 0.26, nothing: 0.10 },
    items: [
      { item: 'coins', min: 100, max: 180, w: 40 },
      { item: 'ball_good', min: 3, max: 5, w: 32 },
      { item: 'herb_large', min: 2, max: 3, w: 28 }
    ],
    unlockFlag: 'story:dojo_triumph:read'
  },
  flame: {
    id: 'flame', name: '熔火道馆', subtitle: '首领战 · Lv.50',
    desc: '熔岩之上的古老道馆，守关者焚天炎帝会在半血时展开焚天形态，击败它可获稀有烈日技能机与顶级灵兽球。',
    bg: ART.sceneFlame, accent: '#ff9b4d', terrain: 'magma',
    encounters: [
      { species: 31, w: 26 }, { species: 32, w: 24 }, { species: 33, w: 10 },
      { species: 14, w: 14 }, { species: 10, w: 12 }, { species: 8, w: 8 }, { species: 12, w: 6 }
    ],
    level: [46, 54],
    rates: { monster: 0.68, item: 0.22, nothing: 0.10 },
    items: [
      { item: 'ball_best', min: 1, max: 2, w: 30 },
      { item: 'energy_large', min: 1, max: 1, w: 26 },
      { item: 'herb_large', min: 2, max: 2, w: 24 },
      { item: 'coins', min: 160, max: 280, w: 20 }
    ],
    unlockFlag: 'story:ember_call:read',
    bossId: 'flame_dojo', bossRate: 0.35
  }
};

export const DUNGEON_LIST = Object.values(DUNGEONS);

export function isDungeonId(v: string): v is DungeonId {
  return ['meadow', 'stream', 'cavern', 'glacier', 'volcano', 'fairy', 'dojo', 'ember', 'flame'].includes(v);
}

/** 副本是否解锁（按存档 flags 判定） */
export function isDungeonUnlocked(def: DungeonDef, flags: string[]): boolean {
  return !def.unlockFlag || flags.includes(def.unlockFlag);
}

/** 从加权池抽取一项（客户端预览用，权威判定在服务端） */
export function pickWeighted<T extends { w: number }>(pool: T[], rng: () => number): T {
  const total = pool.reduce((s, x) => s + x.w, 0);
  let r = rng() * total;
  for (const x of pool) { r -= x.w; if (r <= 0) return x; }
  return pool[pool.length - 1];
}
