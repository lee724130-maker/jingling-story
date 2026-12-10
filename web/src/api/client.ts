/* API 客户端：账号/角色登录 + 存档（对接 NestJS 后端） */
import type { ApiResponse, LoginResult, SaveData, SaveResult, BattleSettleDto, CaptureSettleDto, SettleResult, QuestClaimDto, QuestClaimResult, ChooseStarterDto, ChooseStarterResult, ShopBuyDto, ShopBuyResult, ExploreDto, ExploreResult, StoryAdvanceDto, StoryAdvanceResult, AchievementClaimDto, AchievementClaimResult, TeamReorderDto, TeamStoreDto, TeamReleaseDto, ItemUseDto, TeamOpResult, ItemUseResult, SkillLearnDto, SkillLearnResult, GrowthRerollDto, GrowthRerollResult, GrowthAbilityDto, GrowthAbilityResult, GrowthResetDto, GrowthResetResult, DailyClaimDto, DailyClaimResult, ArenaChallengeDto, ArenaChallengeResult, ArenaExchangeDto, ArenaExchangeResult, SeasonClaimDto, SeasonClaimResult, EggHatchDto, EggHatchResult, EggWarmDto, EggWarmResult, AccountCharacter, Gender, BondInteractDto, BondInteractResult, WorldStateResult, WeeklyClaimDto, WeeklyClaimResult } from '@shared/types';

const TOKEN_KEY = 'jingling_token';
const ACCOUNT_TOKEN_KEY = 'jingling_account_token';
const API_BASE = ''; // 同源，Vite 代理到后端

async function request<T>(path: string, options: RequestInit = {}, tokenKey: string = TOKEN_KEY): Promise<ApiResponse<T>> {
  const token = localStorage.getItem(tokenKey);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers as any) };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API_BASE + path, { ...options, headers });
  if (res.status === 401) throw new Error('登录已过期，请重新登录');
  return res.json();
}

export const api = {
  isLoggedIn() { return !!localStorage.getItem(TOKEN_KEY); },
  /** 当前角色 token */
  setToken(token: string) { localStorage.setItem(TOKEN_KEY, token); },
  /** 账号 token：账号级接口（角色列表/新建/选择）用它，不随角色切换改变 */
  setAccountToken(token: string) { localStorage.setItem(ACCOUNT_TOKEN_KEY, token); },
  getAccountToken() { return localStorage.getItem(ACCOUNT_TOKEN_KEY) || ''; },
  /** 用账号 token 换回账号信息（刷新后恢复登录态用；token 失效会抛 401） */
  async accountMe(): Promise<{ uid: number; username: string }> {
    const r = await request<{ uid: number; username: string }>('/api/auth/me', {}, ACCOUNT_TOKEN_KEY);
    if (r.code !== 0) throw new Error(r.message);
    return r.data;
  },

  /** 注册账号：返回账号 token，此时账号下还没有角色 */
  async register(username: string, password: string): Promise<LoginResult> {
    const r = await request<LoginResult>('/api/auth/register', { method: 'POST', body: JSON.stringify({ username, password }) });
    if (r.code !== 0) throw new Error(r.message);
    localStorage.setItem(ACCOUNT_TOKEN_KEY, r.data.token);
    localStorage.removeItem(TOKEN_KEY);
    return r.data;
  },
  /** 账号密码登录：返回账号 token */
  async accountLogin(username: string, password: string): Promise<LoginResult> {
    const r = await request<LoginResult>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
    if (r.code !== 0) throw new Error(r.message);
    localStorage.setItem(ACCOUNT_TOKEN_KEY, r.data.token);
    localStorage.removeItem(TOKEN_KEY);
    return r.data;
  },
  /** 旧自动化测试用：?autostart=1 下保留“用户名即自动账号”的兼容路径 */
  async login(username: string): Promise<LoginResult> {
    const legacy = new URLSearchParams(window.location.search).has('autostart');
    const r = await request<LoginResult>('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ username, legacy })
    });
    if (r.code !== 0) throw new Error(r.message);
    localStorage.setItem(TOKEN_KEY, r.data.token);
    return r.data;
  },
  /** 查询账号是否已存在（不会自动注册） */
  async usernameExists(username: string): Promise<boolean> {
    const r = await request<{ exists: boolean }>('/api/auth/exists?username=' + encodeURIComponent(username));
    if (r.code !== 0) throw new Error(r.message);
    return !!r.data?.exists;
  },
  /** 当前账号下的角色列表（服务端按账号隔离） */
  async listCharacters(): Promise<AccountCharacter[]> {
    const r = await request<AccountCharacter[]>('/api/auth/characters', {}, ACCOUNT_TOKEN_KEY);
    if (r.code !== 0) throw new Error(r.message);
    return r.data || [];
  },
  async createCharacter(name: string, gender: Gender): Promise<AccountCharacter> {
    const r = await request<AccountCharacter>('/api/auth/characters', {
      method: 'POST', body: JSON.stringify({ name, gender })
    }, ACCOUNT_TOKEN_KEY);
    if (r.code !== 0) throw new Error(r.message);
    return r.data;
  },
  async selectCharacter(name: string): Promise<AccountCharacter> {
    const r = await request<AccountCharacter>('/api/auth/characters/select', {
      method: 'POST', body: JSON.stringify({ name })
    }, ACCOUNT_TOKEN_KEY);
    if (r.code !== 0) throw new Error(r.message);
    return r.data;
  },
  async deleteCharacter(name: string): Promise<void> {
    const r = await request<{ ok: boolean }>('/api/auth/characters?name=' + encodeURIComponent(name),
      { method: 'DELETE' }, ACCOUNT_TOKEN_KEY);
    if (r.code !== 0) throw new Error(r.message);
  },
  /** 退出账号：清账号 token 与当前角色 token */
  logout() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ACCOUNT_TOKEN_KEY); },
  /** 退出到角色选择：保留账号 token，清角色 token */
  logoutCharacter() { localStorage.removeItem(TOKEN_KEY); },
  async getSave(): Promise<SaveResult> {
    const r = await request<SaveResult>('/api/player/save');
    if (r.code !== 0) throw new Error(r.message);
    return r.data;
  },
  async submitSave(version: number, data: SaveData): Promise<{ result: SaveResult | null; conflict: boolean; message: string }> {
    const r = await request<SaveResult>('/api/player/save', { method: 'POST', body: JSON.stringify({ version, data }) });
    return { result: r.data, conflict: r.code === 2001, message: r.message };
  },
  /** 战斗结算（服务端权威） */
  async settleBattle(dto: BattleSettleDto): Promise<{ ok: boolean; result: SettleResult | null; message: string }> {
    const r = await request<SettleResult>('/api/game/battle/settle', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 捕获结算（服务端权威） */
  async settleCapture(dto: CaptureSettleDto): Promise<{ ok: boolean; result: SettleResult | null; message: string }> {
    const r = await request<SettleResult>('/api/game/capture', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 任务奖励领取（服务端权威校验条件） */
  async claimQuest(dto: QuestClaimDto): Promise<{ ok: boolean; result: QuestClaimResult | null; message: string }> {
    const r = await request<QuestClaimResult>('/api/game/quest/claim', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 每日任务奖励领取（服务端按当日权威计数校验） */
  async claimDaily(dto: DailyClaimDto): Promise<{ ok: boolean; result: DailyClaimResult | null; message: string }> {
    const r = await request<DailyClaimResult>('/api/game/daily/claim', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 每周挑战领取（服务端按权威存档校验进度，每周每项限一次） */
  async claimWeekly(dto: WeeklyClaimDto): Promise<{ ok: boolean; result: WeeklyClaimResult | null; message: string }> {
    const r = await request<WeeklyClaimResult>('/api/game/weekly/claim', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },

  /** 竞技场挑战结算（服务端按白名单+每日限次权威发积分） */
  async challengeArena(dto: ArenaChallengeDto): Promise<{ ok: boolean; result: ArenaChallengeResult | null; message: string }> {
    const r = await request<ArenaChallengeResult>('/api/game/arena/challenge', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 竞技场积分兑换 */
  async exchangeArena(dto: ArenaExchangeDto): Promise<{ ok: boolean; result: ArenaExchangeResult | null; message: string }> {
    const r = await request<ArenaExchangeResult>('/api/game/arena/exchange', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 赛季里程碑领奖（服务端按本周赛季积分权威校验） */
  async claimSeason(dto: SeasonClaimDto): Promise<{ ok: boolean; result: SeasonClaimResult | null; message: string }> {
    const r = await request<SeasonClaimResult>('/api/game/arena/season/claim', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 精灵蛋孵化（服务端按种子生成精灵，只上报蛋 uid） */
  async hatchEgg(dto: EggHatchDto): Promise<{ ok: boolean; result: EggHatchResult | null; message: string }> {
    const r = await request<EggHatchResult>('/api/game/egg/hatch', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 暖石加速孵化（服务端权威推进步数并扣道具，只上报蛋 uid） */
  async warmEgg(dto: EggWarmDto): Promise<{ ok: boolean; result: EggWarmResult | null; message: string }> {
    const r = await request<EggWarmResult>('/api/game/egg/warm', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 选择初始伙伴（服务端权威生成） */
  async chooseStarter(dto: ChooseStarterDto): Promise<{ ok: boolean; result: ChooseStarterResult | null; message: string }> {
    const r = await request<ChooseStarterResult>('/api/game/starter/choose', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 商店购买（服务端权威定价） */
  async shopBuy(dto: ShopBuyDto): Promise<{ ok: boolean; result: ShopBuyResult | null; message: string }> {
    const r = await request<ShopBuyResult>('/api/game/shop/buy', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 副本探索（服务端按种子权威判定） */
  async explore(dto: ExploreDto): Promise<{ ok: boolean; result: ExploreResult | null; message: string }> {
    const r = await request<ExploreResult>('/api/game/explore', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 主线剧情推进（服务端校验解锁条件并权威发奖） */
  async advanceStory(dto: StoryAdvanceDto): Promise<{ ok: boolean; result: StoryAdvanceResult | null; message: string }> {
    const r = await request<StoryAdvanceResult>('/api/game/story/advance', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 成就奖励领取（服务端权威校验达成条件） */
  async claimAchievement(dto: AchievementClaimDto): Promise<{ ok: boolean; result: AchievementClaimResult | null; message: string }> {
    const r = await request<AchievementClaimResult>('/api/game/achievement/claim', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 队伍重排（设为出战 / 调整顺序，服务端权威） */
  async reorderTeam(dto: TeamReorderDto): Promise<{ ok: boolean; result: TeamOpResult | null; message: string }> {
    const r = await request<TeamOpResult>('/api/game/team/reorder', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 队伍 / 仓库搬运（服务端权威，队伍上限 6） */
  async storeTeam(dto: TeamStoreDto): Promise<{ ok: boolean; result: TeamOpResult | null; message: string }> {
    const r = await request<TeamOpResult>('/api/game/team/store', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 放生仓库精灵（服务端权威，按等级返还灵石） */
  async releaseMonster(dto: TeamReleaseDto): Promise<{ ok: boolean; result: TeamOpResult | null; message: string }> {
    const r = await request<TeamOpResult>('/api/game/team/release', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 战斗外使用道具（活力草回血，服务端权威扣道具） */
  async useItem(dto: ItemUseDto): Promise<{ ok: boolean; result: ItemUseResult | null; message: string }> {
    const r = await request<ItemUseResult>('/api/game/item/use', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 技能机学习（替换指定技能槽，服务端权威扣技能机） */
  async learnSkill(dto: SkillLearnDto): Promise<{ ok: boolean; result: SkillLearnResult | null; message: string }> {
    const r = await request<SkillLearnResult>('/api/game/skill/learn', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 个体洗练（服务端按种子权威重算 IV，扣洗练石） */
  async rerollGrowth(dto: GrowthRerollDto): Promise<{ ok: boolean; result: GrowthRerollResult | null; message: string }> {
    const r = await request<GrowthRerollResult>('/api/game/growth/reroll', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 特性胶囊（服务端权威切换个体特性，扣胶囊） */
  async setGrowthAbility(dto: GrowthAbilityDto): Promise<{ ok: boolean; result: GrowthAbilityResult | null; message: string }> {
    const r = await request<GrowthAbilityResult>('/api/game/growth/ability', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 技能遗忘/回忆（服务端权威重置初始技能池并补满 PP，扣遗忘石） */
  async resetGrowthSkills(dto: GrowthResetDto): Promise<{ ok: boolean; result: GrowthResetResult | null; message: string }> {
    const r = await request<GrowthResetResult>('/api/game/growth/reset', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },
  /** 精灵亲密度互动（服务端权威判次数/道具/增量，喂食用零食） */
  async interactBond(dto: BondInteractDto): Promise<{ ok: boolean; result: BondInteractResult | null; message: string }> {
    const r = await request<BondInteractResult>('/api/game/bond/interact', { method: 'POST', body: JSON.stringify(dto) });
    return { ok: r.code === 0, result: r.data, message: r.message };
  },

  /** 世界状态（时段 + 天气 + 倒计时）：服务端权威，客户端只读不传参 */
  async worldState(): Promise<WorldStateResult | null> {
    try {
      const r = await request<WorldStateResult>('/api/game/world');
      return r.code === 0 ? r.data : null;
    } catch { return null; }
  }
};
