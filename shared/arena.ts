/* 精灵物语 · 异步竞技场定义（前后端共用）
 * 对手为预设 AI 流派阵容（覆盖各世代强力精灵），不依赖真实玩家在线，
 * 冷启动即有对手可打。后续可平滑升级为真实玩家防守快照池。
 * 每场对手是一只强力精灵，直接复用战斗引擎 startBattle(species, level)。
 * 战斗结果由客户端上报，服务端按白名单校验 opponentId、每日限次后权威发放积分。 */

import type { SaveData } from './types';
import type { EggId } from './eggs';
import type { QuestReward } from './quests';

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

/* ===== 赛季与周榜（2026-12-07 · 包2d）=====
 * 赛季以自然周为单位（周一为界），weekKey 为周一日期 YYYY-MM-DD。
 * 每个赛季维护独立的 seasonPoints / seasonWins，跨周由服务端清零；
 * 历史总积分 points 与总战绩保留不清。周榜把玩家与预设 AI 对手的
 * 本周模拟战绩放在一起排序——冷启动也有榜单，无需真实玩家在线。 */

/** 赛季周键：返回所在周的周一日期 YYYY-MM-DD（本地时区） */
export function seasonWeekKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  const day = d.getDay();                    // 0=周日
  const diff = (day === 0 ? -6 : 1 - day);   // 回退到周一
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, '0');
  const day2 = String(monday.getDate()).padStart(2, '0');
  return `${y}-${m}-${day2}`;
}

/** 赛季里程碑：本周累计积分达到阈值可领一次奖励（服务端权威） */
export interface SeasonMilestone {
  id: string;
  points: number;
  reward: QuestReward;
  desc: string;
}
export const SEASON_MILESTONES: SeasonMilestone[] = [
  { id: 'season_60', points: 60, reward: { ball_good: 3 }, desc: '优质灵兽球 ×3' },
  { id: 'season_150', points: 150, reward: { coins: 400, herb: 5 }, desc: '灵石 ×400 · 活力草 ×5' },
  { id: 'season_300', points: 300, reward: { ball_best: 3 }, desc: '顶级灵兽球 ×3' }
];
export function seasonMilestone(id: string): SeasonMilestone | undefined {
  return SEASON_MILESTONES.find(m => m.id === id);
}

/** 周榜条目 */
export interface LeaderboardEntry {
  name: string;
  points: number;
  wins: number;
  isPlayer: boolean;
  tier?: ArenaOpponent['tier'];
}

/** 预设 AI 对手的本周模拟积分：由对手流派强度 + 周键派生，稳定可复算、每周变化。
 *  玩家用自己的 seasonPoints 与这些"幽灵成绩"竞争名次。 */
function aiWeeklyScore(opp: ArenaOpponent, weekKey: string): { points: number; wins: number } {
  let h = 5381;
  const s = `${opp.id}|${weekKey}`;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  // 基准：越强的对手基准分越高；周键带来的哈希波动 ±20%
  const base = opp.winPoints * 8;
  const factor = 0.8 + (h % 41) / 100; // 0.80 ~ 1.20
  const points = Math.round(base * factor);
  const wins = Math.max(1, Math.round(points / 18));
  return { points, wins };
}

/** 计算周榜：玩家（本周赛季积分）+ 全部预设 AI 对手，按积分降序，同名次并列。 */
export function leaderboard(save: SaveData): LeaderboardEntry[] {
  const week = seasonWeekKey();
  const rows: LeaderboardEntry[] = ARENA_OPPONENTS.map(o => {
    const score = aiWeeklyScore(o, week);
    return { name: o.name, points: score.points, wins: score.wins, isPlayer: false, tier: o.tier };
  });
  const sp = save.arena?.season;
  const playerPoints = sp && sp.week === week ? Math.max(0, Math.floor(sp.points || 0)) : 0;
  const playerWins = sp && sp.week === week ? Math.max(0, Math.floor(sp.wins || 0)) : 0;
  rows.push({ name: save.profile?.name || '训练家', points: playerPoints, wins: playerWins, isPlayer: true });
  rows.sort((a, b) => b.points - a.points || b.wins - a.wins);
  return rows;
}

/** 玩家在周榜中的名次（1 起） */
export function playerRank(save: SaveData): number {
  const rows = leaderboard(save);
  const idx = rows.findIndex(r => r.isPlayer);
  return idx < 0 ? rows.length : idx + 1;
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
  /** 本赛季信息 */
  season: {
    weekKey: string;
    points: number;
    wins: number;
    milestones: SeasonMilestone[];
    claimed: string[];
  };
  /** 本周排行榜 */
  leaderboard: LeaderboardEntry[];
  rank: number;
}

export function arenaView(save: SaveData): ArenaView {
  const weekKey = seasonWeekKey();
  const sp = save.arena?.season;
  const active = !!sp && sp.week === weekKey;
  return {
    points: Math.max(0, Math.floor(save.arena?.points || 0)),
    wins: Math.max(0, Math.floor(save.arena?.wins || 0)),
    losses: Math.max(0, Math.floor(save.arena?.losses || 0)),
    remaining: arenaRemaining(save),
    limit: ARENA_DAILY_LIMIT,
    opponents: ARENA_OPPONENTS,
    shop: ARENA_SHOP,
    season: {
      weekKey,
      points: active ? Math.max(0, Math.floor(sp!.points || 0)) : 0,
      wins: active ? Math.max(0, Math.floor(sp!.wins || 0)) : 0,
      milestones: SEASON_MILESTONES,
      claimed: active && Array.isArray(sp!.claimed) ? sp!.claimed : []
    },
    leaderboard: leaderboard(save),
    rank: playerRank(save)
  };
}
