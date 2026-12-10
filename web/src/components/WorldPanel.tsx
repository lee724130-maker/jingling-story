import React, { useState } from 'react';
import type { SaveData } from '@shared/types';
import {
  LORE_CATEGORIES, loreViews, type LoreCategory, type LoreView
} from '@shared/lore';

/** 世界志：地区 / 人物 / 族群 / 传说的设定图鉴。解锁条件从权威存档推导，纯展示不写存档。 */
export default function WorldPanel({ save, onClose }: { save: SaveData; onClose: () => void }) {
  const [tab, setTab] = useState<LoreCategory | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const views = loreViews(save);
  const unlocked = views.filter(v => v.unlocked).length;
  const filtered = tab === 'all' ? views : views.filter(v => v.category === tab);
  const selected = views.find(v => v.id === selectedId) || null;

  return <div className="overlay panel">
    <div className="panel-box world-panel compact">
      <div className="panel-head">
        <h2>世界志 <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>
          {unlocked}/{views.length} 已解锁</span></h2>
        <button className="iconbtn" onClick={onClose}>×</button>
      </div>
      <div className="panel-body">
        <div className="panel-split ps-two">
          <div className="ps-col ps-side">
            <div className="ps-label">世界档案</div>
            <div className="quest-intro">
          青芽村的风、两座道馆的雷与火、妖精秘境的花月星——走过的每一步都会让这段世界记录更加完整。
          继续冒险，解锁更多地域、人物与传说。
        </div>
        <div className="world-tabs">
          <button className={'world-tab' + (tab === 'all' ? ' active' : '')} onClick={() => setTab('all')}>全部</button>
          {(Object.keys(LORE_CATEGORIES) as LoreCategory[]).map(c =>
            <button key={c} className={'world-tab' + (tab === c ? ' active' : '')}
              style={{ ['--cat-color' as any]: LORE_CATEGORIES[c].color }}
              onClick={() => setTab(c)}>{LORE_CATEGORIES[c].icon} {LORE_CATEGORIES[c].name}</button>)}
        </div>
        <div className="ps-stat"><span>已解锁</span><b>{unlocked}/{views.length}</b></div>
        <div className="ps-stat"><span>当前筛选</span><b>{filtered.length} 条</b></div>
        <div className="ps-hint">点击卡片查看词条详情；未解锁条目会显示解锁条件。</div>
          </div>
          <div className="ps-col ps-scroll">
        <div className="world-grid">
          {filtered.map(v => {
            const cat = LORE_CATEGORIES[v.category];
            return <button key={v.id} className={'world-card' + (v.unlocked ? '' : ' locked')}
              style={{ ['--cat-color' as any]: cat.color }} onClick={() => v.unlocked && setSelectedId(v.id)}>
              <span className="world-card-icon">{v.unlocked ? v.icon : '🔒'}</span>
              <span className="world-card-main">
                <b>{v.unlocked ? v.title : '???'}</b>
                <small>{v.unlocked ? v.subtitle : v.require.text}</small>
              </span>
              {v.unlocked && <span className="world-card-arrow">▸</span>}
            </button>;
          })}
        </div>
          </div>
        </div>
      </div>
    </div>

    {selected && <WorldDetail entry={selected} onClose={() => setSelectedId(null)} />}
  </div>;
}

function WorldDetail({ entry, onClose }: { entry: LoreView; onClose: () => void }) {
  const cat = LORE_CATEGORIES[entry.category];
  return <div className="world-detail-overlay" onClick={onClose}>
    <div className="world-detail" style={{ ['--cat-color' as any]: cat.color }} onClick={e => e.stopPropagation()}>
      <button className="iconbtn world-detail-close" onClick={onClose}>×</button>
      <div className="world-detail-art" style={entry.art
        ? { backgroundImage: `url(${entry.art})` } : undefined}>
        <span>{entry.icon}</span>
      </div>
      <div className="world-detail-body">
        <div className="world-detail-cat">{cat.icon} {cat.name}</div>
        <h3>{entry.title}</h3>
        <div className="world-detail-sub">{entry.subtitle}</div>
        {entry.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
    </div>
  </div>;
}
