/* 精灵物语 · 道馆 BOSS 配置（前后端共用）
 * BOSS 是道馆副本里的强者：血量倍率 + 半血阶段切换技能池 + 首通稀有奖励。
 * 权威原则：遭遇由服务端探索判定，首通奖励由服务端结算按 flag 发放，
 * 客户端只上报 bossId 与战斗种子，无法伪造奖励或跳过解锁。 */

export interface BossReward {
  coins: number;
  /** 稀有技能机 id（白名单：SKILL_MACHINES） */
  tm?: string;
  /** 高级球 id（白名单：BALLS） */
  ball?: string;
  ballCount?: number;
}

export interface BossDef {
  id: string;
  name: string;
  /** BOSS 物种（必须在 MONSTERS 中存在） */
  species: number;
  level: number;
  /** 最大生命倍率（相对普通同种精灵） */
  hpMult: number;
  /** 半血阶段切换阈值（0-1），<= 该比例时切换到二阶段技能池 */
  phase2At: number;
  /** 一阶段技能池（缺省用物种默认技能） */
  phase1Skills?: string[];
  /** 二阶段技能池（狂暴形态） */
  phase2Skills: string[];
  intro: string;
  phase2Line: string;
  reward: BossReward;
}

export const BOSSES: Record<string, BossDef> = {
  thunder_dojo: {
    id: 'thunder_dojo',
    name: '道馆首领 · 霆岳王',
    species: 30,
    level: 42,
    hpMult: 3.2,
    phase2At: 0.5,
    phase1Skills: ['bolt', 'quake', 'avalanche'],
    phase2Skills: ['thunderstorm', 'thunderstorm', 'bolt', 'quake'],
    intro: '道馆首领 霆岳王 挡在了你面前！它的岩甲布满奔雷的纹路。',
    phase2Line: '霆岳王 生命过半，雷云缠身——狂暴形态！',
    reward: { coins: 600, tm: 'tm_thunderstorm', ball: 'ball_good', ballCount: 5 }
  },
  flame_dojo: {
    id: 'flame_dojo',
    name: '道馆首领 · 焚天炎帝',
    species: 33,
    level: 50,
    hpMult: 3.4,
    phase2At: 0.5,
    phase1Skills: ['fireblade', 'inferno', 'gust'],
    phase2Skills: ['solarflare', 'solarflare', 'fireblade', 'inferno'],
    intro: '道馆首领 焚天炎帝 展开了遮天烈翼！炽热的火焰将整座道馆映得通红。',
    phase2Line: '焚天炎帝 生命过半，烈焰冲天——焚天形态！',
    reward: { coins: 900, tm: 'tm_solarflare', ball: 'ball_best', ballCount: 3 }
  }
};

export const BOSS_LIST = Object.values(BOSSES);

export function isBossId(v: string): v is keyof typeof BOSSES {
  return Object.prototype.hasOwnProperty.call(BOSSES, v);
}

/** 首通标记：写入权威存档 progress.flags */
export const bossClearedFlag = (id: string) => `boss:${id}:cleared`;
