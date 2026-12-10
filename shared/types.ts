/* 精灵物语 · 前后端共享类型（前端 React 与 NestJS 共同引用） */

export type ElementType = 'fire' | 'water' | 'wood' | 'thunder' | 'rock' | 'wind' | 'normal';
export type Gender = 'male' | 'female' | 'unknown';
/** 精灵种族：灵兽种（15 只）/ 妖精种（9 只）/ 道馆世代（9 只），决定哪种球对症 */
export type Race = 'beast' | 'fairy';
/** 6 种球的道具 id：灵兽球系 3 档 + 妖精球系 3 档 */
export type BallId = 'ball' | 'ball_good' | 'ball_best' | 'fairy_ball' | 'fairy_ball_good' | 'fairy_ball_best';
/** 战斗异常状态：中毒 / 麻痹 / 睡眠。战斗内可施加，战斗后保留至用解除道具或回血点清除 */
export type StatusId = 'poison' | 'paralysis' | 'sleep';

/** 单个灵兽实例 */
export interface Monster {
  id: string;
  species: number;
  race: Race;
  level: number;
  exp: number;
  iv: [number, number, number, number];
  skills: string[];
  /** 每个技能槽当前剩余使用次数，与 skills 一一对应；上限见 SKILLS[id].pp */
  pp: number[];
  hp: number;
  maxHp: number;
  gender: Gender;      // 捕获时随机
  nature: string;      // 捕获时随机的属性倾向
  /** 异常状态与剩余回合；旧存档缺省视为无状态 */
  status?: StatusId | null;
  statusTurns?: number;
  /** 羁绊度 0-100：出战积累，满级提供伤害/减伤小加成；旧存档缺省 0 */
  bond?: number;
  /** 个体特性覆盖：特性胶囊切换后写入；未设置则按物种固定特性 */
  abilityOverride?: import('./gamedata').AbilityId | null;
}

/** 存档 data（对应文档 4.2，新增 gender/nature） */
export interface SaveData {
  meta: { configVersion: number; createdAt: number; playSeconds: number };
  profile: { name: string; gender: Gender; steps: number; battles: number; wins: number };
  resources: { coins: number; gems: number };
  team: Monster[];
  storage: Monster[];
  bag: Record<string, number>;
  progress: { map: string; flags: string[] };
  pokedex: { seen: number[]; caught: number[] };
  lastHeal: { x: number; y: number };
  /** 每日任务：date 为 YYYY-MM-DD，跨天由服务端清零 counters/claimed；旧档缺省 */
  daily?: {
    date: string;
    counters: Record<string, number>;
    claimed: string[];
  };
  /** 竞技场：积分累积，challenges/date 每日挑战次数跨天重置；旧档缺省 */
  arena?: {
    points: number;
    wins: number;
    losses: number;
    challenges: number;
    date: string;
    /** 赛季（自然周）：week 为周一日期 YYYY-MM-DD，跨周由服务端清零 points/wins/claimed */
    season?: {
      week: string;
      points: number;
      wins: number;
      claimed: string[];
    };
  };
  /** 精灵蛋：服务端权威发放，探索步数推进孵化；旧档缺省 */
  eggs?: EggItem[];
  /** 每周挑战：week 为本周周一日期 YYYY-MM-DD（UTC+8），跨周由服务端清零 counters/claimed；旧档缺省 */
  weekly?: {
    week: string;
    counters: Record<string, number>;
    claimed: string[];
  };
}

/** 存档中的一枚精灵蛋：uid 唯一，steps 为已累计探索步数 */
export interface EggItem {
  uid: string;
  egg: 'leaf_egg' | 'flame_egg' | 'tide_egg' | 'mystic_egg';
  steps: number;
  need: number;
}

/** API 统一响应 */
export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

/** 账号：账号下可拥有多个角色，角色存档彼此隔离 */
export interface RegisterDto { username: string; password: string; }
/** legacy 仅供旧自动化测试沿用“用户名即自动账号”的兼容路径，正常登录必须提供密码 */
export interface LoginDto { username: string; password?: string; legacy?: boolean; }
export interface LoginResult { uid: number; token: string; nickname: string; isNewUser: boolean; }
/** JWT payload：账号 token 的 ownerUid 等于自身 uid；角色 token 的 ownerUid 指向所属账号 */
export interface UserTokenPayload { uid: number; username: string; ownerUid?: number; isAccount?: boolean; }
export interface AccountCharacterDto { name: string; gender: Gender; }
export interface AccountCharacter {
  name: string;
  gender: Gender;
  token: string;
  createdAt: number;
  lastPlayedAt: number;
}

/** 存档提交（乐观锁） */
export interface SaveSubmitDto { version: number; data: SaveData; }
export interface SaveResult { version: number; data: SaveData; }

/* ---------- 服务端权威结算（阶段 2） ---------- */

/** 战斗结算上报：客户端只上报战斗过程与随机种子，所有奖励由服务端重算 */
export interface BattleSettleDto {
  battleId: string;          // 幂等键，防止重复结算刷奖励
  result: 'win' | 'faint' | 'run';
  enemySpecies: number;
  enemyLevel: number;
  allyIndex: number;         // 出战精灵在队伍中的下标
  rounds: number;            // 战斗回合数
  herbsUsed: number;         // 本场消耗的活力草数（由服务端权威扣除）
  /** 本场各技能消耗的使用次数（与出战精灵技能槽对应），服务端权威扣除 PP */
  ppUsed: number[];
  /** 战斗结束时出战精灵携带的异常状态（白名单校验后写入权威存档） */
  allyStatus?: StatusId | null;
  allyStatusTurns?: number;
  /** 道馆 BOSS 战 id（白名单校验）；普通战斗省略，校验和仅在此字段存在时附加 */
  bossId?: string;
  seed: number;              // 本场随机种子（种子决定伤害浮动/捕获随机的可复算性）
  clientChecksum: string;    // 对上述字段的校验和
}

/** 捕获结算上报：捕获成功与否由服务端按种判定 */
export interface CaptureSettleDto {
  battleId: string;
  ballId: BallId;           // 使用的球种（服务端白名单校验 + 按种族对症/错配重算概率）
  enemySpecies: number;
  enemyLevel: number;
  enemyRace: Race;          // 敌方种族（服务端按物种白名单复核，不信任客户端）
  enemyHp: number;           // 捕获时敌方剩余血量（服务端据此重算捕获率）
  enemyMaxHp: number;
  allyIndex: number;
  seed: number;
  clientChecksum: string;
}

/** 选择初始伙伴：三选一，物种由服务端白名单校验 */
export interface ChooseStarterDto { species: number; gender: Gender; }
export interface ChooseStarterResult {
  monster: Monster;
  version: number;
  data: SaveData;
}

/** 商店购买：商品 id + 数量，价格由服务端按 SHOP_ITEMS 权威定价 */
export interface ShopBuyDto { item: string; count: number; }
export interface ShopBuyResult {
  item: string; count: number; cost: number;
  version: number; data: SaveData;
}

/** 任务奖励领取上报：只需任务 id，条件由服务端按权威存档校验 */
export interface QuestClaimDto { questId: string; }

/** 任务领取返回 */
export interface QuestClaimResult {
  questId: string;
  reward: import('./quests').QuestReward;
  version: number;
  data: SaveData;
}

/** 每日任务领奖上报：只需任务 id，进度由服务端按当日权威计数校验 */
export interface DailyClaimDto { dailyId: string; }
export interface DailyClaimResult {
  dailyId: string;
  reward: import('./quests').QuestReward;
  version: number;
  data: SaveData;
}

/** 每周挑战领取：客户端只传挑战 id，进度与奖励全由服务端按权威存档判定 */
export interface WeeklyClaimDto { weeklyId: string; }
export interface WeeklyClaimResult {
  weeklyId: string;
  reward: import('./quests').QuestReward;
  week: string;
  version: number;
  data: SaveData;
}

/** 竞技场挑战结算上报：客户端打完 AI 对手战斗后上报，服务端按白名单+每日限次权威发积分 */
export interface ArenaChallengeDto {
  challengeId: string;   // 幂等键
  opponentId: string;    // 白名单校验
  result: 'win' | 'faint';
  seed: number;
  clientChecksum: string;
}
export interface ArenaChallengeResult {
  opponentId: string;
  result: 'win' | 'faint';
  pointsGained: number;
  version: number;
  data: SaveData;
}

/** 竞技场积分兑换上报 */
export interface ArenaExchangeDto { itemId: string; }
export interface ArenaExchangeResult {
  itemId: string;
  cost: number;
  version: number;
  data: SaveData;
}

/** 精灵蛋孵化：客户端只上报蛋 uid，物种/个体由服务端按种子生成 */
export interface EggHatchDto { eggUid: string; }
export interface EggHatchResult {
  monster: Monster;
  /** 孵化后的剩余蛋列表（已移除该枚） */
  eggs: EggItem[];
  version: number;
  data: SaveData;
  text: string;
}

/** 赛季里程碑领奖：客户端只上报里程碑 id，赛季积分与领取状态由服务端权威校验 */
export interface SeasonClaimDto { milestoneId: string; }
export interface SeasonClaimResult {
  milestoneId: string;
  reward: import('./quests').QuestReward;
  version: number;
  data: SaveData;
}

/** 暖石加速孵化：客户端只上报蛋 uid，步数推进与道具扣除由服务端权威执行 */
export interface EggWarmDto { eggUid: string; }
export interface EggWarmResult {
  eggUid: string;
  stepsAdvanced: number;
  ready: boolean;
  eggs: EggItem[];
  version: number;
  data: SaveData;
  text: string;
}

/** 主线剧情阅读上报：只需章节 id，解锁条件与奖励由服务端按权威存档校验 */
export interface StoryAdvanceDto { chapterId: string; }
export interface StoryAdvanceResult {
  chapterId: string;
  reward: import('./quests').QuestReward;
  version: number;
  data: SaveData;
}

/* ---------- 成就系统（服务端权威领奖） ---------- */

/** 成就奖励：6 种球 + 灵石 + 活力草 */
export interface AchievementRewardDto {
  coins?: number;
  ball?: number;
  ball_good?: number;
  ball_best?: number;
  fairy_ball?: number;
  fairy_ball_good?: number;
  fairy_ball_best?: number;
  herb?: number;
}
/** 成就领取上报：只需成就 id，完成条件与奖励由服务端按权威存档校验 */
export interface AchievementClaimDto { achievementId: string; }
export interface AchievementClaimResult {
  achievementId: string;
  reward: AchievementRewardDto;
  version: number;
  data: SaveData;
}

/* ---------- 队伍管理 / 道具使用（服务端权威，P2-Web） ---------- */

/** 队伍重排：把指定精灵移到队伍 toIndex（0 = 设为出战），其余顺延 */
export interface TeamReorderDto { monsterId: string; toIndex: number; }
/** 队伍/仓库搬运：把指定精灵在队伍与仓库间移动（队伍上限 6） */
export interface TeamStoreDto { monsterId: string; to: 'team' | 'storage'; }
/** 放生：按等级返还少量灵石，队伍不允许清空（至少留 1 只） */
export interface TeamReleaseDto { monsterId: string; }
/** 战斗外使用道具：目前仅活力草（herb），对指定精灵回血 50% */
export interface ItemUseDto {
  item: string;
  monsterId: string;
  /** 战斗中同步当前精灵状态：服务端只接受不高于权威值的消耗（防止结算二次扣除 PP / 治疗按旧满血判定） */
  pp?: number[];
  hp?: number;
}

/** 队伍操作结果（重排 / 存取 / 放生） */
export interface TeamOpResult {
  action: 'reorder' | 'store' | 'release';
  monsterId: string;
  coinsGained?: number;   // 放生返还灵石
  message: string;
  version: number;
  data: SaveData;
}

/** 道具使用结果 */
export interface ItemUseResult {
  item: string;
  monsterId: string;
  heal: number;           // 实际回复的生命值
  ppRestored: number;     // 精力草：每个技能实际补充的使用次数（0 表示非精力草）
  statusCured?: StatusId | null;  // 解除道具：实际解除的异常状态
  message: string;
  version: number;
  data: SaveData;
}

/* ---------- 技能机学习（服务端权威，养成深化） ---------- */

/** 技能机学习上报：指定精灵 + 技能机 + 要替换的技能槽下标 */
export interface SkillLearnDto { monsterId: string; tmId: string; slot: number; }
export interface SkillLearnResult {
  monsterId: string;
  tmId: string;
  skill: string;          // 学会的技能 id
  replaced: string;       // 被替换的技能 id
  message: string;
  version: number;
  data: SaveData;
}

/* ---------- 养成玩法扩充（方向C，服务端权威） ---------- */

/** 个体洗练：消耗洗练石重算 IV；lock 为保留不变的槽位下标(0生命/1攻/2防/3速)，
 *  seed 决定新 IV，clientChecksum 覆盖 monsterId+lock+seed 防止篡改。 */
export interface GrowthRerollDto {
  monsterId: string;
  lock: number[];
  seed: number;
  clientChecksum: string;
}
export interface GrowthRerollResult {
  monsterId: string;
  before: [number, number, number, number];
  after: [number, number, number, number];
  message: string;
  version: number;
  data: SaveData;
}

/** 特性胶囊：消耗胶囊把个体特性切换到指定 id（8 种白名单） */
export interface GrowthAbilityDto {
  monsterId: string;
  ability: import('./gamedata').AbilityId;
}
export interface GrowthAbilityResult {
  monsterId: string;
  ability: import('./gamedata').AbilityId;
  message: string;
  version: number;
  data: SaveData;
}

/** 技能遗忘/回忆：消耗遗忘石把技能重置为物种默认池（PP 补满） */
export interface GrowthResetDto { monsterId: string; }
export interface GrowthResetResult {
  monsterId: string;
  skills: string[];
  message: string;
  version: number;
  data: SaveData;
}

/** 精灵亲密度互动：客户端只上报精灵 id + 互动类型，增量/次数/道具全部由服务端权威判定 */
export interface BondInteractDto {
  monsterId: string;
  action: 'feed' | 'pet' | 'play';
}
export interface BondInteractResult {
  monsterId: string;
  action: 'feed' | 'pet' | 'play';
  bondBefore: number;
  bondAfter: number;
  gained: number;
  tier: number;
  dailyLeft: number;
  line: string;
  message: string;
  version: number;
  data: SaveData;
}

/** 世界状态（服务端权威）：当前时段 + 世界天气 + 轮换倒计时。
 *  天气由服务端按共享规则 worldWeatherAt 计算，客户端只读、不接受任何参数，无法伪造。 */
export interface WorldStateResult {
  /** 服务端当前时间戳（毫秒），客户端据此校正本地倒计时 */
  ts: number;
  phase: string;          // dawn | day | dusk | night
  phaseName: string;
  phaseIcon: string;
  phaseDesc: string;
  weather: string;        // clear | sun | rain | storm | sand | wind
  weatherName: string;
  weatherIcon: string;
  weatherDesc: string;
  weatherTip: string;
  /** 轮换周期（分钟）、本周期起点、下次切换时刻、剩余毫秒 */
  periodMin: number;
  periodStartAt: number;
  nextChangeAt: number;
  remainMs: number;
  /** 天气命中修正倍率（1 = 无修正） */
  hitMult: number;
  /** 天气属性增伤表（属性 → 倍率） */
  boost: Record<string, number>;
}

/** 探索上报：客户端只上报副本 id、幂等键与随机种子，结果由服务端按种子权威判定 */
export interface ExploreDto {
  exploreId: string;       // 幂等键，一次点击一个
  dungeonId: string;
  seed: number;
  clientChecksum: string;
}

/** 探索结果：monster 只返回遭遇信息（进战斗走原结算）；item 服务端已写入存档 */
export interface ExploreResult {
  exploreId: string;
  dungeonId: string;
  kind: 'monster' | 'item' | 'nothing';
  /** kind=monster：遭遇精灵种类与等级（用于 startBattle） */
  encounter?: { species: number; level: number; name: string; bossId?: string };
  /** kind=item：发放的物品与数量 */
  reward?: { item: string; amount: number; name: string };
  /** 本次探索捡到的精灵蛋（可选） */
  egg?: { id: string; name: string };
  /** 本次探索后是否有蛋刚好达到孵化条件（UI 红点提示） */
  eggReady?: boolean;
  text: string;
  version: number;
  data: SaveData;
}

/** 结算返回：权威结果 + 最新存档（version 递增） */
export interface SettleResult {
  coinsGained: number;
  expGained: number;
  caught?: boolean;
  caughtMonster?: Monster;
  /** BOSS 首通奖励（服务端权威发放，仅首次击败时返回供 UI 播报） */
  bossReward?: { coins: number; tm?: string; ball?: string; ballCount?: number };
  events: { type: string; text: string }[];
  version: number;
  data: SaveData;
}

/** 错误码 */
export const ERR = {
  OK: 0,
  NOT_LOGIN: 1001,
  TOKEN_EXPIRED: 1002,
  SAVE_CONFLICT: 2001,
  BAD_PARAMS: 3001,
  CHECKSUM_FAILED: 3002,  // 结算校验和不符，疑似篡改
  DUPLICATE_SETTLE: 3003, // 重复结算（幂等键命中）
  CONFIG_OUTDATED: 4001
} as const;
