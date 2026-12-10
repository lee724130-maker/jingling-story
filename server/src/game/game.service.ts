/* 服务端权威结算：战斗/捕获的所有奖励由服务端按共享规则重算，
 * 客户端只上报战斗上下文与随机种子，不信任客户端算出的经验/金币/捕获结果。 */
import { Injectable } from '@nestjs/common';
import { store } from '../common/store';
import {
  ERR, SaveData, Monster, BattleSettleDto, CaptureSettleDto, SettleResult,
  QuestClaimDto, QuestClaimResult, ChooseStarterDto, ChooseStarterResult,
  ShopBuyDto, ShopBuyResult, ExploreDto, ExploreResult,
  StoryAdvanceDto, StoryAdvanceResult,
  AchievementClaimDto, AchievementClaimResult,
  TeamReorderDto, TeamStoreDto, TeamReleaseDto, ItemUseDto,
  TeamOpResult, ItemUseResult, SkillLearnDto, SkillLearnResult,
  GrowthRerollDto, GrowthRerollResult, GrowthAbilityDto, GrowthAbilityResult,
  GrowthResetDto, GrowthResetResult,
  DailyClaimDto, DailyClaimResult, ArenaChallengeDto, ArenaChallengeResult,
  ArenaExchangeDto, ArenaExchangeResult, SeasonClaimDto, SeasonClaimResult,
  EggHatchDto, EggHatchResult, EggWarmDto, EggWarmResult,
  BondInteractDto, BondInteractResult, WorldStateResult,
  WeeklyClaimDto, WeeklyClaimResult
} from '../../../shared/types';
import { seededRandom, captureRate, grantExp, makeMonster, checksum, refillPp, restorePp, ppMax, applyStatus, clearStatus,
  gainBond, rerollIv, monsterAbility, maxHpFor, bondOf, bondTier, isBondAction,
  bondDailyLeft, bondBlockReason, bondLine,
  dayPhaseAt, worldWeatherAt, weatherPeriodStart, weatherNextChangeAt, weatherRemainMs, weatherHitMult } from '../../../shared/rules';
import { MONSTERS, BALLS, isBallId, speciesRace, SKILL_MACHINES, isSkillMachineId, HEAL_ITEMS, ENERGY_ITEMS, CURE_ITEMS, STATUS_DEFS,
  isHealItem, isEnergyItem, isCureItem, isStatusId, isAbilityId, ITEMS, GROWTH_CONFIG, BOND_ACTIONS, bondCounterKey,
  DAY_PHASES, WEATHERS, WORLD_CONFIG } from '../../../shared/gamedata';
import { QUESTS, questFlag } from '../../../shared/quests';
import { STORY_CHAPTERS, storyFlag } from '../../../shared/story';
import { ACHIEVEMENTS, achievementFlag } from '../../../shared/achievements';
import { STARTER_CHOICES, SHOP_ITEMS } from '../../../shared/maps';
import { DUNGEONS, isDungeonId, isDungeonUnlocked, pickWeighted, type DungeonId } from '../../../shared/dungeons';
import { BOSSES, isBossId, bossClearedFlag } from '../../../shared/bosses';
import { DAILIES, dateKey } from '../../../shared/dailies';
import { WEEKLY_CHALLENGES, ensureWeekly, weeklyKey, isWeeklyCounter } from '../../../shared/weekly';
import { arenaOpponent, arenaShopItem, ARENA_DAILY_LIMIT, seasonWeekKey, seasonMilestone } from '../../../shared/arena';
import { EGGS, EGG_DROP_RATE, MAX_EGGS, WARM_STONE_ID, eggReady, isEggId, makeEgg, pickEggSpecies, rollEggDrop, tickEggs, applyWarmStone, type EggId } from '../../../shared/eggs';

type ExpEventLike = { type: string; text: string };

export interface SettleOutcome {
  code: number;
  message: string;
  data: (SettleResult & { version: number; data: SaveData }) | null;
}

@Injectable()
export class GameService {
  // 幂等键：已结算的 battleId -> 结算结果快照（防止重复提交刷奖励）
  private settled = new Map<string, SettleResult>();
  // 探索幂等键：已判定的 exploreId -> 结果（防止重复点击刷物品）
  private explored = new Map<string, ExploreResult>();

  /** 探索校验和：字段顺序固定 */
  private explorePayload(d: ExploreDto) {
    return [d.exploreId, d.dungeonId, d.seed].join('|');
  }

  /** 个体洗练校验和：字段顺序须与前端 App.handleRerollGrowth 一致 */
  private rerollPayload(d: GrowthRerollDto) {
    return [d.monsterId, (d.lock || []).join(','), d.seed].join('|');
  }

  /** 构造校验和字符串：字段顺序固定，前后端必须一致 */
  private battlePayload(d: BattleSettleDto) {
    const base = [d.battleId, d.result, d.enemySpecies, d.enemyLevel, d.allyIndex, d.rounds, d.herbsUsed, (d.ppUsed || []).join(','), d.allyStatus || 'none', d.allyStatusTurns || 0, d.seed].join('|');
    // BOSS 字段按需附加：普通战斗 payload 不变，旧 E2E 校验和保持兼容
    return d.bossId ? base + '|boss:' + d.bossId : base;
  }
  private capturePayload(d: CaptureSettleDto) {
    // 字段顺序须与前端 GameEngine.throwBall 完全一致
    return [d.battleId, d.ballId, d.enemySpecies, d.enemyRace, d.enemyLevel, d.enemyHp, d.enemyMaxHp, d.allyIndex, d.seed].join('|');
  }

  private validCommon(uid: number, battleId: string, payload: string, clientChecksum: string): string | null {
    if (!uid || !battleId) return '参数不完整';
    if (checksum(payload) !== clientChecksum) return '校验和不符，疑似篡改';
    return null;
  }

  /** 统一发奖：任务/剧情/成就共用的道具白名单，防止新增球种漏发 */
  private grantReward(save: SaveData, r: { coins?: number; ball?: number; ball_good?: number; ball_best?: number; fairy_ball?: number; fairy_ball_good?: number; fairy_ball_best?: number; herb?: number }) {
    if (r.coins) save.resources.coins += r.coins;
    if (r.ball) save.bag.ball = (save.bag.ball || 0) + r.ball;
    if (r.ball_good) save.bag.ball_good = (save.bag.ball_good || 0) + r.ball_good;
    if (r.ball_best) save.bag.ball_best = (save.bag.ball_best || 0) + r.ball_best;
    if (r.fairy_ball) save.bag.fairy_ball = (save.bag.fairy_ball || 0) + r.fairy_ball;
    if (r.fairy_ball_good) save.bag.fairy_ball_good = (save.bag.fairy_ball_good || 0) + r.fairy_ball_good;
    if (r.fairy_ball_best) save.bag.fairy_ball_best = (save.bag.fairy_ball_best || 0) + r.fairy_ball_best;
    if (r.herb) save.bag.herb = (save.bag.herb || 0) + r.herb;
  }

  /** 探索蛋掉落：在结果判定之后用独立种子掷骰，不影响原有怪物/物品抽取序列。
   *  背包已满（MAX_EGGS）或未命中概率时返回 null。 */
  private maybeDropEgg(save: SaveData, seed: number): EggId | null {
    if ((save.eggs?.length || 0) >= MAX_EGGS) return null;
    const rng = seededRandom(seed + 7777);
    if (rng() >= EGG_DROP_RATE) return null;
    const id = rollEggDrop(rng);
    if (!id) return null;
    if (!Array.isArray(save.eggs)) save.eggs = [];
    save.eggs.push(makeEgg(id, seed));
    return id;
  }

  /** 每日任务计数：服务端在探索/战斗/捕获/养成结算时权威累加。
   *  老档或缺省字段在此补齐；跨天由 ensureSaveShape 清零，这里只负责 +1。 */
  private bumpDaily(save: SaveData, counter: string, n = 1) {
    const today = dateKey();
    if (!save.daily || typeof save.daily !== 'object') {
      save.daily = { date: today, counters: {}, claimed: [] };
    } else if (save.daily.date !== today) {
      save.daily.counters = {};
      save.daily.claimed = [];
      save.daily.date = today;
    }
    if (!save.daily.counters || typeof save.daily.counters !== 'object') save.daily.counters = {};
    save.daily.counters[counter] = Math.max(0, Math.min(999, (Number(save.daily.counters[counter]) || 0) + n));
    // 同一事件源同时累加周挑战（只认白名单键，bond_* 之类会被忽略）
    this.bumpWeekly(save, counter, n);
  }

  /** 每周挑战计数：与每日共用事件源（由 bumpDaily 统一转发，避免各处漏加）。
   *  只认 WEEKLY_COUNTERS 白名单；跨周由 ensureWeekly 清零，这里只负责 +1，上限 999 防溢出。 */
  private bumpWeekly(save: SaveData, counter: string, n = 1) {
    if (!isWeeklyCounter(counter)) return;
    ensureWeekly(save);
    save.weekly!.counters[counter] = Math.max(0, Math.min(999, (Number(save.weekly!.counters[counter]) || 0) + n));
  }

  private async persist(uid: number, save: SaveData, result: Omit<SettleResult, 'version' | 'data'>): Promise<SettleOutcome> {
    const row = await store.getSave(uid);
    const nextVersion = (row ? row.version : 0) + 1;
    const written = await store.putSave(uid, nextVersion, save);
    const full: SettleResult = { ...result, version: written.version, data: written.data };
    return { code: ERR.OK, message: 'ok', data: full };
  }

  /** 战斗结算：金币、经验、升级、进化全部按共享规则从权威存档重算 */
  /** 世界状态（权威）：时段 + 天气 + 轮换倒计时。
   *  不接受任何客户端参数——时段按服务端本地时间、天气按周期索引确定性算出，
   *  客户端只展示；战斗天气亦取自同一函数，故两端永不打架。 */
  worldState(): WorldStateResult {
    const ts = Date.now();
    const phaseId = dayPhaseAt(ts);
    const weatherId = worldWeatherAt(ts);
    const phase = DAY_PHASES[phaseId];
    const w = WEATHERS[weatherId];
    return {
      ts,
      phase: phaseId, phaseName: phase.name, phaseIcon: phase.icon, phaseDesc: phase.desc,
      weather: weatherId, weatherName: w.name, weatherIcon: w.icon, weatherDesc: w.desc, weatherTip: w.tip || w.desc,
      periodMin: WORLD_CONFIG.weatherPeriodMin,
      periodStartAt: weatherPeriodStart(ts),
      nextChangeAt: weatherNextChangeAt(ts),
      remainMs: weatherRemainMs(ts),
      hitMult: weatherHitMult(weatherId),
      boost: { ...(w.boost || {}) }
    };
  }

  async settleBattle(uid: number, dto: BattleSettleDto): Promise<SettleOutcome> {
    const err = this.validCommon(uid, dto.battleId, this.battlePayload(dto), dto.clientChecksum);
    if (err) return { code: ERR.CHECKSUM_FAILED, message: err, data: null };
    if (this.settled.has(dto.battleId)) {
      return { code: ERR.DUPLICATE_SETTLE, message: '该战斗已结算', data: this.settled.get(dto.battleId)! };
    }
    if (!['win', 'faint', 'run'].includes(dto.result)) return { code: ERR.BAD_PARAMS, message: '非法战斗结果', data: null };
    // 合理性校验：敌方种类必须存在、等级在配置范围内、回合数非负，防伪造高等级刷金币
    if (!MONSTERS[dto.enemySpecies]) return { code: ERR.BAD_PARAMS, message: '非法精灵种类', data: null };
    if (dto.enemyLevel < 1 || dto.enemyLevel > 50) return { code: ERR.BAD_PARAMS, message: '非法精灵等级', data: null };
    if (dto.rounds < 0 || dto.rounds > 999) return { code: ERR.BAD_PARAMS, message: '非法回合数', data: null };
    if (dto.herbsUsed < 0 || dto.herbsUsed > 99) return { code: ERR.BAD_PARAMS, message: '非法道具数', data: null };
    // BOSS 身份校验：id 必须在白名单，物种/等级须与配置一致（防伪造 BOSS 战刷稀有奖励）
    let bossDef: import('../../../shared/bosses').BossDef | null = null;
    if (dto.bossId) {
      if (!isBossId(dto.bossId)) return { code: ERR.BAD_PARAMS, message: '非法 BOSS', data: null };
      bossDef = BOSSES[dto.bossId];
      if (dto.enemySpecies !== bossDef.species || dto.enemyLevel !== bossDef.level) {
        return { code: ERR.BAD_PARAMS, message: 'BOSS 身份不符', data: null };
      }
    }
    // 异常状态上报白名单校验（不接受伪造状态/超长回合）
    if (dto.allyStatus !== undefined && dto.allyStatus !== null && !isStatusId(dto.allyStatus)) {
      return { code: ERR.BAD_PARAMS, message: '非法异常状态', data: null };
    }
    if (dto.allyStatusTurns !== undefined && (!Number.isInteger(dto.allyStatusTurns) || dto.allyStatusTurns < 0 || dto.allyStatusTurns > 9)) {
      return { code: ERR.BAD_PARAMS, message: '非法状态回合数', data: null };
    }

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const ally = save.team[dto.allyIndex];
    const events: ExpEventLike[] = [];
    let coinsGained = 0, expGained = 0;
    let bossReward: import('../../../shared/types').SettleResult['bossReward'];
    // 技能 PP：按上报的消耗次数权威扣减（上限为技能配置 pp，防负数/超额伪造）
    if (ally && Array.isArray(dto.ppUsed) && dto.ppUsed.length) {
      if (!Array.isArray(ally.pp) || ally.pp.length !== ally.skills.length) refillPp(ally);
      ally.skills.forEach((sid, i) => {
        const used = Math.max(0, Math.min(ppMax(sid), Number(dto.ppUsed[i]) || 0));
        ally.pp[i] = Math.max(0, Math.min(ppMax(sid), ally.pp[i] - used));
      });
    }
    // 异常状态：服务端按白名单写入权威存档（回合数上限按状态定义截断，防伪造长持续）
    if (ally) {
      if (dto.allyStatus && isStatusId(dto.allyStatus)) {
        const cap = STATUS_DEFS[dto.allyStatus].turns;
        ally.status = dto.allyStatus;
        ally.statusTurns = Math.max(1, Math.min(cap, Number(dto.allyStatusTurns) || cap));
      } else if (dto.allyStatus === null) {
        clearStatus(ally);
      }
    }

    // 活力草消耗：服务端按上报数权威扣除（客户端本地使用仅用于动画流畅）
    if (dto.herbsUsed > 0) {
      save.bag.herb = Math.max(0, (save.bag.herb || 0) - dto.herbsUsed);
    }

    if (dto.result === 'win') {
      // 金币：基础 10~25 + 敌方等级×2（随机由种子决定，可复算）
      const rng = seededRandom(dto.seed + 101);
      coinsGained = 10 + Math.floor(rng() * 16) + dto.enemyLevel * 2;
      save.resources.coins += coinsGained;
      save.profile.battles++;
      save.profile.wins++;
      this.bumpDaily(save, 'win');
      // 周挑战「击败首领」：每次击败都计数，不限于首通（首通另发稀有奖励）
      if (bossDef) this.bumpWeekly(save, 'boss');
      expGained = Math.floor(dto.enemyLevel * 12);
      if (ally && ally.hp > 0) {
        const r = grantExp(ally, expGained);
        r.events.forEach(e => events.push({ type: e.type, text: e.text }));
        // 羁绊度：仅出战且在战斗结束时存活的精灵成长，服务端按权威存档写入
        gainBond(ally);
      }
      // BOSS 首通奖励：服务端按权威 flag 判定，仅第一次击败时发稀有技能机/高级球/灵石
      if (bossDef && !save.progress.flags.includes(bossClearedFlag(bossDef.id))) {        const rw = bossDef.reward;
        save.progress.flags.push(bossClearedFlag(bossDef.id));
        save.resources.coins += rw.coins;
        coinsGained += rw.coins;
        const names: string[] = [];
        if (rw.tm && isSkillMachineId(rw.tm)) {
          save.bag[rw.tm] = (save.bag[rw.tm] || 0) + 1;
          names.push(SKILL_MACHINES[rw.tm].name);
        }
        if (rw.ball && Object.prototype.hasOwnProperty.call(BALLS, rw.ball)) {
          const n = Math.max(1, Math.min(99, rw.ballCount || 1));
          save.bag[rw.ball] = (save.bag[rw.ball] || 0) + n;
          names.push(`${BALLS[rw.ball as keyof typeof BALLS].name}×${n}`);
        }
        bossReward = { ...rw };
        events.push({ type: 'boss', text: `首次击败${bossDef.name}！获得 ${rw.coins} 灵石${names.length ? '、' + names.join('、') : ''}。` });
      }
    } else if (dto.result === 'faint') {
      // 战败：全队恢复并清除异常状态，客户端会送回石碑（位置由客户端处理，资源结算在此）
      save.team.forEach(m => { m.hp = m.maxHp; clearStatus(m); });
      events.push({ type: 'info', text: '精灵们已恢复体力。' });
    }

    // 记录图鉴已见（服务端权威补齐）
    if (!save.pokedex.seen.includes(dto.enemySpecies)) save.pokedex.seen.push(dto.enemySpecies);

    const result: Omit<SettleResult, 'version' | 'data'> = { coinsGained, expGained, bossReward, events };
    const outcome = await this.persist(uid, save, result);
    if (outcome.code === ERR.OK && outcome.data) {
      const { version, data, ...rest } = outcome.data;
      this.settled.set(dto.battleId, rest as SettleResult);
    }
    return outcome;
  }

  /** 捕获结算：成功与否由服务端按血量比例重算，捕获到的精灵属性由服务端种子生成 */
  async settleCapture(uid: number, dto: CaptureSettleDto): Promise<SettleOutcome> {
    const err = this.validCommon(uid, dto.battleId, this.capturePayload(dto), dto.clientChecksum);
    if (err) return { code: ERR.CHECKSUM_FAILED, message: err, data: null };
    if (this.settled.has(dto.battleId)) {
      return { code: ERR.DUPLICATE_SETTLE, message: '该战斗已结算', data: this.settled.get(dto.battleId)! };
    }
    if (!MONSTERS[dto.enemySpecies]) return { code: ERR.BAD_PARAMS, message: '非法精灵种类', data: null };
    if (dto.enemyLevel < 1 || dto.enemyLevel > 50) return { code: ERR.BAD_PARAMS, message: '非法精灵等级', data: null };
    if (dto.enemyHp < 0 || dto.enemyHp > dto.enemyMaxHp || dto.enemyMaxHp <= 0) {
      return { code: ERR.BAD_PARAMS, message: '非法血量', data: null };
    }
    // 球种白名单：拒绝伪造的球 id（否则可绕过概率/库存校验）
    if (!isBallId(dto.ballId)) return { code: ERR.BAD_PARAMS, message: '非法精灵球', data: null };
    // 种族复核：不信任客户端上报的 enemyRace，按物种配置权威推导
    const trueRace = speciesRace(dto.enemySpecies);
    if (dto.enemyRace !== trueRace) return { code: ERR.BAD_PARAMS, message: '种族不符', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    // 扣除玩家实际投出的那一种球（不是固定扣普通球）
    if ((save.bag[dto.ballId] || 0) < 1) {
      return { code: ERR.BAD_PARAMS, message: `没有${BALLS[dto.ballId].name}了`, data: null };
    }
    save.bag[dto.ballId]--; // 扣球由服务端权威执行

    // 按球种 + 种族对症 + 血量权威重算概率（客户端算出的 predicted 仅用于本地动画）
    const rate = captureRate(dto.enemyHp, dto.enemyMaxHp, dto.ballId, trueRace);
    const rng = seededRandom(dto.seed + 707);
    const caught = rng() < rate;
    const events: ExpEventLike[] = [];
    let expGained = 0;
    let caughtMonster: Monster | undefined;

    if (caught) {
      caughtMonster = makeMonster(dto.enemySpecies, dto.enemyLevel, seededRandom(dto.seed + 909));
      if (save.team.length < 6) save.team.push(caughtMonster); else save.storage.push(caughtMonster);
      if (!save.pokedex.caught.includes(dto.enemySpecies)) save.pokedex.caught.push(dto.enemySpecies);
      if (!save.pokedex.seen.includes(dto.enemySpecies)) save.pokedex.seen.push(dto.enemySpecies);
      this.bumpDaily(save, 'catch');
      const ally = save.team[dto.allyIndex];
      expGained = Math.floor(dto.enemyLevel * 8);
      if (ally && ally.hp > 0) grantExp(ally, expGained).events.forEach(e => events.push({ type: e.type, text: e.text }));
      events.push({ type: 'info', text: `捕获成功！${caughtMonster ? '' : ''}` });
    }
    if (!save.pokedex.seen.includes(dto.enemySpecies)) save.pokedex.seen.push(dto.enemySpecies);

    const result: Omit<SettleResult, 'version' | 'data'> = { coinsGained: 0, expGained, caught, caughtMonster, events };
    const outcome = await this.persist(uid, save, result);
    if (outcome.code === ERR.OK && outcome.data) {
      const { version, data, ...rest } = outcome.data;
      this.settled.set(dto.battleId, rest as SettleResult);
    }
    return outcome;
  }

  /** 任务奖励领取：按权威存档校验条件是否达成，防重复领取，发奖后 version+1。
   *  客户端无法伪造进度——步数/胜场/图鉴/等级全部来自服务端存档。 */
  async claimQuest(uid: number, dto: QuestClaimDto): Promise<{ code: number; message: string; data: QuestClaimResult | null }> {
    if (!uid || !dto?.questId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const def = QUESTS.find(q => q.id === dto.questId);
    if (!def) return { code: ERR.BAD_PARAMS, message: '任务不存在', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));

    // 防重复领取
    if (save.progress.flags.includes(questFlag(def.id))) {
      return { code: ERR.DUPLICATE_SETTLE, message: '该任务奖励已领取', data: null };
    }
    // 条件校验：从权威存档实时计算，客户端无法伪造
    if (def.progress(save) < def.goal) {
      return { code: ERR.BAD_PARAMS, message: '任务尚未完成', data: null };
    }

    // 发奖
    const r = def.reward;
    this.grantReward(save, r);
    save.progress.flags.push(questFlag(def.id));

    const nextVersion = row.version + 1;
    const written = await store.putSave(uid, nextVersion, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { questId: def.id, reward: r, version: written.version, data: written.data }
    };
  }

  /** 每日任务领奖：进度从当日权威 counters 校验，claim 标记当天有效，防重复领取。 */
  async claimDaily(uid: number, dto: DailyClaimDto): Promise<{ code: number; message: string; data: DailyClaimResult | null }> {
    if (!uid || !dto?.dailyId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const def = DAILIES.find(d => d.id === dto.dailyId);
    if (!def) return { code: ERR.BAD_PARAMS, message: '每日任务不存在', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const today = dateKey();
    if (!save.daily || save.daily.date !== today) {
      return { code: ERR.BAD_PARAMS, message: '今日任务尚未开始', data: null };
    }
    if (save.daily.claimed.includes(def.id)) {
      return { code: ERR.DUPLICATE_SETTLE, message: '今日奖励已领取', data: null };
    }
    if ((save.daily.counters[def.counter] || 0) < def.goal) {
      return { code: ERR.BAD_PARAMS, message: '任务尚未完成', data: null };
    }

    this.grantReward(save, def.reward);
    save.daily.claimed.push(def.id);
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { dailyId: def.id, reward: def.reward, version: written.version, data: written.data }
    };
  }

  /** 每周挑战领取：进度与奖励全由服务端按权威存档判定；每周每项只能领一次。
   *  领奖前先 ensureWeekly——旧周的进度不能用来领本周奖励。 */
  async claimWeekly(uid: number, dto: WeeklyClaimDto): Promise<{ code: number; message: string; data: WeeklyClaimResult | null }> {
    if (!uid || !dto?.weeklyId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const def = WEEKLY_CHALLENGES.find(d => d.id === dto.weeklyId);
    if (!def) return { code: ERR.BAD_PARAMS, message: '周挑战不存在', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    ensureWeekly(save);
    const week = weeklyKey();
    if (save.weekly!.claimed.includes(def.id)) {
      return { code: ERR.DUPLICATE_SETTLE, message: '本周奖励已领取', data: null };
    }
    if ((Number(save.weekly!.counters[def.counter]) || 0) < def.goal) {
      return { code: ERR.BAD_PARAMS, message: '挑战尚未完成', data: null };
    }

    this.grantReward(save, def.reward);
    save.weekly!.claimed.push(def.id);
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { weeklyId: def.id, reward: def.reward, week, version: written.version, data: written.data }
    };
  }

  /** 竞技场挑战结算：校验对手白名单、每日限次、结果合法，按流派积分规则权威发放。
   *  不复用 settleBattle 的金币/经验，避免打竞技场刷常规战斗奖励。 */
  async challengeArena(uid: number, dto: ArenaChallengeDto): Promise<{ code: number; message: string; data: ArenaChallengeResult | null }> {
    if (!uid || !dto?.challengeId || !dto?.opponentId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const payload = [dto.challengeId, dto.opponentId, dto.result, dto.seed].join('|');
    const err = this.validCommon(uid, dto.challengeId, payload, dto.clientChecksum);
    if (err) return { code: ERR.CHECKSUM_FAILED, message: err, data: null };
    if (!['win', 'faint'].includes(dto.result)) return { code: ERR.BAD_PARAMS, message: '非法挑战结果', data: null };
    if (this.settled.has(dto.challengeId)) {
      return { code: ERR.DUPLICATE_SETTLE, message: '该挑战已结算', data: null };
    }
    const opp = arenaOpponent(dto.opponentId);
    if (!opp) return { code: ERR.BAD_PARAMS, message: '对手不存在', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const today = dateKey();
    if (!save.arena || save.arena.date !== today) {
      save.arena = { ...(save.arena || { points: 0, wins: 0, losses: 0 }), challenges: 0, date: today };
    }
    if (save.arena.challenges >= ARENA_DAILY_LIMIT) {
      return { code: ERR.BAD_PARAMS, message: '今日挑战次数已用完', data: null };
    }

    const pointsGained = dto.result === 'win' ? opp.winPoints : opp.losePoints;
    save.arena.points += pointsGained;
    save.arena.challenges += 1;
    if (dto.result === 'win') save.arena.wins += 1; else save.arena.losses += 1;
    // 赛季（自然周）：跨周清零，本周积分/胜场随挑战累加（历史总量在上面已加）
    const week = seasonWeekKey();
    if (!save.arena.season || save.arena.season.week !== week) {
      save.arena.season = { week, points: 0, wins: 0, claimed: [] };
    }
    save.arena.season.points += pointsGained;
    if (dto.result === 'win') save.arena.season.wins += 1;
    this.bumpDaily(save, 'arena');

    const written = await store.putSave(uid, row.version + 1, save);
    this.settled.set(dto.challengeId, {} as SettleResult);
    return {
      code: ERR.OK, message: 'ok',
      data: { opponentId: opp.id, result: dto.result, pointsGained, version: written.version, data: written.data }
    };
  }

  /** 竞技场积分兑换：白名单校验商品、积分充足，权威扣积分发资源。 */
  async exchangeArena(uid: number, dto: ArenaExchangeDto): Promise<{ code: number; message: string; data: ArenaExchangeResult | null }> {
    if (!uid || !dto?.itemId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const item = arenaShopItem(dto.itemId);
    if (!item) return { code: ERR.BAD_PARAMS, message: '商品不存在', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const points = Math.max(0, Math.floor(save.arena?.points || 0));
    if (points < item.cost) return { code: ERR.BAD_PARAMS, message: '竞技场积分不足', data: null };
    // 兑换精灵蛋前先检查背包容量，避免扣分后发不出
    if (item.reward.egg && (save.eggs?.length || 0) >= MAX_EGGS) {
      return { code: ERR.BAD_PARAMS, message: '精灵蛋已满，请先孵化', data: null };
    }

    save.arena!.points = points - item.cost;
    this.grantReward(save, item.reward);
    if (item.reward.egg) {
      if (!Array.isArray(save.eggs)) save.eggs = [];
      save.eggs.push(makeEgg(item.reward.egg, Date.now()));
    }
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { itemId: item.id, cost: item.cost, version: written.version, data: written.data }
    };
  }

  /** 赛季里程碑领奖：服务端从权威存档实时计算本周赛季积分，校验阈值与防重复，
   *  奖励走 grantReward 白名单。跨周后 claimed 已清零，旧里程碑需重新达成。 */
  async claimSeasonReward(uid: number, dto: SeasonClaimDto): Promise<{ code: number; message: string; data: SeasonClaimResult | null }> {
    if (!uid || !dto?.milestoneId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const m = seasonMilestone(dto.milestoneId);
    if (!m) return { code: ERR.BAD_PARAMS, message: '里程碑不存在', data: null };
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const week = seasonWeekKey();
    const sp = save.arena?.season;
    if (!sp || sp.week !== week) return { code: ERR.BAD_PARAMS, message: '本赛季尚未开始挑战', data: null };
    if (!Array.isArray(sp.claimed)) sp.claimed = [];
    if (sp.claimed.includes(m.id)) return { code: ERR.DUPLICATE_SETTLE, message: '该奖励已领取', data: null };
    const points = Math.max(0, Math.floor(sp.points || 0));
    if (points < m.points) return { code: ERR.BAD_PARAMS, message: `赛季积分不足（需 ${m.points}）`, data: null };

    sp.claimed.push(m.id);
    save.arena!.season = sp;
    this.grantReward(save, m.reward);
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { milestoneId: m.id, reward: m.reward, version: written.version, data: written.data }
    };
  }

  /** 精灵蛋孵化：校验蛋存在且进度已满，服务端按种子生成精灵放入仓库（不自动占队伍位），
   *  同步图鉴与版本号。客户端只上报蛋 uid，物种/个体值不可伪造。 */
  async hatchEgg(uid: number, dto: EggHatchDto): Promise<{ code: number; message: string; data: EggHatchResult | null }> {
    if (!uid || !dto?.eggUid) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const list = save.eggs || [];
    const idx = list.findIndex(e => e.uid === dto.eggUid);
    if (idx < 0) return { code: ERR.BAD_PARAMS, message: '没有这枚精灵蛋', data: null };
    const egg = list[idx];
    if (!eggReady(egg)) return { code: ERR.BAD_PARAMS, message: '这枚蛋还没有孵化完成', data: null };

    const seed = Math.floor(Math.random() * 1e9);
    const species = pickEggSpecies(egg.egg, seededRandom(seed));
    const monster = makeMonster(species, 5, seededRandom(seed + 31));
    list.splice(idx, 1);
    save.eggs = list;
    save.storage.push(monster);
    if (!save.pokedex.seen.includes(species)) save.pokedex.seen.push(species);
    if (!save.pokedex.caught.includes(species)) save.pokedex.caught.push(species);
    // 首次孵化标记：主线第 13 章「破壳之日」的解锁条件
    if (!save.progress.flags.includes('egg:hatched')) save.progress.flags.push('egg:hatched');

    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: {
        monster, eggs: list, version: written.version, data: written.data,
        text: `蛋壳裂开，${MONSTERS[species].name} 孵化出来了！`
      }
    };
  }

  /** 暖石加速孵化：服务端权威校验蛋存在、未完成、暖石库存，推进固定步数并扣道具。
   *  伪造 uid / 无库存 / 已孵化完成均拒绝，防止刷进度。 */
  async warmEgg(uid: number, dto: EggWarmDto): Promise<{ code: number; message: string; data: EggWarmResult | null }> {
    if (!uid || !dto?.eggUid) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const list = save.eggs || [];
    const egg = list.find(e => e.uid === dto.eggUid);
    if (!egg) return { code: ERR.BAD_PARAMS, message: '没有这枚精灵蛋', data: null };
    if (eggReady(egg)) return { code: ERR.BAD_PARAMS, message: '这枚蛋已经可以孵化了', data: null };
    if ((save.bag[WARM_STONE_ID] || 0) < 1) {
      return { code: ERR.BAD_PARAMS, message: `没有${ITEMS[WARM_STONE_ID].name}了`, data: null };
    }
    const r = applyWarmStone(egg);
    if (!r.ok) return { code: ERR.BAD_PARAMS, message: '这枚蛋无法加速', data: null };

    save.bag[WARM_STONE_ID] = (save.bag[WARM_STONE_ID] || 0) - 1;
    this.bumpDaily(save, 'train');
    const written = await store.putSave(uid, row.version + 1, save);
    const text = r.ready
      ? `暖石让${EGGS[egg.egg].name}温度上升，蛋壳裂开了——现在可以孵化！`
      : `暖石让${EGGS[egg.egg].name}推进了 ${r.steps} 步孵化进度。`;
    return {
      code: ERR.OK, message: 'ok',
      data: {
        eggUid: dto.eggUid, stepsAdvanced: r.steps, ready: r.ready,
        eggs: list, version: written.version, data: written.data, text
      }
    };
  }

  /** 选择初始伙伴：三选一白名单校验，服务端生成精灵（性别/性格由种子随机），防重复选择。
   *  老账号（已有精灵）也允许补选一次，但已有队伍时不覆盖。 */
  async chooseStarter(uid: number, dto: ChooseStarterDto): Promise<{ code: number; message: string; data: ChooseStarterResult | null }> {
    if (!uid || !dto || !dto.species) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    if (!STARTER_CHOICES.some(c => c.species === dto.species)) {
      return { code: ERR.BAD_PARAMS, message: '无效的初始伙伴', data: null };
    }
    if (dto.gender !== 'male' && dto.gender !== 'female') {
      return { code: ERR.BAD_PARAMS, message: '无效性别', data: null };
    }
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));

    if (save.progress.flags.includes('story:starter_chosen') || save.team.length > 0) {
      return { code: ERR.DUPLICATE_SETTLE, message: '已选择过初始伙伴', data: null };
    }

    const seed = Math.floor(Math.random() * 1e9);
    const monster = makeMonster(dto.species, 5, seededRandom(seed), { gender: dto.gender });
    save.team.push(monster);
    if (!save.pokedex.seen.includes(dto.species)) save.pokedex.seen.push(dto.species);
    if (!save.pokedex.caught.includes(dto.species)) save.pokedex.caught.push(dto.species);
    save.progress.flags.push('story:starter_chosen');
    save.progress.flags = save.progress.flags.filter(f => f !== 'story:need_starter');

    const nextVersion = row.version + 1;
    const written = await store.putSave(uid, nextVersion, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { monster, version: written.version, data: written.data }
    };
  }

  /** 商店购买：服务端按 SHOP_ITEMS 权威定价，校验余额后扣钱加道具 */
  async shopBuy(uid: number, dto: ShopBuyDto): Promise<{ code: number; message: string; data: ShopBuyResult | null }> {
    if (!uid || !dto?.item || !dto.count) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const item = SHOP_ITEMS[dto.item];
    if (!item) return { code: ERR.BAD_PARAMS, message: '商品不存在', data: null };
    if (dto.count < 1 || dto.count > 99) return { code: ERR.BAD_PARAMS, message: '数量非法', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const cost = item.price * dto.count;
    if (save.resources.coins < cost) return { code: ERR.BAD_PARAMS, message: '金币不足', data: null };

    save.resources.coins -= cost;
    save.bag[dto.item] = (save.bag[dto.item] || 0) + dto.count;
    const nextVersion = row.version + 1;
    const written = await store.putSave(uid, nextVersion, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { item: dto.item, count: dto.count, cost, version: written.version, data: written.data }
    };
  }

  /** 副本探索：按服务端种子权威判定结果（精灵/物品/空）。
   *  - 精灵：只返回遭遇信息供前端进战斗，不改队伍（捕获走既有战斗结算）；权威补 seen 图鉴。
   *  - 物品：服务端直接发放到权威存档（金币/灵兽球/活力草）。
   *  - 空：不改存档。
   *  客户端仅上报 dungeonId/种子/校验和，无法伪造概率或奖励；exploreId 幂等防重复刷。 */
  async explore(uid: number, dto: ExploreDto): Promise<{ code: number; message: string; data: ExploreResult | null }> {
    if (!uid || !dto?.exploreId || !dto.dungeonId || !Number.isFinite(dto.seed)) {
      return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    }
    if (checksum(this.explorePayload(dto)) !== dto.clientChecksum) {
      return { code: ERR.CHECKSUM_FAILED, message: '校验和不符，疑似篡改', data: null };
    }
    if (this.explored.has(dto.exploreId)) {
      return { code: ERR.DUPLICATE_SETTLE, message: '该次探索已结算', data: this.explored.get(dto.exploreId)! };
    }
    if (!isDungeonId(dto.dungeonId)) return { code: ERR.BAD_PARAMS, message: '副本不存在', data: null };
    const def = DUNGEONS[dto.dungeonId as DungeonId];

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    if (!isDungeonUnlocked(def, save.progress.flags)) {
      return { code: ERR.BAD_PARAMS, message: '副本尚未解锁', data: null };
    }

    // 每次探索记 1 步（新玩法无移动，探索即冒险行动，用于推进"启程"任务）
    save.profile.steps = (save.profile.steps || 0) + 1;
    this.bumpDaily(save, 'explore');
    // 精灵蛋按探索步数推进孵化（服务端权威），本次刚好可孵化的蛋在文案里提示
    const readyEggs = tickEggs(save);
    const eggHint = readyEggs > 0 ? '（有一枚精灵蛋可以孵化了！）' : '';

    const rng = seededRandom(dto.seed + 2026);
    const roll = rng();
    let version = row.version;

    if (roll < def.rates.monster) {
      // 遇敌：按副本权重池抽物种与等级，只补 seen 图鉴，不写队伍
      // 道馆副本按 bossRate 触发 BOSS：物种/等级改用服务端配置，客户端无法伪造
      const isBoss = !!(def.bossId && isBossId(def.bossId) && rng() < (def.bossRate || 0));
      const bossDef = isBoss ? BOSSES[def.bossId!] : null;
      const pick = bossDef ? { species: bossDef.species } : pickWeighted(def.encounters, rng);
      const level = bossDef ? bossDef.level : def.level[0] + Math.floor(rng() * (def.level[1] - def.level[0] + 1));
      if (!save.pokedex.seen.includes(pick.species)) save.pokedex.seen.push(pick.species);
      const dropped = this.maybeDropEgg(save, dto.seed);
      const written = await store.putSave(uid, version + 1, save);
      version = written.version;
      const result: ExploreResult = {
        exploreId: dto.exploreId, dungeonId: def.id, kind: 'monster',
        encounter: { species: pick.species, level, name: MONSTERS[pick.species].name, bossId: bossDef?.id },
        text: (bossDef ? `${bossDef.intro}` : `野生的 ${MONSTERS[pick.species].name} 出现了！`)
          + (dropped ? ` 还捡到了一枚${EGGS[dropped].name}！` : '') + eggHint,
        egg: dropped ? { id: dropped, name: EGGS[dropped].name } : undefined,
        eggReady: readyEggs > 0 || undefined,
        version, data: written.data
      };
      this.explored.set(dto.exploreId, result);
      return { code: ERR.OK, message: 'ok', data: result };
    }

    if (roll < def.rates.monster + def.rates.item) {
      // 物品：按权重抽奖励并权威发放
      const reward = pickWeighted(def.items, rng);
      const amount = reward.min + Math.floor(rng() * (reward.max - reward.min + 1));
      let name = '';
      if (reward.item === 'coins') { save.resources.coins += amount; name = '灵石'; }
      else {
        // 通用发放：覆盖 6 种球 + 活力草，新增道具无需再改这里
        save.bag[reward.item] = (save.bag[reward.item] || 0) + amount;
        name = ITEMS[reward.item as keyof typeof ITEMS]?.name || reward.item;
      }
      const dropped = this.maybeDropEgg(save, dto.seed);
      const written = await store.putSave(uid, version + 1, save);
      version = written.version;
      const result: ExploreResult = {
        exploreId: dto.exploreId, dungeonId: def.id, kind: 'item',
        reward: { item: reward.item, amount, name },
        text: `探索发现了 ${name} ×${amount}！` + (dropped ? ` 还捡到了一枚${EGGS[dropped].name}！` : '') + eggHint,
        egg: dropped ? { id: dropped, name: EGGS[dropped].name } : undefined,
        eggReady: readyEggs > 0 || undefined,
        version, data: written.data
      };
      this.explored.set(dto.exploreId, result);
      return { code: ERR.OK, message: 'ok', data: result };
    }

    // 空手而归：仅记录步数，不发奖励（仍可能捡到蛋）
    const droppedEmpty = this.maybeDropEgg(save, dto.seed);
    const written = await store.putSave(uid, version + 1, save);
    const result: ExploreResult = {
      exploreId: dto.exploreId, dungeonId: def.id, kind: 'nothing',
      text: '四处搜寻，但没有发现任何东西……' + (droppedEmpty ? ` 不过捡到了一枚${EGGS[droppedEmpty].name}！` : '') + eggHint,
      egg: droppedEmpty ? { id: droppedEmpty, name: EGGS[droppedEmpty].name } : undefined,
      eggReady: readyEggs > 0 || undefined,
      version: written.version, data: written.data
    };
    this.explored.set(dto.exploreId, result);
    return { code: ERR.OK, message: 'ok', data: result };
  }

  /** 主线剧情推进：服务端校验章节存在、解锁条件（从权威存档推导）、防重复阅读。
   *  客户端只上报章节 id，无法跳过前置剧情或重复领奖；奖励与已读标记由服务端写入。 */
  async advanceStory(uid: number, dto: StoryAdvanceDto): Promise<{ code: number; message: string; data: StoryAdvanceResult | null }> {
    if (!uid || !dto?.chapterId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const def = STORY_CHAPTERS.find(c => c.id === dto.chapterId);
    if (!def) return { code: ERR.BAD_PARAMS, message: '章节不存在', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));

    // 防重复阅读
    if (save.progress.flags.includes(storyFlag(def.id))) {
      return { code: ERR.DUPLICATE_SETTLE, message: '该章节已阅读', data: null };
    }
    // 解锁条件：从权威存档实时计算，客户端无法跳过前置
    if (!def.require.met(save)) {
      return { code: ERR.BAD_PARAMS, message: '章节尚未解锁', data: null };
    }

    // 发奖（与任务领奖同一套权威规则）
    const r = def.reward;
    this.grantReward(save, r);
    save.progress.flags.push(storyFlag(def.id));

    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { chapterId: def.id, reward: r, version: written.version, data: written.data }
    };
  }

  /** 成就领奖：完成条件与奖励全部由服务端按权威存档校验，客户端只上报成就 id。
   *  防重复领取（flag）、防未完成领取（实时推导进度）、奖励白名单来自 ACHIEVEMENTS 定义。 */
  async claimAchievement(uid: number, dto: AchievementClaimDto): Promise<{ code: number; message: string; data: AchievementClaimResult | null }> {
    if (!uid || !dto?.achievementId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const def = ACHIEVEMENTS.find(a => a.id === dto.achievementId);
    if (!def) return { code: ERR.BAD_PARAMS, message: '成就不存在', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));

    // 防重复领取
    if (save.progress.flags.includes(achievementFlag(def.id))) {
      return { code: ERR.DUPLICATE_SETTLE, message: '该成就奖励已领取', data: null };
    }
    // 条件校验：从权威存档实时计算，客户端无法伪造
    if (def.progress(save) < def.goal) {
      return { code: ERR.BAD_PARAMS, message: '成就尚未达成', data: null };
    }

    // 发奖（奖励定义来自 shared/achievements 白名单，不信任客户端传值）
    // 统一走 grantReward，与剧情/任务共用同一套球种白名单，新增道具不再漏改
    this.grantReward(save, def.reward);
    save.progress.flags.push(achievementFlag(def.id));

    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { achievementId: def.id, reward: def.reward, version: written.version, data: written.data }
    };
  }

  /** 在权威存档中定位精灵：返回 { zone, index }。队伍/仓库都算属于该账号。 */
  private findMonster(save: SaveData, monsterId: string): { zone: 'team' | 'storage'; index: number } | null {
    const ti = save.team.findIndex(m => m.id === monsterId);
    if (ti >= 0) return { zone: 'team', index: ti };
    const si = save.storage.findIndex(m => m.id === monsterId);
    if (si >= 0) return { zone: 'storage', index: si };
    return null;
  }

  /** 队伍重排：把队伍中的精灵移到 toIndex（0 = 设为出战），其余顺延。
   *  只允许操作队伍内成员，禁止用仓库精灵/他人精灵 id 伪造。 */
  async reorderTeam(uid: number, dto: TeamReorderDto): Promise<{ code: number; message: string; data: TeamOpResult | null }> {
    if (!uid || !dto?.monsterId || !Number.isInteger(dto.toIndex)) {
      return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    }
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const ti = save.team.findIndex(m => m.id === dto.monsterId);
    if (ti < 0) return { code: ERR.BAD_PARAMS, message: '该精灵不在队伍中', data: null };
    if (dto.toIndex < 0 || dto.toIndex >= save.team.length) {
      return { code: ERR.BAD_PARAMS, message: '目标位置非法', data: null };
    }
    if (ti === dto.toIndex) return { code: ERR.OK, message: '位置未变', data: null };

    const [moved] = save.team.splice(ti, 1);
    save.team.splice(dto.toIndex, 0, moved);
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { action: 'reorder', monsterId: dto.monsterId, message: '队伍顺序已调整', version: written.version, data: written.data }
    };
  }

  /** 队伍/仓库搬运：队伍上限 6；从队伍移出时禁止清空最后一只。 */
  async storeTeam(uid: number, dto: TeamStoreDto): Promise<{ code: number; message: string; data: TeamOpResult | null }> {
    if (!uid || !dto?.monsterId || (dto.to !== 'team' && dto.to !== 'storage')) {
      return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    }
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const found = this.findMonster(save, dto.monsterId);
    if (!found) return { code: ERR.BAD_PARAMS, message: '找不到该精灵', data: null };

    if (dto.to === 'team') {
      if (found.zone === 'team') return { code: ERR.BAD_PARAMS, message: '该精灵已在队伍中', data: null };
      if (save.team.length >= 6) return { code: ERR.BAD_PARAMS, message: '队伍已满（最多 6 只）', data: null };
      const [m] = save.storage.splice(found.index, 1);
      save.team.push(m);
    } else {
      if (found.zone === 'storage') return { code: ERR.BAD_PARAMS, message: '该精灵已在仓库中', data: null };
      if (save.team.length <= 1) return { code: ERR.BAD_PARAMS, message: '队伍至少保留 1 只精灵', data: null };
      const [m] = save.team.splice(found.index, 1);
      save.storage.push(m);
    }
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { action: 'store', monsterId: dto.monsterId, message: dto.to === 'team' ? '已调入队伍' : '已移入仓库', version: written.version, data: written.data }
    };
  }

  /** 放生：只能放生仓库中的精灵，按等级返还灵石（等级×2，防刷）；队伍成员需先移入仓库。 */
  async releaseMonster(uid: number, dto: TeamReleaseDto): Promise<{ code: number; message: string; data: TeamOpResult | null }> {
    if (!uid || !dto?.monsterId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const si = save.storage.findIndex(m => m.id === dto.monsterId);
    if (si < 0) return { code: ERR.BAD_PARAMS, message: '只能放生仓库中的精灵', data: null };
    const [m] = save.storage.splice(si, 1);
    const coinsGained = Math.max(1, m.level * 2);
    save.resources.coins += coinsGained;
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: { action: 'release', monsterId: dto.monsterId, coinsGained, message: `放生了 ${MONSTERS[m.species].name}，返还 ◈${coinsGained}`, version: written.version, data: written.data }
    };
  }

  /** 战斗外使用道具：活力草（旧 50% + 小/中/大回固定血）、精力草（全技能补 PP）。
   *  满血/PP 已满不消耗；道具数量服务端权威校验并扣除。 */
  async useItem(uid: number, dto: ItemUseDto): Promise<{ code: number; message: string; data: ItemUseResult | null }> {
    if (!uid || !dto?.item || !dto?.monsterId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const item = dto.item;
    const isOldHerb = item === 'herb';
    const healFixed = isHealItem(item) ? HEAL_ITEMS[item] : 0;
    const ppGain = isEnergyItem(item) ? ENERGY_ITEMS[item] : 0;
    const cureTarget = isCureItem(item) ? CURE_ITEMS[item] : null;
    if (!isOldHerb && !healFixed && !ppGain && !cureTarget) return { code: ERR.BAD_PARAMS, message: '该道具暂不可使用', data: null };
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const found = this.findMonster(save, dto.monsterId);
    if (!found) return { code: ERR.BAD_PARAMS, message: '找不到该精灵', data: null };
    const m = (found.zone === 'team' ? save.team : save.storage)[found.index];
    if (!Array.isArray(m.pp) || m.pp.length !== m.skills.length) refillPp(m);

    // 战斗中同步客户端已发生的消耗：只接受低于权威值的部分，避免自动存档与结算重复扣减
    if (Array.isArray(dto.pp) && dto.pp.length === m.skills.length) {
      m.skills.forEach((sid, i) => {
        const local = Number(dto.pp![i]);
        if (Number.isFinite(local)) m.pp[i] = Math.max(0, Math.min(m.pp[i], Math.floor(local)));
      });
    }
    if (typeof dto.hp === 'number' && Number.isFinite(dto.hp)) {
      m.hp = Math.max(0, Math.min(m.hp, Math.floor(dto.hp)));
    }

    let heal = 0, ppRestored = 0, statusCured: any = null;
    if (cureTarget) {
      if (m.status !== cureTarget) {
        return { code: ERR.BAD_PARAMS, message: `该精灵没有${STATUS_DEFS[cureTarget].name}状态`, data: null };
      }
      statusCured = clearStatus(m);
    } else if (ppGain > 0) {
      const gains = restorePp(m, ppGain);
      ppRestored = gains.reduce((a, b) => a + b, 0);
      if (ppRestored === 0) return { code: ERR.BAD_PARAMS, message: '该精灵所有技能 PP 已满', data: null };
    } else {
      if (m.hp >= m.maxHp) return { code: ERR.BAD_PARAMS, message: '该精灵生命值已满', data: null };
      heal = isOldHerb ? Math.min(Math.floor(m.maxHp * 0.5), m.maxHp - m.hp) : Math.min(healFixed, m.maxHp - m.hp);
      m.hp += heal;
    }
    if ((save.bag[item] || 0) < 1) return { code: ERR.BAD_PARAMS, message: `没有${(ITEMS as Record<string, { name: string }>)[item]?.name || '该道具'}了`, data: null };
    save.bag[item] = (save.bag[item] || 0) - 1;
    const written = await store.putSave(uid, row.version + 1, save);
    const name = MONSTERS[m.species].name;
    const message = cureTarget ? `${name} 的${STATUS_DEFS[cureTarget].name}已解除`
      : ppGain > 0 ? `${name} 的技能补充了 ${ppGain} 次使用` : `${name} 回复了 ${heal} 点生命`;
    return {
      code: ERR.OK, message: 'ok',
      data: { item, monsterId: dto.monsterId, heal, ppRestored, statusCured, message, version: written.version, data: written.data }
    };
  }

  /** 技能机学习：服务端权威执行——校验精灵归属、技能机白名单/库存、技能槽合法性，
   *  用技能机教的技能替换指定槽位。任何精灵都能学任何技能机（打破物种固定技能池）。 */
  async learnSkill(uid: number, dto: SkillLearnDto): Promise<{ code: number; message: string; data: SkillLearnResult | null }> {
    if (!uid || !dto?.monsterId || !dto?.tmId || !Number.isInteger(dto.slot)) {
      return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    }
    if (!isSkillMachineId(dto.tmId)) return { code: ERR.BAD_PARAMS, message: '无效的技能机', data: null };
    const tm = SKILL_MACHINES[dto.tmId];
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const found = this.findMonster(save, dto.monsterId);
    if (!found) return { code: ERR.BAD_PARAMS, message: '找不到该精灵', data: null };
    const m = (found.zone === 'team' ? save.team : save.storage)[found.index];

    if (dto.slot < 0 || dto.slot >= m.skills.length) return { code: ERR.BAD_PARAMS, message: '技能槽位非法', data: null };
    if ((save.bag[dto.tmId] || 0) < 1) return { code: ERR.BAD_PARAMS, message: `没有${tm.name}了`, data: null };
    const replaced = m.skills[dto.slot];
    if (replaced === tm.skill) return { code: ERR.BAD_PARAMS, message: '该精灵已学会此技能', data: null };

    // 权威执行：替换技能 + 补满该槽 PP + 扣技能机
    if (!Array.isArray(m.pp) || m.pp.length !== m.skills.length) refillPp(m);
    m.skills[dto.slot] = tm.skill;
    m.pp[dto.slot] = ppMax(tm.skill);
    save.bag[dto.tmId] = (save.bag[dto.tmId] || 0) - 1;
    this.bumpDaily(save, 'train');
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: {
        monsterId: dto.monsterId, tmId: dto.tmId, skill: tm.skill, replaced,
        message: `${MONSTERS[m.species].name} 学会了「${tm.name.replace('技能机·','')}」！`,
        version: written.version, data: written.data
      }
    };
  }

  /** 个体洗练：消耗洗练石，按服务端种子重算未锁定的 IV。
   *  lock 仅接受 0-3 且不可全锁；校验和覆盖怪物 id/锁定项/种子，防客户端指定结果。 */
  async rerollGrowth(uid: number, dto: GrowthRerollDto): Promise<{ code: number; message: string; data: GrowthRerollResult | null }> {
    if (!uid || !dto?.monsterId || !Array.isArray(dto.lock) || !Number.isFinite(dto.seed)) {
      return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    }
    if (checksum(this.rerollPayload(dto)) !== dto.clientChecksum) {
      return { code: ERR.CHECKSUM_FAILED, message: '校验和不符，疑似篡改', data: null };
    }
    const lock = [...new Set(dto.lock)].sort((a, b) => a - b);
    if (lock.some(i => !Number.isInteger(i) || i < 0 || i > 3)) {
      return { code: ERR.BAD_PARAMS, message: '锁定槽位非法', data: null };
    }
    if (lock.length >= 4) return { code: ERR.BAD_PARAMS, message: '至少保留一项可洗练的个体值', data: null };

    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const found = this.findMonster(save, dto.monsterId);
    if (!found) return { code: ERR.BAD_PARAMS, message: '找不到该精灵', data: null };
    if ((save.bag.reroll_stone || 0) < 1) {
      return { code: ERR.BAD_PARAMS, message: `没有${ITEMS.reroll_stone.name}了`, data: null };
    }

    const m = (found.zone === 'team' ? save.team : save.storage)[found.index];
    if (!Array.isArray(m.iv) || m.iv.length !== 4) m.iv = [0, 0, 0, 0];
    const before = [...m.iv] as [number, number, number, number];
    const after = rerollIv(dto.seed, lock, before);
    const oldMax = m.maxHp;
    m.iv = after;
    m.maxHp = maxHpFor(m.species, m.level, m.iv, m.nature);
    const delta = m.maxHp - oldMax;
    m.hp = Math.max(0, Math.min(m.maxHp, m.hp > 0 ? m.hp + delta : 0));
    save.bag.reroll_stone = (save.bag.reroll_stone || 0) - 1;
    this.bumpDaily(save, 'train');

    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: {
        monsterId: dto.monsterId, before, after,
        message: `${MONSTERS[m.species].name} 个体值已洗练！`,
        version: written.version, data: written.data
      }
    };
  }

  /** 特性胶囊：消耗胶囊把个体特性切换到指定 id；与当前有效特性相同则拒绝，避免浪费。 */
  async setGrowthAbility(uid: number, dto: GrowthAbilityDto): Promise<{ code: number; message: string; data: GrowthAbilityResult | null }> {
    if (!uid || !dto?.monsterId || !isAbilityId(dto.ability)) {
      return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    }
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const found = this.findMonster(save, dto.monsterId);
    if (!found) return { code: ERR.BAD_PARAMS, message: '找不到该精灵', data: null };
    if ((save.bag.ability_capsule || 0) < 1) {
      return { code: ERR.BAD_PARAMS, message: `没有${ITEMS.ability_capsule.name}了`, data: null };
    }
    const m = (found.zone === 'team' ? save.team : save.storage)[found.index];
    if (monsterAbility(m) === dto.ability) {
      return { code: ERR.BAD_PARAMS, message: '该精灵已经是此特性', data: null };
    }

    m.abilityOverride = dto.ability;
    save.bag.ability_capsule = (save.bag.ability_capsule || 0) - 1;
    this.bumpDaily(save, 'train');
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: {
        monsterId: dto.monsterId, ability: dto.ability,
        message: `${MONSTERS[m.species].name} 的特性已切换！`,
        version: written.version, data: written.data
      }
    };
  }

  /** 技能遗忘/回忆：消耗遗忘石把技能重置为物种当前形态默认池，并补满全部 PP。 */
  async resetGrowthSkills(uid: number, dto: GrowthResetDto): Promise<{ code: number; message: string; data: GrowthResetResult | null }> {
    if (!uid || !dto?.monsterId) return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const found = this.findMonster(save, dto.monsterId);
    if (!found) return { code: ERR.BAD_PARAMS, message: '找不到该精灵', data: null };
    if ((save.bag.forget_stone || 0) < 1) {
      return { code: ERR.BAD_PARAMS, message: `没有${ITEMS.forget_stone.name}了`, data: null };
    }

    const m = (found.zone === 'team' ? save.team : save.storage)[found.index];
    const skills = [...MONSTERS[m.species].skills];
    m.skills = skills;
    refillPp(m);
    save.bag.forget_stone = (save.bag.forget_stone || 0) - 1;
    this.bumpDaily(save, 'train');
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: {
        monsterId: dto.monsterId, skills,
        message: `${MONSTERS[m.species].name} 回忆起了初始技能！`,
        version: written.version, data: written.data
      }
    };
  }

  /** 精灵亲密度互动：喂食/抚摸/玩耍。客户端只上报 monsterId + action，
   *  每日次数、道具消耗、羁绊增量全部由服务端按权威存档判定，防伪造刷羁绊。 */
  async interactBond(uid: number, dto: BondInteractDto): Promise<{ code: number; message: string; data: BondInteractResult | null }> {
    if (!uid || !dto?.monsterId || !isBondAction(dto.action)) {
      return { code: ERR.BAD_PARAMS, message: '参数不完整', data: null };
    }
    const row = await store.getSave(uid);
    if (!row) return { code: ERR.BAD_PARAMS, message: '存档不存在', data: null };
    const save: SaveData = JSON.parse(JSON.stringify(row.data));
    const found = this.findMonster(save, dto.monsterId);
    if (!found) return { code: ERR.BAD_PARAMS, message: '找不到该精灵', data: null };

    // 服务端按权威 daily 判定次数（ensureSaveShape 已保证跨天清零），不接受客户端次数
    const counters = save.daily?.counters;
    const m = (found.zone === 'team' ? save.team : save.storage)[found.index];
    const before = bondOf(m);
    const reason = bondBlockReason(counters, save.bag, dto.action, before);
    if (reason) return { code: ERR.BAD_PARAMS, message: reason, data: null };

    const def = BOND_ACTIONS[dto.action];
    // gainBond 自身已返回实际增量（已裁剪到上限），不可再减 before
    const gained = gainBond(m, def.gain);
    // 消耗道具（喂食）
    if (def.item) save.bag[def.item] = (save.bag[def.item] || 0) - 1;
    // 累加每日次数（bumpDaily 会处理跨天与初始化）
    this.bumpDaily(save, bondCounterKey(dto.action));
    // 周挑战「羁绊时光」：按互动次数累计（bumpDaily 的键是 bond_feed/bond_pet/bond_play，不在此白名单）
    this.bumpWeekly(save, 'bond');
    const tier = bondTier(m);
    const line = bondLine(dto.action, tier, before + gained);
    const written = await store.putSave(uid, row.version + 1, save);
    return {
      code: ERR.OK, message: 'ok',
      data: {
        monsterId: dto.monsterId, action: dto.action,
        bondBefore: before, bondAfter: bondOf(m), gained, tier,
        dailyLeft: bondDailyLeft(save.daily?.counters, dto.action), line,
        message: `${MONSTERS[m.species].name}：${line}`,
        version: written.version, data: written.data
      }
    };
  }
}
