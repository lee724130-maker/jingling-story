import React, { useState } from 'react';
import type { SaveData } from '@shared/types';
import { allDailyViews, type DailyView } from '@shared/dailies';
import { allWeeklyViews, weeklyRemainMs, type WeeklyView } from '@shared/weekly';

type TaskView = DailyView | WeeklyView;

function rewardText(v: TaskView): string {
  const r = v.reward, parts: string[] = [];
  if (r.coins) parts.push(`◈ ${r.coins}`);
  if (r.ball) parts.push(`灵兽球 ×${r.ball}`);
  if (r.ball_good) parts.push(`优质球 ×${r.ball_good}`);
  if (r.ball_best) parts.push(`顶级球 ×${r.ball_best}`);
  if (r.herb) parts.push(`活力草 ×${r.herb}`);
  return parts.join(' · ');
}

/** 剩余时长文本：>1 天显示「X 天 Y 小时」，否则「X 小时 Y 分」 */
function fmtRemain(ms: number): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h >= 24) return `${Math.floor(h / 24)} 天 ${h % 24} 小时`;
  return `${h} 小时 ${m} 分`;
}

/** 距离次日 0 点的倒计时（每分钟刷新由 App 的 save 更新驱动） */
function dailyTimeLeft(): string {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  return fmtRemain(Math.max(0, end.getTime() - now.getTime()));
}

/** 任务面板：每日任务 + 每周挑战双页签，共用卡片与领取交互。 */
export default function DailyPanel({ save, onClose, onClaim, onClaimWeekly, claiming }: {
  save: SaveData;
  onClose: () => void;
  onClaim: (dailyId: string) => void;
  onClaimWeekly?: (weeklyId: string) => void;
  claiming: string | null;
}) {
  const [tab, setTab] = useState<'daily' | 'weekly'>('daily');
  const dailyViews = allDailyViews(save);
  const weeklyViews = allWeeklyViews(save);
  const isWeekly = tab === 'weekly';
  const views: TaskView[] = isWeekly ? weeklyViews : dailyViews;
  const doneCount = views.filter(v => v.claimed).length;
  const claimable = views.filter(v => v.complete && !v.claimed).length;
  const dailyClaimable = dailyViews.filter(v => v.complete && !v.claimed).length;
  const weeklyClaimable = weeklyViews.filter(v => v.complete && !v.claimed).length;
  const leftText = isWeekly ? fmtRemain(weeklyRemainMs()) : dailyTimeLeft();

  return <div className="overlay panel">
    <div className="panel-box compact">
      <div className="panel-head">
        <h2>{isWeekly ? '每周挑战' : '每日任务'}{' '}
          <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>{doneCount}/{views.length} 已领取</span>
        </h2>
        <button className="iconbtn" onClick={onClose}>×</button>
      </div>
      <div className="panel-body">
        <div className="panel-split ps-two">
          <div className="ps-col ps-side">
            <div className="ps-label">任务分类</div>
            <div className="task-tabs">
          <button className={'task-tab' + (!isWeekly ? ' active' : '')} onClick={() => setTab('daily')}>
            每日任务{dailyClaimable > 0 && <i className="task-dot" />}
          </button>
          <button className={'task-tab' + (isWeekly ? ' active' : '')} onClick={() => setTab('weekly')}>
            每周挑战{weeklyClaimable > 0 && <i className="task-dot" />}
          </button>
        </div>
        <div className="quest-intro">
          {isWeekly
            ? <>每周一 0 点重置，整周累计。距重置还有 <b>{leftText}</b>。{claimable > 0 ? `当前有 ${claimable} 项可领取！` : ''}</>
            : <>每天 0 点重置，进度自动记录。距重置还有 <b>{leftText}</b>。{claimable > 0 ? `当前有 ${claimable} 项可领取！` : ''}</>}
        </div>
        <div className="ps-stat"><span>已领取</span><b>{doneCount}/{views.length}</b></div>
        <div className="ps-stat"><span>可领取</span><b>{claimable}</b></div>
        <div className="ps-hint">进度由服务端自动记录，按期重置、每项限领一次。</div>
          </div>
          <div className="ps-col ps-scroll">
        <div className="quest-list">
          {views.map(v => {
            const pct = Math.min(100, Math.round(v.progress / v.goal * 100));
            return <div key={v.id} className={'quest-card' + (v.claimed ? ' claimed' : v.complete ? ' ready' : '')}>
              <div className="quest-top">
                <div className="quest-stage">{isWeekly ? '每周' : '每日'}</div>
                <div className="quest-title">{v.title}</div>
                {v.claimed && <span className="quest-tag done">已领取</span>}
                {!v.claimed && v.complete && <span className="quest-tag ready">可领取</span>}
              </div>
              <div className="quest-desc">{v.desc}</div>
              <div className="quest-bar"><i style={{ width: pct + '%' }} /></div>
              <div className="quest-bottom">
                <span className="quest-progress">{v.progress} / {v.goal}</span>
                <span className="quest-reward">奖励：{rewardText(v)}</span>
                {!v.claimed && v.complete &&
                  <button className="quest-claim" disabled={claiming === v.id}
                    onClick={() => (isWeekly ? onClaimWeekly?.(v.id) : onClaim(v.id))}>
                    {claiming === v.id ? '领取中…' : '领取'}
                  </button>}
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
