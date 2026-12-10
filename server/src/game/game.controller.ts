import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { GameService } from './game.service';
import { ApiResponse, BattleSettleDto, CaptureSettleDto, QuestClaimDto, ChooseStarterDto, ShopBuyDto, ExploreDto, StoryAdvanceDto, AchievementClaimDto, TeamReorderDto, TeamStoreDto, TeamReleaseDto, ItemUseDto, SkillLearnDto, GrowthRerollDto, GrowthAbilityDto, GrowthResetDto, DailyClaimDto, ArenaChallengeDto, ArenaExchangeDto, SeasonClaimDto, EggHatchDto, EggWarmDto, BondInteractDto, WeeklyClaimDto } from '../../../shared/types';

/* 服务端权威结算：战斗/捕获奖励由服务端按共享规则重算，客户端只上报上下文 */
@Controller('api/game')
@UseGuards(AuthGuard)
export class GameController {
  constructor(private readonly game: GameService) {}

  /** 世界状态（时段 + 天气 + 轮换倒计时）：无入参，服务端权威计算，客户端不可伪造。 */
  @Get('world')
  async world(): Promise<ApiResponse<any>> {
    return { code: 0, message: 'ok', data: this.game.worldState() };
  }

  @Post('battle/settle')
  async settle(@Req() req: any, @Body() dto: BattleSettleDto): Promise<ApiResponse<any>> {
    const r = await this.game.settleBattle(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('capture')
  async capture(@Req() req: any, @Body() dto: CaptureSettleDto): Promise<ApiResponse<any>> {
    const r = await this.game.settleCapture(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('quest/claim')
  async claimQuest(@Req() req: any, @Body() dto: QuestClaimDto): Promise<ApiResponse<any>> {
    const r = await this.game.claimQuest(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('weekly/claim')
  async claimWeekly(@Req() req: any, @Body() dto: WeeklyClaimDto): Promise<ApiResponse<any>> {
    const r = await this.game.claimWeekly(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('daily/claim')
  async claimDaily(@Req() req: any, @Body() dto: DailyClaimDto): Promise<ApiResponse<any>> {
    const r = await this.game.claimDaily(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('arena/challenge')
  async challengeArena(@Req() req: any, @Body() dto: ArenaChallengeDto): Promise<ApiResponse<any>> {
    const r = await this.game.challengeArena(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('arena/exchange')
  async exchangeArena(@Req() req: any, @Body() dto: ArenaExchangeDto): Promise<ApiResponse<any>> {
    const r = await this.game.exchangeArena(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('arena/season/claim')
  async claimSeason(@Req() req: any, @Body() dto: SeasonClaimDto): Promise<ApiResponse<any>> {
    const r = await this.game.claimSeasonReward(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('egg/hatch')
  async hatchEgg(@Req() req: any, @Body() dto: EggHatchDto): Promise<ApiResponse<any>> {
    const r = await this.game.hatchEgg(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('egg/warm')
  async warmEgg(@Req() req: any, @Body() dto: EggWarmDto): Promise<ApiResponse<any>> {
    const r = await this.game.warmEgg(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('starter/choose')
  async chooseStarter(@Req() req: any, @Body() dto: ChooseStarterDto): Promise<ApiResponse<any>> {
    const r = await this.game.chooseStarter(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('shop/buy')
  async shopBuy(@Req() req: any, @Body() dto: ShopBuyDto): Promise<ApiResponse<any>> {
    const r = await this.game.shopBuy(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('explore')
  async explore(@Req() req: any, @Body() dto: ExploreDto): Promise<ApiResponse<any>> {
    const r = await this.game.explore(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('story/advance')
  async advanceStory(@Req() req: any, @Body() dto: StoryAdvanceDto): Promise<ApiResponse<any>> {
    const r = await this.game.advanceStory(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('achievement/claim')
  async claimAchievement(@Req() req: any, @Body() dto: AchievementClaimDto): Promise<ApiResponse<any>> {
    const r = await this.game.claimAchievement(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('team/reorder')
  async reorderTeam(@Req() req: any, @Body() dto: TeamReorderDto): Promise<ApiResponse<any>> {
    const r = await this.game.reorderTeam(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('team/store')
  async storeTeam(@Req() req: any, @Body() dto: TeamStoreDto): Promise<ApiResponse<any>> {
    const r = await this.game.storeTeam(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('team/release')
  async releaseMonster(@Req() req: any, @Body() dto: TeamReleaseDto): Promise<ApiResponse<any>> {
    const r = await this.game.releaseMonster(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('item/use')
  async useItem(@Req() req: any, @Body() dto: ItemUseDto): Promise<ApiResponse<any>> {
    const r = await this.game.useItem(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('skill/learn')
  async learnSkill(@Req() req: any, @Body() dto: SkillLearnDto): Promise<ApiResponse<any>> {
    const r = await this.game.learnSkill(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('growth/reroll')
  async rerollGrowth(@Req() req: any, @Body() dto: GrowthRerollDto): Promise<ApiResponse<any>> {
    const r = await this.game.rerollGrowth(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('growth/ability')
  async setGrowthAbility(@Req() req: any, @Body() dto: GrowthAbilityDto): Promise<ApiResponse<any>> {
    const r = await this.game.setGrowthAbility(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('growth/reset')
  async resetGrowthSkills(@Req() req: any, @Body() dto: GrowthResetDto): Promise<ApiResponse<any>> {
    const r = await this.game.resetGrowthSkills(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }

  @Post('bond/interact')
  async interactBond(@Req() req: any, @Body() dto: BondInteractDto): Promise<ApiResponse<any>> {
    const r = await this.game.interactBond(req.user.uid, dto);
    return { code: r.code, message: r.message, data: r.data };
  }
}
