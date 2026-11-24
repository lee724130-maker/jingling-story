/* 精灵物语 · 前后端共享战斗规则（纯函数，无副作用依赖）
 * 权威原则：伤害/捕获率/经验/升级/进化公式只在此定义一份，前后端共用，
 * 服务端结算时按这些规则从权威存档重算，客户端的本地模拟仅用于动画流畅。 */
import type { Monster } from './types';
import { MONSTERS, TYPE_CHART, SKILLS, NATURES, NATURE_MODS, BALLS, MISMATCH_FACTOR, isBallId, speciesRace } from './gamedata';

/** 个体有效属性：基础值 + 等级 + IV + 性格修正。
 *  - HP = base.hp*2 + level*2 + 10 + iv[0]，性格 hp 修正
 *  - 其余 = base + level + iv[index]，再乘性格系数（向下取整）
 *  IV 顺序 [生命, 攻击, 防御, 速度] = [0,1,2,3]。 */
export function effectiveStats(m: Pick<Monster, 'species' | 'level'> & Partial<Pick<Monster, 'iv' | 'nature'>>) {
  const base = MONSTERS[m.species].base;
  const iv = m.iv || [0, 0, 0, 0];
  const mod = NATURE_MODS[m.nature || ''] || {};
  const apply = (v: number, key: 'hp' | 'atk' | 'def' | 'spd') => Math.max(1, Math.floor(v * (mod[key] || 1)));
  return {
    hp: apply(base.hp * 2 + m.level * 2 + 10 + (iv[0] || 0), 'hp'),
    atk: apply(base.atk + m.level + (iv[1] || 0), 'atk'),
    def: apply(base.def + m.level + (iv[2] || 0), 'def'),
    spd: apply(base.spd + m.level + (iv[3] || 0), 'spd')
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

/** 伤害计算：rng 为随机源（客户端 Math.random / 服务端按种子复算）
 *  攻防取双方有效属性（含 IV + 性格修正），同技能同等级下个体差异真正影响伤害。 */
export function calcDamage(attacker: Monster, defender: Monster, skillId: string, rng: () => number) {
  const sk = SKILLS[skillId];
  const atk = effectiveStats(attacker).atk;
  const def = effectiveStats(defender).def;
  let dmg = Math.floor(((2 * attacker.level / 5 + 2) * sk.power * (atk / def)) / 50 + 2);
  let mult = (TYPE_CHART[sk.type]?.[MONSTERS[defender.species].type]) || 1;
  if (sk.type === MONSTERS[attacker.species].type) mult *= 1.3;
  dmg = Math.floor(dmg * mult * (0.85 + rng() * 0.3));
  return { dmg: Math.max(1, dmg), mult };
}

/** 速度先手判定：有效速度高者先手，相同则攻击方（玩家）优先。返回 true 表示 a 先手。 */
export function isFaster(a: Monster, b: Monster): boolean {
  return effectiveStats(a).spd >= effectiveStats(b).spd;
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
    nature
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
