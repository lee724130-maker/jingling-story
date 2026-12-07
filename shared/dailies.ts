/* 精灵物语 · 每日任务定义（前后端共用）
 * 与一次性任务 quests.ts 的区别：每日任务每天 0 点重置，进度存在权威存档
 * save.daily.counters 中，由服务端在探索/战斗/捕获结算时累加，客户端无法伪造。
 * 领取状态存在 save.daily.claimed（当天有效），跨天与 counters 一起清零。 */

import type { SaveData } from './types';
import type { QuestReward } from './quests';

/** 每日计数器的键（服务端结算时按此累加） */
export type DailyCounter =
  | 'explore'      // 探索次数
  | 'win'          // 对战胜利
  | 'catch'        // 成功捕获
  | 'arena'        // 竞技场挑战
  | 'train';       // 养成操作（洗练/学习/遗忘）

export interface DailyDef {
  id: string;
  title: string;
  desc: string;
  counter: DailyCounter;
  goal: number;
  reward: QuestReward;
}

/** 每日任务列表：顺序即面板展示顺序 */
export const DAILIES: DailyDef[] = [
  { id: 'daily_explore', title: '日常探索', desc: '今日探索 5 次', counter: 'explore', goal: 5, reward: { coins: 40, ball: 2 } },
  { id: 'daily_win', title: '今日首胜', desc: '今日赢得 2 场对战', counter: 'win', goal: 2, reward: { coins: 60, herb: 2 } },
  { id: 'daily_catch', title: '今日收藏', desc: '今日成功捕获 1 只精灵', counter: 'catch', goal: 1, reward: { coins: 50, ball_good: 1 } },
  { id: 'daily_arena', title: '竞技场常客', desc: '今日挑战竞技场 3 次', counter: 'arena', goal: 3, reward: { coins: 80, herb: 3 } },
  { id: 'daily_train', title: '精进不息', desc: '今日进行 2 次养成操作', counter: 'train', goal: 2, reward: { coins: 45, ball: 3 } }
];

export interface DailyView {
  id: string;
  title: string;
  desc: string;
  progress: number;
  goal: number;
  claimed: boolean;
  complete: boolean;
  reward: QuestReward;
}

/** 取当日计数器值（老存档/非法值安全归零） */
export function dailyCount(save: SaveData, counter: DailyCounter): number {
  const v = save.daily?.counters?.[counter];
  return Number.isFinite(v) && v! > 0 ? Math.floor(v!) : 0;
}

/** 单个每日任务视图 */
export function dailyView(def: DailyDef, save: SaveData): DailyView {
  const raw = dailyCount(save, def.counter);
  return {
    id: def.id, title: def.title, desc: def.desc,
    progress: Math.max(0, Math.min(def.goal, raw)), goal: def.goal,
    claimed: !!save.daily?.claimed?.includes(def.id),
    complete: raw >= def.goal,
    reward: def.reward
  };
}

/** 全部每日任务视图 */
export function allDailyViews(save: SaveData): DailyView[] {
  return DAILIES.map(def => dailyView(def, save));
}

/** 当前可领取数量（供红点提示） */
export function dailyClaimableCount(save: SaveData): number {
  return allDailyViews(save).filter(v => v.complete && !v.claimed).length;
}

/** 本地日期键 YYYY-MM-DD（服务端与客户端同用；跨天比较用字符串即可） */
export function dateKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
