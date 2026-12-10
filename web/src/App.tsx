import React, { useEffect, useRef, useState, useCallback } from 'react';
import { api } from './api/client';
import type { SaveData, Gender, ExploreDto, AccountCharacter, GrowthRerollDto, GrowthAbilityDto, BondInteractDto } from '@shared/types';
import type { AbilityId } from '@shared/gamedata';
import { GameEngine, type EngineState } from './game/engine';
import { createNewSave, migrateSave } from './game/model';
import { MONSTERS, TYPES } from './game/config';
import { checksum } from '@shared/rules';
import { drawBall } from './game/sprites';
import { drawSkillFx } from './game/battleFx';
import { preloadSpirits } from './game/spiritCanvas';
import { audio, type BgmScene } from './game/audio';
import { claimableCount, allQuestViews } from '@shared/quests';
import { weeklyClaimableCount } from '@shared/weekly';
import { claimableAchievementCount, achievementRewardText } from '@shared/achievements';
import { dailyClaimableCount, allDailyViews } from '@shared/dailies';
import { arenaOpponent } from '@shared/arena';
import { readyEggCount } from '@shared/eggs';
import type { DungeonId } from '@shared/dungeons';
import TitleScreen, { type AccountInfo } from './components/TitleScreen';
import Hud from './components/Hud';
import BattleUI from './components/BattleUI';
import Panel from './components/Panel';
import QuestPanel from './components/QuestPanel';
import DailyPanel from './components/DailyPanel';
import ArenaPanel from './components/ArenaPanel';
import EggPanel from './components/EggPanel';
import AchievementPanel from './components/AchievementPanel';
import StoryPanel from './components/StoryPanel';
import WorldPanel from './components/WorldPanel';
import { allStoryViews, type StoryView } from '@shared/story';
import StarterPanel from './components/StarterPanel';
import ShopPanel from './components/ShopPanel';
import Dialog from './components/Dialog';
import Toast from './components/Toast';
import HomePanel from './components/HomePanel';
import DungeonSelect from './components/DungeonSelect';
import DungeonScene from './components/DungeonScene';
import PauseMenu from './components/PauseMenu';
import { portraitOf } from './components/TrainerPortrait';
import TeamRail from './components/TeamRail';
import WorldWeather from './components/WorldWeather';

/**
 * 手游式主流程（v2）：
 *   title → home（主面板）→ dungeons（副本选择）→ dungeon（静态场景 + 探索按钮）
 *   探索命中精灵 → engine.startBattle() → 战斗画面（engine.scene='battle'）
 *   战斗结束（scene 回 'world'）→ 自动回到当前副本继续探索。
 * 已移除第三人称 3D 世界（WASD / 可见野怪 / 点地面寻路）。
 */
type Stage = 'loading' | 'title' | 'home' | 'dungeons' | 'dungeon';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const saveRef = useRef<SaveData | null>(null);
  const versionRef = useRef(0);
  const saveTimer = useRef<number | null>(null);
  // 记录上帧 scene，用于检测战斗结束回到副本
  const prevScene = useRef<string>('');
  // 等待进入战斗的遭遇（探索命中精灵后暂存，DungeonScene 延时回调 onBattle 使用）
  const pendingBattle = useRef<{ species: number; level: number; bossId?: string; dungeonId?: DungeonId } | null>(null);
  // 当前副本
  const currentDungeon = useRef<DungeonId>('meadow');

  const [stage, setStage] = useState<Stage>('loading');
  const [engineState, setEngineState] = useState<EngineState | null>(null);
  const [panel, setPanel] = useState<string | null>(null);
  const [dialog, setDialog] = useState<string[]>([]);
  const [toast, setToast] = useState('');
  const [version, setVersion] = useState(0);
  const [questOpen, setQuestOpen] = useState(false);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [arenaOpen, setArenaOpen] = useState(false);
  const [eggOpen, setEggOpen] = useState(false);
  const [hatching, setHatching] = useState<string | null>(null);
  const [warming, setWarming] = useState<string | null>(null);
  const [claimingSeason, setClaimingSeason] = useState<string | null>(null);
  const [achievementOpen, setAchievementOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [worldOpen, setWorldOpen] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [starterOpen, setStarterOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [buying, setBuying] = useState(false);
  const [panelBusy, setPanelBusy] = useState(false); // 队伍/道具操作防重复点击
  const [dialogDone, setDialogDone] = useState<(() => void) | null>(null);
  const [dialogSpeaker, setDialogSpeaker] = useState<string | undefined>(undefined);
  const [dialogPortrait, setDialogPortrait] = useState<string | undefined>(undefined);
  const [dialogScene, setDialogScene] = useState<string | undefined>(undefined);
  const [sceneTick, setSceneTick] = useState(0); // 战斗结束回副本后强制刷新 DungeonScene
  const [characters, setCharacters] = useState<AccountCharacter[]>([]); // 当前账号下的角色（服务端权威）
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const questNotified = useRef<Set<string>>(new Set());

  const showToast = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast(''), 1800);
  }, []);

  // 防抖提交存档到后端
  const markDirty = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(async () => {
      const eng = engineRef.current;
      if (!eng) return;
      try {
        const r = await api.submitSave(eng.version, eng.saveForSubmit());
        if (r.conflict && r.result) {
          // 版本落后：服务端已有更新的权威存档（如战斗/任务/竞技场结算）。
          // 必须整体同步 save，否则本地旧存档会在下一次 dirty 再次提交、把结算结果覆盖回旧值。
          eng.applySave(r.result.data, r.result.version);
          showToast('存档已同步最新版本');
        } else if (r.result) {
          eng.version = r.result.version;
        }
        versionRef.current = eng.version;
        setVersion(eng.version);
      } catch (e: any) { showToast('存档保存失败: ' + e.message); }
    }, 600);
  }, [showToast]);

  const launch = useCallback((rawSave: SaveData, ver: number) => {
    const save = migrateSave(rawSave);
    saveRef.current = save; versionRef.current = ver;
    const eng = new GameEngine(save, ver);
    engineRef.current = eng;
    eng.onUpdate = (s) => {
      setEngineState({ ...s });
      // 检测战斗结束：scene 从 battle → world，回到当前副本
      if (prevScene.current === 'battle' && s.scene === 'world') {
        showToast('战斗结束，返回副本继续探索');
        setSceneTick(t => t + 1);
        audio.setBgm('village');
      }
      prevScene.current = s.scene;
      // 新手引导：任务刚完成时提示领取（每帧检测，用 ref 去重，避免重复弹）
      for (const v of allQuestViews(eng.save)) {
        if (v.complete && !v.claimed && !questNotified.current.has(v.id)) {
          questNotified.current.add(v.id);
          showToast(`任务完成：${v.title}！点导航「任务」领奖`);
        }
      }
      // 每日任务完成提示（同样去重）
      for (const v of allDailyViews(eng.save)) {
        const key = 'daily:' + v.id;
        if (v.complete && !v.claimed && !questNotified.current.has(key)) {
          questNotified.current.add(key);
          showToast(`每日任务完成：${v.title}！在「每日任务」领奖`);
        }
      }
    };
    eng.onSaveDirty = () => markDirty();
    eng.onDialog = (lines) => setDialog(lines);
    eng.onSfx = (name) => audio.play(name);
    eng.onSceneChange = () => {}; // 新玩法不再切换 3D 世界地图
    // 服务端权威结算后：取消待提交的旧存档防抖，同步新的版本号与存档引用
    eng.onAuthoritativeSave = (save, ver) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveRef.current = save;
      versionRef.current = ver;
      setVersion(ver);
    };
    // 竞技场战斗结束：上报服务端权威结算（积分/次数/每日计数），成功后同步存档
    eng.onArenaResult = async (opponentId, result, challengeId, seed) => {
      const payload = [challengeId, opponentId, result, seed].join('|');
      try {
        const r = await api.challengeArena({ challengeId, opponentId, result, seed, clientChecksum: checksum(payload) });
        if (r.ok && r.result) {
          eng.applySave(r.result.data, r.result.version);
          showToast(`${result === 'win' ? '挑战成功' : '挑战结束'}，获得 ${r.result.pointsGained} 竞技积分`);
        } else {
          showToast(r.message || '竞技场结算失败');
        }
      } catch (e: any) {
        showToast('竞技场结算失败: ' + e.message);
      }
    };
    eng.start();
    preloadSpirits();  // 后台预加载 AI 精灵贴图，战斗中自动启用
    // 开发调试钩子：便于自动化测试读取引擎状态与音频状态（不影响正常玩法）
    (window as any).__game = eng;
    (window as any).__audio = audio;
    setStage('home');
    setVersion(ver);
    audio.setBgm('village');
  }, [markDirty, showToast]);

  // 浏览器自动播放策略：首次用户手势时解锁 AudioContext（全局一次性）
  useEffect(() => {
    const unlock = () => { audio.unlock(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);

  // BGM 随场景切换：战斗用紧张曲，其余主界面用村庄曲
  useEffect(() => {
    if (stage === 'loading' || stage === 'title') return;
    const scene = engineState?.scene;
    const bgm: BgmScene = scene === 'battle' || scene === 'summon' ? 'battle' : 'village';
    audio.setBgm(bgm);
  }, [stage, engineState?.scene]);

  useEffect(() => {
    // 启动恢复：记住账号登录态，刷新/重开直达选角页；?autostart=1 仅供旧自动化测试
    const auto = new URLSearchParams(window.location.search).has('autostart');
    if (auto) {
      if (api.isLoggedIn()) {
        api.getSave().then(r => {
          if (r.data) launch(r.data, r.version);
          else setStage('title');
        }).catch(() => setStage('title'));
      } else setStage('title');
    } else if (api.getAccountToken()) {
      // 有账号 token：向服务端校验并恢复登录态，免去每次重新登录
      // 停在选角页前先清旧角色 token，避免残留权限
      api.logoutCharacter();
      api.accountMe().then(async me => {
        // 先取角色列表再设 account，确保 TitleScreen 的 effect 触发时数据已就绪，直达正确的页面
        let list: any[] = [];
        try { list = await api.listCharacters(); } catch { /* 拉取失败按空列表处理 */ }
        setCharacters(list);
        setAccount({ uid: me.uid, username: me.username, token: api.getAccountToken() });
        setStage('title');
      }).catch(() => {
        // token 失效：清掉残留，回到登录页
        api.logout();
        setAccount(null); setCharacters([]); setStage('title');
      });
    } else {
      setAccount(null); setCharacters([]); setStage('title');
    }
    return () => { engineRef.current?.stop(); };
  }, [launch]);

  // Canvas 战斗渲染：仅战斗场景绘制精灵/技能/球（静态副本场景无 2D 绘制）
  // 依赖 stage：登录后才创建引擎，stage 从 loading→home 时重新挂载渲染循环
  useEffect(() => {
    const cv = canvasRef.current, eng = engineRef.current;
    if (!cv || !eng) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    // 高分屏（Retina / 手机）按 devicePixelRatio 放大位图，绘制仍用 640×448 逻辑坐标
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(640 * dpr);
    cv.height = Math.round(448 * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let raf = 0;
    const render = () => {
      const st = eng.state;
      ctx.clearRect(0, 0, 640, 448);
      if (st.scene === 'battle' && st.battle) {
        const b = st.battle;
        const now = performance.now();
        // 镜头震动：拔群/高威力命中时按时间衰减的整体位移，随场景一起绘制
        let shakeX = 0, shakeY = 0;
        if (b.shakeFx) {
          const el = now - b.shakeFx.startAt, dur = 360;
          if (el >= 0 && el < dur) {
            const damp = (1 - el / dur) * (b.shakeFx.power >= 1 ? 9 : 5);
            shakeX = Math.sin(el * 0.09) * damp;
            shakeY = Math.cos(el * 0.13) * damp * 0.6;
          }
        }
        ctx.save();
        ctx.translate(shakeX, shakeY);
        // 精灵形象统一由 BattleUI 的 DOM .fighter 立绘承担（右上敌 / 左下我），
        // canvas 不再绘制旧版精灵，避免双份精灵重叠、我方被消息框压住只露半身。
        // 技能/捕捉特效仍是 canvas 粒子，按 DOM 立绘的实际屏幕位置映射到 640×448 逻辑坐标，
        // 让特效从精灵身上发出、命中对方精灵，而不是打在旧站位空地上。
        const fighterAt = (sel: string, fallback: { x: number; y: number }) => {
          const el = document.querySelector(sel);
          if (!el) return fallback;
          const r = el.getBoundingClientRect();
          const c = cv.getBoundingClientRect();
          if (!c.width || !c.height) return fallback;
          return {
            x: (r.left + r.width / 2 - c.left) / c.width * 640,
            y: (r.top + r.height / 2 - c.top) / c.height * 448,
          };
        };
        const allyAt = fighterAt('.fighter-ally', { x: 165, y: 300 });
        const enemyAt = fighterAt('.fighter-enemy', { x: 470, y: 130 });
        if (b.skillFx) {
          const fx = b.skillFx;
          const casterAlly = fx.caster === 'ally';
          drawSkillFx(ctx, { ...fx, t: now - fx.startAt,
            fromX: casterAlly ? allyAt.x : enemyAt.x,
            fromY: casterAlly ? allyAt.y : enemyAt.y,
            toX: casterAlly ? enemyAt.x : allyAt.x,
            toY: casterAlly ? enemyAt.y : allyAt.y });
        }
        if (b.ballFx) {
          const k = Math.min(1, b.ballFx.t / 1900);
          if (k < 0.3) {
            const fk = k / 0.3;
            const bx = allyAt.x + (enemyAt.x - allyAt.x) * fk;
            const by = allyAt.y + (enemyAt.y - allyAt.y) * fk - Math.sin(fk * Math.PI) * 60;
            drawBall(ctx, bx, by, 9, { rot: fk * Math.PI * 3 });
          } else {
            const shake = Math.sin(b.ballFx.t * 0.02) * 0.28;
            const glow = b.ballFx.caught && k > 0.8;
            if (glow) {
              ctx.save(); ctx.fillStyle = 'rgba(120,255,190,.35)';
              ctx.beginPath(); ctx.arc(enemyAt.x, enemyAt.y - 20, 26, 0, Math.PI * 2); ctx.fill(); ctx.restore();
            }
            drawBall(ctx, enemyAt.x, enemyAt.y - 20, 11, { shake });
          }
        }
        ctx.restore();
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [stage]);

  // 键盘：仅保留对话推进 + Esc 关面板（战斗操作走 BattleUI 按钮）
  useEffect(() => {
    const advanceDialog = () => {
      if (dialog.length <= 1) dialogDone?.();
      setDialog(d => d.slice(1));
    };
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // 优先关子面板/对话框，否则切换暂停菜单
        if (dialog.length) return;
        if (panel) { setPanel(null); return; }
        if (storyOpen) { setStoryOpen(false); return; }
        if (worldOpen) { setWorldOpen(false); return; }
        if (questOpen) { setQuestOpen(false); return; }
        if (dailyOpen) { setDailyOpen(false); return; }
        if (arenaOpen) { setArenaOpen(false); return; }
        if (eggOpen) { setEggOpen(false); return; }
        if (achievementOpen) { setAchievementOpen(false); return; }
        if (shopOpen) { setShopOpen(false); return; }
        if (starterOpen) return;
        setPauseOpen(p => !p);
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && dialog.length) { e.preventDefault(); advanceDialog(); return; }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [dialog.length, dialogDone, panel, storyOpen, worldOpen, questOpen, dailyOpen, arenaOpen, achievementOpen, shopOpen, starterOpen]);

  // 用已就绪的 token 进入某个角色（新建或选择共用）
  const enterCharacter = async (username: string, gender: Gender) => {
    try {
      const r = await api.getSave();
      const isNew = !r.data;
      const save = isNew ? createNewSave(username, gender) : r.data!;
      // 新角色先落库初始存档：后续选宠/探索等权威接口都依赖后端已有存档记录
      let saveVer = isNew ? 0 : r.version;
      if (isNew) {
        const init = await api.submitSave(0, save);
        if (init.result) saveVer = init.result.version;
      }
      launch(save, saveVer);
      showToast('欢迎回来，' + username + '！');
      // 新角色（或尚未选初始伙伴）先用对话引导完成三选一，再开放探索
      if (isNew || save.progress.flags.includes('story:need_starter')) {
        setDialogSpeaker(undefined); setDialogPortrait(undefined); setDialogScene(undefined);
        setDialog(['欢迎来到精灵物语，年轻的冒险家！',
          '在出发冒险前，先挑一只初始伙伴吧——它会陪你走遍每一个副本。',
          '选好伙伴后，点主面板「探索」进入副本，找到更多精灵！']);
        setDialogDone(() => () => setStarterOpen(true));
      }
    } catch (e: any) { showToast('进入游戏失败: ' + e.message); }
  };

  // 账号登录/注册：成功后进入该账号的角色空间；角色是否存在决定下一步去选择页还是创建页
  const handleAccountSubmit = async (mode: 'login' | 'register', username: string, password: string) => {
    const login = mode === 'register'
      ? await api.register(username, password)
      : await api.accountLogin(username, password);
    const info: AccountInfo = { uid: login.uid, username, token: login.token };
    setAccount(info);
    const list = await api.listCharacters();
    setCharacters(list);
    return list.length > 0;
  };

  // 账号下新建角色：服务端创建角色身份并签发角色 token
  const handleCreateCharacter = async (name: string, gender: Gender) => {
    const c = await api.createCharacter(name, gender);
    setCharacters(await api.listCharacters());
    api.setToken(c.token);
    await enterCharacter(name, gender);
  };

  // 选择账号下已有角色：服务端校验归属后重新签发角色 token
  const handlePickCharacter = async (c: AccountCharacter) => {
    const selected = await api.selectCharacter(c.name);
    api.setToken(selected.token);
    await enterCharacter(selected.name, selected.gender);
  };

  const handleDeleteCharacter = async (name: string) => {
    await api.deleteCharacter(name);
    setCharacters(await api.listCharacters());
    showToast('已删除角色：' + name);
  };

  const handleSwitchAccount = () => {
    api.logout();
    setAccount(null);
    setCharacters([]);
    setStage('title');
    setPanel(null); setPauseOpen(false); setQuestOpen(false); setDailyOpen(false); setArenaOpen(false); setEggOpen(false); setShopOpen(false);
    setHatching(null); setWarming(null); setClaimingSeason(null);
    setDialog([]); setDialogDone(null); setDialogSpeaker(undefined); setDialogPortrait(undefined); setDialogScene(undefined);
    setStoryOpen(false); setWorldOpen(false); setReading(null);
  };

  // 旧自动化测试：?autostart=1 下沿用“用户名即自动账号”的流程
  const handleLegacyCreate = async (name: string, gender: Gender) => {
    await api.login(name);
    // 兼容 autostart 路径：登录接口可能已按默认性别预建存档，按用户所选纠正后再进入
    try {
      const r = await api.getSave();
      if (r.data && r.data.profile.gender !== gender) {
        r.data.profile.gender = gender;
        await api.submitSave(r.version, r.data);
      }
    } catch { /* 纠正失败不阻断进入游戏 */ }
    await enterCharacter(name, gender);
  };

  // 退出登录：先落盘当前存档，再清 token 回标题页
  const handleExit = async () => {
    try {
      const eng = engineRef.current;
      if (eng) await api.submitSave(eng.version, eng.save);
    } catch { /* 存档失败也允许退出 */ }
    api.logoutCharacter();
    if (api.getAccountToken()) {
      api.listCharacters().then(setCharacters).catch(() => undefined);
    }
    engineRef.current = null;
    saveRef.current = null;
    setEngineState(null);
    setStage('title');
    setPanel(null); setPauseOpen(false); setQuestOpen(false); setDailyOpen(false); setArenaOpen(false); setEggOpen(false); setShopOpen(false);
    setHatching(null); setWarming(null); setClaimingSeason(null);
    setDialog([]); setDialogDone(null); setDialogSpeaker(undefined); setDialogPortrait(undefined); setDialogScene(undefined);
    setStoryOpen(false); setWorldOpen(false); setReading(null);
    audio.setBgm('village');
  };

  const battleAction = (action: any, idx?: number, ballId?: import('@shared/types').BallId) => engineRef.current?.battleAction(action, idx, ballId);
  const switchAlly = (idx: number) => engineRef.current?.switchBattleAlly(idx);
  const useBattleItem = (item: string) => engineRef.current?.useBattleItem(item);

  // 领取任务奖励：服务端权威校验并发奖，成功后整体同步存档
  const handleClaim = async (questId: string) => {
    const eng = engineRef.current;
    if (!eng || claiming) return;
    setClaiming(questId);
    try {
      const r = await api.claimQuest({ questId });
      if (!r.ok || !r.result) { showToast(r.message || '领取失败'); setClaiming(null); return; }
      eng.applySave(r.result.data, r.result.version);
      const rw = r.result.reward, parts: string[] = [];
      if (rw.coins) parts.push(`◈${rw.coins}`);
      if (rw.ball) parts.push(`灵兽球×${rw.ball}`);
      if (rw.ball_good) parts.push(`高级灵球×${rw.ball_good}`);
      if (rw.ball_best) parts.push(`顶级灵球×${rw.ball_best}`);
      if (rw.fairy_ball) parts.push(`妖精球×${rw.fairy_ball}`);
      if (rw.fairy_ball_good) parts.push(`高级妖球×${rw.fairy_ball_good}`);
      if (rw.fairy_ball_best) parts.push(`顶级妖球×${rw.fairy_ball_best}`);
      if (rw.herb) parts.push(`活力草×${rw.herb}`);
      showToast('任务奖励已领取：' + parts.join(' '));
    } catch (e: any) {
      showToast('领取失败: ' + e.message);
    } finally {
      setClaiming(null);
    }
  };

  // 领取每日任务奖励
  const handleClaimDaily = async (dailyId: string) => {
    const eng = engineRef.current;
    if (!eng || claiming) return;
    setClaiming(dailyId);
    try {
      const r = await api.claimDaily({ dailyId });
      if (!r.ok || !r.result) { showToast(r.message || '领取失败'); setClaiming(null); return; }
      eng.applySave(r.result.data, r.result.version);
      const rw = r.result.reward, parts: string[] = [];
      if (rw.coins) parts.push(`◈${rw.coins}`);
      if (rw.ball) parts.push(`灵兽球×${rw.ball}`);
      if (rw.ball_good) parts.push(`优质球×${rw.ball_good}`);
      if (rw.ball_best) parts.push(`顶级球×${rw.ball_best}`);
      if (rw.herb) parts.push(`活力草×${rw.herb}`);
      showToast('每日奖励已领取：' + parts.join(' '));
    } catch (e: any) {
      showToast('领取失败: ' + e.message);
    } finally {
      setClaiming(null);
    }
  };

  // 每周挑战领奖：服务端按本周权威进度校验，每周每项限一次
  const handleClaimWeekly = async (weeklyId: string) => {
    const eng = engineRef.current;
    if (!eng || claiming) return;
    setClaiming(weeklyId);
    try {
      const r = await api.claimWeekly({ weeklyId });
      if (!r.ok || !r.result) { showToast(r.message || '领取失败'); setClaiming(null); return; }
      eng.applySave(r.result.data, r.result.version);
      const rw = r.result.reward, parts: string[] = [];
      if (rw.coins) parts.push(`◈${rw.coins}`);
      if (rw.ball) parts.push(`灵兽球×${rw.ball}`);
      if (rw.ball_good) parts.push(`优质球×${rw.ball_good}`);
      if (rw.ball_best) parts.push(`顶级球×${rw.ball_best}`);
      if (rw.herb) parts.push(`活力草×${rw.herb}`);
      showToast('周挑战奖励已领取：' + parts.join(' '));
    } catch (e: any) {
      showToast('领取失败: ' + e.message);
    } finally {
      setClaiming(null);
    }
  };

  // 赛季里程碑领奖：服务端按本周赛季积分权威校验
  const handleClaimSeason = async (milestoneId: string) => {
    const eng = engineRef.current;
    if (!eng || claimingSeason) return;
    setClaimingSeason(milestoneId);
    try {
      const r = await api.claimSeason({ milestoneId });
      if (!r.ok || !r.result) { showToast(r.message || '领取失败'); return; }
      eng.applySave(r.result.data, r.result.version);
      showToast('赛季奖励已领取');
    } catch (e: any) {
      showToast('领取失败: ' + e.message);
    } finally {
      setClaimingSeason(null);
    }
  };

  // 竞技场：关闭面板并进入 AI 对手战斗（引擎用竞技场模式，不走常规结算）
  const handleArenaChallenge = (opponentId: string) => {
    const eng = engineRef.current;
    const opp = arenaOpponent(opponentId);
    if (!eng || !opp || panelBusy) return;
    setArenaOpen(false);
    setPanel(null); setPauseOpen(false); setQuestOpen(false); setDailyOpen(false); setShopOpen(false);
    eng.startArenaBattle(opp.species, opp.level, opp.id);
    audio.setBgm('battle');
  };

  // 竞技场积分兑换：服务端权威扣积分发资源
  const handleArenaExchange = async (itemId: string) => {
    const eng = engineRef.current;
    if (!eng || panelBusy) return;
    setPanelBusy(true);
    try {
      const r = await api.exchangeArena({ itemId });
      if (!r.ok || !r.result) { showToast(r.message || '兑换失败'); return; }
      eng.applySave(r.result.data, r.result.version);
      showToast(`兑换成功，消耗 ${r.result.cost} 积分`);
    } catch (e: any) {
      showToast('兑换失败: ' + e.message);
    } finally {
      setPanelBusy(false);
    }
  };

  // 精灵蛋孵化：服务端按种子生成精灵并放入仓库，成功后整体同步存档
  const handleHatch = async (eggUid: string) => {
    const eng = engineRef.current;
    if (!eng || hatching) return;
    setHatching(eggUid);
    try {
      const r = await api.hatchEgg({ eggUid });
      if (!r.ok || !r.result) { showToast(r.message || '孵化失败'); return; }
      eng.applySave(r.result.data, r.result.version);
      showToast(r.result.text + ' 已放入仓库');
    } catch (e: any) {
      showToast('孵化失败: ' + e.message);
    } finally {
      setHatching(null);
    }
  };

  const handleWarmEgg = async (eggUid: string) => {
    const eng = engineRef.current;
    if (!eng || warming) return;
    setWarming(eggUid);
    try {
      const r = await api.warmEgg({ eggUid });
      if (!r.ok || !r.result) { showToast(r.message || '加温失败'); return; }
      eng.applySave(r.result.data, r.result.version);
      showToast(r.result.text);
    } catch (e: any) {
      showToast('加温失败: ' + e.message);
    } finally {
      setWarming(null);
    }
  };

  // 领取成就奖励：服务端权威校验达成条件并发奖，成功后整体同步存档
  const handleClaimAchievement = async (achievementId: string) => {
    const eng = engineRef.current;
    if (!eng || claiming) return;
    setClaiming(achievementId);
    try {
      const r = await api.claimAchievement({ achievementId });
      if (!r.ok || !r.result) { showToast(r.message || '领取失败'); return; }
      eng.applySave(r.result.data, r.result.version);
      showToast('成就达成！' + achievementRewardText(r.result.reward));
    } catch (e: any) {
      showToast('领取失败: ' + e.message);
    } finally {
      setClaiming(null);
    }
  };

  // 主线剧情：阅读章节 → 播放多段对话 → 读完后服务端权威发奖并记录已读
  const handleReadStory = (chapter: StoryView) => {
    setStoryOpen(false);
    setReading(chapter.id);
    setDialog(chapter.lines);
    setDialogSpeaker(chapter.speaker);
    setDialogPortrait(chapter.portrait);
    setDialogScene(chapter.scene);
    // 对话读完（最后一句点击"完成"）后触发：发奖 + 同步存档
    setDialogDone(() => () => {
      setReading(null);
      const eng = engineRef.current;
      if (!eng) return;
      api.advanceStory({ chapterId: chapter.id }).then(r => {
        if (!r.ok || !r.result) { setReading(null); showToast(r.message || '剧情进度保存失败'); return; }
        eng.applySave(r.result.data, r.result.version);
        const rw = r.result.reward, parts: string[] = [];
        if (rw.coins) parts.push(`◈${rw.coins}`);
        if (rw.ball) parts.push(`灵兽球×${rw.ball}`);
        if (rw.ball_good) parts.push(`高级灵球×${rw.ball_good}`);
        if (rw.ball_best) parts.push(`顶级灵球×${rw.ball_best}`);
        if (rw.fairy_ball) parts.push(`妖精球×${rw.fairy_ball}`);
        if (rw.fairy_ball_good) parts.push(`高级妖球×${rw.fairy_ball_good}`);
        if (rw.fairy_ball_best) parts.push(`顶级妖球×${rw.fairy_ball_best}`);
        if (rw.herb) parts.push(`活力草×${rw.herb}`);
        showToast('章节完成！奖励：' + (parts.join(' ') || '剧情进度'));
      }).catch(() => { setReading(null); showToast('剧情进度保存失败'); });
    });
  };

  // 选择初始伙伴（老流程兼容：服务端权威生成，同步存档）
  const handleChooseStarter = async (species: number, g: Gender) => {
    const eng = engineRef.current;
    if (!eng || choosing) return;
    setChoosing(true);
    try {
      const r = await api.chooseStarter({ species, gender: g });
      if (!r.ok || !r.result) { showToast(r.message || '选择失败'); return; }
      eng.applySave(r.result.data, r.result.version);
      setStarterOpen(false);
      const name = MONSTERS[species]?.name || '精灵';
      showToast(`“就决定是你了！” ${name} 加入了队伍！`);
      setDialogSpeaker(undefined); setDialogPortrait(undefined); setDialogScene(undefined);
      setDialog([`${name} 回应了你的召唤！`, '现在可以去副本探索，捕捉更多精灵了。']);
      setDialogDone(null);
    } catch (e: any) { showToast('选择失败: ' + e.message); }
    finally { setChoosing(false); }
  };

  // 商店购买：服务端权威定价与扣款，成功后同步存档
  const handleBuy = async (item: string, count: number) => {
    const eng = engineRef.current;
    if (!eng || buying) return;
    setBuying(true);
    try {
      const r = await api.shopBuy({ item, count });
      if (!r.ok || !r.result) { showToast(r.message || '购买失败'); return; }
      eng.applySave(r.result.data, r.result.version);
      const nm = item === 'ball' ? '灵兽球' : '活力草';
      showToast(`购买成功：${nm} ×${count}（◈${r.result.cost}）`);
    } catch (e: any) { showToast('购买失败: ' + e.message); }
    finally { setBuying(false); }
  };

  // 队伍管理 / 道具使用：全部走服务端权威接口，成功后整体同步存档
  const withPanelOp = useCallback(async (op: () => Promise<{ ok: boolean; result: { data: SaveData; version: number; message?: string } | null; message: string }>, fallback: string) => {
    const eng = engineRef.current;
    if (!eng || panelBusy) return;
    setPanelBusy(true);
    try {
      const r = await op();
      if (!r.ok || !r.result) { showToast(r.message || fallback); return; }
      eng.applySave(r.result.data, r.result.version);
      showToast(r.result.message || fallback.replace('失败', '成功'));
    } catch (e: any) { showToast(fallback + ': ' + e.message); }
    finally { setPanelBusy(false); }
  }, [panelBusy, showToast]);

  const handleReorder = (monsterId: string, toIndex: number) =>
    withPanelOp(() => api.reorderTeam({ monsterId, toIndex }), '调整队伍失败');
  const handleStore = (monsterId: string, to: 'team' | 'storage') =>
    withPanelOp(() => api.storeTeam({ monsterId, to }), '存取精灵失败');
  const handleRelease = (monsterId: string) =>
    withPanelOp(() => api.releaseMonster({ monsterId }), '放生失败');
  const handleUseItem = (item: string, monsterId: string) =>
    withPanelOp(() => api.useItem({ item, monsterId }), '使用道具失败');
  const handleLearnSkill = (monsterId: string, tmId: string, slot: number) =>
    withPanelOp(() => api.learnSkill({ monsterId, tmId, slot }), '学习技能失败');

  // 方向C 成长：洗练种子与校验和在客户端生成，结果由服务端权威重算并写回
  const handleRerollGrowth = (monsterId: string, lock: number[]) => {
    const dto: GrowthRerollDto = { monsterId, lock, seed: Math.floor(Math.random() * 2_000_000_000), clientChecksum: '' };
    dto.clientChecksum = checksum([dto.monsterId, lock.join(','), dto.seed].join('|'));
    return withPanelOp(() => api.rerollGrowth(dto), '个体洗练失败');
  };
  const handleSetAbility = (monsterId: string, ability: AbilityId) => {
    const dto: GrowthAbilityDto = { monsterId, ability };
    return withPanelOp(() => api.setGrowthAbility(dto), '特性切换失败');
  };
  const handleResetSkills = (monsterId: string) =>
    withPanelOp(() => api.resetGrowthSkills({ monsterId }), '技能回忆失败');
  const handleInteractBond = (monsterId: string, action: BondInteractDto['action'], onDone?: (line: string, gained: number) => void) => {
    const eng = engineRef.current;
    if (!eng || panelBusy) return;
    setPanelBusy(true);
    api.interactBond({ monsterId, action }).then(r => {
      if (!r.ok || !r.result) { showToast(r.message || '互动失败'); return; }
      eng.applySave(r.result.data, r.result.version);
      onDone?.(r.result.line, r.result.gained);
      showToast(r.result.message);
    }).catch((e: any) => showToast('互动失败: ' + e.message))
      .finally(() => setPanelBusy(false));
  };

  // 副本探索：生成种子与校验和，交服务端权威判定；命中精灵则暂存遭遇并同步存档
  const handleExplore = useCallback(async () => {
    const eng = engineRef.current;
    if (!eng) return null;
    const exploreId = `ex_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const seed = Math.floor(Math.random() * 2_000_000_000);
    const dto: ExploreDto = { exploreId, dungeonId: currentDungeon.current, seed, clientChecksum: '' };
    const payload = [dto.exploreId, dto.dungeonId, dto.seed].join('|');
    dto.clientChecksum = checksum(payload);
    const r = await api.explore(dto);
    if (!r.ok || !r.result) { showToast(r.message || '探索失败'); return null; }
    const res = r.result;
    eng.applySave(res.data, res.version);
    if (res.kind === 'monster' && res.encounter) {
      pendingBattle.current = { species: res.encounter.species, level: res.encounter.level, bossId: res.encounter.bossId, dungeonId: currentDungeon.current };
    }
    const rewardName = res.reward ? `${res.reward.name}×${res.reward.amount}` : undefined;
    return { kind: res.kind, text: res.text, rewardName };
  }, [showToast]);

  // 探索命中精灵后进入战斗（DungeonScene 延时回调）
  const handleExploreBattle = useCallback(() => {
    const eng = engineRef.current;
    const enc = pendingBattle.current;
    pendingBattle.current = null;
    if (!eng || !enc) return;
    if (!eng.save.team.some(m => m.hp > 0)) {
      showToast('你还没有可出战的伙伴，请先选择初始精灵！');
      setStage('home');
      return;
    }
    eng.startBattle(enc.species, enc.level, enc.bossId, enc.dungeonId);
    prevScene.current = 'battle'; // 避免 onUpdate 首帧误判为战斗结束
    audio.setBgm('battle');
  }, [showToast]);

  // 战斗显示只依赖引擎场景（真实玩法从副本探索触发；调试钩子从任意界面触发也能显示）
  const inBattle = engineState?.scene === 'battle' || engineState?.scene === 'summon';
  const engSave = engineRef.current?.save;

  return (
    <div id="app">
      <div className={'stage' + (stage === 'title' ? ' title-stage' : '')}>
        <div className={'frame' + (stage === 'home' ? ' home' : '') + (stage === 'dungeons' ? ' dungeons' : '')
          + (inBattle ? ' battle-bg-wrap' : '') + (stage === 'title' ? ' title-frame' : '')
          + (dialog.length > 0 ? ' dialog-active' : '')}>
          {/* 菜单按钮：游戏画面内右上角 */}
          {(stage === 'home' || stage === 'dungeons' || stage === 'dungeon') && !inBattle &&
            <button className="menu-toggle menu-in-frame" onClick={() => setPauseOpen(true)} title="暂停菜单（Esc）" aria-label="打开暂停菜单">☰</button>}

          {/* 战斗背景：复用副本 AI 场景图 */}
          {inBattle && <div className="battle-bg" style={{ backgroundImage: 'url(/art/battle_bg_anime.png)' }} />}

          {stage === 'loading' && <div className="overlay center"><div className="center-note">正在连接冒险世界……</div></div>}

          {stage === 'title' && <TitleScreen characters={characters} account={account}
            onAccountSubmit={handleAccountSubmit} onPick={handlePickCharacter}
            onCreate={handleCreateCharacter} onDelete={handleDeleteCharacter}
            onSwitchAccount={handleSwitchAccount} onLegacyCreate={handleLegacyCreate} />}

          {stage === 'home' && !inBattle && engSave && <HomePanel save={engSave} claimable={claimableCount(engSave)}
            onExplore={() => setStage('dungeons')}
            onNavigate={(n) => {
              if (n === 'story') { setStoryOpen(true); return; } if (n === 'world') { setWorldOpen(true); return; }
              if (n === 'quest') { setQuestOpen(true); return; }
              if (n === 'shop') { setShopOpen(true); return; }
              setPanel(n);
            }} />}

          {stage === 'dungeons' && !inBattle && engSave && <DungeonSelect save={engSave}
            onBack={() => setStage('home')}
            onPick={(id) => { currentDungeon.current = id; setStage('dungeon'); setSceneTick(t => t + 1); }} />}

          {stage === 'dungeon' && engSave && !inBattle && <DungeonScene key={sceneTick} dungeon={currentDungeon.current}
            save={engSave} onExplore={handleExplore} onBattle={handleExploreBattle}
            onBack={() => setStage('dungeons')} />}

          {/* 左侧出战队伍栏：按队伍顺序展示 6 个槽位 */}
          {engSave && !inBattle && (stage === 'home' || stage === 'dungeon') &&
            <TeamRail save={engSave} onOpenTeam={() => setPanel('team')} />}

          {/* 世界天气徽章：时段 + 天气 + 轮换倒计时（服务端权威，战斗内由战斗面板天气条承载） */}
          {engSave && !inBattle && (stage === 'home' || stage === 'dungeons' || stage === 'dungeon') &&
            <WorldWeather />}

          {/* 2D 战斗特效层（平时透明不吃事件） */}
          <canvas ref={canvasRef} className="fx-canvas" />

          {/* 副本选择页有独立横幅，避免 HUD 徽章与返回按钮挤在一起 */}
          {stage === 'dungeon' && !inBattle && engSave && engineState &&
            <Hud save={engSave} mapName={undefined}
              claimable={claimableCount(engSave)} onOpenQuest={() => setQuestOpen(true)} showControls={false} />}

          {inBattle && engineState?.battle && <BattleUI battle={engineState.battle} onAction={battleAction}
            onSwitch={switchAlly} onUseItem={useBattleItem} save={engSave!}
            fxSpeed={engineState.battle.fxSpeed ?? 1}
            onFxSpeed={() => engineRef.current?.toggleFxSpeed()}
            onSkipFx={() => engineRef.current?.skipFx()} />}

          {panel && (stage === 'home' || stage === 'dungeons' || stage === 'dungeon') && engSave &&
            <Panel name={panel} save={engSave} onClose={() => setPanel(null)} busy={panelBusy}
              onReorder={handleReorder} onStore={handleStore} onRelease={handleRelease} onUseItem={handleUseItem}
              onLearnSkill={handleLearnSkill} onRerollGrowth={handleRerollGrowth}
              onSetAbility={handleSetAbility} onResetSkills={handleResetSkills}
              onInteractBond={handleInteractBond}
              onNavigate={(n) => {
                if (n === 'quest') { setPanel(null); setQuestOpen(true); }
                else if (n === 'shop') { setPanel(null); setShopOpen(true); }
                else setPanel(n);
              }} />}

          {questOpen && engSave && <QuestPanel save={engSave}
            onClose={() => setQuestOpen(false)} onClaim={handleClaim} claiming={claiming} />}

          {dailyOpen && engSave && <DailyPanel save={engSave}
            onClose={() => setDailyOpen(false)} onClaim={handleClaimDaily}
            onClaimWeekly={handleClaimWeekly} claiming={claiming} />}

          {arenaOpen && engSave && <ArenaPanel save={engSave}
            onClose={() => setArenaOpen(false)} onChallenge={handleArenaChallenge}
            onExchange={handleArenaExchange} onClaimSeason={handleClaimSeason}
            busy={panelBusy} claimingSeason={claimingSeason} />}

          {eggOpen && engSave && <EggPanel save={engSave}
            onClose={() => setEggOpen(false)} onHatch={handleHatch} hatching={hatching}
            onWarm={handleWarmEgg} warming={warming} />}

          {achievementOpen && engSave && <AchievementPanel save={engSave}
            onClose={() => setAchievementOpen(false)} onClaim={handleClaimAchievement} claiming={claiming} />}

          {worldOpen && engSave && <WorldPanel save={engSave} onClose={() => setWorldOpen(false)} />}

          {storyOpen && engSave && <StoryPanel save={engSave}
            onClose={() => setStoryOpen(false)} onRead={handleReadStory} reading={reading} />}

          {starterOpen && engSave && <StarterPanel gender={engSave.profile.gender}
            onChoose={handleChooseStarter} choosing={choosing} />}

          {shopOpen && engSave && <ShopPanel save={engSave}
            onBuy={handleBuy} buying={buying} onClose={() => setShopOpen(false)} />}

          {pauseOpen && engSave && <PauseMenu save={engSave}
            onClose={() => setPauseOpen(false)}
            onNavigate={(n) => { if (n === 'story') { setStoryOpen(true); return; } if (n === 'world') { setWorldOpen(true); return; } if (n === 'quest') { setQuestOpen(true); return; } if (n === 'daily') { setDailyOpen(true); return; } if (n === 'arena') { setArenaOpen(true); return; } if (n === 'egg') { setEggOpen(true); return; } if (n === 'achievement') { setAchievementOpen(true); return; } setPanel(n); }}
            onOpenQuest={() => setQuestOpen(true)}
            onOpenDaily={() => setDailyOpen(true)}
            onOpenArena={() => setArenaOpen(true)}
            dailyClaimable={dailyClaimableCount(engSave)}
            weeklyClaimable={weeklyClaimableCount(engSave)}
            onOpenEgg={() => setEggOpen(true)}
            eggReady={readyEggCount(engSave)}
            onOpenAchievement={() => setAchievementOpen(true)}
            achievementClaimable={claimableAchievementCount(engSave)}
            onOpenStory={() => setStoryOpen(true)}
            onOpenShop={() => setShopOpen(true)}
            onExit={handleExit} />}

          {dialog.length > 0 && <Dialog lines={dialog} onNext={() => setDialog(d => d.slice(1))}
            portrait={dialogPortrait || (dialogSpeaker ? undefined : portraitOf(engSave?.profile.gender || 'male'))}
            speaker={dialogSpeaker} scene={dialogScene}
            onDone={() => { dialogDone?.(); setDialogDone(null); setDialogPortrait(undefined); setDialogScene(undefined); }} />}
          {toast && <Toast text={toast}
            docked={!!(panel || questOpen || dailyOpen || arenaOpen || achievementOpen || worldOpen || storyOpen || starterOpen || shopOpen || pauseOpen)} />}
        </div>

        {/* 玩法说明与品牌页脚已移除：纵向空间全部留给游戏画框。
            教程内置在 ☰ 暂停菜单 → 说明（Panel help 视图，12 条完整指引）。 */}
      </div>
    </div>
  );
}
