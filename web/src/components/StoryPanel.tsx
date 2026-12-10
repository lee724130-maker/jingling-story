import React from 'react';
import type { SaveData } from '@shared/types';
import { allStoryViews, storyReadCount, STORY_CHAPTERS, type StoryView } from '@shared/story';

function rewardText(v: StoryView): string {
  const r = v.reward, parts: string[] = [];
  if (r.coins) parts.push(`◈ ${r.coins}`);
  if (r.ball) parts.push(`灵兽球 ×${r.ball}`);
  if (r.ball_good) parts.push(`高级灵球 ×${r.ball_good}`);
  if (r.ball_best) parts.push(`顶级灵球 ×${r.ball_best}`);
  if (r.fairy_ball) parts.push(`妖精球 ×${r.fairy_ball}`);
  if (r.fairy_ball_good) parts.push(`高级妖球 ×${r.fairy_ball_good}`);
  if (r.fairy_ball_best) parts.push(`顶级妖球 ×${r.fairy_ball_best}`);
  if (r.herb) parts.push(`活力草 ×${r.herb}`);
  return parts.join(' · ') || '无';
}

/** 主线剧情面板：章节列表 + 解锁状态 + 阅读入口。
 *  点击「阅读本章」后由 App 播放多段对话，读完调用服务端权威推进并发奖。 */
export default function StoryPanel({ save, onClose, onRead, reading }: {
  save: SaveData;
  onClose: () => void;
  onRead: (chapter: StoryView) => void;
  reading: string | null;
}) {
  const views = allStoryViews(save);
  const readCount = storyReadCount(save);
  const next = views.find(v => v.unlocked && !v.read);

  return <div className="overlay panel">
    <div className="panel-box story-panel compact">
      <div className="panel-head">
        <h2>主线剧情 <span style={{fontSize:12,color:'var(--muted)',fontWeight:400}}>{readCount}/{STORY_CHAPTERS.length} 已阅</span></h2>
        <button className="iconbtn" onClick={onClose}>×</button>
      </div>
      <div className="panel-body">
        <div className="panel-split ps-two">
          <div className="ps-col ps-side">
            <div className="ps-label">章节导航</div>
            <div className="quest-intro">
          跟随青芽村伙伴的脚步，重走这段冒险的起点。每章剧情读完后由服务端记录进度并发放奖励，
          {next ? `下一章：${next.title}` : readCount === STORY_CHAPTERS.length ? '主线剧情已全部读完。' : '继续冒险以解锁后续章节。'}
        </div>
        <div className="ps-stat"><span>已阅读</span><b>{readCount}/{STORY_CHAPTERS.length}</b></div>
        <div className="ps-hint">每章读完后由服务端记录进度并权威发放奖励。</div>
          </div>
          <div className="ps-col ps-scroll">
        <div className="story-list">
          {views.map(v => {
            const state = v.read ? 'read' : v.unlocked ? 'ready' : 'locked';
            return <div key={v.id} className={'story-card ' + state}>
              <div className="story-card-head">
                <div className="story-stage">CH {String(v.stage).padStart(2, '0')}</div>
                <div className="story-title">{v.title}</div>
                {v.read && <span className="quest-tag done">已阅读</span>}
                {!v.read && v.unlocked && <span className="quest-tag ready">可阅读</span>}
                {!v.unlocked && <span className="quest-tag" style={{color:'var(--muted)',background:'#f1ecdf'}}>未解锁</span>}
              </div>
              <div className="story-speaker">{v.subtitle}</div>
              <div className="story-req">{v.read ? '已完成 · 奖励已领取' : v.unlocked ? '条件已达成，点击阅读本章' : '🔒 ' + v.requireText}</div>
              <div className="story-bottom">
                <span className="story-reward">奖励：{rewardText(v)}</span>
                {!v.read && v.unlocked &&
                  <button className="quest-claim" disabled={reading === v.id}
                    onClick={() => onRead(v)}>{reading === v.id ? '准备中…' : '阅读本章 ▸'}</button>}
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
