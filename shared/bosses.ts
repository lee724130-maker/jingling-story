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
  },
  // —— 第三道馆三关关底 BOSS（各由对应链最终形态守关）——
  frost_trial: {
    id: 'frost_trial',
    name: '霜寒之境 · 极光皇',
    species: 36,
    level: 52,
    hpMult: 2.8,
    phase2At: 0.5,
    phase1Skills: ['surge', 'storm', 'bubble'],
    phase2Skills: ['torrent', 'torrent', 'surge', 'storm'],
    intro: '霜寒之境的守护者 极光皇 现身！极光在冰冕上流转，寒气逼人。',
    phase2Line: '极光皇 生命过半，冰冕迸发——极昼形态！',
    reward: { coins: 400, ball: 'ball_good', ballCount: 4 }
  },
  meteor_trial: {
    id: 'meteor_trial',
    name: '星陨遗迹 · 星陨巨兽',
    species: 39,
    level: 56,
    hpMult: 3.0,
    phase2At: 0.5,
    phase1Skills: ['avalanche', 'quake', 'bolt'],
    phase2Skills: ['thunderstorm', 'quake', 'quake', 'avalanche'],
    intro: '星陨遗迹的守护者 星陨巨兽 挡住了去路！陨星在它身周缓缓旋转。',
    phase2Line: '星陨巨兽 生命过半，陨星加身——坠星形态！',
    reward: { coins: 480, ball: 'ball_good', ballCount: 5 }
  },
  dawn_trial: {
    id: 'dawn_trial',
    name: '曦光神殿 · 曦光天马',
    species: 42,
    level: 60,
    hpMult: 3.0,
    phase2At: 0.5,
    phase1Skills: ['fireblade', 'storm', 'gust'],
    phase2Skills: ['solarflare', 'solarflare', 'fireblade', 'storm'],
    intro: '曦光神殿的守护者 曦光天马 展翼而立！日轮般的光芒照亮整座神殿。',
    phase2Line: '曦光天马 生命过半，鬃毛化作日轮——曜日形态！',
    reward: { coins: 560, ball: 'ball_good', ballCount: 5 }
  },
  // —— 第三道馆馆主：集三关之力的终极 BOSS ——
  trinity_dojo: {
    id: 'trinity_dojo',
    name: '第三道馆馆主 · 三辉圣兽',
    species: 43,
    level: 65,
    hpMult: 3.6,
    phase2At: 0.5,
    phase1Skills: ['torrent', 'quake', 'solarflare'],
    phase2Skills: ['thunderstorm', 'solarflare', 'torrent', 'quake'],
    intro: '第三道馆馆主召出了 三辉圣兽！霜寒、星陨、曦光三辉在它身上共鸣。',
    phase2Line: '三辉圣兽 生命过半，三色光辉冲天——统御形态！',
    reward: { coins: 1500, tm: 'tm_solarflare', ball: 'ball_best', ballCount: 8 }
  }
};

export const BOSS_LIST = Object.values(BOSSES);

export function isBossId(v: string): v is keyof typeof BOSSES {
  return Object.prototype.hasOwnProperty.call(BOSSES, v);
}

/** 首通标记：写入权威存档 progress.flags */
export const bossClearedFlag = (id: string) => `boss:${id}:cleared`;
