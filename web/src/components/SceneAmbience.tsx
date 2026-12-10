import React, { useEffect, useState } from 'react';
import { dayPhaseAt, worldWeatherAt } from '@shared/rules';
import type { DayPhaseId, WeatherId } from '../game/config';

/** 场景氛围层：漂浮光点 / 缓慢云影 / 柔和光束，让静态 AI 村庄图"活"起来。
 *  纯装饰——全部 pointer-events:none + aria-hidden，不吃热点点击、不堆信息栏；
 *  位置由固定数组决定（不用 Math.random），保证每帧稳定不闪烁。
 *  阶段 11 起跟随世界时段与天气：夜晚压暗+星点、黄昏偏橙、雨/雷暴落雨丝、沙暴扬尘、劲风横风线。 */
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

/** 雨丝 18 条：位置/延迟/时长由索引推导（固定不随机）。 */
const RAIN = Array.from({ length: 18 }, (_, i) => ({
  x: (i * 5.6 + 3) % 100, d: (i * 0.17) % 1.2, dur: 0.55 + ((i * 7) % 10) / 22
}));
/** 沙尘 14 颗：横向漂移。 */
const SANDS = Array.from({ length: 14 }, (_, i) => ({
  x: (i * 7.3 + 2) % 100, y: (i * 6.1 + 8) % 78, s: 2 + (i % 3), d: (i * 0.31) % 2.4, dur: 3.2 + ((i * 5) % 10) / 6
}));
/** 星点 16 颗：仅夜晚出现。 */
const STARS = Array.from({ length: 16 }, (_, i) => ({
  x: (i * 6.3 + 4) % 96, y: (i * 3.7 + 3) % 44, s: 1 + (i % 2), d: (i * 0.43) % 3
}));

export default function SceneAmbience() {
  const [tag, setTag] = useState(() => {
    const ts = Date.now();
    return dayPhaseAt(ts) + '|' + worldWeatherAt(ts);
  });

  // 30s 检查一次：时段/天气变了才重渲染，避免每秒刷新粒子
  useEffect(() => {
    const t = window.setInterval(() => {
      const ts = Date.now();
      const next = dayPhaseAt(ts) + '|' + worldWeatherAt(ts);
      setTag(prev => (prev === next ? prev : next));
    }, 30_000);
    return () => window.clearInterval(t);
  }, []);

  const [phase, weather] = tag.split('|') as [DayPhaseId, WeatherId];
  const rainy = weather === 'rain' || weather === 'storm';

  return <div className="scene-ambience" data-phase={phase} data-weather={weather} aria-hidden="true">
    <span className="amb-sunbeam" />
    <span className="amb-cloud amb-cloud-a" />
    <span className="amb-cloud amb-cloud-b" />
    <span className="amb-shimmer" />
    {phase === 'night' && STARS.map((s, i) => <span key={'st' + i} className="amb-star"
      style={{ left: s.x + '%', top: s.y + '%', width: s.s, height: s.s, animationDelay: s.d + 's' }} />)}
    {rainy && RAIN.map((r, i) => <span key={'rn' + i} className="amb-rain"
      style={{ left: r.x + '%', animationDelay: r.d + 's', animationDuration: r.dur + 's' }} />)}
    {weather === 'sand' && SANDS.map((s, i) => <span key={'sd' + i} className="amb-sand"
      style={{ left: s.x + '%', top: s.y + '%', width: s.s, height: s.s,
        animationDelay: s.d + 's', animationDuration: s.dur + 's' }} />)}
    {weather === 'wind' && <>
      <span className="amb-windline amb-wl-a" />
      <span className="amb-windline amb-wl-b" />
      <span className="amb-windline amb-wl-c" />
    </>}
    {MOTES.map((m, i) => <span key={i}
      className={'amb-mote' + (i % 3 === 0 ? ' amb-warm' : '')}
      style={{ left: m.x + '%', top: m.y + '%', width: m.s, height: m.s,
        animationDelay: m.d + 's', animationDuration: m.dur + 's' }} />)}
  </div>;
}
