import React, { useState } from 'react';
import type { SaveData } from '@shared/types';
import { audio } from '../game/audio';
import PauseIcon, { type PauseIconName } from './PauseIcons';

const VOL_STEPS = [0.3, 0.6, 1];

/** 右上角暂停菜单：设置 + 全部功能入口 + 退出登录 */
export default function PauseMenu({ save, onClose, onNavigate, onOpenQuest, onOpenDaily, onOpenArena, dailyClaimable, weeklyClaimable, onOpenEgg, eggReady, onOpenAchievement, achievementClaimable, onOpenStory, onOpenShop, onExit }: {
  save: SaveData;
  onClose: () => void;
  onNavigate: (n: string) => void;
  onOpenQuest: () => void;
  onOpenDaily: () => void;
  onOpenArena: () => void;
  dailyClaimable: number;
  weeklyClaimable: number;
  onOpenEgg: () => void;
  eggReady: number;
  onOpenAchievement: () => void;
  achievementClaimable: number;
  onOpenStory: () => void;
  onOpenShop: () => void;
  onExit: () => void;
}) {
  const [muted, setMuted] = useState(audio.muted);
  const [volIdx, setVolIdx] = useState(() => {
    const i = VOL_STEPS.indexOf(audio.volume);
    return i >= 0 ? i : 1;
  });

  const toggleMute = () => { audio.unlock(); setMuted(audio.toggleMute()); };
  const cycleVolume = () => {
    audio.unlock();
    const next = (volIdx + 1) % VOL_STEPS.length;
    setVolIdx(next); audio.setVolume(VOL_STEPS[next]);
    if (muted) { audio.setMuted(false); setMuted(false); }
    audio.play('click');
  };

  // 所有功能入口（点哪个就关掉菜单、打开对应面板）
  const go = (fn: () => void) => { onClose(); fn(); };
  const entries: { icon: PauseIconName; key: string; label: string; sub: string; act: () => void }[] = [
    { icon: 'profile', key: 'profile', label: '名片', sub: '训练师名片 · 形象战绩进度', act: () => onNavigate('profile') },
    { icon: 'team', key: 'team', label: '队伍', sub: '队伍与仓库 · 切换出战精灵', act: () => onNavigate('team') },
    { icon: 'bag', key: 'bag', label: '背包', sub: '背包 · 灵兽球活力草', act: () => onNavigate('bag') },
    { icon: 'dex', key: 'dex', label: '图鉴', sub: `精灵图鉴 · ${save.pokedex.caught.length} 已捕获`, act: () => onNavigate('dex') },
    { icon: 'story', key: 'story', label: '主线', sub: '主线剧情 · 章节回顾', act: onOpenStory },
    { icon: 'world', key: 'world', label: '世界志', sub: '地域人物 · 设定图鉴', act: () => onNavigate('world') },
    { icon: 'quest', key: 'quest', label: '主线任务', sub: '冒险任务 · 领奖励', act: onOpenQuest },
    { icon: 'daily', key: 'daily', label: '每日任务', sub: (dailyClaimable + weeklyClaimable) > 0 ? `每日 · 每周 · ${dailyClaimable + weeklyClaimable} 项可领` : '每日任务 · 每周挑战', act: onOpenDaily },
    { icon: 'arena', key: 'arena', label: '竞技场', sub: '天空竞技场 · 挑战赢积分', act: onOpenArena },
    { icon: 'egg', key: 'egg', label: '孵化', sub: eggReady > 0 ? `精灵蛋 · ${eggReady} 枚可孵化` : '精灵蛋 · 探索推进孵化', act: onOpenEgg },
    { icon: 'achievement', key: 'achievement', label: '成就', sub: achievementClaimable > 0 ? `成就 · ${achievementClaimable} 项可领` : '成就 · 长期目标', act: onOpenAchievement },
    { icon: 'shop', key: 'shop', label: '商店', sub: '商店 · 购买道具', act: onOpenShop },
    { icon: 'save', key: 'save', label: '存档', sub: '存档管理 · 云端信息', act: () => onNavigate('save') },
    { icon: 'help', key: 'help', label: '说明', sub: '玩法说明 · 操作与规则', act: () => onNavigate('help') }
  ];

  return <div className="overlay pause-overlay" onClick={onClose}>
    <div className="pause-menu" onClick={e => e.stopPropagation()}>
      <div className="pause-head">
        <div>
          <h2><PauseIcon name="pause" className="pause-title-icon" />暂停菜单</h2>
          <div className="pause-user">{save.profile.name} · ◈ {save.resources.coins}</div>
        </div>
        <button className="iconbtn" onClick={onClose} aria-label="关闭菜单"><PauseIcon name="close" /></button>
      </div>

      <div className="pause-body">
        {/* 设置区：音效与音量（从底部状态条移入） */}
        <div className="pause-section-title">设置</div>
        <div className="pause-settings">
          <button className="pause-setting hud-audio" onClick={toggleMute}>
            <span className="ps-icon"><PauseIcon name={muted ? 'audioOff' : 'audioOn'} /></span>
            <span className="ps-text"><b>音效</b><small>{muted ? '已静音' : '已开启'}</small></span>
            <span className="ps-value">{muted ? '关' : '开'}</span>
          </button>
          <button className="pause-setting hud-vol" onClick={cycleVolume}>
            <span className="ps-icon"><PauseIcon name="volume" /></span>
            <span className="ps-text"><b>音量</b><small>点击切换档位</small></span>
            <span className="ps-value">{Math.round(VOL_STEPS[volIdx] * 100)}%</span>
          </button>
        </div>

        {/* 功能入口 */}
        <div className="pause-section-title">功能</div>
        <div className="pause-grid">
          {entries.map(e => (
            <button key={e.key} className={'pause-entry hud-menu-key' + (e.key === 'quest' ? ' hud-quest' : '') + (e.key === 'daily' && (dailyClaimable + weeklyClaimable) > 0 ? ' hud-quest' : '') + (e.key === 'achievement' && achievementClaimable > 0 ? ' hud-quest' : '')} data-menu={e.key} onClick={() => go(e.act)}>
              <span className="pe-icon"><PauseIcon name={e.icon} /></span>
              <span className="pe-label">{e.label}<small>{e.sub}</small></span>
            </button>
          ))}
        </div>

        {/* 退出 */}
        <button className="pause-exit" onClick={() => { onClose(); onExit(); }}>
          <PauseIcon name="exit" /><span>退出登录</span>
        </button>
      </div>
    </div>
  </div>;
}
