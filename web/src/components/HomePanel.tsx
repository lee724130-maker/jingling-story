import React, { useState } from 'react';
import type { SaveData } from '@shared/types';
import { nextStoryChapter, storyReadCount, STORY_CHAPTERS } from '@shared/story';
import { MONSTERS, ART } from '../game/config';
import SceneAmbience from './SceneAmbience';

/** 视觉4.0 二次元角色主视觉 Hub：
 *  背景 = 黄昏场景（压暗虚化）；左侧 = 玩家全身立绘 + 伙伴精灵；
 *  右侧 = 玻璃拟态悬浮功能面板。保留 6 个 .scene-spot 的 data-key / spotEnter 动画 / 点击，
 *  以兼容既有视觉 E2E 与功能入口。 */
export default function HomePanel({ save, onExplore, onNavigate, claimable }: {
  save: SaveData;
  onExplore: () => void;
  onNavigate: (name: string) => void;
  claimable: number;
}) {
  const [active, setActive] = useState<string | null>(null);
  const storyNext = nextStoryChapter(save);
  const storyRead = storyReadCount(save);
  const gender = save.profile.gender === 'female' ? 'female' : 'male';
  const heroSrc = gender === 'female' ? ART.trainerFemaleB : ART.trainerMaleB;
  const teamCount = save.team.length;

  const spots = [
    { key: 'story', icon: '❖', label: '主线', sub: storyNext ? `下一章：${storyNext.title}` : `剧情 ${storyRead}/${STORY_CHAPTERS.length}`, kind: 'story', action: () => onNavigate('story'), dot: !!storyNext },
    { key: 'quest', icon: '⚑', label: '任务', sub: claimable > 0 ? `${claimable} 个可领奖` : '冒险目标', kind: 'quest', action: () => onNavigate('quest'), dot: claimable > 0 },
    { key: 'team', icon: '✦', label: '队伍', sub: `${teamCount} 只出战精灵`, kind: 'team', action: () => onNavigate('team') },
    { key: 'explore', icon: '⚔', label: '探索', sub: '前往副本抓精灵', kind: 'explore', action: onExplore, primary: true },
    { key: 'dex', icon: '▤', label: '图鉴', sub: `${save.pokedex.caught.length}/${Object.keys(MONSTERS).length} 已捕获`, kind: 'dex', action: () => onNavigate('dex') },
    { key: 'shop', icon: '◈', label: '商店', sub: '灵兽球 · 活力草', kind: 'shop', action: () => onNavigate('shop') }
  ];

  return <div className="home-scene home-scene-b" style={{ backgroundImage: `url(${ART.bgHomeB})` }}>
    <div className="scene-sky-fade" />
    <SceneAmbience />
    <div className="scene-ground-fade" />

    {/* 左侧：玩家立绘 + 伙伴精灵（角色主视觉） */}
    <div className="b-hero-zone">
      <div className="b-hero-glow" />
      <img className="b-home-hero" src={heroSrc} alt={gender === 'female' ? '女训练师' : '男训练师'} draggable={false} />
      <img className="b-home-companion" src={ART.companionFoxB} alt="伙伴精灵" draggable={false} />
      <div className="b-hero-name">
        <b>{save.profile.name}</b>
        <span>训练师 · Lv.{storyRead + 1}</span>
      </div>
    </div>

    {/* 顶部目标条 */}
    <div className="b-hub-objective">
      <span className="b-obj-tag">当前目标</span>
      <span className="b-obj-text">{storyNext ? `主线 · ${storyNext.title}` : '自由探索 · 捕捉与养成'}</span>
      {claimable > 0 && <span className="b-obj-badge">{claimable} 个奖励可领</span>}
    </div>

    {/* 右侧：玻璃拟态悬浮功能面板 */}
    <div className="b-hub-panel">
      <div className="b-hub-title">精灵物语 <span>冒险手册</span></div>
      <div className="b-spot-grid">
        {spots.map((s, i) => (
          <button key={s.key} data-key={s.key}
            className={'scene-spot' + (s.key === 'quest' ? ' hud-quest' : '') + (s.primary ? ' primary' : '') + (active === s.key ? ' active' : '')}
            style={{ animationDelay: (i * 0.09) + 's' }}
            onMouseEnter={() => setActive(s.key)} onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(s.key)} onBlur={() => setActive(null)}
            onClick={s.action} title={`${s.label} · ${s.sub}`}>
            <span className="spot-ring" />
            <span className="spot-icon"><span className="spot-glyph">{s.icon}</span>{s.dot && <i className="quest-dot" />}</span>
            <span className="spot-label">{s.label}</span>
            <span className="spot-tip"><b>{s.label}</b><em>{s.sub}</em></span>
          </button>
        ))}
      </div>
    </div>
  </div>;
}
