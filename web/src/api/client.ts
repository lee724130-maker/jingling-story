/* API 客户端：登录 + 存档（对接 NestJS 后端） */
import type { ApiResponse, LoginResult, SaveData, SaveResult, BattleSettleDto, CaptureSettleDto, SettleResult, QuestClaimDto, QuestClaimResult, ChooseStarterDto, ChooseStarterResult, ShopBuyDto, ShopBuyResult, ExploreDto, ExploreResult, StoryAdvanceDto, StoryAdvanceResult, AchievementClaimDto, AchievementClaimResult, TeamReorderDto, TeamStoreDto, TeamReleaseDto, ItemUseDto, TeamOpResult, ItemUseResult, SkillLearnDto, SkillLearnResult } from '@shared/types';

const TOKEN_KEY = 'jingling_token';
const API_BASE = ''; // 同源，Vite 代理到后端

async function request<T>(path: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers as any) };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API_BASE + path, { ...options, headers });
  if (res.status === 401) throw new Error('登录已过期，请重新登录');
  return res.json();
}

export const api = {
  isLoggedIn() { return !!localStorage.getItem(TOKEN_KEY); },
  async login(username: string): Promise<LoginResult> {
    const r = await request<LoginResult>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username }) });
    if (r.code !== 0) throw new Error(r.message);
    localStorage.setItem(TOKEN_KEY, r.data.token);
    return r.data;
  },
  logout() { localStorage.removeItem(TOKEN_KEY); },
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
  }
};
