import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { DAY_PHASES, WEATHERS, TYPES, type DayPhaseId, type WeatherId } from '../game/config';
import { dayPhaseAt, worldWeatherAt, weatherRemainMs, weatherHitMult } from '@shared/rules';

/** 剩余时间：>1 小时显示「X 小时 Y 分」，否则 mm:ss 走秒。 */
function fmtRemain(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60), s = total % 60;
  if (m >= 60) return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** 世界天气徽章：时段 + 天气 + 下次轮换倒计时。
 *  - 展示以服务端 /api/game/world 为权威；拉到之前用本地同源纯函数先渲染，不会空白。
 *  - 服务端给的 nextChangeAt 之前沿用服务端天气，之后本地重算（时钟偏差也不会提前跳变）。
 *  - 每分钟重拉一次接口，跨周期时由服务端确认，避免长时间挂机后漂移。 */
export default function WorldWeather({ inline = false }: { inline?: boolean }) {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [server, setServer] = useState<{ weather: WeatherId; nextChangeAt: number; phase: DayPhaseId } | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const pull = () => {
      api.worldState().then(w => {
        if (!mounted.current || !w) return;
        setOffset(w.ts - Date.now());
        setServer({ weather: w.weather as WeatherId, nextChangeAt: w.nextChangeAt, phase: w.phase as DayPhaseId });
      });
    };
    pull();
    const poll = window.setInterval(pull, 60_000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { mounted.current = false; window.clearInterval(poll); window.clearInterval(tick); };
  }, []);

  const ts = now + offset;
  const phaseId: DayPhaseId = dayPhaseAt(ts);
  const phase = DAY_PHASES[phaseId];
  // 服务端权威优先：未到 nextChangeAt 就沿用服务端天气
  const weatherId: WeatherId = server && ts < server.nextChangeAt ? server.weather : worldWeatherAt(ts);
  const w = WEATHERS[weatherId];
  const remain = weatherRemainMs(ts);
  const hit = weatherHitMult(weatherId);
  const boosts = Object.entries(w.boost || {}) as [string, number][];

  return <div className={'world-weather' + (inline ? ' ww-inline' : '')}
    style={{ ['--wp-color' as any]: phase.color, ['--wp-light' as any]: phase.light }}>
    <button className={'ww-chip' + (weatherId === 'clear' ? '' : ' ww-active')} onClick={() => setOpen(v => !v)}
      title={`${phase.name} · ${w.name}｜${w.desc}｜下次变化 ${fmtRemain(remain)} 后`}>
      <span className="ww-phase">{phase.icon}</span>
      <span className="ww-wicon" style={{ color: w.color }}>{w.icon}</span>
      <span className="ww-wname">{w.name}</span>
      <span className="ww-timer">{fmtRemain(remain)}</span>
    </button>
    {open && <div className="ww-pop">
      <div className="ww-pop-head">
        <span className="ww-pop-phase" style={{ color: phase.color }}>{phase.icon} {phase.name}</span>
        <span className="ww-pop-weather" style={{ color: w.color }}>{w.icon} {w.name}</span>
      </div>
      <div className="ww-pop-desc">{phase.desc}</div>
      <div className="ww-pop-desc">{w.tip || w.desc}</div>
      <div className="ww-pop-tags">
        {boosts.length === 0
          ? <span className="ww-tag ww-tag-neutral">无属性修正</span>
          : boosts.map(([t, mult]) =>
            <span key={t} className={'ww-tag ' + (mult >= 1 ? 'ww-up' : 'ww-down')}>
              {(TYPES as any)[t]?.name || t} ×{mult}
            </span>)}
        {hit !== 1 && <span className="ww-tag ww-down">命中 ×{hit}</span>}
      </div>
      <div className="ww-pop-foot">下次变化：{fmtRemain(remain)} 后</div>
    </div>}
  </div>;
}
