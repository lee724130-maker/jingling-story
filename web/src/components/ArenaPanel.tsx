import React, { useState } from 'react';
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

export default function ArenaPanel({ save, onClose, onChallenge, onExchange, onClaimSeason, busy, claimingSeason }: {
  save: SaveData;
  onClose: () => void;
  onChallenge: (opponentId: string) => void;
  onExchange: (itemId: string) => void;
  onClaimSeason: (milestoneId: string) => void;
  busy: boolean;
  claimingSeason: string | null;
}) {
  const v = arenaView(save);
  const exhausted = v.remaining <= 0;
  const [tab, setTab] = useState<'challenge' | 'season'>('challenge');

  return <div className="overlay panel">
    <div className="panel-box arena-box compact">
      <div className="panel-head">
        <h2>天空竞技场 <span style={{fontSize:12,color:'var(--muted)',fontWeight:400}}>每日 {v.limit} 次挑战</span></h2>
        <button className="iconbtn" onClick={onClose}>×</button>
      </div>
      <div className="panel-body arena-body">
        <div className="panel-split ps-two arena-split">
          {/* 左 30%：战绩总览 + 页签 + 说明 */}
          <div className="ps-col ps-side ps-arena-left">
            <div className="arena-summary">
              <div className="arena-stat"><span>竞技积分</span><b>{v.points}</b></div>
              <div className="arena-stat"><span>胜 / 负</span><b>{v.wins} / {v.losses}</b></div>
              <div className="arena-stat"><span>今日剩余</span><b>{v.remaining} 次</b></div>
            </div>
            <div className="arena-tabs">
              <button className={tab === 'challenge' ? 'active' : ''} onClick={() => setTab('challenge')}>挑战与商店</button>
              <button className={tab === 'season' ? 'active' : ''} onClick={() => setTab('season')}>赛季 · 周榜</button>
            </div>
            {tab === 'challenge' && <div className="arena-intro">{exhausted ? '今日挑战次数已用完，明天再来吧。' : '选择一位对手发起挑战，胜利赢得积分，落败也有安慰分。对手为预设流派强者，随时可战。'}</div>}
            <div className="ps-hint">积分可在右侧商店兑换球与道具；赛季每周一 0 点重置，里程碑奖励别忘领取。</div>
          </div>
          {/* 右 70%：挑战对手 / 赛季周榜 */}
          <div className="ps-col ps-scroll ps-arena-right">
            {tab === 'challenge' && <>
              <h3 className="arena-subtitle">挑战对手</h3>
              <div className="arena-opponents">
                {v.opponents.map(o => {
                  const type = TYPES[MONSTERS[o.species]?.type];
                  return <div key={o.id} className={'arena-opp tier-' + o.tier}>
                    <div className="arena-opp-art"><SpiritArt species={o.species} size={52} /></div>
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
            </>}

            {tab === 'season' && <>
              <div className="season-intro">
                赛季按自然周重置（每周一 0 点）。本周积分 <b>{v.season.points}</b> · 本周胜场 <b>{v.season.wins}</b> · 当前周榜第 <b>{v.rank}</b> 名。
                挑战获得积分会同时计入赛季，达成里程碑可领取额外奖励。
              </div>

              <h3 className="arena-subtitle">赛季里程碑</h3>
              <div className="season-milestones">
                {v.season.milestones.map(m => {
                  const reached = v.season.points >= m.points;
                  const claimed = v.season.claimed.includes(m.id);
                  return <div key={m.id} className={'season-milestone' + (claimed ? ' claimed' : reached ? ' reached' : '')}>
                    <div className="season-ms-info">
                      <div className="season-ms-title">{m.points} 赛季积分</div>
                      <div className="season-ms-desc">{m.desc}</div>
                    </div>
                    <button className="season-ms-claim" disabled={claimed || !reached || busy || claimingSeason === m.id}
                      onClick={() => onClaimSeason(m.id)}>
                      {claimed ? '已领取' : claimingSeason === m.id ? '领取中…' : reached ? '领取' : `${v.season.points}/${m.points}`}
                    </button>
                  </div>;
                })}
              </div>

              <h3 className="arena-subtitle">本周排行榜</h3>
              <div className="leaderboard">
                {v.leaderboard.map((e, i) => <div key={e.name + i} className={'leader-row' + (e.isPlayer ? ' me' : '')}>
                  <span className="leader-rank">{i + 1}</span>
                  <span className="leader-name">{e.name}{e.isPlayer && <em>（你）</em>}</span>
                  <span className="leader-wins">{e.wins} 胜</span>
                  <span className="leader-pts">{e.points} 分</span>
                </div>)}
              </div>
            </>}
          </div>
        </div>
      </div>
    </div>
  </div>;
}
