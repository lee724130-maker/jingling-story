/* 精灵物语 · 前后端共享战斗规则（纯函数，无副作用依赖）
 * 权威原则：伤害/捕获率/经验/升级/进化公式只在此定义一份，前后端共用，
 * 服务端结算时按这些规则从权威存档重算，客户端的本地模拟仅用于动画流畅。 */
import type { Monster, StatusId, ElementType } from './types';
import { MONSTERS, TYPE_CHART, SKILLS, NATURES, NATURE_MODS, skillCategory, type StatKey6, BALLS, MISMATCH_FACTOR, STATUS_DEFS, isBallId, speciesRace, isStatusId,
  ABILITIES, ABILITY_IDS, SPECIES_ABILITIES, speciesAbility, isAbilityId, type AbilityId, GROWTH_CONFIG,
  BOND_ACTIONS, BOND_ACTION_IDS, bondCounterKey, type BondAction,
  WEATHERS, WEATHER_IDS, type WeatherId,
  DAY_PHASES, DAY_PHASE_IDS, type DayPhaseId, WORLD_CONFIG,
  TERRAINS, TERRAIN_IDS, terrainForDungeon, type TerrainId } from './gamedata';

/** 个体有效属性：六维种族值 + 等级 + IV + 性格修正。
 *  - HP  = base.hp*2  + level*2 + 10 + iv[0]
 *  - 其余 = base.stat + level + 对应 iv，再乘性格系数（向下取整）
 *  - 旧 IV 为 4 位 [生命, 攻击, 防御, 速度]：物攻/魔攻共用 iv[1]，物防/魔防共用 iv[2]，
 *    这样老存档无需迁移，六维体系照常生效。
 *  - 返回值保留 atk/def 两个别名（= 物攻/物防），兼容尚未迁移的旧调用。 */
export function effectiveStats(m: Pick<Monster, 'species' | 'level'> & Partial<Pick<Monster, 'iv' | 'nature'>>) {
  const base = MONSTERS[m.species].base;
  const iv = m.iv || [0, 0, 0, 0];
  const mod = NATURE_MODS[m.nature || ''] || {};
  const apply = (v: number, key: StatKey6) => Math.max(1, Math.floor(v * (mod[key] || 1)));
  const patk = apply(base.patk + m.level + (iv[1] || 0), 'patk');
  const pdef = apply(base.pdef + m.level + (iv[2] || 0), 'pdef');
  return {
    hp:  apply(base.hp * 2 + m.level * 2 + 10 + (iv[0] || 0), 'hp'),
    patk,
    spat: apply(base.spat + m.level + (iv[1] || 0), 'spat'),
    pdef,
    sdef: apply(base.sdef + m.level + (iv[2] || 0), 'sdef'),
    spd: apply(base.spd + m.level + (iv[3] || 0), 'spd'),
    // 旧字段别名，保证旧的 effectiveStats(m).atk / .def 调用不失效
    atk: patk,
    def: pdef
  };
}

/** 最大 HP：兼容旧签名（species, level），可传 iv/nature 让个体值生效 */
export function maxHpFor(species: number, level: number, iv?: [number, number, number, number], nature?: string) {
  return effectiveStats({ species, level, iv, nature }).hp;
}

/** 确定性伪随机：由种子生成 [0,1)，用于可校验的战斗随机（种子随上报传回，服务端可复算） */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ---------- 方向C：个体特性覆盖 / 羁绊度 ---------- */

/** 特性来源：旧调用传物种 id（按物种固定）；成长胶囊后传精灵实例，优先用 abilityOverride。 */
type AbilityTarget = number | Pick<Monster, 'species' | 'abilityOverride'>;

function abilityOf(target: AbilityTarget): AbilityId {
  if (typeof target === 'number') return speciesAbility(target);
  return target.abilityOverride && isAbilityId(target.abilityOverride)
    ? target.abilityOverride
    : speciesAbility(target.species);
}

/** 个体有效特性：未设置 abilityOverride 时回退物种固定特性（旧档兼容）。 */
export function monsterAbility(m: Pick<Monster, 'species' | 'abilityOverride'>): AbilityId {
  return abilityOf(m);
}

/** 羁绊度取值：裁剪到 0-100，旧档缺省/非法值按 0 处理。 */
export function bondOf(source: number | Partial<Pick<Monster, 'bond'>>): number {
  const raw = typeof source === 'number' ? source : source?.bond;
  const v = Number(raw);
  return Number.isFinite(v) ? Math.max(0, Math.min(GROWTH_CONFIG.bondMax, Math.floor(v))) : 0;
}
/** 羁绊层级 0-5（每 20 一颗心，UI 展示用） */
export function bondTier(source: number | Partial<Pick<Monster, 'bond'>>): number {
  return Math.min(5, Math.floor(bondOf(source) / 20));
}
/** 羁绊伤害加成：满级 +10% */
export function bondAttackMult(m: Pick<Monster, 'bond'>): number {
  return 1 + bondOf(m) / GROWTH_CONFIG.bondMax * GROWTH_CONFIG.bondAttackMax;
}
/** 羁绊减伤倍率：满级受到伤害 ×0.92 */
export function bondGuardMult(m: Pick<Monster, 'bond'>): number {
  return 1 - bondOf(m) / GROWTH_CONFIG.bondMax * GROWTH_CONFIG.bondGuardMax;
}
/** 羁绊奖励文案：详情面板直接展示实际加成 */
export function bondBonusText(m: Partial<Pick<Monster, 'bond'>>): string {
  const v = bondOf(m);
  if (!v) return '出战获胜可培养羁绊';
  return `伤害 +${(v / GROWTH_CONFIG.bondMax * GROWTH_CONFIG.bondAttackMax * 100).toFixed(1)}% · 减伤 ${(v / GROWTH_CONFIG.bondMax * GROWTH_CONFIG.bondGuardMax * 100).toFixed(1)}%`;
}
/** 战斗胜利后增长羁绊（服务端权威执行），返回实际增长量 */
export function gainBond(m: Monster, amount: number = GROWTH_CONFIG.bondWinGain): number {
  const before = bondOf(m);
  m.bond = Math.min(GROWTH_CONFIG.bondMax, before + Math.max(0, Math.floor(amount)));
  return m.bond - before;
}

/** 洗练 IV：按种子重算未锁定项，锁定项保持原值；至少保留一项未锁定。 */
export function rerollIv(seed: number, lock: number[], before: [number, number, number, number]): [number, number, number, number] {
  const locked = new Set((lock || []).filter(i => Number.isInteger(i) && i >= 0 && i <= 3));
  const rng = seededRandom((Number(seed) >>> 0) + 0x5eed);
  const after = [...before] as [number, number, number, number];
  for (let i = 0; i < 4; i++) {
    if (!locked.has(i)) after[i] = Math.floor(rng() * (GROWTH_CONFIG.ivMax + 1));
  }
  // 极端情况下全同：强制让首个未锁定项变化，避免玩家花钱却毫无变化
  if (after.every((v, i) => v === before[i])) {
    const i = [0, 1, 2, 3].find(x => !locked.has(x));
    if (i !== undefined) after[i] = (before[i] + 1 + Math.floor(rng() * GROWTH_CONFIG.ivMax)) % (GROWTH_CONFIG.ivMax + 1);
  }
  return after;
}

/** 特性增伤倍率：属性型特性仅增伤对应属性技能，全增伤型（共鸣）作用于所有技能。 */
export function abilityBoost(target: AbilityTarget, skillType: ElementType): number {
  const ab = ABILITIES[abilityOf(target)];
  let mult = 1;
  if (ab?.boostType && ab.boostType === skillType) mult *= ab.boostMult || 1;
  if (ab?.allMult) mult *= ab.allMult;
  return mult;
}

/** 天气修正倍率：按天气表对技能属性做增伤/减伤，无天气或该属性无修正返回 1。 */
export function weatherBoost(weather: WeatherId | undefined, skillType: ElementType): number {
  const w = weather && WEATHERS[weather];
  return (w?.boost?.[skillType] as number) || 1;
}

/** 按战斗种子确定性选天气：晴朗占 30%，其余 5 种各 14%（种子可复算，前后端一致）。
 *  用 Murmur3 终 mixing 打散种子——LCG 首输出对相邻种子近似线性（0.38~0.53 区间聚集），
 *  直接取会导致连续种子落在同一天气，故改用雪崩混合保证任意种子均匀分布。 */
export function weatherForSeed(seed: number): WeatherId {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  const r = h / 4294967296;
  if (r < 0.3) return 'clear';
  return WEATHER_IDS[1 + Math.min(WEATHER_IDS.length - 2, Math.floor((r - 0.3) / 0.7 * (WEATHER_IDS.length - 1)))];
}

/* ---- 世界时段与天气轮换（阶段 11 2026-12-10）----
 * 与上面的 weatherForSeed（每场随机）互补：世界天气按真实时间轮换，同一周期内全球一致。
 * 全部为纯函数，同一 ts 在前后端算出同一结果；服务端 /api/game/world 亦用此函数返回权威值。 */

/** 32 位雪崩混合：把「周期索引 + 时段盐」打散成 0~1 均匀分布，避免相邻周期落到同一天气。 */
function mix32(n: number): number {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 游戏时区固定 UTC+8（与部署机器时区无关，避免服务端跑 UTC 时前后端时段不一致）。 */
const GAME_TZ_OFFSET_MS = 8 * 3600_000;

/** 当前时段：按游戏时区（UTC+8）的小时落在 DAY_PHASES 的 [from, to) 区间；night 的 from>to 表示跨零点。 */
export function dayPhaseAt(ts: number): DayPhaseId {
  const h = new Date(ts + GAME_TZ_OFFSET_MS).getUTCHours();
  for (const id of DAY_PHASE_IDS) {
    const p = DAY_PHASES[id];
    const inRange = p.from < p.to ? (h >= p.from && h < p.to) : (h >= p.from || h < p.to);
    if (inRange) return id;
  }
  return 'night';
}

/** 天气周期索引：从纪元起按周期长度切分，同一索引内天气恒定。 */
export function weatherPeriodIndex(ts: number, periodMin: number = WORLD_CONFIG.weatherPeriodMin): number {
  return Math.floor(ts / (periodMin * 60_000));
}

/** 世界天气：按「周期索引 × 当前时段权重」确定性选取。
 *  权重来自 DAY_PHASES[phase].weatherBias（未列出的天气按 1 计），故白天多烈日、夜晚多雷暴沙暴、
 *  黄昏多阴雨、清晨多劲风。同一周期内全球一致，跨周期才可能变化。 */
export function worldWeatherAt(ts: number, periodMin: number = WORLD_CONFIG.weatherPeriodMin): WeatherId {
  const idx = weatherPeriodIndex(ts, periodMin);
  const phase = dayPhaseAt(ts);
  const salt = DAY_PHASE_IDS.indexOf(phase) + 1;
  const weights = WEATHER_IDS.map(id => Math.max(0.01, DAY_PHASES[phase].weatherBias[id] ?? 1));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = mix32(idx * 31 + salt) * total;
  for (let i = 0; i < WEATHER_IDS.length; i++) {
    r -= weights[i];
    if (r <= 0) return WEATHER_IDS[i];
  }
  return 'clear';
}

/** 当前天气周期的起点时刻。 */
export function weatherPeriodStart(ts: number, periodMin: number = WORLD_CONFIG.weatherPeriodMin): number {
  const period = periodMin * 60_000;
  return Math.floor(ts / period) * period;
}

/** 下次天气切换时刻（HUD 倒计时用）。 */
export function weatherNextChangeAt(ts: number, periodMin: number = WORLD_CONFIG.weatherPeriodMin): number {
  return weatherPeriodStart(ts, periodMin) + periodMin * 60_000;
}

/** 距离下次天气切换的剩余毫秒（不为负）。 */
export function weatherRemainMs(ts: number, periodMin: number = WORLD_CONFIG.weatherPeriodMin): number {
  return Math.max(0, weatherNextChangeAt(ts, periodMin) - ts);
}

/** 天气命中修正倍率：恶劣天气削弱非必中技能；无值/未知天气按 1 计。 */
export function weatherHitMult(weather: WeatherId | undefined): number {
  const w = weather && WEATHERS[weather];
  return (w?.hit as number) || 1;
}

/** 受到伤害倍率：防御型特性（磐石之躯）减伤。 */
export function guardMult(target: AbilityTarget): number {
  return ABILITIES[abilityOf(target)]?.guard || 1;
}

/** 先手速度倍率：疾风之翼 +15%（支持个体覆盖）。 */
export function abilitySpeed(target: AbilityTarget): number {
  return ABILITIES[abilityOf(target)]?.speed || 1;
}

/** 场地增伤倍率：按副本固定地形对主题属性小幅增伤（与天气叠加），无修正返回 1。 */
export function terrainBoost(terrain: TerrainId | undefined, skillType: ElementType): number {
  const t = terrain && TERRAINS[terrain];
  return (t?.boost?.[skillType] as number) || 1;
}

/** 完整伤害倍率：属性相克 × 同属性 1.3 × 攻击方特性 × 天气 × 场地 × 防守方特性减伤 × 双方羁绊。
 *  UI 技能卡提示与 calcDamage 演出共用此函数，避免"显示拔群实际不佳"。
 *  末尾两个 Monster 参数为可选：旧调用只传物种 id 时羁绊按 0、特性按物种固定，完全向后兼容。 */
export function fullMultiplier(
  skillType: ElementType, attackerSpecies: number, defenderSpecies: number,
  weather?: WeatherId, terrain?: TerrainId, attacker?: Monster, defender?: Monster
): number {
  let mult = (TYPE_CHART[skillType]?.[MONSTERS[defenderSpecies].type]) || 1;
  if (skillType === MONSTERS[attackerSpecies].type) mult *= 1.3;
  mult *= abilityBoost(attacker || attackerSpecies, skillType);
  mult *= weatherBoost(weather, skillType);
  mult *= terrainBoost(terrain, skillType);
  mult *= guardMult(defender || defenderSpecies);
  if (attacker) mult *= bondAttackMult(attacker);
  if (defender) mult *= bondGuardMult(defender);
  return mult;
}

/** 伤害计算：rng 为随机源（客户端 Math.random / 服务端按种子复算）
 *  物理技能用「物攻 / 物防」、魔法技能用「魔攻 / 魔防」，均含 IV + 性格修正。
 *  倍率统一走 fullMultiplier（属性 + 特性 + 天气 + 减伤），与 UI 提示同源。 */
export function calcDamage(attacker: Monster, defender: Monster, skillId: string, rng: () => number, weather?: WeatherId, terrain?: TerrainId) {
  const sk = SKILLS[skillId];
  const stA = effectiveStats(attacker), stD = effectiveStats(defender);
  const special = skillCategory(skillId) === 'special';
  const atk = special ? stA.spat : stA.patk;
  const def = special ? stD.sdef : stD.pdef;
  let dmg = Math.floor(((2 * attacker.level / 5 + 2) * sk.power * (atk / def)) / 50 + 2);
  const mult = fullMultiplier(sk.type, attacker.species, defender.species, weather, terrain, attacker, defender);
  dmg = Math.floor(dmg * mult * (0.85 + rng() * 0.3));
  return { dmg: Math.max(1, dmg), mult };
}

/* ---- 命中判定（2026-12-07）----
 * 技能配置里一直有 acc（75~100），但此前从未参与判定，高威力技能没有任何代价。
 * 这里补上统一公式，前后端同源：
 *  - 基础命中 = 技能 acc；acc >= 100 的技能恒中
 *  - 速度差修正：每 10 点速度差 ±2%，最多 ±10%（快的一方更稳）
 *  - 连续未命中保底：同一方连续 2 次未命中后，第 3 次必中，避免连续脸黑毁掉体验
 *  - 最终 clamp 到 [55, 100]
 */
export function hitChance(
  attacker: Pick<Monster, 'species' | 'level'> & Partial<Pick<Monster, 'iv' | 'nature'>>,
  defender: Pick<Monster, 'species' | 'level'> & Partial<Pick<Monster, 'iv' | 'nature'>>,
  skillId: string, missStreak = 0, weather?: WeatherId
): number {
  const sk = SKILLS[skillId];
  // 必中技能（acc>=100）不受天气影响，保底必中链路也保持 100%
  if (!sk || sk.acc >= 100) return 100;
  if (missStreak >= 2) return 100;
  const diff = effectiveStats(attacker).spd - effectiveStats(defender).spd;
  const adj = Math.max(-10, Math.min(10, Math.round(diff / 10) * 2));
  const base = Math.min(100, sk.acc + adj);
  // 恶劣天气按 WEATHERS.hit 乘算削弱（沙暴 0.9 / 阴雨雷暴劲风 0.95），下限 55%
  return Math.max(55, Math.min(100, Math.round(base * weatherHitMult(weather))));
}

/** 命中掷骰：返回是否命中与本次实际命中率（chance 供 UI 播报/测试断言） */
export function rollHit(
  attacker: Pick<Monster, 'species' | 'level'> & Partial<Pick<Monster, 'iv' | 'nature'>>,
  defender: Pick<Monster, 'species' | 'level'> & Partial<Pick<Monster, 'iv' | 'nature'>>,
  skillId: string, rng: () => number, missStreak = 0, weather?: WeatherId
): { hit: boolean; chance: number } {
  const chance = hitChance(attacker, defender, skillId, missStreak, weather);
  return { hit: rng() * 100 < chance, chance };
}

/** 属性/特性/天气综合倍率（含同属性 1.3 加成），用于技能卡对当前敌人的效果提示。
 *  与 calcDamage 内部倍率保持同一公式，避免"显示拔群实际不佳"。 */export function typeMultiplier(
  skillType: ElementType, attackerSpecies: number, defenderSpecies: number,
  weather?: WeatherId, terrain?: TerrainId, attacker?: Monster, defender?: Monster
): number {
  return fullMultiplier(skillType, attackerSpecies, defenderSpecies, weather, terrain, attacker, defender);
}

/** 精灵实例版倍率：个体特性覆盖与羁绊加成也计入展示，供战斗 UI / 特效使用。 */
export function monsterTypeMultiplier(skillType: ElementType, attacker: Monster, defender: Monster, weather?: WeatherId, terrain?: TerrainId): number {
  return typeMultiplier(skillType, attacker.species, defender.species, weather, terrain, attacker, defender);
}
/** 倍率语义：拔群 / 不佳 / 普通 */
export function multiplierText(mult: number): string {
  return mult >= 2 ? '效果拔群' : mult <= 0.5 ? '效果不佳' : '';
}

/** 特性「澄明之心」免疫异常状态：传物种 id 走物种固定特性，传精灵实例走个体覆盖特性。 */
export function isStatusImmune(target: AbilityTarget): boolean {
  return !!ABILITIES[abilityOf(target)]?.immuneStatus;
}

/** 施加异常状态：同状态取较长持续回合并刷新；不同状态直接覆盖。返回是否实际生效。 */
export function applyStatus(m: Monster, status: StatusId): boolean {
  if (!isStatusId(status) || isStatusImmune(m)) return false;
  const turns = STATUS_DEFS[status].turns;
  if (m.status === status) {
    m.statusTurns = Math.max(Number(m.statusTurns) || 0, turns);
    return true;
  }
  m.status = status;
  m.statusTurns = turns;
  return true;
}
/** 清除异常状态，返回被清除的状态（无状态返回 null） */
export function clearStatus(m: Monster): StatusId | null {
  const prev = m.status && isStatusId(m.status) ? m.status : null;
  m.status = null;
  m.statusTurns = 0;
  return prev;
}
/** 回合末状态结算：中毒每回合扣 1/8 最大 HP；所有状态回合数 -1，归零自动解除。
 *  MAX_HP 下限 1，避免中毒把精灵扣到 0 之外的边界（致死交给外部统一处理）。 */
export function tickStatus(m: Monster): { damage: number; expired: boolean } {
  if (!m.status || !isStatusId(m.status)) return { damage: 0, expired: false };
  let damage = 0;
  if (m.status === 'poison') {
    damage = Math.max(1, Math.floor(m.maxHp / 8));
    m.hp = Math.max(0, m.hp - damage);
  }
  const left = (Number(m.statusTurns) || 0) - 1;
  const expired = left <= 0;
  if (expired) clearStatus(m);
  else m.statusTurns = left;
  return { damage, expired };
}
/** 状态是否阻止本回合行动：睡眠必停；麻痹 25% 概率停（rng 由调用方提供）。 */
export function statusBlocksAction(m: Monster, rng: () => number): boolean {
  if (!m.status || !isStatusId(m.status)) return false;
  if (m.status === 'sleep') return true;
  if (m.status === 'paralysis') return rng() < 0.25;
  return false;
}
/** 麻痹时有效速度减半（先手判定用） */
export function speedFactor(m: Monster): number {
  return m.status === 'paralysis' ? 0.5 : 1;
}

/** 场地先手修正：按出战精灵属性查场地的速度倍率（如岩窟岩系抢先、风系让先）。 */
export function terrainSpeed(terrain: TerrainId | undefined, species: number): number {
  const t = terrain && TERRAINS[terrain];
  const spd = t?.speed?.[MONSTERS[species]?.type];
  return (spd as number) || 1;
}

/** 速度先手判定：有效速度 × 特性速度 × 场地属性修正，高者先手，相同则攻击方（玩家）优先。麻痹减半。 */
export function isFaster(a: Monster, b: Monster, terrain?: TerrainId): boolean {
  const sa = effectiveStats(a).spd * speedFactor(a) * abilitySpeed(a) * terrainSpeed(terrain, a.species);
  const sb = effectiveStats(b).spd * speedFactor(b) * abilitySpeed(b) * terrainSpeed(terrain, b.species);
  return sa >= sb;
}

/** 技能先制度：数值大的先出手，缺省 0（与有效速度共同决定回合内顺序） */
export function skillPriority(skillId: string): number {
  const p = SKILLS[skillId]?.priority;
  return typeof p === 'number' && Number.isFinite(p) ? p : 0;
}

/** 回合行动顺序：先比技能先制度，相同再比有效速度（性格/个体/特性/场地/麻痹），同速玩家优先。
 *  双方技能在本回合开始时都已确定，因此一次性排出完整顺序；返回数组按出手先后排列。 */
export function turnOrder(
  ally: Monster, allySkillId: string,
  enemy: Monster, enemySkillId: string,
  terrain?: TerrainId
): ('ally' | 'enemy')[] {
  const pa = skillPriority(allySkillId), pe = skillPriority(enemySkillId);
  if (pa !== pe) return pa > pe ? ['ally', 'enemy'] : ['enemy', 'ally'];
  return isFaster(ally, enemy, terrain) ? ['ally', 'enemy'] : ['enemy', 'ally'];
}

/** 捕获率（新版：球种 + 种族对症 + 血量）
 *  - 每档球有基准率：普通 0.50 / 高级 0.70 / 顶级 1.00（灵兽球系与妖精球系对称）
 *  - 对症（灵兽球抓灵兽种 / 妖精球抓妖精种）= 基准率；错配 = 基准率 × 0.6
 *  - 血量调节：满血 ×0.6、濒死(1HP) ×1.0，线性插值；顶级球对症恒 100%（不受血量影响）
 *  - 省略 ballId/targetRace 时退回旧公式（兼容尚未改造的调用方 / 旧 E2E）
 * 服务端按上报 hp 比例与物种白名单复核后重算，客户端无法伪造成功率。 */
export function captureRate(hp: number, maxHp: number, ballId?: string, targetRace?: 'beast' | 'fairy') {
  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
  if (!ballId || !targetRace) {
    return Math.max(0.08, 0.78 - ratio * 0.55 + (1 - ratio) * 0.2);
  }
  if (!isBallId(ballId)) return 0;
  const ball = BALLS[ballId];
  const base = ball.rate;
  // 顶级球对症：100% 保底，不受血量影响
  if (base >= 1 && ball.race === targetRace) return 1;
  const matched = ball.race === targetRace;
  const raceFactor = matched ? 1 : MISMATCH_FACTOR;
  // 满血 0.6 → 濒死 1.0
  const hpFactor = 1 - 0.4 * ratio;
  return Math.min(1, Math.max(0, base * raceFactor * hpFactor));
}

export interface ExpEvent { type: 'level' | 'evolve'; level?: number; from?: number; to?: number; text: string; }

/** 发放经验并处理升级/进化（权威逻辑，服务端对权威存档调用） */
export function grantExp(m: Monster, amount: number): { exp: number; events: ExpEvent[] } {
  const events: ExpEvent[] = [];
  m.exp += amount;
  while (m.exp >= m.level * 22 && m.level < 50) {
    m.exp -= m.level * 22;
    m.level++;
    const old = m.maxHp; m.maxHp = maxHpFor(m.species, m.level, m.iv, m.nature); m.hp += (m.maxHp - old);
    events.push({ type: 'level', level: m.level, text: `${MONSTERS[m.species].name} 升到了 Lv.${m.level}！` });
    const evo = MONSTERS[m.species].evolve;
    if (evo && m.level >= evo.lv) {
      const before = MONSTERS[m.species].name;
      m.species = evo.to; m.skills = [...MONSTERS[m.species].skills];
      // 进化后技能池变化（2→3/4 条），必须同步重置 PP，否则新增技能槽 pp 为 undefined
      refillPp(m);
      const old2 = m.maxHp; m.maxHp = maxHpFor(m.species, m.level, m.iv, m.nature); m.hp += (m.maxHp - old2);
      events.push({ type: 'evolve', from: m.species, to: evo.to, text: `${before} 进化成了 ${MONSTERS[m.species].name}！` });
    }
  }
  return { exp: amount, events };
}

/** 创建精灵实例（可注入随机源，服务端捕获时按种子生成，客户端可复算校验） */
export function makeMonster(speciesId: number, level: number, rng: () => number, opts?: Partial<Monster>): Monster {
  const pick = <T,>(arr: T[]) => arr[Math.floor(rng() * arr.length)];
  const iv = (opts?.iv || [Math.floor(rng()*16), Math.floor(rng()*16), Math.floor(rng()*16), Math.floor(rng()*16)]) as [number,number,number,number];
  const nature = opts?.nature || pick(NATURES);
  const maxHp = maxHpFor(speciesId, level, iv, nature);
  const skills = [...MONSTERS[speciesId].skills];
  return {
    id: opts?.id || 'm_' + Math.floor(rng() * 1e9).toString(36),
    species: speciesId, race: speciesRace(speciesId), level, exp: 0,
    iv,
    skills, pp: skills.map(s => SKILLS[s]?.pp || 20), hp: maxHp, maxHp,
    gender: opts?.gender || (rng() < 0.5 ? 'male' : 'female'),
    nature,
    bond: opts?.bond ?? 0,
    abilityOverride: opts?.abilityOverride ?? null
  };
}

/** 技能 PP 上限：按技能配置取，缺省 20 */
export const ppMax = (skillId: string) => SKILLS[skillId]?.pp || 20;
/** 把某精灵的技能 PP 补满（学新技能 / 进化 / 存档迁移时复用） */
export function refillPp(m: Monster) {
  m.pp = m.skills.map(s => ppMax(s));
}
/** 给精灵全部技能补充 amount 次 PP（不超过上限），返回每个技能实际补充量 */
export function restorePp(m: Monster, amount: number): number[] {
  return m.skills.map((s, i) => {
    const max = ppMax(s);
    const cur = Math.max(0, Math.min(max, m.pp?.[i] ?? max));
    const next = Math.min(max, cur + amount);
    m.pp[i] = next;
    return next - cur;
  });
}

/** 战斗结算校验和：对上报的关键字段做确定性 hash，服务端复算比对，防中间人篡改 */
export function checksum(payload: string): string {
  let h = 5381;
  for (let i = 0; i < payload.length; i++) h = ((h << 5) + h + payload.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/* ---- 精灵亲密度互动（纯逻辑，前后端共用）---- */

/** 互动类型白名单校验 */
export function isBondAction(v: unknown): v is BondAction {
  return typeof v === 'string' && (BOND_ACTION_IDS as readonly string[]).includes(v);
}
/** 从存档每日计数读取某互动今日已用次数（老档/跨天缺省 0，跨天清零由服务端 ensureSaveShape 负责） */
export function bondDailyUsed(counters: Record<string, number> | undefined, action: BondAction): number {
  if (!counters || typeof counters !== 'object') return 0;
  const v = Number(counters[bondCounterKey(action)]);
  return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}
/** 某互动今日剩余次数 */
export function bondDailyLeft(counters: Record<string, number> | undefined, action: BondAction): number {
  const def = BOND_ACTIONS[action];
  if (!def) return 0;
  return Math.max(0, def.dailyLimit - bondDailyUsed(counters, action));
}
/** 互动能否进行：次数未用完 + （如需道具）背包有货 + 羁绊未满。返回失败原因或 null。 */
export function bondBlockReason(counters: Record<string, number> | undefined, bag: Record<string, number> | undefined,
  action: BondAction, bond: number): string | null {
  const def = BOND_ACTIONS[action];
  if (!def) return '未知互动';
  if (bondOf(bond) >= GROWTH_CONFIG.bondMax) return '羁绊已满';
  if (bondDailyLeft(counters, action) <= 0) return '今日互动次数已用完';
  if (def.item && (Number(bag?.[def.item]) || 0) < 1) return '道具不足';
  return null;
}
/** 互动反馈文案：按羁绊层级挑选（等级越高台词越亲近），纯函数无随机源，随机由调用方取 index。 */
export function bondLine(action: BondAction, tier: number, index: number): string {
  const def = BOND_ACTIONS[action];
  if (!def) return '';
  const lines = def.lines;
  return lines[Math.abs(Math.floor(index)) % lines.length] || lines[0];
}
