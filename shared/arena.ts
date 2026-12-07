/* 精灵物语 · 异步竞技场定义（前后端共用）
 * 对手为预设 AI 流派阵容（覆盖各世代强力精灵），不依赖真实玩家在线，
 * 冷启动即有对手可打。后续可平滑升级为真实玩家防守快照池。
 * 每场对手是一只强力精灵，直接复用战斗引擎 startBattle(species, level)。
 * 战斗结果由客户端上报，服务端按白名单校验 opponentId、每日限次后权威发放积分。 */

import type { SaveData } from './types';
import type { EggId } from './eggs';

export interface ArenaOpponent {
  id: string;
  name: string;        // 训练师名
  title: string;       // 流派称号
  desc: string;        // 流派说明
  species: number;     // 出战精灵（必须在 MONSTERS 中）
  level: number;       // 出战等级
  tier: 'novice' | 'adept' | 'master';
  winPoints: number;   // 击败获得积分
  losePoints: number;  // 落败安慰积分
}

/** 预设 AI 对手：难度从新手到大师递增，覆盖全属性流派 */
export const ARENA_OPPONENTS: ArenaOpponent[] = [
  { id: 'leaf_scout',   name: '芽芽',   title: '草叶新秀',   desc: '木角兽 · 藤蔓缠身的初始试炼', species: 6,  level: 16, tier: 'novice', winPoints: 12, losePoints: 3 },
  { id: 'ember_apprentice', name: '小火', title: '火花学徒', desc: '焰鬃兽 · 烈焰灼烧的进攻流派', species: 2,  level: 18, tier: 'novice', winPoints: 12, losePoints: 3 },
  { id: 'tide_walker',  name: '阿澜',   title: '溪流旅人',   desc: '潮涛兽 · 以洪流压制对手', species: 4,  level: 20, tier: 'novice', winPoints: 14, losePoints: 4 },
  { id: 'bolt_ranger',  name: '闪闪',   title: '雷光游侠',   desc: '雷纹兽 · 高速麻痹战术', species: 8,  level: 24, tier: 'adept',  winPoints: 18, losePoints: 5 },
  { id: 'stone_guard',  name: '岩岩',   title: '磐石守卫',   desc: '岩卫 · 铜墙铁壁的防守流派', species: 10, level: 26, tier: 'adept',  winPoints: 18, losePoints: 5 },
  { id: 'gale_envoy',   name: '风铃',   title: '疾风使者',   desc: '风翔兽 · 风刃睡眠连携', species: 12, level: 28, tier: 'adept',  winPoints: 20, losePoints: 6 },
  { id: 'bloom_maiden', name: '花音',   title: '花之少女',   desc: '花神 · 妖精族的花粉法术', species: 21, level: 30, tier: 'adept',  winPoints: 22, losePoints: 6 },
  { id: 'moon_goddess', name: '月见',   title: '月下女神',   desc: '月神 · 月光的坚韧壁垒', species: 24, level: 32, tier: 'master', winPoints: 26, losePoints: 7 },
  { id: 'star_fairy',   name: '星语',   title: '星辉仙子',   desc: '星神 · 银河速度的雷光突袭', species: 27, level: 34, tier: 'master', winPoints: 28, losePoints: 8 },
  { id: 'thunder_warden', name: '霆岳', title: '岩雷守护',   desc: '霆岳王 · 雷霆道馆的守护神', species: 30, level: 42, tier: 'master', winPoints: 36, losePoints: 10 },
  { id: 'flame_emperor', name: '焚天',  title: '熔火之主',   desc: '焚天炎帝 · 焚天形态的烈焰霸主', species: 33, level: 50, tier: 'master', winPoints: 42, losePoints: 12 }
];

export const ARENA_DAILY_LIMIT = 5;   // 每日免费挑战次数

/** 积分商店：用竞技场积分兑换资源，可重复兑换 */
export interface ArenaShopItem {
  id: string;
  name: string;
  desc: string;
  cost: number;
  reward: { coins?: number; ball?: number; ball_good?: number; ball_best?: number; herb?: number; egg?: EggId };
}

export const ARENA_SHOP: ArenaShopItem[] = [
  { id: 'shop_herb',   name: '活力草 ×3',  desc: '恢复精灵体力',   cost: 12, reward: { herb: 3 } },
  { id: 'shop_ball',   name: '灵兽球 ×5',  desc: '捕捉普通精灵',   cost: 15, reward: { ball: 5 } },
  { id: 'shop_coins',  name: '灵石 ×150',  desc: '通用货币',        cost: 20, reward: { coins: 150 } },
  { id: 'shop_good',   name: '优质球 ×2',  desc: '捕捉高捕获难度精灵', cost: 30, reward: { ball_good: 2 } },
  { id: 'shop_best',   name: '大师球 ×1',  desc: '极高捕获率',     cost: 60, reward: { ball_best: 1 } },
  { id: 'shop_egg',    name: '星辉蛋 ×1',  desc: '孵化稀有精灵（探索推进 14 步）', cost: 60, reward: { egg: 'mystic_egg' } }
];

/** 白名单查询 */
export function arenaOpponent(id: string): ArenaOpponent | undefined {
  return ARENA_OPPONENTS.find(o => o.id === id);
}
export function arenaShopItem(id: string): ArenaShopItem | undefined {
  return ARENA_SHOP.find(i => i.id === id);
}

/** 当日剩余挑战次数（老存档按满额处理） */
export function arenaRemaining(save: SaveData): number {
  const used = save.arena?.challenges;
  return Math.max(0, ARENA_DAILY_LIMIT - (Number.isFinite(used) && used! > 0 ? Math.floor(used!) : 0));
}

/** 竞技场视图（供面板展示） */
export interface ArenaView {
  points: number;
  wins: number;
  losses: number;
  remaining: number;
  limit: number;
  opponents: ArenaOpponent[];
  shop: ArenaShopItem[];
}

export function arenaView(save: SaveData): ArenaView {
  return {
    points: Math.max(0, Math.floor(save.arena?.points || 0)),
    wins: Math.max(0, Math.floor(save.arena?.wins || 0)),
    losses: Math.max(0, Math.floor(save.arena?.losses || 0)),
    remaining: arenaRemaining(save),
    limit: ARENA_DAILY_LIMIT,
    opponents: ARENA_OPPONENTS,
    shop: ARENA_SHOP
  };
}
