/* 精灵物语 · 每周挑战定义（前后端共用）
 * 与每日任务的区别：以自然周（周一 00:00 UTC+8 起）为周期，进度累计整周不清零，
 * 周日结束统一重置。进度存在权威存档 save.weekly.counters，由服务端在结算时累加；
 * 领取状态存在 save.weekly.claimed（本周有效）。客户端只读，无法伪造进度或奖励。
 *
 * 时区固定 UTC+8：与 dayPhaseAt 一致，避免服务端部署在 UTC 时与客户端算出不同周。 */

import type { SaveData } from './types';
import type { QuestReward } from './quests';

const GAME_TZ_OFFSET_MS = 8 * 3600_000;

/** 每周计数器键（与每日计数器同名者复用同一事件源，由服务端同时累加） */
export type WeeklyCounter =
  | 'win'      // 对战胜利
  | 'catch'    // 成功捕获
  | 'explore'  // 探索次数
  | 'arena'    // 竞技场挑战
  | 'train'    // 养成操作
  | 'boss'     // 击败首领（含道馆 BOSS）
  | 'bond';    // 亲密度互动

export const WEEKLY_COUNTERS: WeeklyCounter[] = ['win', 'catch', 'explore', 'arena', 'train', 'boss', 'bond'];

export function isWeeklyCounter(v: unknown): v is WeeklyCounter {
  return typeof v === 'string' && (WEEKLY_COUNTERS as string[]).includes(v);
}

export interface WeeklyDef {
  id: string;
  title: string;
  desc: string;
  counter: WeeklyCounter;
  goal: number;
  reward: QuestReward;
}

/** 每周挑战列表：顺序即面板展示顺序。目标值按一周的正常游玩量设定，
 *  既不至于随手完成，也不会逼玩家肝到影响体验。 */
export const WEEKLY_CHALLENGES: WeeklyDef[] = [
  { id: 'weekly_win',     title: '征战不休',   desc: '本周赢得 12 场对战',       counter: 'win',     goal: 12, reward: { coins: 400, ball_good: 3 } },
  { id: 'weekly_catch',   title: '图鉴猎手',   desc: '本周成功捕获 8 只精灵',     counter: 'catch',   goal: 8,  reward: { coins: 350, ball_best: 2 } },
  { id: 'weekly_explore', title: '荒野行者',   desc: '本周探索 40 次',           counter: 'explore', goal: 40, reward: { coins: 300, herb: 8 } },
  { id: 'weekly_boss',    title: '首领终结者', desc: '本周击败 3 个首领',         counter: 'boss',    goal: 3,  reward: { coins: 600, ball_best: 3 } },
  { id: 'weekly_bond',    title: '羁绊时光',   desc: '本周与精灵互动 20 次',      counter: 'bond',    goal: 20, reward: { coins: 300, herb: 6 } }
];

export interface WeeklyView {
  id: string;
  title: string;
  desc: string;
  progress: number;
  goal: number;
  claimed: boolean;
  complete: boolean;
  reward: QuestReward;
}

/** 本周周一日期键 YYYY-MM-DD（固定 UTC+8，跨周比较用字符串） */
export function weeklyKey(ts: number = Date.now()): string {
  const d = new Date(ts + GAME_TZ_OFFSET_MS);
  const day = d.getUTCDay();                       // 0 = 周日
  const diff = day === 0 ? -6 : 1 - day;           // 回退到周一
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff));
  const y = monday.getUTCFullYear();
  const m = String(monday.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(monday.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/** 本周结束（下周一 00:00 UTC+8）的时间戳，用于面板倒计时。 */
export function weeklyEndAt(ts: number = Date.now()): number {
  const d = new Date(ts + GAME_TZ_OFFSET_MS);
  const day = d.getUTCDay();
  const diff = day === 0 ? 1 : 8 - day;            // 到下周一
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff);
  return next - GAME_TZ_OFFSET_MS;
}

/** 距离本周结束的剩余毫秒（不为负）。 */
export function weeklyRemainMs(ts: number = Date.now()): number {
  return Math.max(0, weeklyEndAt(ts) - ts);
}

/** 补齐/重置周结构：缺省则创建；跨周则清零 counters 与 claimed。服务端每次写存档前调用。 */
export function ensureWeekly(save: SaveData, ts: number = Date.now()): void {
  const week = weeklyKey(ts);
  if (!save.weekly || typeof save.weekly !== 'object') {
    save.weekly = { week, counters: {}, claimed: [] };
    return;
  }
  if (save.weekly.week !== week) {
    save.weekly.week = week;
    save.weekly.counters = {};
    save.weekly.claimed = [];
  }
  if (!save.weekly.counters || typeof save.weekly.counters !== 'object') save.weekly.counters = {};
  if (!Array.isArray(save.weekly.claimed)) save.weekly.claimed = [];
}

/** 取本周计数器值（老存档 / 非本周 / 非法值一律归零，防跨周残留） */
export function weeklyCount(save: SaveData, counter: WeeklyCounter, ts: number = Date.now()): number {
  if (!save.weekly || save.weekly.week !== weeklyKey(ts)) return 0;
  const v = save.weekly.counters?.[counter];
  return Number.isFinite(v) && v! > 0 ? Math.floor(v!) : 0;
}

/** 单个周挑战视图 */
export function weeklyView(def: WeeklyDef, save: SaveData, ts: number = Date.now()): WeeklyView {
  const raw = weeklyCount(save, def.counter, ts);
  const sameWeek = !!save.weekly && save.weekly.week === weeklyKey(ts);
  return {
    id: def.id, title: def.title, desc: def.desc,
    progress: Math.max(0, Math.min(def.goal, raw)), goal: def.goal,
    claimed: sameWeek && !!save.weekly!.claimed.includes(def.id),
    complete: raw >= def.goal,
    reward: def.reward
  };
}

/** 全部周挑战视图 */
export function allWeeklyViews(save: SaveData, ts: number = Date.now()): WeeklyView[] {
  return WEEKLY_CHALLENGES.map(def => weeklyView(def, save, ts));
}

/** 本周可领取数量（供红点提示） */
export function weeklyClaimableCount(save: SaveData, ts: number = Date.now()): number {
  return allWeeklyViews(save, ts).filter(v => v.complete && !v.claimed).length;
}
