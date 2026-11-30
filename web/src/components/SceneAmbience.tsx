import React from 'react';

/** 场景氛围层：漂浮光点 / 缓慢云影 / 柔和光束，让静态 AI 村庄图"活"起来。
 *  纯装饰——全部 pointer-events:none + aria-hidden，不吃热点点击、不堆信息栏；
 *  位置由固定数组决定（不用 Math.random），保证每帧稳定不闪烁。 */
const MOTES = [
  { x: 12, y: 78, s: 4, d: 0.0, dur: 9.5 },
  { x: 24, y: 62, s: 3, d: 1.4, dur: 11.0 },
  { x: 35, y: 84, s: 5, d: 2.8, dur: 8.5 },
  { x: 46, y: 70, s: 3, d: 0.7, dur: 10.5 },
  { x: 58, y: 88, s: 4, d: 3.6, dur: 9.0 },
  { x: 68, y: 64, s: 3, d: 1.9, dur: 12.0 },
  { x: 79, y: 80, s: 5, d: 2.2, dur: 10.0 },
  { x: 90, y: 68, s: 3, d: 0.3, dur: 11.5 },
  { x: 18, y: 46, s: 3, d: 4.1, dur: 13.0 },
  { x: 52, y: 52, s: 4, d: 3.2, dur: 12.5 },
  { x: 74, y: 42, s: 3, d: 4.8, dur: 14.0 },
  { x: 86, y: 54, s: 3, d: 5.4, dur: 13.5 }
];

export default function SceneAmbience() {
  return <div className="scene-ambience" aria-hidden="true">
    <span className="amb-sunbeam" />
    <span className="amb-cloud amb-cloud-a" />
    <span className="amb-cloud amb-cloud-b" />
    <span className="amb-shimmer" />
    {MOTES.map((m, i) => <span key={i}
      className={'amb-mote' + (i % 3 === 0 ? ' amb-warm' : '')}
      style={{ left: m.x + '%', top: m.y + '%', width: m.s, height: m.s,
        animationDelay: m.d + 's', animationDuration: m.dur + 's' }} />)}
  </div>;
}
