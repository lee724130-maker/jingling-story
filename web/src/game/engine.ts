/* 精灵物语 · 游戏引擎：地图探索（可见野怪）+ 投球出战动画 + 回合战斗，纯逻辑，通过 onUpdate 通知 React */
import type { Monster, SaveData, BattleSettleDto, CaptureSettleDto, SettleResult, BallId, Race, StatusId } from '@shared/types';
import { TILE, SKILLS, TYPES, MONSTERS, ENCOUNTERS, BALLS, STATUS_DEFS, STATUS_IDS, isStatusId, isBallId, speciesRace } from './config';
import { isWalkable } from './sprites';
import { rnd, newMonster, maxHpFor } from './model';
import { checksum, seededRandom, captureRate, grantExp, isFaster, turnOrder, skillPriority, ppMax, refillPp, monsterTypeMultiplier, applyStatus, clearStatus, tickStatus as tickStatusInternal, statusBlocksAction, calcDamage, worldWeatherAt, isStatusImmune, rollHit } from '@shared/rules';
import type { WeatherId, TerrainId } from '@shared/gamedata';
import { terrainForDungeon } from '@shared/gamedata';
import type { DungeonId } from '@shared/dungeons';
import { MAPS, MAPS as MAP_DEF, type MapId, type NpcDef } from '@shared/maps';
import { BOSSES, isBossId } from '@shared/bosses';
import { api } from '../api/client';
import type { SkillFx } from './battleFx';
import type { SfxName } from './audio';

export type Scene = 'world' | 'summon' | 'battle';
export type SummonPhase = 'appear' | 'throw' | 'burst' | 'ready';

/** 地图上的野生精灵：可见、会游荡、走近才触发遭遇 */
export interface WildSpirit {
  id: string;
  species: number;
  level: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  dir: number;
  bob: number;
  wait: number;
  alert: number;
}

/** 投球出战过场动画 */
export interface SummonView {
  phase: SummonPhase;
  t: number;
  enemy: { species: number; level: number; x: number; y: number };
  allySpecies: number;
  allyName: string;
}

export interface BattleView {
  enemy: Monster;
  ally: Monster;
  message: string;
  options: string[];
  mode: 'main' | 'skills' | 'balls' | 'switch' | 'item';
  allyFx: 'idle' | 'attack' | 'hurt' | 'heal';
  enemyFx: 'idle' | 'attack' | 'hurt' | 'heal';
  ballFx: { t: number; caught: boolean } | null;
  skillFx: SkillFx | null;
  skillName: string;   // 当前施放的技能名，用于战斗 UI 横幅提示
  /** 命中/治疗飘字演出：序号变化时 UI 重播动画，eff 决定配色与克制徽章 */
  damageFx: { seq: number; amount: number; side: 'enemy' | 'ally'; kind: 'damage' | 'heal';
    eff: 'super' | 'weak' | 'normal'; startAt: number } | null;
  /** 镜头震动：序号变化触发一次，power=1 为拔群强震；startAt 供画布按时间衰减 */
  shakeFx: { seq: number; power: number; startAt: number } | null;
  /** 未命中飘字：序号变化时重播 MISS 动画，side 为被攻击方 */
  missFx: { seq: number; side: 'enemy' | 'ally'; startAt: number } | null;
  /** 连续未命中次数（0/1/2）：2 时下一次必中，UI 用它提示保底 */
  allyMissStreak: number;
  enemyMissStreak: number;
  /** 当前演出速度（1 或 2），由 UI 切换 */
  fxSpeed: number;
  locked?: boolean;    // 回合结算/演出期间锁定玩家操作
  /** 回合阶段：select 玩家选择 → resolve 按序结算 → fx 技能演出 → nextRound 切下一回合 → end 战斗结束 */
  phase?: 'select' | 'resolve' | 'fx' | 'nextRound' | 'end';
  /** 当前回合序号（1 起） */
  round?: number;
  /** 本回合双方行动顺序（按实际出手先后） */
  order?: ('ally' | 'enemy')[];
  /** 敌方本回合已选定的技能名（玩家出招后公布） */
  enemySkill?: string;
  /** 道馆 BOSS 战状态（普通战斗为 undefined） */
  boss?: { id: string; name: string; phase: 1 | 2; phase2At: number };
  /** 本场天气（按战斗种子确定性选取，双方技能倍率与 UI 提示共用） */
  weather: WeatherId;
  /** 本场场地（按副本固定，影响先手与主题属性增伤） */
  terrain: TerrainId;
}

/** 战斗场景里两只精灵的站位（与 App.tsx Canvas 绘制一致），用于技能特效起止点 */
const BATTLE_POS = { ally: { x: 165, y: 300 }, enemy: { x: 470, y: 130 } };
const SKILL_FX_DUR = 620;

export interface EngineState {
  scene: Scene;
  player: { x: number; y: number; dir: number; walking: boolean; running: boolean; moveAngle: number };
  message: string;
  battle: BattleView | null;
  summon: SummonView | null;
  wilds: WildSpirit[];
}

const WILD_COUNT = 6;
const WILD_SPEED = 0.55;
const SUMMON_DUR: Record<SummonPhase, number> = { appear: 700, throw: 620, burst: 700, ready: 620 };

/** 当前地图定义（按存档 progress.map 动态取） */
function mapOf(id: string) { return MAP_DEF[id as MapId] || MAP_DEF.qingya; }

export class GameEngine {
  save: SaveData;
  state: EngineState;
  version = 0;
  private keys: Record<string, boolean> = {};
  /** 点击地面移动的目标点（像素坐标），null 表示无目标 */
  private moveTarget: { x: number; y: number } | null = null;
  /** 是否小跑（Shift+点击 或 Shift+WASD） */
  private running = false;
  /** 点击寻路撞墙累计帧，用于不可达保护 */
  private stuckFrames = 0;
  private healUsed = false;
  private frame = 0;
  private raf = 0;
  private lastT = 0;
  private wildSeq = 0;
  private activeWild: WildSpirit | null = null;
  private cooldown = 0;
  private allyIndex = 0;
  // 权威结算上下文
  private battleId = '';
  private battleSeed = 0;
  private activeBossId = '';   // 本场 BOSS id（普通战斗为空）
  private captureSeq = 0;   // 每次投球独立计数，生成唯一 captureId 与 seed，避免服务端幂等键冲突
  private rounds = 0;
  private dmgFxSeq = 0;   // 伤害/治疗飘字序号，UI 据此重播动画
  private shakeSeq = 0;   // 镜头震动序号
  private missSeq = 0;    // 未命中飘字序号
  /** 连续未命中计数：用于命中保底（连续 2 次未命中后第 3 次必中） */
  private allyMissStreak = 0;
  private enemyMissStreak = 0;
  /** 测试专用：强制命中结果，null 为正常掷骰（E2E 用它稳定复现 MISS 链路） */
  testHitOverride: 'hit' | 'miss' | null = null;
  /** 演出速度档位：1 正常 / 2 加速；与「跳过本回合」叠加 */
  private fxSpeedSetting = 1;
  private skipTurnFx = false;
  private skipArmedAt = 0;

  /** UI：切换演出速度 1x / 2x */
  toggleFxSpeed() {
    this.fxSpeedSetting = this.fxSpeedSetting === 1 ? 2 : 1;
    if (this.state.battle) this.state.battle.fxSpeed = this.skipTurnFx ? 8 : this.fxSpeedSetting;
    return this.fxSpeedSetting;
  }

  /** UI：跳过当前回合剩余演出。下一回合玩家可操作时自动恢复原速度 */
  skipFx() {
    if (!this.state.battle) return;
    this.skipTurnFx = true;
    this.skipArmedAt = performance.now();
    this.state.battle.fxSpeed = 8;
  }

  /** 所有战斗演出定时器统一走这里：受 1x/2x 与跳过影响 */
  private later(fn: () => void, ms: number) {
    const scale = this.skipTurnFx ? 0.02 : 1 / Math.max(1, this.fxSpeedSetting);
    return globalThis.setTimeout(fn, Math.max(0, Math.round(ms * scale)));
  }
  private herbsUsed = 0;
  private ppUsed: number[] = [];   // 本场各技能槽释放次数，结算时服务端权威扣减 PP
  /** 最近一次服务端权威 PP 快照：战斗中的本地扣减只用于展示，不能随自动存档回写，否则结算会二次扣除 */
  private authoritativePp: Record<string, number[]> = {};
  private settled = false;
  private fxSeq = 0;
  onUpdate: (s: EngineState) => void = () => {};
  onSaveDirty: () => void = () => {};
  onDialog: (lines: string[]) => void = () => {};
  /** 结算后服务端返回了权威存档与版本，通知 App 同步（避免旧版本回写覆盖） */
  onAuthoritativeSave: (save: SaveData, version: number) => void = () => {};
  /** 竞技场战斗结束回调：App 收到后上报 arena/challenge 并同步权威存档。
   *  竞技场不走常规 battle/settle，避免打竞技场刷金币/经验。 */
  onArenaResult: (opponentId: string, result: 'win' | 'faint', challengeId: string, seed: number) => Promise<void> | void = () => {};
  /** 当前竞技场对手 id（空则普通战斗） */
  private arenaOpponentId = '';
  /** 是否启用服务端权威结算（默认开，网络失败时内部降级） */
  useServerSettle = true;

  // 场景切换/NPC 交互回调，交给 React 层处理 UI
  onSceneChange: (mapId: MapId, name: string) => void = () => {};
  onNpcInteract: (npc: NpcDef) => void = () => {};
  /** 音效事件：引擎只发名字，实际播放交给 React 层（便于无音频环境下静默降级） */
  onSfx: (name: SfxName) => void = () => {};

  /* ---------- 当前地图派生数据（全部基于 save.progress.map） ---------- */
  private get map() { return mapOf(this.save.progress.map); }
  private get COLS() { return this.map.grid[0].length; }
  private get ROWS() { return this.map.grid.length; }
  private cellAt(c: number, r: number) {
    return (r < 0 || r >= this.ROWS || c < 0 || c >= this.COLS) ? '#' : this.map.grid[r][c];
  }
  private isGrass(c: number, r: number) {
    const ch = this.cellAt(c, r);
    return (ch === '.' || ch === 'E' || ch === 'N' || ch === 'B' || ch === 'P' || ch === 'H' || ch === 'S');
  }
  private findStart(): { x: number; y: number } {
    for (let r = 0; r < this.ROWS; r++) for (let c = 0; c < this.COLS; c++)
      if (this.cellAt(c, r) === 'S') return { x: c, y: r };
    return { x: 2, y: 2 };
  }
  private grassTiles(): { c: number; r: number }[] {
    const out: { c: number; r: number }[] = [];
    for (let r = 0; r < this.ROWS; r++) for (let c = 0; c < this.COLS; c++)
      if (this.isGrass(c, r)) out.push({ c, r });
    return out;
  }

  constructor(save: SaveData, version: number) {
    this.save = save; this.version = version;
    this.snapshotPp();
    if (!this.save.progress.map) this.save.progress.map = 'qingya';
    const st = this.findStart();
    this.state = {
      scene: 'world',
      player: { x: st.x * TILE + TILE / 2, y: st.y * TILE + TILE / 2 - 4, dir: 1, walking: false, running: false, moveAngle: 0 },
      message: '', battle: null, summon: null, wilds: []
    };
    this.initWilds();
  }

  start() { this.lastT = performance.now(); this.loop(this.lastT); }
  stop() { cancelAnimationFrame(this.raf); }
  setKey(k: string, v: boolean) { this.keys[k] = v; }
  getFrame() { return this.frame; }

  /** 左键点击地面：设置移动目标（像素坐标）。会立即清除键盘方向键的持续输入 */
  setMoveTarget(px: number, py: number, running = false) {
    this.moveTarget = { x: px, y: py };
    this.running = running;
    this.keys.up = this.keys.down = this.keys.left = this.keys.right = false;
  }
  /** 停止自动寻路（手动 WASD / 交互 / 切场景时调用） */
  clearMoveTarget() { this.moveTarget = null; this.running = false; this.state.player.running = false; }
  /** 设置小跑状态（Shift 键，作用于 WASD 与点击移动） */
  setRun(v: boolean) { this.running = v; if (!this.moveTarget) this.state.player.running = v; }

  private loop = (t: number) => {
    const dt = Math.min(40, t - this.lastT || 16); this.lastT = t;
    this.frame += 0.15;
    this.update(dt);
    this.onUpdate(this.state);
    this.raf = requestAnimationFrame(this.loop);
  };

  private update(dt: number) {
    if (this.state.scene === 'world') this.updateWorld(dt);
    else if (this.state.scene === 'summon') this.updateSummon(dt);
    else if (this.state.scene === 'battle') {
      const b = this.state.battle;
      // 跳过演出只在当前回合生效，玩家重新可操作时恢复设定速度
      if (this.skipTurnFx && performance.now() - this.skipArmedAt > 250
          && b?.mode === 'main' && !b.locked) {
        this.skipTurnFx = false;
        b.fxSpeed = this.fxSpeedSetting;
      }
      if (b?.ballFx) b.ballFx.t += dt;
      if (b?.skillFx) {
        b.skillFx.t = performance.now() - b.skillFx.startAt;
        if (b.skillFx.t >= b.skillFx.duration) b.skillFx = null;
      }
    }
  }

  // ---------- 地图野生精灵 ----------
  private pickEncounter() {
    let total = 0; ENCOUNTERS.forEach(e => total += e.w);
    let r = Math.random() * total, pick = ENCOUNTERS[0];
    for (const e of ENCOUNTERS) { r -= e.w; if (r <= 0) { pick = e; break; } }
    return pick;
  }

  private spawnWild(tiles: { c: number; r: number }[], avoid: { x: number; y: number }): WildSpirit {
    const pick = this.pickEncounter();
    let tile = tiles[rnd(0, tiles.length - 1)];
    for (let k = 0; k < 24 && Math.abs(tile.c - avoid.x) < 3 && Math.abs(tile.r - avoid.y) < 3; k++) {
      tile = tiles[rnd(0, tiles.length - 1)];
    }
    const x = tile.c * TILE + TILE / 2, y = tile.r * TILE + TILE / 2;
    return {
      id: 'w' + (++this.wildSeq), species: pick.id, level: rnd(pick.min, pick.max),
      x, y, tx: x, ty: y, dir: Math.random() < 0.5 ? 1 : -1,
      bob: Math.random() * 6, wait: rnd(50, 180), alert: 0
    };
  }

  private initWilds() {
    this.state.wilds = [];
    if (!this.map.wilds) return; // 新手村不刷野怪
    const tiles = this.grassTiles(), start = this.findStart();
    for (let i = 0; i < WILD_COUNT; i++) this.state.wilds.push(this.spawnWild(tiles, start));
  }

  private respawnWild() {
    if (!this.activeWild) return;
    const tiles = this.grassTiles(), start = this.findStart();
    const nw = this.spawnWild(tiles, start);
    const i = this.state.wilds.indexOf(this.activeWild);
    if (i >= 0) this.state.wilds[i] = nw;
    this.activeWild = null;
  }

  private updateWilds(dt: number) {
    const stepK = dt / 16;
    for (const w of this.state.wilds) {
      w.bob += 0.13 * stepK;
      if (w.alert > 0) w.alert -= dt;
      const dx = w.tx - w.x, dy = w.ty - w.y, dist = Math.hypot(dx, dy);
      if (dist < 1) {
        w.x = w.tx; w.y = w.ty;
        w.wait -= stepK;
        if (w.wait <= 0) {
          const c = Math.floor(w.x / TILE), r = Math.floor(w.y / TILE);
          const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]]
            .map(([dc, dr]) => ({ c: c + dc, r: r + dr }))
            .filter(t => this.isGrass(t.c, t.r));
          if (opts.length) {
            const t = opts[rnd(0, opts.length - 1)];
            w.tx = t.c * TILE + TILE / 2; w.ty = t.r * TILE + TILE / 2;
            if (t.c !== c) w.dir = t.c > c ? 1 : -1;
          }
          w.wait = rnd(70, 200);
        }
      } else {
        const step = Math.min(dist, WILD_SPEED * stepK);
        w.x += dx / dist * step; w.y += dy / dist * step;
      }
      const p = this.state.player;
      const near = Math.hypot(w.x - p.x, w.y - p.y);
      if (near < 46 && w.alert <= 0) w.alert = 500;
      if (near < 20 && this.cooldown <= 0) { this.beginEncounter(w); break; }
    }
  }

  /** 玩家所在格子是否有 NPC（用于交互提示） */
  npcNearby(): NpcDef | null {
    const p = this.state.player;
    const pc = Math.floor(p.x / TILE), pr = Math.floor(p.y / TILE);
    return this.map.npcs.find(n => Math.abs(n.x - pc) <= 1 && Math.abs(n.y - pr) <= 1) || null;
  }

  /** 与附近 NPC / 任务板 / 商店交互 */
  interact() {
    const npc = this.npcNearby();
    if (npc) { this.onNpcInteract(npc); return; }
    // 出口：走到出口格子上按空格也可触发
    const p = this.state.player;
    const pc = Math.floor(p.x / TILE), pr = Math.floor(p.y / TILE);
    const exit = this.map.exits.find(e => Math.abs(e.x - pc) <= 1 && Math.abs(e.y - pr) <= 1);
    if (exit) this.switchMap(exit.to, exit.spawn);
  }

  /** 切换区域：更新存档 map、重置玩家落点、重建野怪、通知 UI */
  switchMap(to: MapId, spawn?: { x: number; y: number }) {
    const dest = mapOf(to);
    this.save.progress.map = to;
    const sp = spawn || this.findStartAfterSwitch(to);
    const p = this.state.player;
    p.x = sp.x * TILE + TILE / 2; p.y = sp.y * TILE + TILE / 2 - 4;
    p.walking = false; p.running = false;
    this.clearMoveTarget();
    this.activeWild = null;
    this.cooldown = 1500; // 切图后短暂冷却，避免立刻触发遭遇
    this.initWilds();
    this.onSfx('portal');
    this.onSceneChange(to, dest.name);
    this.onSaveDirty();
  }

  private findStartAfterSwitch(to: MapId) {
    const g = mapOf(to).grid;
    for (let r = 0; r < g.length; r++) for (let c = 0; c < g[0].length; c++)
      if (g[r][c] === 'S') return { x: c, y: r };
    return { x: 2, y: 2 };
  }

  /** 尝试把玩家移动 (dx,dy)*speed，带元胞碰撞与轴向滑动；返回实际是否移动 */
  private tryMovePlayer(dx: number, dy: number, speed: number): boolean {
    const p = this.state.player;
    const r = 9; // 碰撞半径（像素）
    const canStand = (px: number, py: number) => {
      const col = Math.floor(px / TILE), row = Math.floor(py / TILE);
      // 四角探测，确保角色体积不穿墙
      return isWalkable(this.cellAt(col, row))
        && isWalkable(this.cellAt(Math.floor((px - r) / TILE), Math.floor((py - r) / TILE)))
        && isWalkable(this.cellAt(Math.floor((px + r) / TILE), Math.floor((py - r) / TILE)))
        && isWalkable(this.cellAt(Math.floor((px - r) / TILE), Math.floor((py + r) / TILE)))
        && isWalkable(this.cellAt(Math.floor((px + r) / TILE), Math.floor((py + r) / TILE)));
    };
    const beforeX = p.x, beforeY = p.y;
    let moved = false;
    const nx = p.x + dx * speed, ny = p.y + dy * speed;
    if (canStand(nx, ny)) { p.x = nx; p.y = ny; moved = true; }
    else {
      // 轴向滑动：贴墙时仍可沿另一轴移动
      if (dx && canStand(p.x + dx * speed, p.y)) { p.x += dx * speed; moved = true; }
      if (dy && canStand(p.x, p.y + dy * speed)) { p.y += dy * speed; moved = true; }
    }
    if (moved) {
      // 按实际位移方向记录朝向角（像素坐标系 x 右为正、y 下为正；atan2(dx,dy) 与 3D rotation.y 对应）
      const ax = p.x - beforeX, ay = p.y - beforeY;
      if (Math.abs(ax) > 1e-4 || Math.abs(ay) > 1e-4) p.moveAngle = Math.atan2(ax, ay);
      if (dx) p.dir = dx > 0 ? 1 : -1;
    }
    return moved;
  }

  /** 玩家踏入格子后的结算：疗伤、出口切换、步数 */
  private afterPlayerStep() {
    const p = this.state.player;
    this.save.profile.steps++;
    this.onSfx(p.running ? 'run' : 'step');
    const col = Math.floor(p.x / TILE), row = Math.floor(p.y / TILE), ch = this.cellAt(col, row);
    if (ch === 'H' && !this.healUsed) {
      this.healUsed = true;
      this.save.lastHeal = { x: col, y: row };
      this.save.team.forEach(m => m.hp = m.maxHp);
      this.onDialog(['疗伤石碑亮起柔和的光芒……', '全队精灵的生命已完全恢复！']);
      this.later(() => this.healUsed = false, 100);
      this.onSaveDirty();
    }
    if (ch === 'E' && this.cooldown <= 0) {
      const exit = this.map.exits.find(e => e.x === col && e.y === row);
      if (exit) { this.clearMoveTarget(); this.switchMap(exit.to, exit.spawn); }
    }
  }

  private updateWorld(dt: number) {
    if (this.cooldown > 0) this.cooldown -= dt;
    const p = this.state.player;
    let dx = 0, dy = 0;
    const kbUp = this.keys.up, kbDown = this.keys.down, kbLeft = this.keys.left, kbRight = this.keys.right;
    if (kbUp) dy = -1; else if (kbDown) dy = 1; else if (kbLeft) dx = -1; else if (kbRight) dx = 1;

    // 键盘输入优先，接管后清除点击目标
    if (dx || dy) {
      if (this.moveTarget) this.clearMoveTarget();
      const speed = (this.running ? 3.7 : 2.3) * (dt / 16);
      p.walking = this.tryMovePlayer(dx, dy, speed);
      p.running = this.running && p.walking;
      if (p.walking) this.afterPlayerStep();
    } else if (this.moveTarget) {
      // 点击地面自动寻路（直线 + 轴向滑动绕障）
      const tx = this.moveTarget.x, ty = this.moveTarget.y;
      const dist = Math.hypot(tx - p.x, ty - p.y);
      if (dist < 6) {
        this.clearMoveTarget();
        p.walking = false; p.running = false;
      } else {
        const speed = (this.running ? 3.7 : 2.3) * (dt / 16);
        const ux = (tx - p.x) / dist, uy = (ty - p.y) / dist;
        p.walking = this.tryMovePlayer(ux, uy, speed);
        p.running = this.running && p.walking;
        if (p.walking) this.afterPlayerStep();
        // 卡墙超时保护：目标不可达时避免永久移动
        this.stuckFrames = p.walking ? 0 : this.stuckFrames + 1;
        if (this.stuckFrames > 24) { this.clearMoveTarget(); p.walking = false; p.running = false; this.stuckFrames = 0; }
      }
    } else {
      p.walking = false; p.running = false;
    }
    this.updateWilds(dt);
  }

  // ---------- 投球出战过场 ----------
  private beginEncounter(w: WildSpirit) {
    this.clearMoveTarget();
    this.state.player.walking = false;
    this.onSfx('encounter');
    this.activeWild = w;
    w.alert = 2000;
    this.allyIndex = Math.max(0, this.save.team.findIndex(m => m.hp > 0));
    const ally = this.save.team[this.allyIndex];
    this.state.scene = 'summon';
    this.state.summon = {
      phase: 'appear', t: 0,
      enemy: { species: w.species, level: w.level, x: w.x, y: w.y },
      allySpecies: ally?.species ?? 1,
      allyName: ally ? MONSTERS[ally.species].name : '精灵'
    };
    if (!this.save.pokedex.seen.includes(w.species)) this.save.pokedex.seen.push(w.species);
    this.onSaveDirty();
  }

  private updateSummon(dt: number) {
    const s = this.state.summon; if (!s) return;
    s.t += dt;
    if (s.t >= SUMMON_DUR[s.phase]) {
      s.t = 0;
      if (s.phase === 'appear') { s.phase = 'throw'; this.onSfx('throw'); }
      else if (s.phase === 'throw') { s.phase = 'burst'; this.onSfx('select'); }
      else if (s.phase === 'burst') { s.phase = 'ready'; this.onSfx('select'); }
      else this.enterBattle();
    }
  }

  /** 字幕：给 SummonUI 显示 */
  summonCaption(): string {
    const s = this.state.summon; if (!s) return '';
    const en = MONSTERS[s.enemy.species].name;
    if (s.phase === 'appear') return `野生的 ${en} 挡住了去路！`;
    if (s.phase === 'throw') return '去吧，精灵球！';
    if (s.phase === 'burst') return '';
    return `就是你了，${s.allyName}！`;
  }

  private resetBattleContext() {
    this.battleId = 'b_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
    this.battleSeed = Math.floor(Math.random() * 1e9);
    this.captureSeq = 0;
    this.activeBossId = '';
    this.rounds = 0; this.herbsUsed = 0; this.ppUsed = []; this.settled = false;
    this.allyMissStreak = 0; this.enemyMissStreak = 0; this.skipTurnFx = false;
  }

  private enterBattle() {
    const s = this.state.summon; if (!s) return;
    this.resetBattleContext();
    this.arenaOpponentId = '';
    const base = MONSTERS[s.enemy.species], maxHp = maxHpFor(s.enemy.species, s.enemy.level);
    const enemy: Monster = {
      id: 'wild_' + Date.now(), species: s.enemy.species, race: speciesRace(s.enemy.species), level: s.enemy.level, exp: 0, iv: [8, 8, 8, 8],
      skills: [...base.skills], pp: base.skills.map(s => ppMax(s)), hp: maxHp, maxHp, gender: Math.random() < 0.5 ? 'male' : 'female', nature: '野生'
    };
    this.state.summon = null;
    this.state.scene = 'battle';
    this.state.battle = {
      enemy, ally: this.save.team[this.allyIndex], message: `野生的 ${base.name} 出现了！`,
      options: ['技能', '换精灵', '精灵球', '道具', '逃跑'], mode: 'main',
      allyFx: 'idle', enemyFx: 'idle', ballFx: null, skillFx: null, skillName: '',
      phase: 'select', round: 1, order: [], enemySkill: '',
      damageFx: null, shakeFx: null, missFx: null, allyMissStreak: 0, enemyMissStreak: 0, fxSpeed: this.fxSpeedSetting,
      weather: worldWeatherAt(Date.now()), terrain: terrainForDungeon(undefined)
    };
  }

  /** 保留：直接进战斗（调试/特殊事件用），正常地图遭遇走上面的过场。
   *  bossId 存在时为道馆 BOSS 战：血量按倍率放大、技能池用一阶段配置、半血切换到狂暴形态。
   *  dungeonId 决定场地（固定地形，影响先手与属性增伤）。 */
  startBattle(speciesId: number, level: number, bossId?: string, dungeonId?: DungeonId) {
    this.snapshotPp();
    this.resetBattleContext();
    this.arenaOpponentId = '';   // 普通战斗清空竞技场标志
    const boss = bossId && isBossId(bossId) ? BOSSES[bossId] : null;
    if (boss) this.activeBossId = boss.id;
    const base = MONSTERS[speciesId];
    const normalHp = maxHpFor(speciesId, level);
    const maxHp = boss ? Math.round(normalHp * boss.hpMult) : normalHp;
    const skills = boss && boss.phase1Skills ? [...boss.phase1Skills] : [...base.skills];
    const enemy: Monster = {
      id: boss ? 'boss_' + Date.now() : 'wild_' + Date.now(), species: speciesId, race: speciesRace(speciesId), level, exp: 0, iv: [8, 8, 8, 8],
      skills, pp: skills.map(s => ppMax(s)), hp: maxHp, maxHp, gender: Math.random() < 0.5 ? 'male' : 'female', nature: boss ? '首领' : '野生'
    };
    this.allyIndex = Math.max(0, this.save.team.findIndex(m => m.hp > 0));
    this.state.scene = 'battle';
    this.state.battle = {
      enemy, ally: this.save.team[this.allyIndex], message: boss ? boss.intro : `野生的 ${base.name} 出现了！`,
      options: ['技能', '换精灵', '精灵球', '道具', '逃跑'], mode: 'main',
      allyFx: 'idle', enemyFx: 'idle', ballFx: null, skillFx: null, skillName: '',
      phase: 'select', round: 1, order: [], enemySkill: '',
      damageFx: null, shakeFx: null, missFx: null, allyMissStreak: 0, enemyMissStreak: 0, fxSpeed: this.fxSpeedSetting,
      boss: boss ? { id: boss.id, name: boss.name, phase: 1, phase2At: boss.phase2At } : undefined,
      weather: worldWeatherAt(Date.now()),
      terrain: terrainForDungeon(dungeonId)
    };
    if (!this.save.pokedex.seen.includes(speciesId)) this.save.pokedex.seen.push(speciesId);
    this.onSaveDirty();
  }

  /** 竞技场挑战：用预设 AI 对手直接开战，走竞技场结算（不发常规金币/经验）。 */
  startArenaBattle(speciesId: number, level: number, opponentId: string) {
    this.startBattle(speciesId, level);   // startBattle 会清空竞技场标志，故之后再设置
    this.arenaOpponentId = opponentId;
    this.setBattleMsg(`竞技场挑战：${opponentId}！`);
  }

  /** BOSS 半血阶段切换：血量跌破阈值时换成二阶段技能池并播报台词，仅触发一次 */
  private maybeBossPhase2() {
    const b = this.state.battle;
    if (!b || !b.boss || b.boss.phase !== 1) return;
    const boss = BOSSES[b.boss.id];
    if (!boss || b.enemy.hp > b.enemy.maxHp * boss.phase2At) return;
    b.boss.phase = 2;
    b.enemy.skills = [...boss.phase2Skills];
    b.enemy.pp = b.enemy.skills.map(s => ppMax(s));
    this.onSfx('evolve');
    this.onDialog([boss.phase2Line]);
    this.setBattleMsg(boss.phase2Line);
  }

  // ---------- 战斗 ----------
  /** 伤害演出：统一走 shared/rules 的 calcDamage（属性 + 特性 + 天气 + 减伤），
   *  与技能卡倍率提示同源；客户端演出不影响服务端结算（服务端按结果+种子发奖）。 */
  private damage(attacker: Monster, defender: Monster, skillId: string) {
    const b = this.state.battle;
    return calcDamage(attacker, defender, skillId, Math.random, b?.weather, b?.terrain);
  }

  private setBattleMsg(msg: string) { if (this.state.battle) this.state.battle.message = msg; }

  /** 命中判定：走 shared/rules.rollHit（技能 acc + 速度差 + 连续未命中保底），并维护连续未命中计数。
   *  testHitOverride 仅供 E2E 稳定复现 MISS 链路，正常战斗为 null。 */
  private resolveHit(attacker: Monster, defender: Monster, skillId: string, side: 'ally' | 'enemy') {
    const streak = side === 'ally' ? this.allyMissStreak : this.enemyMissStreak;
    // 测试覆盖也维护保底计数，保证 E2E 能走完整的「落空→必中」链路
    if (this.testHitOverride) {
      const hit = this.testHitOverride === 'hit';
      const next = hit ? 0 : streak + 1;
      if (side === 'ally') this.allyMissStreak = next; else this.enemyMissStreak = next;
      const b = this.state.battle;
      if (b) { b.allyMissStreak = this.allyMissStreak; b.enemyMissStreak = this.enemyMissStreak; }
      return { hit, chance: hit ? 100 : 0 };
    }
    const b = this.state.battle;
    const r = rollHit(attacker, defender, skillId, Math.random, streak, b?.weather);
    if (side === 'ally') this.allyMissStreak = r.hit ? 0 : streak + 1;
    else this.enemyMissStreak = r.hit ? 0 : streak + 1;
    if (b) { b.allyMissStreak = this.allyMissStreak; b.enemyMissStreak = this.enemyMissStreak; }
    return r;
  }

  /** 未命中演出：被攻击方飘 MISS，不结算伤害与异常状态 */
  private showMiss(side: 'enemy' | 'ally') {
    const b = this.state.battle; if (!b) return;
    b.missFx = { seq: ++this.missSeq, side, startAt: performance.now() };
  }

  /** 技能命中后按配置概率给目标附加异常状态；已被免疫/目标倒下不施加 */
  private tryInflictStatus(target: Monster, skillId: string, side: 'enemy' | 'ally'): StatusId | null {
    const sk = SKILLS[skillId];
    if (!sk?.status || !sk.statusRate || target.hp <= 0 || target.status) return null;
    const name = MONSTERS[target.species].name;
    const who = side === 'enemy' ? '野生 ' : '';
    // 特性「澄明之心」：免疫异常状态，播报特性生效并拒绝施加
    if (isStatusImmune(target)) {
      this.setBattleMsg(`${who}${name} 的澄明之心挡下了${STATUS_DEFS[sk.status].name}！`);
      return null;
    }
    if (Math.random() >= sk.statusRate) return null;
    const status = sk.status;
    applyStatus(target, status);
    this.setBattleMsg(`${who}${name} 陷入了${STATUS_DEFS[status].name}状态！`);
    return status;
  }

  /** 回合末状态结算：中毒扣血、回合数递减；返回是否因中毒倒下 */
  private tickStatus(m: Monster, label: string): boolean {
    if (!m.status) return false;
    const before = m.status;
    const res = tickStatusInternal(m);
    if (res.damage > 0) {
      this.setBattleMsg(`${label} 受到 ${res.damage} 点${STATUS_DEFS[before].name}伤害！`);
      this.onSfx('hit');
    }
    if (m.hp <= 0) { m.hp = 0; return true; }
    if (res.expired) this.setBattleMsg(`${label} 的${STATUS_DEFS[before].name}状态解除了。`);
    return false;
  }

  /** 行动前状态阻断：睡眠必停 / 麻痹 25% 停，返回 true 表示跳过行动 */
  private blockedByStatus(m: Monster, label: string): boolean {
    if (!statusBlocksAction(m, Math.random)) return false;
    const cur: StatusId | null | undefined = m.status;
    this.setBattleMsg(`${label} 因${STATUS_DEFS[cur || 'poison'].name}无法行动！`);
    return true;
  }

  /** 生成技能特效并挂到战斗视图上（起止点按施法方/目标站位） */
  private spawnSkillFx(skillId: string, caster: 'ally' | 'enemy') {
    const b = this.state.battle; if (!b) return;
    const sk = SKILLS[skillId];
    this.onSfx(sk.kind === 'heal' ? 'heal' : 'skill');
    const from = caster === 'ally' ? BATTLE_POS.ally : BATTLE_POS.enemy;
    const to = caster === 'ally' ? BATTLE_POS.enemy : BATTLE_POS.ally;
    const attacker = caster === 'ally' ? b.ally : b.enemy;
    const defender = caster === 'ally' ? b.enemy : b.ally;
    const mult = sk.kind === 'dmg' ? monsterTypeMultiplier(sk.type, attacker, defender, b.weather, b.terrain) : 1;
    b.skillFx = {
      skillId, type: sk.type, kind: sk.kind, power: sk.power, caster,
      fromX: from.x, fromY: from.y, toX: to.x, toY: to.y,
      t: 0, duration: SKILL_FX_DUR, seq: ++this.fxSeq, startAt: performance.now(), mult
    };
  }

  /** 命中/治疗飘字 + 镜头震动：仅客户端演出，不参与服务端结算。
   *  eff 由属性倍率决定（拔群/不佳/普通），拔群或高威力命中触发强/弱震动。 */
  private spawnHitFx(side: 'ally' | 'enemy', amount: number, kind: 'damage' | 'heal', mult = 1) {
    const b = this.state.battle; if (!b || amount <= 0) return;
    const eff: 'super' | 'weak' | 'normal' = mult >= 2 ? 'super' : mult <= 0.5 ? 'weak' : 'normal';
    const now = performance.now();
    b.damageFx = { seq: ++this.dmgFxSeq, amount, side, kind, eff, startAt: now };
    if (kind === 'damage' && (mult >= 2 || amount >= 60)) {
      b.shakeFx = { seq: ++this.shakeSeq, power: mult >= 2 ? 1 : 0.5, startAt: now };
    }
  }

  battleAction(action: 'fight' | 'ball' | 'throw_ball' | 'herb' | 'run' | 'back' | 'skill' | 'switch' | 'item', skillIdx?: number, ballId?: BallId) {
    const b = this.state.battle;
    if (!b || b.ballFx || b.locked || (b.phase || 'select') !== 'select') return;
    if (action === 'skill') { if (skillIdx !== undefined) this.useSkill(skillIdx); return; }
    if (action === 'fight') { b.mode = 'skills'; return; }
    if (action === 'ball') { b.mode = 'balls'; return; }       // 进入选球子菜单
    if (action === 'switch') { b.mode = 'switch'; return; }    // 进入换精灵子菜单
    if (action === 'item') { b.mode = 'item'; return; }        // 进入道具子菜单
    if (action === 'throw_ball') { b.mode = 'main'; if (ballId) this.throwBall(ballId); return; }
    if (action === 'back') { b.mode = 'main'; return; }
    if (action === 'herb') return this.useHerb();
    if (action === 'run') return this.runAway();
  }

  /** 玩家选定技能，开启一个完整回合：敌方同时定招 → 按先制度+速度排序 → 双方依次释放 → 回合末结算。
   *  连点防护：进入回合的第一时间 b.locked=true，且 phase 离开 select，任何重复点击都被守卫拦下。 */
  useSkill(idx: number) {
    const b = this.state.battle;
    if (!b || this.settled || b.locked || b.ballFx || (b.phase || 'select') !== 'select') return;
    const sid = b.ally.skills[idx], sk = SKILLS[sid];
    if (!sk) return;
    if (!Array.isArray(b.ally.pp) || b.ally.pp.length !== b.ally.skills.length) refillPp(b.ally);
    if ((b.ally.pp[idx] || 0) <= 0) { this.setBattleMsg(`${sk.name} 的使用次数已用尽！`); return; }
    // 睡眠 / 麻痹阻断：本回合无法行动，不消耗 PP，但仍占用一个回合（敌方照常出手）
    const blocked = this.blockedByStatus(b.ally, MONSTERS[b.ally.species].name);
    if (!blocked) {
      b.ally.pp[idx]--;
      this.ppUsed[idx] = (this.ppUsed[idx] || 0) + 1;
    }
    this.beginTurn(blocked ? null : sid);
  }

  /** 敌方本回合选技能：从 PP 未耗尽的技能里挑，残血时可能用回春；BOSS 二阶段技能池已在阶段切换时替换。 */
  private pickEnemySkill(): string {
    const b = this.state.battle; if (!b) return 'tackle';
    if (!Array.isArray(b.enemy.pp) || b.enemy.pp.length !== b.enemy.skills.length) refillPp(b.enemy);
    const usable = b.enemy.skills.filter((s, i) => SKILLS[s] && (b.enemy.pp?.[i] ?? 0) > 0);
    const pool = usable.length ? usable : (b.enemy.skills.length ? [...b.enemy.skills] : ['tackle']);
    const healer = pool.find(s => SKILLS[s].kind === 'heal');
    if (healer && b.enemy.hp < b.enemy.maxHp * 0.35 && Math.random() < 0.35) return healer;
    const dmg = pool.filter(s => SKILLS[s].kind === 'dmg');
    return dmg.length ? dmg[rnd(0, dmg.length - 1)] : pool[0];
  }

  /** 回合开始：锁定操作，双方技能已定，按先制度→有效速度排出行动顺序。 */
  private beginTurn(allySkillId: string | null) {
    const b = this.state.battle; if (!b || this.settled) return;
    b.locked = true;
    b.phase = 'resolve';
    this.rounds++;
    b.round = this.rounds;
    const enemySkillId = this.pickEnemySkill();
    b.enemySkill = SKILLS[enemySkillId]?.name || '';
    const order = turnOrder(b.ally, allySkillId || 'tackle', b.enemy, enemySkillId, b.terrain);
    if (!allySkillId) {
      const i = order.indexOf('ally');
      if (i >= 0) order.splice(i, 1);
    }
    b.order = [...order];
    if (allySkillId) this.setBattleMsg(`${MONSTERS[b.ally.species].name} 使用了 ${SKILLS[allySkillId].name}！`);
    this.later(() => this.resolveTurnAction(0, allySkillId, enemySkillId), 200);
  }

  /** 逐个释放本回合行动：全部释放完才进入回合末结算与下一回合。 */
  private resolveTurnAction(i: number, allySkillId: string | null, enemySkillId: string) {
    const b = this.state.battle; if (!b || this.settled) return;
    const order = b.order || [];
    if (i >= order.length) { this.finishTurn(); return; }
    b.phase = 'fx';
    const side = order[i];
    const next = () => {
      if (!this.state.battle || this.settled) return;
      b.phase = 'resolve';
      this.resolveTurnAction(i + 1, allySkillId, enemySkillId);
    };
    if (side === 'ally' && allySkillId) this.resolveAllyStrike(allySkillId, next);
    else this.resolveEnemyStrike(enemySkillId, next);
  }

  /** 我方本回合的一次技能释放（含演出延迟），结束后回调 next 进入顺序中的下一行动。 */
  private resolveAllyStrike(sid: string, next: () => void) {
    const b = this.state.battle; if (!b || this.settled) return;
    const sk = SKILLS[sid];
    b.skillName = sk.name;
    b.allyFx = 'attack'; b.enemyFx = 'idle';
    this.spawnSkillFx(sid, 'ally');
    this.later(() => {
      if (!this.state.battle || this.settled) return;
      b.allyFx = 'idle';
      if (sk.kind === 'heal') {
        const heal = Math.floor(b.ally.maxHp * (sk.value || 0.5));
        b.ally.hp = Math.min(b.ally.maxHp, b.ally.hp + heal);
        b.allyFx = 'heal';
        this.spawnHitFx('ally', heal, 'heal');
        this.setBattleMsg(`${MONSTERS[b.ally.species].name} 回复了生命！`);
        this.later(() => { if (!this.state.battle || this.settled) return; b.allyFx = 'idle'; next(); }, 420);
        return;
      }
      const hit = this.resolveHit(b.ally, b.enemy, sid, 'ally');
      if (!hit.hit) {
        this.showMiss('enemy');
        this.setBattleMsg(`${sk.name}没有命中！`);
        this.later(() => { if (!this.state.battle || this.settled) return; next(); }, 420);
        return;
      }
      const res = this.damage(b.ally, b.enemy, sid);
      b.enemy.hp -= res.dmg;
      b.enemyFx = 'hurt';
      this.spawnHitFx('enemy', res.dmg, 'damage', res.mult);
      this.onSfx('hit');
      let msg = `造成 ${res.dmg} 点伤害`;
      if (res.mult >= 2) msg += '，效果拔群！'; else if (res.mult <= 0.5) msg += '，效果不佳…'; else msg += '。';
      this.setBattleMsg(msg);
      if (b.enemy.hp <= 0) { b.enemy.hp = 0; this.later(() => this.win(), 620); return; }
      this.maybeBossPhase2();
      const st = this.tryInflictStatus(b.enemy, sid, 'enemy');
      if (st) this.setBattleMsg(`造成 ${res.dmg} 点伤害，${MONSTERS[b.enemy.species].name} 陷入了${STATUS_DEFS[st].name}状态！`);
      this.later(() => { if (!this.state.battle || this.settled) return; b.enemyFx = 'idle'; next(); }, 400);
    }, 384);
  }

  /** 敌方本回合的一次技能释放：与玩家共用 PP 扣减规则，结束后回调 next。 */
  private resolveEnemyStrike(sid: string, next: () => void) {
    const b = this.state.battle; if (!b || this.settled || b.enemy.hp <= 0) return;
    const label = `${b.boss ? '首领' : '野生'} ${MONSTERS[b.enemy.species].name}`;
    // 敌方 PP 与玩家统一扣减（原版敌方 PP 从不消耗）
    const slot = b.enemy.skills.indexOf(sid);
    if (slot >= 0 && Array.isArray(b.enemy.pp) && b.enemy.pp.length === b.enemy.skills.length) {
      b.enemy.pp[slot] = Math.max(0, (b.enemy.pp[slot] || 0) - 1);
    }
    this.maybeBossPhase2();
    if (this.blockedByStatus(b.enemy, label)) {
      this.later(() => { if (!this.state.battle || this.settled) return; next(); }, 400);
      return;
    }
    const sk = SKILLS[sid];
    b.skillName = sk.name;
    b.enemyFx = 'attack'; b.allyFx = 'idle';
    this.spawnSkillFx(sid, 'enemy');
    this.setBattleMsg(`${label} 使用了 ${sk.name}！`);
    this.later(() => {
      if (!this.state.battle || this.settled) return;
      b.enemyFx = 'idle';
      if (sk.kind === 'heal') {
        const heal = Math.floor(b.enemy.maxHp * (sk.value || 0.5));
        b.enemy.hp = Math.min(b.enemy.maxHp, b.enemy.hp + heal);
        b.enemyFx = 'heal';
        this.spawnHitFx('enemy', heal, 'heal');
        this.setBattleMsg(`${label} 回复了生命！`);
        this.later(() => { if (!this.state.battle || this.settled) return; b.enemyFx = 'idle'; next(); }, 420);
        return;
      }
      const hit = this.resolveHit(b.enemy, b.ally, sid, 'enemy');
      if (!hit.hit) {
        this.showMiss('ally');
        this.setBattleMsg(`${label} 的攻击没有命中！`);
        this.later(() => { if (!this.state.battle || this.settled) return; next(); }, 420);
        return;
      }
      const res = this.damage(b.enemy, b.ally, sid);
      b.ally.hp -= res.dmg;
      b.allyFx = 'hurt';
      this.spawnHitFx('ally', res.dmg, 'damage', res.mult);
      this.onSfx('hit');
      let msg = `受到 ${res.dmg} 点伤害`;
      if (res.mult >= 2) msg += '，效果拔群！'; else if (res.mult <= 0.5) msg += '，效果不佳…'; else msg += '。';
      this.setBattleMsg(msg);
      if (b.ally.hp <= 0) { b.ally.hp = 0; this.later(() => this.allyFainted(), 620); return; }
      const st = this.tryInflictStatus(b.ally, sid, 'ally');
      if (st) this.setBattleMsg(`受到 ${res.dmg} 点伤害，${MONSTERS[b.ally.species].name} 陷入了${STATUS_DEFS[st].name}状态！`);
      this.later(() => { if (!this.state.battle || this.settled) return; b.allyFx = 'idle'; next(); }, 400);
    }, 380);
  }

  /** 回合末：双方状态结算（中毒扣血/倒计时），随后解锁并回到 select，进入下一回合。 */
  private finishTurn() {
    const b = this.state.battle; if (!b || this.settled) return;
    b.phase = 'nextRound';
    const enemyLabel = `${b.boss ? '首领' : '野生'} ${MONSTERS[b.enemy.species].name}`;
    if (this.tickStatus(b.enemy, enemyLabel) && b.enemy.hp <= 0) {
      this.later(() => this.win(), 520); return;
    }
    if (this.tickStatus(b.ally, MONSTERS[b.ally.species].name) && b.ally.hp <= 0) {
      this.later(() => this.allyFainted(), 520); return;
    }
    b.order = []; b.enemySkill = '';
    b.mode = 'main'; b.locked = false; b.phase = 'select';
    b.round = this.rounds + 1;   // 解锁即展示下一回合，等待玩家选择
    this.onSaveDirty();
  }

  /** 非技能行动（投球/换人/道具/逃跑失败）后的敌方反击：同样占用一个回合，走统一的回合演出。 */
  private enemyTurn(_first = false) {
    const b = this.state.battle; if (!b || this.settled || b.enemy.hp <= 0) return;
    b.locked = true;
    b.phase = 'resolve';
    this.rounds++;
    b.round = this.rounds;
    const enemySkillId = this.pickEnemySkill();
    b.enemySkill = SKILLS[enemySkillId]?.name || '';
    b.order = ['enemy'];
    this.later(() => this.resolveTurnAction(0, null, enemySkillId), 220);
  }

  private throwBall(ballId: BallId) {
    const b = this.state.battle;
    // 只有战斗真正结束（settled）或球动画进行中才拦截；捕获失败不再置 settled，允许反复投球
    if (!b || this.settled || b.ballFx) return;
    if (!isBallId(ballId)) { this.setBattleMsg('无效的精灵球！'); return; }
    const ball = BALLS[ballId];
    if (!this.save.bag[ballId]) { this.setBattleMsg(`没有${ball.name}了！`); return; }

    // 每次投球生成独立的 captureId 与 seed：
    //  - captureId 避免服务端按 battleId 的幂等把第 2 次投球判为重复结算（3003）
    //  - 新 seed 让每次投球都是一次全新判定，否则同 seed+同血量结果恒定、再投也无意义
    const seq = ++this.captureSeq;
    const captureId = this.battleId + '_c' + seq;
    const captureSeed = (this.battleSeed + seq * 7919) >>> 0;
    const enemyRace: Race = speciesRace(b.enemy.species);
    this.setBattleMsg(`掷出了${ball.name}……`);
    this.onSfx('throw');
    const rate = captureRate(b.enemy.hp, b.enemy.maxHp, ballId, enemyRace);
    const predicted = seededRandom(captureSeed + 707)() < rate;
    b.ballFx = { t: 0, caught: predicted };
    const dto: CaptureSettleDto = {
      battleId: captureId, ballId, enemySpecies: b.enemy.species, enemyRace,
      enemyLevel: b.enemy.level,
      enemyHp: b.enemy.hp, enemyMaxHp: b.enemy.maxHp, allyIndex: this.allyIndex,
      seed: captureSeed, clientChecksum: ''
    };
    // 字段顺序须与服务端 GameService.capturePayload 完全一致，否则校验和不符
    const payload = [dto.battleId, dto.ballId, dto.enemySpecies, dto.enemyRace, dto.enemyLevel, dto.enemyHp, dto.enemyMaxHp, dto.allyIndex, dto.seed].join('|');
    dto.clientChecksum = checksum(payload);
    const enemySpecies = b.enemy.species, ally = b.ally;

    // 动画播放 1.9s，期间异步请求服务端权威判定
    const settlePromise = this.useServerSettle
      ? api.settleCapture(dto).catch(() => null)
      : Promise.resolve(null);

    this.later(async () => {
      if (!this.state.battle) return;
      b.ballFx = null;
      const res = await settlePromise;
      if (res && res.ok && res.result) {
        const authoritative = res.result;
        this.applyAuthoritative(authoritative);
        if (authoritative.caught) {
          this.settled = true; // 捕获成功 → 战斗结束，此后不再接受任何战斗操作
          this.onSfx('catch');
          this.setBattleMsg(`啪！捕获成功！${MONSTERS[enemySpecies].name} 加入了队伍。`);
          authoritative.events.filter(e => e.type !== 'info').forEach(e => this.onDialog([e.text]));
          this.later(() => this.endBattle(), 1100);
        } else {
          // 捕获失败：战斗继续，可立即再次投球。保持精灵引用为权威存档对象，恢复主操作态。
          this.onSfx('miss');
          this.setBattleMsg(`可惜！它挣脱了${ball.name}！再掷一颗试试？`);
          b.ally = this.save.team[this.allyIndex] || ally;
          b.mode = 'main';
          this.onSaveDirty();
          this.later(() => { if (this.state.battle && !this.settled) this.enemyTurn(); }, 700);
        }
      } else {
        // 降级：网络失败时本地判定（保证可玩）
        this.save.bag[ballId] = Math.max(0, (this.save.bag[ballId] || 0) - 1);
        if (predicted) {
          this.settled = true;
          this.onSfx('catch');
          this.setBattleMsg(`啪！捕获成功！${MONSTERS[enemySpecies].name} 加入了队伍。`);
          if (!this.save.pokedex.caught.includes(enemySpecies)) this.save.pokedex.caught.push(enemySpecies);
          const c = newMonster(enemySpecies, b.enemy.level, { gender: b.enemy.gender, nature: b.enemy.nature });
          if (this.save.team.length < 6) this.save.team.push(c); else this.save.storage.push(c);
          this.gainExp(ally, Math.floor(b.enemy.level * 8));
          this.onSaveDirty();
          this.later(() => this.endBattle(), 1100);
        } else {
          this.onSfx('miss');
          this.setBattleMsg(`可惜！它挣脱了${ball.name}！再掷一颗试试？`);
          b.ally = this.save.team[this.allyIndex] || ally;
          b.mode = 'main';
          this.onSaveDirty();
          this.later(() => { if (this.state.battle && !this.settled) this.enemyTurn(); }, 700);
        }
      }
    }, 1900);
  }

  private useHerb() {
    const b = this.state.battle; if (!b) return;
    if (!this.save.bag.herb) { this.setBattleMsg('没有活力草了！'); return; }
    this.save.bag.herb--;
    this.herbsUsed++;
    const heal = Math.floor(b.ally.maxHp * 0.5);
    b.ally.hp = Math.min(b.ally.maxHp, b.ally.hp + heal);
    b.allyFx = 'heal';
    this.setBattleMsg(`${MONSTERS[b.ally.species].name} 回复了 ${heal} 点生命！`);
    this.later(() => { if (!this.state.battle) return; b.allyFx = 'idle'; this.enemyTurn(); }, 900);
  }

  /** 战斗内使用道具（活力草系 / 精力草系）：服务端权威扣除并改血/补 PP，即时同步存档。
   *  成功后消耗一个回合（对手反击）。 */
  async useBattleItem(item: string) {
    const b = this.state.battle; if (!b || this.settled || b.locked || b.ballFx) return;
    if ((this.save.bag[item] || 0) < 1) { this.setBattleMsg('没有这个道具了！'); return; }
    const monsterId = b.ally.id;
    try {
      const r = await api.useItem({
        item, monsterId,
        pp: Array.isArray(b.ally.pp) ? [...b.ally.pp] : undefined,
        hp: b.ally.hp
      });
      if (!r.ok || !r.result) { this.setBattleMsg(r.message || '使用失败'); return; }
      // 服务端已按当前战斗消耗结算 PP，本场计数清零，避免结算时二次扣除
      this.ppUsed = [];
      this.applySave(r.result.data, r.result.version);
      // 战斗画面精灵引用切到权威存档的同一只（避免旧对象血/PP 不刷新）
      const fresh = this.save.team.find(m => m.id === monsterId);
      if (fresh && this.state.battle) this.state.battle.ally = fresh;
      this.setBattleMsg(r.result.message);
      b.allyFx = 'heal';
      this.later(() => { if (!this.state.battle) return; b.allyFx = 'idle'; this.enemyTurn(); }, 750);
    } catch { this.setBattleMsg('使用道具失败'); }
  }

  /** 记录服务端权威 PP，战斗中本地消耗不再回写 */
  private snapshotPp() {
    this.authoritativePp = {};
    for (const m of [...(this.save.team || []), ...(this.save.storage || [])]) {
      this.authoritativePp[m.id] = Array.isArray(m.pp) ? [...m.pp] : [];
    }
  }

  /** 提交给自动存档的快照：战斗中以权威 PP 覆盖本地消耗，避免与结算二次扣除叠加 */
  saveForSubmit(): SaveData {
    if (!this.state.battle) return this.save;
    const copy: SaveData = JSON.parse(JSON.stringify(this.save));
    for (const m of [...(copy.team || []), ...(copy.storage || [])]) {
      const base = this.authoritativePp[m.id];
      if (base && Array.isArray(m.pp) && base.length === m.pp.length) m.pp = [...base];
    }
    return copy;
  }

  /** 用服务端返回的权威存档整体覆盖本地，并同步 version（防止旧存档回写覆盖结算） */
  private applyAuthoritative(res: SettleResult) {
    this.save = res.data;
    this.version = res.version;
    this.snapshotPp();
    this.onAuthoritativeSave(res.data, res.version);
  }

  /** 用服务端返回的权威存档整体覆盖本地（任务领奖等非结算场景也复用） */
  applySave(save: SaveData, version: number) {
    this.save = save;
    this.version = version;
    this.snapshotPp();
    this.onAuthoritativeSave(save, version);
  }

  /** 战斗结束结算：win/faint/run 统一走服务端，返回权威存档 */
  private settleBattleResult(result: 'win' | 'faint' | 'run', enemySpecies: number, enemyLevel: number) {
    if (this.settled) return Promise.resolve(null);
    this.settled = true;
    // 战斗结束时的出战精灵状态：服务端按白名单写入权威存档
    const bAlly = this.state.battle?.ally;
    const bStatus = bAlly?.status || null;
    const bStatusTurns = bAlly?.statusTurns || 0;
    const dto: BattleSettleDto = {
      battleId: this.battleId, result, enemySpecies, enemyLevel,
      allyIndex: this.allyIndex, rounds: this.rounds, herbsUsed: this.herbsUsed,
      ppUsed: this.ppUsed,
      allyStatus: bStatus, allyStatusTurns: bStatusTurns,
      bossId: this.activeBossId || undefined,
      seed: this.battleSeed, clientChecksum: ''
    };
    const base = [dto.battleId, dto.result, dto.enemySpecies, dto.enemyLevel, dto.allyIndex, dto.rounds, dto.herbsUsed, (dto.ppUsed || []).join(','), dto.allyStatus || 'none', dto.allyStatusTurns || 0, dto.seed].join('|');
    dto.clientChecksum = checksum(dto.bossId ? base + '|boss:' + dto.bossId : base);
    if (!this.useServerSettle) return Promise.resolve(null);
    return api.settleBattle(dto).catch(() => null);
  }

  private runAway() {
    const b = this.state.battle; if (!b) return;
    if (this.arenaOpponentId) { this.setBattleMsg('竞技场挑战不可逃跑！'); return; }
    if (Math.random() < 0.7) {
      this.onSfx('select');
      this.setBattleMsg('成功逃跑了！');
      const settle = this.settleBattleResult('run', b.enemy.species, b.enemy.level);
      this.later(async () => {
        const res = await settle;
        if (res && res.ok && res.result) this.applyAuthoritative(res.result);
        else { this.save.bag.herb = Math.max(0, this.save.bag.herb - this.herbsUsed); this.onSaveDirty(); }
        this.endBattle();
      }, 700);
    } else { this.onSfx('fail'); this.setBattleMsg('没能逃走！'); this.later(() => this.enemyTurn(), 600); }
  }

  private win() {
    const b = this.state.battle; if (!b) return;
    const enemySpecies = b.enemy.species, enemyLevel = b.enemy.level, ally = b.ally;
    // 竞技场：不走常规结算（避免刷金币/经验），回调 App 上报积分
    if (this.arenaOpponentId) {
      const oppId = this.arenaOpponentId;
      const challengeId = this.battleId + '_a';
      const seed = this.battleSeed;
      this.onSfx('win');
      this.setBattleMsg('挑战成功！');
      this.arenaOpponentId = '';
      this.later(async () => {
        await this.onArenaResult(oppId, 'win', challengeId, seed); // 先同步权威存档，再触发 dirty
        this.endBattle();
      }, 900);
      return;
    }
    // 金币数按种子预估展示（与服务端同公式），最终以服务端返回为准
    const coinsPreview = 10 + Math.floor(seededRandom(this.battleSeed + 101)() * 16) + enemyLevel * 2;
    this.onSfx('win');
    this.setBattleMsg(`获胜！获得 ${coinsPreview} 灵石。`);
    const settle = this.settleBattleResult('win', enemySpecies, enemyLevel);
    this.later(async () => {
      const res = await settle;
      if (res && res.ok && res.result) {
        const authoritative = res.result;
        this.setBattleMsg(`获胜！获得 ${authoritative.coinsGained} 灵石。`);
        this.applyAuthoritative(authoritative);
        authoritative.events.forEach(e => this.onDialog([e.text]));
        // 战斗画面精灵引用切到权威存档对象
        if (this.state.battle) this.state.battle.ally = this.save.team[this.allyIndex] || ally;
      } else {
        // 降级本地结算
        this.save.profile.battles++; this.save.profile.wins++;
        this.save.resources.coins += coinsPreview;
        this.save.bag.herb = Math.max(0, this.save.bag.herb - this.herbsUsed);
        this.gainExp(ally, Math.floor(enemyLevel * 12));
        this.onSaveDirty();
      }
      this.endBattle();
    }, 1100);
  }

  private gainExp(m: Monster, amount: number) {
    m.exp += amount;
    while (m.exp >= m.level * 22 && m.level < 50) {
      m.exp -= m.level * 22; m.level++;
      const old = m.maxHp; m.maxHp = maxHpFor(m.species, m.level, m.iv, m.nature); m.hp += (m.maxHp - old);
      const evo = MONSTERS[m.species].evolve;
      if (evo && m.level >= evo.lv) {
        this.onSfx('evolve');
        const before = MONSTERS[m.species].name;
        m.species = evo.to; m.skills = [...MONSTERS[m.species].skills];
        const old2 = m.maxHp; m.maxHp = maxHpFor(m.species, m.level, m.iv, m.nature); m.hp += (m.maxHp - old2);
        if (!this.save.pokedex.seen.includes(m.species)) this.save.pokedex.seen.push(m.species);
        this.onDialog([`✨ ${before} 进化成了 ${MONSTERS[m.species].name}！`]);
      } else {
        this.onSfx('levelup');
        this.onDialog([`${MONSTERS[m.species].name} 升到了 Lv.${m.level}！`]);
      }
    }
  }

  private allyFainted() {
    const alive = this.save.team.some(m => m.hp > 0);
    // 竞技场落败：回调 App 上报安慰分，全队恢复后结束
    if (this.arenaOpponentId && !alive) {
      const oppId = this.arenaOpponentId;
      const challengeId = this.battleId + '_a';
      const seed = this.battleSeed;
      this.arenaOpponentId = '';
      this.save.team.forEach(m => { m.hp = m.maxHp; m.status = null; m.statusTurns = 0; });
      this.setBattleMsg('挑战失败，精灵们已恢复体力。');
      this.later(async () => {
        await this.onArenaResult(oppId, 'faint', challengeId, seed); // 先同步权威存档，再触发 dirty
        this.endBattle();
      }, 900);
      return;
    }
    if (!alive) {
      this.setBattleMsg('全队都失去了战斗能力……');
      const enemy = this.state.battle?.enemy;
      const settle = enemy ? this.settleBattleResult('faint', enemy.species, enemy.level) : Promise.resolve(null);
      this.later(async () => {
        const res = await settle;
        if (res && res.ok && res.result) {
          this.applyAuthoritative(res.result);
        } else {
          this.save.team.forEach(m => m.hp = m.maxHp);
          this.save.bag.herb = Math.max(0, this.save.bag.herb - this.herbsUsed);
          this.onSaveDirty();
        }
        this.state.scene = 'world'; this.state.battle = null;
        const st = this.save.lastHeal.x ? this.save.lastHeal : this.findStart();
        this.state.player.x = st.x * TILE + TILE / 2; this.state.player.y = st.y * TILE + TILE / 2 - 4;
        this.cooldown = 1600; this.respawnWild();
        this.onDialog(['你在昏迷中被送回了石碑旁……', '精灵们已恢复体力，继续冒险吧！']);
      }, 1000);
    } else {
      const next = this.save.team.findIndex(m => m.hp > 0);
      this.allyIndex = next;
      if (this.state.battle) { this.state.battle.ally = this.save.team[next]; this.state.battle.allyFx = 'idle'; }
      this.setBattleMsg('选择下一只出战精灵。');
    }
  }

  switchAlly(idx: number) {
    if (!this.save.team[idx] || this.save.team[idx].hp <= 0) return;
    this.allyIndex = idx;
    if (this.state.battle) { this.state.battle.ally = this.save.team[idx]; this.state.battle.allyFx = 'idle'; }
    this.setBattleMsg(`上吧，${MONSTERS[this.save.team[idx].species].name}！`);
  }

  /** 战斗内换人（宝可梦规则：换人消耗一个回合，换上后对手反击一次） */
  switchBattleAlly(idx: number) {
    const b = this.state.battle;
    if (!b || this.settled || b.ballFx || b.locked || b.enemy.hp <= 0) return;
    const next = this.save.team[idx];
    if (!next || next.hp <= 0 || idx === this.allyIndex) return;
    this.onSfx('select');
    this.allyIndex = idx;
    b.ally = next; b.allyFx = 'idle'; b.mode = 'main';
    this.setBattleMsg(`回来吧！上吧，${MONSTERS[next.species].name}！`);
    // 换人占用回合：对手反击（若对手已被击败则不再出手）
    b.locked = true;
    this.later(() => {
      if (this.state.battle && !this.settled && b.enemy.hp > 0) this.enemyTurn();
      else if (this.state.battle) b.locked = false;
    }, 550);
  }

  private endBattle() {
    this.state.scene = 'world'; this.state.battle = null;
    this.cooldown = 1600; this.respawnWild();
    this.onSaveDirty();
  }
}
