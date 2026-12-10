import React, { useState } from 'react';
import type { SaveData } from '@shared/types';
import {
  allAchievementViews, ACHIEVEMENT_CATEGORIES, TIER_LABEL, achievementRewardText,
  type AchievementCategory, type AchievementView
} from '@shared/achievements';

export default function AchievementPanel({ save, onClose, onClaim, claiming }: {
  save: SaveData;
  onClose: () => void;
  onClaim: (achievementId: string) => void;
  claiming: string | null;
}) {
  const views = allAchievementViews(save);
  const doneCount = views.filter(v => v.claimed).length;
  const claimable = views.filter(v => v.complete && !v.claimed).length;
  const [filter, setFilter] = useState<AchievementCategory | 'all'>('all');

  const shown = filter === 'all' ? views : views.filter(v => v.category === filter);

  return <div className="overlay panel">
    <div className="panel-box ach-panel compact">
      <div className="panel-head">
        <h2>成就 <span style={{fontSize:12,color:'var(--muted)',fontWeight:400}}>{doneCount}/{views.length} 已达成{claimable > 0 ? ` · ${claimable} 项可领取` : ''}</span></h2>
        <button className="iconbtn" onClick={onClose}>×</button>
      </div>
      <div className="panel-body">
        <div className="panel-split ps-two">
          <div className="ps-col ps-side">
            <div className="ps-label">成就分类</div>
            <div className="ach-intro">成就是贯穿冒险的长期目标，进度自动记录。分类查看并领取代币、精灵球与活力草奖励。</div>
        <div className="ach-filters">
          <button className={'ach-filter' + (filter === 'all' ? ' active' : '')} onClick={() => setFilter('all')}>全部</button>
          {ACHIEVEMENT_CATEGORIES.map(c => (
            <button key={c.key} className={'ach-filter' + (filter === c.key ? ' active' : '')} onClick={() => setFilter(c.key)}>{c.icon} {c.name}</button>
          ))}
        </div>
        <div className="ps-stat"><span>已达成</span><b>{doneCount}/{views.length}</b></div>
        <div className="ps-stat"><span>可领取</span><b>{claimable}</b></div>
        <div className="ps-stat"><span>当前筛选</span><b>{shown.length}</b></div>
          </div>
          <div className="ps-col ps-scroll">
        <div className="ach-list">
          {shown.map(v => {
            const pct = Math.min(100, Math.round(v.progress / v.goal * 100));
            return <div key={v.id} className={'ach-card tier-' + v.tier + (v.claimed ? ' claimed' : v.complete ? ' ready' : '')}>
              <div className={'ach-badge tier-' + v.tier}>
                <span className="ach-badge-inner">{v.tier === 'gold' ? '★' : v.tier === 'silver' ? '✦' : '✧'}</span>
                <span className="ach-badge-tier">{TIER_LABEL[v.tier]}</span>
              </div>
              <div className="ach-main">
                <div className="ach-top">
                  <div className="ach-title">{v.title}</div>
                  {v.claimed && <span className="ach-tag done">已领取</span>}
                  {!v.claimed && v.complete && <span className="ach-tag ready">可领取</span>}
                </div>
                <div className="ach-desc">{v.desc}</div>
                <div className="ach-bar"><i style={{width: pct + '%'}} /><span className="ach-bar-pct">{pct}%</span></div>
                <div className="ach-bottom">
                  <span className="ach-progress">{v.progress} / {v.goal}</span>
                  <span className="ach-reward">🎁 {achievementRewardText(v.reward)}</span>
                  {!v.claimed && v.complete &&
                    <button className="ach-claim" disabled={claiming === v.id}
                      onClick={() => onClaim(v.id)}>{claiming === v.id ? '领取中…' : '领取'}</button>}
                </div>
              </div>
            </div>;
          })}
        </div>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
