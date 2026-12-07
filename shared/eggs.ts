/* 精灵物语 · 精灵蛋孵化（前后端共用）
 * 蛋只由服务端权威发放（探索掉落 / 竞技场积分兑换），孵化进度由服务端按探索步数推进，
 * 客户端只能发起「孵化」请求，无法伪造蛋的来源或孵化结果。
 * 蛋的物种在孵化瞬间按种子从 pool 中抽取，孵化前不暴露，保留开蛋惊喜。 */

import type { SaveData, EggItem } from './types';

export type { EggItem };

export type EggId = 'leaf_egg' | 'flame_egg' | 'tide_egg' | 'mystic_egg';

export interface EggDef {
  id: EggId;
  name: string;
  desc: string;
  /** 稀有度 1~3（UI 星级展示） */
  rarity: 1 | 2 | 3;
  /** 孵化所需探索步数 */
  need: number;
  /** 可孵化物种池（id 必须在 MONSTERS 中） */
  pool: number[];
  /** 蛋壳主色 / 点缀色，前端纯 CSS 绘制，无需美术资源 */
  color: string;
  light: string;
  /** 探索掉落权重（0 表示不通过探索掉落） */
  dropWeight: number;
}

export const EGGS: Record<EggId, EggDef> = {
  leaf_egg: {
    id: 'leaf_egg', name: '青芽蛋', desc: '蛋壳上浮着细小的叶脉纹路，偶尔轻轻摇晃。',
    rarity: 1, need: 8, pool: [1, 3, 6, 9], color: '#5aa86a', light: '#eaf7ec', dropWeight: 46
  },
  flame_egg: {
    id: 'flame_egg', name: '焰心蛋', desc: '蛋壳温热，凑近能听见细碎的噼啪声。',
    rarity: 2, need: 10, pool: [2, 5, 7, 10], color: '#e07a3c', light: '#fff1e6', dropWeight: 24
  },
  tide_egg: {
    id: 'tide_egg', name: '潮汐蛋', desc: '壳面泛着水光，像被海浪反复打磨过。',
    rarity: 2, need: 10, pool: [4, 8, 11, 12], color: '#3c8ce8', light: '#e9f3ff', dropWeight: 22
  },
  mystic_egg: {
    id: 'mystic_egg', name: '星辉蛋', desc: '壳上有星屑般的斑点，在暗处会自己发亮。',
    rarity: 3, need: 14, pool: [21, 24, 27, 31], color: '#9a7be0', light: '#f4efff', dropWeight: 8
  }
};

export const EGG_IDS = Object.keys(EGGS) as EggId[];

/** 稀有度星级文案（1~3 星），用于 UI 展示 */
export function eggStars(rarity: number): string {
  const n = Math.max(1, Math.min(3, Math.floor(rarity) || 1));
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}

/** 背包最多同时持有的蛋数量（防止存档无限膨胀） */
export const MAX_EGGS = 6;

/** 暖石道具 id：使用后让一枚未孵化的蛋立即推进若干步 */
export const WARM_STONE_ID = 'warm_stone';
/** 每颗暖石推进的孵化步数 */
export const WARM_STONE_STEPS = 3;

/** 探索时触发蛋掉落的概率（在怪物/物品/空结果判定之后独立掷一次） */
export const EGG_DROP_RATE = 0.08;

export function isEggId(x: unknown): x is EggId {
  return typeof x === 'string' && (EGG_IDS as string[]).includes(x);
}

/** 蛋是否可孵化 */
export function eggReady(egg: EggItem): boolean {
  return egg.steps >= egg.need;
}

/** 按权重抽一枚掉落蛋（探索用）；dropWeight 全为 0 时返回 null */
export function rollEggDrop(rng: () => number): EggId | null {
  const total = EGG_IDS.reduce((s, id) => s + EGGS[id].dropWeight, 0);
  if (total <= 0) return null;
  let r = rng() * total;
  for (const id of EGG_IDS) {
    r -= EGGS[id].dropWeight;
    if (r < 0) return id;
  }
  return EGG_IDS[EGG_IDS.length - 1];
}

/** 从蛋池里抽物种（孵化瞬间调用，rng 由服务端种子提供） */
export function pickEggSpecies(eggId: EggId, rng: () => number): number {
  const pool = EGGS[eggId].pool;
  return pool[Math.floor(rng() * pool.length)] || pool[0];
}

/** 生成一枚新蛋（服务端发放时调用） */
export function makeEgg(eggId: EggId, uidSeed: number): EggItem {
  const def = EGGS[eggId];
  return {
    uid: 'egg_' + Math.floor(uidSeed).toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36),
    egg: eggId,
    steps: 0,
    need: def.need
  };
}

/** 探索推进：所有未孵化的蛋 +1 步（不超过 need）；返回本次刚好可孵化的蛋数 */
export function tickEggs(save: Pick<SaveData, 'eggs'>): number {
  const list = save.eggs || [];
  let ready = 0;
  for (const e of list) {
    if (e.steps < e.need) {
      e.steps = Math.min(e.need, e.steps + 1);
      if (e.steps >= e.need) ready++;
    }
  }
  return ready;
}

/** 当前可孵化的蛋数量（UI 红点用） */
export function readyEggCount(save: Pick<SaveData, 'eggs'>): number {
  return (save.eggs || []).filter(eggReady).length;
}

/** 暖石推进结果 */
export interface WarmEggResult {
  ok: boolean;
  steps: number;
  capped: boolean;   // 是否因封顶而未用满 WARM_STONE_STEPS
  ready: boolean;    // 推进后是否刚好可孵化
}
/** 对单枚蛋应用暖石（纯函数，改传入对象）；已孵化完成的蛋不接受。
 *  服务端权威调用，客户端 ui 也可复用做进度预览。 */
export function applyWarmStone(egg: EggItem, steps = WARM_STONE_STEPS): WarmEggResult {
  if (!egg || eggReady(egg)) return { ok: false, steps: 0, capped: false, ready: false };
  const before = egg.steps;
  egg.steps = Math.min(egg.need, egg.steps + steps);
  const advanced = egg.steps - before;
  return {
    ok: true,
    steps: advanced,
    capped: advanced < steps,
    ready: eggReady(egg)
  };
}
