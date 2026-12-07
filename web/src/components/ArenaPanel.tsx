import React from 'react';
import type { SaveData } from '@shared/types';
import { arenaView, type ArenaView } from '@shared/arena';
import { MONSTERS, TYPES } from '../game/config';
import SpiritArt from './SpiritArt';

const TIER_LABEL: Record<string, string> = { novice: '新秀', adept: '好手', master: '大师' };

function rewardText(r: ArenaView['shop'][number]['reward']): string {
  const parts: string[] = [];
  if (r.coins) parts.push(`◈ ${r.coins}`);
  if (r.ball) parts.push(`灵兽球 ×${r.ball}`);
  if (r.ball_good) parts.push(`优质球 ×${r.ball_good}`);
  if (r.ball_best) parts.push(`大师球 ×${r.ball_best}`);
  if (r.herb) parts.push(`活力草 ×${r.herb}`);
  if (r.egg) parts.push('精灵蛋 ×1');
  return parts.join(' · ');
}

export default function ArenaPanel({ save, onClose, onChallenge, onExchange, busy }: {
  save: SaveData;
  onClose: () => void;
  onChallenge: (opponentId: string) => void;
  onExchange: (itemId: string) => void;
  busy: boolean;
}) {
  const v = arenaView(save);
  const exhausted = v.remaining <= 0;

  return <div className="overlay panel">
    <div className="panel-box arena-box">
      <div className="panel-head">
        <h2>天空竞技场 <span style={{fontSize:12,color:'var(--muted)',fontWeight:400}}>每日 {v.limit} 次挑战</span></h2>
        <button className="iconbtn" onClick={onClose}>×</button>
      </div>
      <div className="panel-body arena-body">
        <div className="arena-summary">
          <div className="arena-stat"><span>竞技积分</span><b>{v.points}</b></div>
          <div className="arena-stat"><span>胜 / 负</span><b>{v.wins} / {v.losses}</b></div>
          <div className="arena-stat"><span>今日剩余</span><b>{v.remaining} 次</b></div>
        </div>
        <div className="arena-intro">{exhausted ? '今日挑战次数已用完，明天再来吧。' : '选择一位对手发起挑战，胜利赢得积分，落败也有安慰分。对手为预设流派强者，随时可战。'}</div>

        <h3 className="arena-subtitle">挑战对手</h3>
        <div className="arena-opponents">
          {v.opponents.map(o => {
            const type = TYPES[MONSTERS[o.species]?.type];
            return <div key={o.id} className={'arena-opp tier-' + o.tier}>
              <div className="arena-opp-art"><SpiritArt species={o.species} size={56} /></div>
              <div className="arena-opp-info">
                <div className="arena-opp-name">{o.name} <span className="arena-opp-title" style={{color: type?.color}}>{o.title}</span></div>
                <div className="arena-opp-desc">{o.desc} · Lv.{o.level} · {TIER_LABEL[o.tier]}</div>
                <div className="arena-opp-pts">胜 +{o.winPoints} / 负 +{o.losePoints} 积分</div>
              </div>
              <button className="arena-challenge" disabled={busy || exhausted}
                onClick={() => onChallenge(o.id)}>{busy ? '…' : '挑战'}</button>
            </div>;
          })}
        </div>

        <h3 className="arena-subtitle">积分商店</h3>
        <div className="arena-shop">
          {v.shop.map(item => {
            const afford = v.points >= item.cost;
            return <div key={item.id} className={'arena-shop-item' + (afford ? '' : ' poor')}>
              <div className="arena-shop-name">{item.name}</div>
              <div className="arena-shop-desc">{item.desc} · {rewardText(item.reward)}</div>
              <button className="arena-buy" disabled={busy || !afford}
                onClick={() => onExchange(item.id)}>{item.cost} 分</button>
            </div>;
          })}
        </div>
      </div>
    </div>
  </div>;
}
