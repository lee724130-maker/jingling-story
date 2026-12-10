import React from 'react';
import type { SaveData } from '@shared/types';
import { EGGS, eggReady, eggStars, MAX_EGGS, WARM_STONE_ID, WARM_STONE_STEPS } from '@shared/eggs';

/** 孵化工坊：展示背包中的精灵蛋与孵化进度。
 *  进度由服务端按探索步数推进，这里只做展示与发起孵化/暖石加速请求。 */
export default function EggPanel({ save, onClose, onHatch, onWarm, hatching, warming }: {
  save: SaveData;
  onClose: () => void;
  onHatch: (eggUid: string) => void;
  onWarm: (eggUid: string) => void;
  hatching: string | null;
  warming: string | null;
}) {
  const eggs = save.eggs || [];
  const ready = eggs.filter(eggReady).length;
  const warmCount = save.bag?.[WARM_STONE_ID] || 0;

  return <div className="overlay panel">
    <div className="panel-box compact">
      <div className="panel-head">
        <h2>孵化工坊 <span style={{fontSize:12,color:'var(--muted)',fontWeight:400}}>{eggs.length}/{MAX_EGGS} 枚 · {ready} 枚可孵化</span></h2>
        <button className="iconbtn" onClick={onClose}>×</button>
      </div>
      <div className="panel-body">
        <div className="panel-split ps-two">
          <div className="ps-col ps-side">
            <div className="ps-label">孵化工坊</div>
            <div className="egg-intro">
              探索时有机会捡到精灵蛋，每次探索推进 1 步；也可在竞技场商店用积分兑换星辉蛋。孵化后精灵会进入<b>仓库</b>，可在队伍面板编入队伍。
              使用<b>暖石</b>可让一枚培育中的蛋立即推进 {WARM_STONE_STEPS} 步（当前持有 {warmCount} 颗）。
            </div>
            <div className="ps-stat"><span>持有蛋</span><b>{eggs.length}/{MAX_EGGS}</b></div>
            <div className="ps-stat"><span>可孵化</span><b>{ready}</b></div>
            <div className="ps-stat"><span>暖石</span><b>{warmCount}</b></div>
          </div>
          <div className="ps-col ps-scroll">
            {eggs.length === 0
          ? <div className="egg-empty">还没有精灵蛋。去副本里多探索几次吧，或许能捡到一枚。</div>
          : <div className="egg-grid">
              {eggs.map(e => {
                const def = EGGS[e.egg];
                const isReady = eggReady(e);
                const pct = Math.min(100, Math.round(e.steps / e.need * 100));
                return <div key={e.uid} className={'egg-card' + (isReady ? ' ready' : '')}>
                  <div className="egg-visual" style={{ ['--egg-color' as any]: def.color, ['--egg-light' as any]: def.light }}>
                    <span className="egg-shell"><i className="egg-spot s1" /><i className="egg-spot s2" /><i className="egg-spot s3" /></span>
                  </div>
                  <div className="egg-name">
                    {def.name}
                    <span className={'egg-rarity rarity-' + def.rarity} title={`稀有度 ${def.rarity} 星`}>{eggStars(def.rarity)}</span>
                  </div>
                  <div className="egg-desc">{def.desc}</div>
                  <div className="egg-bar"><i style={{ width: pct + '%' }} /></div>
                  <div className="egg-foot">
                    <span className="egg-progress">{e.steps} / {e.need} 步</span>
                    {isReady
                      ? <button className="egg-hatch" disabled={hatching === e.uid} onClick={() => onHatch(e.uid)}>
                          {hatching === e.uid ? '孵化中…' : '孵化'}
                        </button>
                      : <span className="egg-actions">
                          <span className="egg-wait">培育中…</span>
                          <button className="egg-warm" disabled={warming === e.uid || warmCount < 1}
                            title={warmCount < 1 ? '没有暖石，可在商店购买' : `使用暖石推进 ${WARM_STONE_STEPS} 步`}
                            onClick={() => onWarm(e.uid)}>
                            {warming === e.uid ? '加温中…' : `暖石 +${WARM_STONE_STEPS}`}
                          </button>
                        </span>}
                  </div>
                </div>;
              })}
            </div>}
          </div>
        </div>
      </div>
    </div>
  </div>;
}
