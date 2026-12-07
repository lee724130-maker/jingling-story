/* 精灵物语 · 成就系统定义（前后端共用）
 * 与「冒险任务」互补：任务是一次性新手引导（7 条），成就是贯穿整个游戏的长期里程碑。
 * 进度全部从权威存档字段实时推导（零存储），客户端无法伪造；奖励由服务端校验后发放。
 * 领取状态记录在 save.progress.flags 中，格式为 'achievement:<id>:claimed'。 */

import type { SaveData } from './types';
import { speciesRace, MONSTERS } from './gamedata';
import { STORY_CHAPTERS } from './story';

/** 图鉴总数从物种表实时推导，新增精灵世代后成就目标自动跟随 */
const SPECIES_TOTAL = Object.keys(MONSTERS).length;

export interface AchievementReward {
  coins?: number;
  ball?: number;              // 普通灵兽球
  ball_good?: number;         // 高级灵兽球
  ball_best?: number;         // 顶级灵兽球
  fairy_ball?: number;        // 普通妖精球
  fairy_ball_good?: number;   // 高级妖精球
  fairy_ball_best?: number;   // 顶级妖精球
  herb?: number;
}

export type AchievementCategory = 'collect' | 'battle' | 'growth' | 'explore' | 'story' | 'ball';
export type AchievementTier = 'bronze' | 'silver' | 'gold';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  category: AchievementCategory;
  tier: AchievementTier;
  /** 目标值（进度达到即完成） */
  goal: number;
  /** 从权威存档计算当前进度 */
  progress: (save: SaveData) => number;
  reward: AchievementReward;
}

/** 已领取标记的 key */
export const achievementFlag = (id: string) => `achievement:${id}:claimed`;

/** 进化终点物种 id：从物种表动态推导「无 evolve 且有前置形态」，新增世代无需手改 */
const EVOLVE_TARGETS = new Set(Object.values(MONSTERS).map(m => m.evolve?.to).filter((v): v is number => !!v));
const FINAL_EVOLUTIONS = Object.values(MONSTERS)
  .filter(m => !m.evolve && EVOLVE_TARGETS.has(m.id))
  .map(m => m.id);

/** 帮助函数：图鉴中已捕获的妖精种数量 */
const caughtFairyCount = (s: SaveData) =>
  s.pokedex.caught.filter(id => speciesRace(id) === 'fairy').length;

/** 帮助函数：图鉴中已捕获的灵兽种数量 */
const caughtBeastCount = (s: SaveData) =>
  s.pokedex.caught.filter(id => speciesRace(id) === 'beast').length;

/** 帮助函数：队伍+仓库中的最高等级 */
const topLevel = (s: SaveData) => Math.max(0, ...[...s.team, ...s.storage].map(m => m.level));

/** 成就列表：按类别分组展示，顺序即组内顺序 */
export const ACHIEVEMENTS: AchievementDef[] = [
  /* ---- 收集 ---- */
  {
    id: 'dex_rookie', title: '初识精灵', desc: '在图鉴中记录 5 种精灵',
    category: 'collect', tier: 'bronze', goal: 5,
    progress: (s) => s.pokedex.seen.length,
    reward: { coins: 60, herb: 2 }
  },
  {
    id: 'dex_explorer', title: '见多识广', desc: '在图鉴中记录 15 种精灵',
    category: 'collect', tier: 'silver', goal: 15,
    progress: (s) => s.pokedex.seen.length,
    reward: { coins: 150, ball_good: 3 }
  },
  {
    id: 'dex_master', title: '图鉴大师', desc: `记录全部 ${SPECIES_TOTAL} 种精灵`,
    category: 'collect', tier: 'gold', goal: SPECIES_TOTAL,
    progress: (s) => s.pokedex.seen.length,
    reward: { coins: 500, ball_best: 3 }
  },
  {
    id: 'catch_master', title: '收藏之路', desc: '成功捕获 15 种精灵',
    category: 'collect', tier: 'silver', goal: 15,
    progress: (s) => s.pokedex.caught.length,
    reward: { coins: 200, ball_good: 5 }
  },

  /* ---- 战斗 ---- */
  {
    id: 'win_5', title: '初露锋芒', desc: '赢得 5 场精灵对战',
    category: 'battle', tier: 'bronze', goal: 5,
    progress: (s) => s.profile.wins,
    reward: { coins: 80, herb: 3 }
  },
  {
    id: 'win_20', title: '身经百战', desc: '累计赢得 20 场对战',
    category: 'battle', tier: 'silver', goal: 20,
    progress: (s) => s.profile.wins,
    reward: { coins: 250, ball_good: 5 }
  },
  {
    id: 'win_50', title: '常胜训练师', desc: '累计赢得 50 场对战',
    category: 'battle', tier: 'gold', goal: 50,
    progress: (s) => s.profile.wins,
    reward: { coins: 600, ball_best: 5 }
  },

  /* ---- 养成 ---- */
  {
    id: 'level_20', title: '小有成就', desc: '让一只精灵达到 Lv.20',
    category: 'growth', tier: 'bronze', goal: 20,
    progress: topLevel,
    reward: { coins: 100, herb: 3 }
  },
  {
    id: 'level_35', title: '精英伙伴', desc: '让一只精灵达到 Lv.35',
    category: 'growth', tier: 'silver', goal: 35,
    progress: topLevel,
    reward: { coins: 300, ball_good: 5 }
  },
  {
    id: 'level_50', title: '巅峰之作', desc: '让一只精灵达到 Lv.50',
    category: 'growth', tier: 'gold', goal: 50,
    progress: topLevel,
    reward: { coins: 700, ball_best: 5 }
  },
  {
    id: 'evolve_3', title: '进化之光', desc: '拥有 3 种进化后的精灵',
    category: 'growth', tier: 'silver', goal: 3,
    progress: (s) => {
      const owned = new Set([...s.team, ...s.storage].map(m => m.species));
      return FINAL_EVOLUTIONS.filter(id => owned.has(id)).length;
    },
    reward: { coins: 200, herb: 5 }
  },
  {
    id: 'full_team', title: '满员编队', desc: '队伍中同时拥有 6 只精灵',
    category: 'growth', tier: 'bronze', goal: 6,
    progress: (s) => s.team.length,
    reward: { coins: 120, herb: 3 }
  },

  /* ---- 探索 ---- */
  {
    id: 'step_100', title: '走南闯北', desc: '累计探索 100 次',
    category: 'explore', tier: 'bronze', goal: 100,
    progress: (s) => s.profile.steps,
    reward: { coins: 120, ball: 5 }
  },
  {
    id: 'step_300', title: '跋山涉水', desc: '累计探索 300 次',
    category: 'explore', tier: 'silver', goal: 300,
    progress: (s) => s.profile.steps,
    reward: { coins: 350, ball_good: 8 }
  },

  /* ---- 剧情 ---- */
  {
    id: 'story_3', title: '初章落幕', desc: '阅读 3 章主线剧情',
    category: 'story', tier: 'bronze', goal: 3,
    progress: (s) => s.progress.flags.filter(f => /^story:.+:read$/.test(f)).length,
    reward: { coins: 150, herb: 3 }
  },
  {
    id: 'story_all', title: '传说续写', desc: `读完全部 ${STORY_CHAPTERS.length} 章主线剧情`,
    category: 'story', tier: 'gold', goal: STORY_CHAPTERS.length,
    progress: (s) => s.progress.flags.filter(f => /^story:.+:read$/.test(f)).length,
    reward: { coins: 500, ball_best: 3 }
  },

  /* ---- 球种 ---- */
  {
    id: 'fairy_catch_3', title: '妖精猎手', desc: '捕获 3 种妖精族精灵',
    category: 'ball', tier: 'silver', goal: 3,
    progress: caughtFairyCount,
    reward: { coins: 200, fairy_ball_good: 5 }
  },
  {
    id: 'fairy_catch_all', title: '妖精大师', desc: '捕获全部 9 种妖精族精灵',
    category: 'ball', tier: 'gold', goal: 9,
    progress: caughtFairyCount,
    reward: { coins: 600, fairy_ball_best: 5 }
  },
  {
    id: 'beast_catch_9', title: '灵兽收藏家', desc: '捕获 9 种灵兽族精灵',
    category: 'ball', tier: 'silver', goal: 9,
    progress: caughtBeastCount,
    reward: { coins: 200, ball_good: 5 }
  }
];

/** 类别展示元数据 */
export const ACHIEVEMENT_CATEGORIES: { key: AchievementCategory; name: string; icon: string }[] = [
  { key: 'collect', name: '收集', icon: '✦' },
  { key: 'battle', name: '战斗', icon: '⚔' },
  { key: 'growth', name: '养成', icon: '✚' },
  { key: 'explore', name: '探索', icon: '❖' },
  { key: 'story', name: '剧情', icon: '▤' },
  { key: 'ball', name: '球种', icon: '◉' }
];

/** 阶级展示元数据 */
export const TIER_LABEL: Record<AchievementTier, string> = {
  bronze: '青铜', silver: '白银', gold: '黄金'
};

export interface AchievementView {
  id: string;
  title: string;
  desc: string;
  category: AchievementCategory;
  tier: AchievementTier;
  progress: number;
  goal: number;
  claimed: boolean;
  complete: boolean;
  reward: AchievementReward;
}

/** 计算单个成就在存档中的视图状态 */
export function achievementView(def: AchievementDef, save: SaveData): AchievementView {
  const raw = def.progress(save);
  return {
    id: def.id, title: def.title, desc: def.desc,
    category: def.category, tier: def.tier,
    progress: Math.max(0, Math.min(def.goal, raw)), goal: def.goal,
    claimed: save.progress.flags.includes(achievementFlag(def.id)),
    complete: raw >= def.goal,
    reward: def.reward
  };
}

/** 全部成就视图 */
export function allAchievementViews(save: SaveData): AchievementView[] {
  return ACHIEVEMENTS.map(def => achievementView(def, save));
}

/** 当前可领取的成就数（完成且未领取） */
export function claimableAchievementCount(save: SaveData): number {
  return ACHIEVEMENTS.filter(def => {
    const v = achievementView(def, save);
    return v.complete && !v.claimed;
  }).length;
}

/** 奖励文案（面板展示用） */
export function achievementRewardText(reward: AchievementReward): string {
  const parts: string[] = [];
  if (reward.coins) parts.push(`◈ ${reward.coins}`);
  if (reward.ball) parts.push(`普通灵兽球×${reward.ball}`);
  if (reward.ball_good) parts.push(`高级灵兽球×${reward.ball_good}`);
  if (reward.ball_best) parts.push(`顶级灵兽球×${reward.ball_best}`);
  if (reward.fairy_ball) parts.push(`普通妖精球×${reward.fairy_ball}`);
  if (reward.fairy_ball_good) parts.push(`高级妖精球×${reward.fairy_ball_good}`);
  if (reward.fairy_ball_best) parts.push(`顶级妖精球×${reward.fairy_ball_best}`);
  if (reward.herb) parts.push(`活力草×${reward.herb}`);
  return parts.join(' · ');
}
