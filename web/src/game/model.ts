/* 精灵物语 · 数据模型：复用 shared 规则，保证前后端一致 */
import type { Monster, SaveData, Gender } from '@shared/types';
import { START_PARTNER, START_BALLS, START_FAIRY_BALLS, START_HERBS, GROWTH_CONFIG, isAbilityId } from './config';
import { makeMonster, maxHpFor, refillPp } from '@shared/rules';

export { maxHpFor } from '@shared/rules';

export function rnd(a: number, b: number) { return a + Math.floor(Math.random() * (b - a + 1)); }
export function randomGender(): Gender { return Math.random() < 0.5 ? 'male' : 'female'; }
export function randomNature(): string { return makeMonster(START_PARTNER, 5, Math.random).nature; }

export function newMonster(speciesId: number, level: number, opts?: Partial<Monster>): Monster {
  return makeMonster(speciesId, level, Math.random, opts);
}

export function createNewSave(name: string, gender: Gender): SaveData {
  // 新账号：队伍为空，主线从「找村长选初始伙伴」开始；不再默认送精灵
  return {
    meta: { configVersion: 1, createdAt: Date.now(), playSeconds: 0 },
    profile: { name, gender, steps: 0, battles: 0, wins: 0 },
    resources: { coins: 100, gems: 0 },
    team: [],
    storage: [],
    bag: { ball: START_BALLS, fairy_ball: START_FAIRY_BALLS, herb: START_HERBS },
    progress: { map: 'qingya', flags: ['tutorial_done', 'story:need_starter'] },
    pokedex: { seen: [], caught: [] },
    lastHeal: { x: 0, y: 0 }
  };
}

/** 老存档兼容：已有精灵的账号补上主线完成标记，跳过选宠流程 */
export function migrateSave(save: SaveData): SaveData {
  if (save.team.length > 0 && !save.progress.flags.includes('story:starter_chosen')) {
    save.progress.flags.push('story:starter_chosen');
  }
  if (!save.progress.map) save.progress.map = 'qingya';
  // 老存档精灵补技能 PP（与 skills 一一对应，按技能上限填满）
  for (const m of [...save.team, ...save.storage]) {
    if (!Array.isArray(m.pp) || m.pp.length !== m.skills.length) refillPp(m);
    // 异常状态字段补齐（旧存档缺省视为无状态）
    if (m.status === undefined) m.status = null;
    if (typeof m.statusTurns !== 'number') m.statusTurns = 0;
    // 方向C：羁绊度与个体特性覆盖（旧档缺省 0 / null）
    const bond = Number(m.bond);
    m.bond = Number.isFinite(bond)
      ? Math.max(0, Math.min(GROWTH_CONFIG.bondMax, Math.floor(bond)))
      : 0;
    m.abilityOverride = isAbilityId(m.abilityOverride) ? m.abilityOverride : null;
  }
  // PP 数值再平衡（40 威力 45 次 / 95 威力 5 次）只回填一次，之后尊重玩家的消耗
  if (!save.progress.flags.includes('balance:pp_v2')) {
    for (const m of [...save.team, ...save.storage]) refillPp(m);
    save.progress.flags.push('balance:pp_v2');
  }
  return save;
}
