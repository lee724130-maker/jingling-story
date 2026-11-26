import React, { useState, useEffect } from 'react';
import type { SaveData, Monster, BallId, Race } from '@shared/types';
import type { BattleView } from '../game/engine';
import { MONSTERS, TYPES, SKILLS, BALLS, ITEMS, HEAL_ITEMS, ENERGY_ITEMS, STATUS_DEFS, CURE_ITEMS, isStatusId, speciesRace } from '../game/config';
import { captureRate, typeMultiplier, multiplierText } from '@shared/rules';
import SpiritArt from './SpiritArt';

const hpPct = (m: Monster) => Math.max(0, m.hp / m.maxHp * 100);
const hpColor = (pct: number) => pct < 25 ? '#b5478f' : pct < 50 ? '#e0a02c' : '#3fa878';
/** 选球菜单的固定顺序：先灵兽球系 3 档，再妖精球系 3 档 */
const BALL_ORDER: BallId[] = ['ball', 'ball_good', 'ball_best', 'fairy_ball', 'fairy_ball_good', 'fairy_ball_best'];
const HEAL_ORDER = ['herb_small', 'herb_medium', 'herb_large'];
const ENERGY_ORDER = ['energy_small', 'energy_medium', 'energy_large'];
const CURE_ORDER = ['cure_poison', 'cure_paralysis', 'cure_sleep'];
const owned = (save: SaveData, ids: string[]) => ids.reduce((n, id) => n + (save.bag[id] || 0), 0);

/** 战斗信息框：属性色顶条 + 右上精灵球角标 + 血量语义色条 */
function InfoBox({ m, side, boss }: { m: Monster; side: 'enemy' | 'ally'; boss?: BattleView['boss'] }) {
  const def = MONSTERS[m.species];
  const type = TYPES[def.type];
  const hp = hpPct(m);
  return <div className={'battle-info ' + (side === 'enemy' ? 'enemy-info' : 'ally-info') + (boss ? ' is-boss' : '') + (boss?.phase === 2 ? ' boss-rage' : '')}
    style={{ ['--type-color' as any]: type.color }}>
    <div className="bname">
      <SpiritArt species={m.species} size={30} />
      <span style={{ flex: 1 }}>{boss ? boss.name : def.name} <span style={{ color: type.color }}>[{type.name}]</span></span>
      {boss && <span className="boss-phase-tag">{boss.phase === 2 ? '狂暴' : '首领'}</span>}
      <span className="lv">Lv.{m.level} <b className={'gender ' + (m.gender === 'male' ? 'male' : 'female')}>{m.gender === 'male' ? '♂' : '♀'}</b></span>
    </div>
    <div className="hpbar"><div className="hpfill" style={{ width: hp + '%', background: hpColor(hp) }} /></div>
    <div className="hp-foot">
      <span className="hptext">{Math.max(0, m.hp)}/{m.maxHp}</span>
      {m.status && isStatusId(m.status) && <span className={'status-badge status-' + m.status}
        title={`${STATUS_DEFS[m.status].name} · ${STATUS_DEFS[m.status].desc} · 剩余 ${m.statusTurns || 0} 回合`}>
        {STATUS_DEFS[m.status].icon} {STATUS_DEFS[m.status].name} {m.statusTurns || 0}
      </span>}
    </div>
  </div>;
}

/** 换精灵弹窗：宝可梦式队伍选择，带编号 / 属性色球座 / HP 条 / 状态徽章 */
function SwitchScreen({ battle, save, onSwitch, onBack }: {
  battle: BattleView; save: SaveData; onSwitch: (i: number) => void; onBack: () => void;
}) {
  const currentId = battle.ally.id;
  const readyCount = save.team.filter(m => m.hp > 0 && m.id !== currentId).length;
  const deadCount = save.team.filter(m => m.hp <= 0).length;
  return <div className="switch-screen">
    <div className="switch-dialog">
      <div className="switch-head">
        <span className="switch-head-ball" />
        <div className="switch-head-title">
          <h3>切换出战精灵</h3>
          <p>换人消耗一回合 · 换上后对手会反击</p>
        </div>
        <button className="switch-close" onClick={onBack} title="返回战斗">×</button>
      </div>
      <div className="switch-summary">
        <span className="ss-item"><b>{save.team.length}</b> 队伍</span>
        <span className="ss-item ok"><b>{readyCount}</b> 可换</span>
        <span className="ss-item dead"><b>{deadCount}</b> 倒下</span>
        <span className="ss-tip">选一只继续战斗 ⇄</span>
      </div>
      <div className="switch-cards">
        {save.team.map((m, i) => {
          const def = MONSTERS[m.species];
          const t = TYPES[def.type];
          const isCurrent = m.id === currentId;
          const pct = hpPct(m);
          const dead = m.hp <= 0;
          return <button key={m.id}
            className={'switch-card' + (isCurrent ? ' current' : '') + (dead ? ' fainted' : '')}
            style={{ ['--type-color' as any]: t.color, ['--type-light' as any]: t.light }}
            disabled={dead || isCurrent || battle.locked} onClick={() => onSwitch(i)}>
            <span className="sc-no">No.{String(m.species).padStart(2, '0')}</span>
            <span className={'sc-status ' + (isCurrent ? 'cur' : dead ? 'down' : 'go')}>
              {isCurrent ? '★ 出战中' : dead ? '倒下' : '换上 ⇄'}
            </span>
            <div className="sc-body">
              <span className="sc-ball"><SpiritArt species={m.species} size={54} /></span>
              <span className="sc-meta">
                <span className="sc-name">{def.name} <em>[{t.name}]</em></span>
                <span className="sc-sub">Lv.{m.level} · {m.gender === 'male' ? '♂' : '♀'} · {m.nature}</span>
                <span className="sc-hp-row">
                  <span className="sc-hp"><i style={{ width: pct + '%', background: hpColor(pct) }} /></span>
                  <span className="sc-hp-num">{Math.max(0, m.hp)}/{m.maxHp}</span>
                </span>
              </span>
            </div>
          </button>;
        })}
      </div>
      <button className="switch-back" onClick={onBack}>← 返回战斗</button>
    </div>
  </div>;
}

/** 选球弹窗：与换精灵同款弹窗，6 档球按种族分组，显示对症捕获率与持有数 */
function BallScreen({ battle, save, onThrow, onBack }: {
  battle: BattleView; save: SaveData; onThrow: (id: BallId) => void; onBack: () => void;
}) {
  const enemyRace = speciesRace(battle.enemy.species);
  const total = owned(save, BALL_ORDER);
  return <div className="switch-screen">
    <div className="switch-dialog choice-dialog ball-dialog">
      <div className="switch-head">
        <span className="switch-head-ball" />
        <div className="switch-head-title">
          <h3>选择精灵球</h3>
          <p>对症球捕获率更高 · 血量越低越容易捕获</p>
        </div>
        <button className="switch-close" onClick={onBack} title="返回战斗">×</button>
      </div>
      <div className="switch-summary">
        <span className="ss-item"><b>{total}</b> 总球数</span>
        <span className="ss-item ok"><b>{save.bag[enemyRace === 'fairy' ? 'fairy_ball' : 'ball'] || 0}</b> 基础对症球</span>
        <span className="ss-item dead"><b>{Math.round(captureRate(battle.enemy.hp, battle.enemy.maxHp, 'ball', enemyRace) * 100)}%</b> 普通球当前概率</span>
        <span className="ss-tip">投球占用一回合 ⇄</span>
      </div>
      <div className="choice-groups">
        <div className="choice-group">
          <h4>◉ 灵兽球系 <small>抓灵兽种对症</small></h4>
          <div className="choice-grid">
            {BALL_ORDER.filter(id => !id.startsWith('fairy')).map(id => <BallPick key={id} id={id} save={save}
              battle={battle} enemyRace={enemyRace} onThrow={onThrow} />)}
          </div>
        </div>
        <div className="choice-group">
          <h4>✿ 妖精球系 <small>抓妖精种对症</small></h4>
          <div className="choice-grid">
            {BALL_ORDER.filter(id => id.startsWith('fairy')).map(id => <BallPick key={id} id={id} save={save}
              battle={battle} enemyRace={enemyRace} onThrow={onThrow} />)}
          </div>
        </div>
      </div>
      <button className="switch-back" onClick={onBack}>← 返回战斗</button>
    </div>
  </div>;
}

function BallPick({ id, save, battle, enemyRace, onThrow }: {
  id: BallId; save: SaveData; battle: BattleView; enemyRace: Race; onThrow: (id: BallId) => void;
}) {
  const ball = BALLS[id];
  const count = save.bag[id] || 0;
  const matched = ball.race === enemyRace;
  const rate = Math.round(captureRate(battle.enemy.hp, battle.enemy.maxHp, id, enemyRace) * 100);
  const series = id.startsWith('fairy') ? 'fairy' : 'beast';
  return <button className={'choice-pick ball-opt item-' + id + ' ball-' + series + ' tier-' + ball.tier + (matched ? ' matched' : '')}
    disabled={count <= 0 || battle.locked || battle.ballFx !== null} onClick={() => onThrow(id)}>
    <span className="pick-icon"><span className="ball-dot" /></span>
    <span className="pick-body">
      <b>{ball.name}</b>
      <small className={matched ? 'rate-hi' : 'rate-lo'}>{matched ? '对症' : '错配'} · 当前 {rate}%</small>
    </span>
    <em className="pick-count">×{count}</em>
  </button>;
}

/** 道具弹窗：活力草三档回血 + 精力草三档全技能补 PP */
function ItemScreen({ battle, save, onUse, onBack }: {
  battle: BattleView; save: SaveData; onUse: (id: string) => void; onBack: () => void;
}) {
  const [pending, setPending] = useState(false);
  const ally = battle.ally;
  const ppCur = (ally.skills || []).reduce((n, _, i) => n + (ally.pp?.[i] || 0), 0);
  const ppMax = (ally.skills || []).reduce((n, s) => n + (SKILLS[s]?.pp || 20), 0);
  const use = (id: string) => {
    if (pending) return;
    setPending(true);
    onBack();               // 先返回战斗画面，随后服务端权威使用道具
    onUse(id);
    setTimeout(() => setPending(false), 900);
  };
  return <div className="switch-screen">
    <div className="switch-dialog choice-dialog item-dialog">
      <div className="switch-head">
        <span className="switch-head-ball" />
        <div className="switch-head-title">
          <h3>使用道具</h3>
          <p>使用道具消耗一回合 · 对手会反击</p>
        </div>
        <button className="switch-close" onClick={onBack} title="返回战斗">×</button>
      </div>
      <div className="switch-summary">
        <span className="ss-item"><b>{Math.max(0, ally.hp)}/{ally.maxHp}</b> 当前 HP</span>
        <span className="ss-item ok"><b>{ppCur}/{ppMax}</b> 技能次数</span>
        <span className="ss-item"><b>{owned(save, [...HEAL_ORDER, ...ENERGY_ORDER, ...CURE_ORDER])}</b> 道具</span>
        <span className="ss-tip">精力草给全技能一起补充 ⇄</span>
      </div>
      <div className="choice-groups">
        <div className="choice-group">
          <h4>✿ 活力草系 <small>回复出战精灵生命</small></h4>
          <div className="choice-grid">
            {HEAL_ORDER.map(id => <ItemPick key={id} id={id} save={save} battle={battle}
              desc={`回复 ${HEAL_ITEMS[id]} HP`} kind="heal" onUse={use} />)}
          </div>
        </div>
        <div className="choice-group">
          <h4>✦ 精力草系 <small>全部技能各补次数（不超过上限）</small></h4>
          <div className="choice-grid">
            {ENERGY_ORDER.map(id => <ItemPick key={id} id={id} save={save} battle={battle}
              desc={`全技能各补 ${ENERGY_ITEMS[id]} 次`} kind="energy" onUse={use} />)}
          </div>
        </div>
        <div className="choice-group">
          <h4>✚ 状态解除 <small>解除当前异常状态</small></h4>
          <div className="choice-grid">
            {CURE_ORDER.map(id => <ItemPick key={id} id={id} save={save} battle={battle}
              desc={`解除${STATUS_DEFS[CURE_ITEMS[id]].name}`} kind="cure" onUse={use} />)}
          </div>
        </div>
      </div>
      <button className="switch-back" onClick={onBack}>← 返回战斗</button>
    </div>
  </div>;
}

function ItemPick({ id, save, battle, desc, kind, onUse }: {
  id: string; save: SaveData; battle: BattleView; desc: string; kind: 'heal' | 'energy' | 'cure'; onUse: (id: string) => void;
}) {
  const count = save.bag[id] || 0;
  return <button className={'choice-pick item-pick item-' + id + ' ' + kind}
    disabled={count <= 0 || pendingDisabled(battle)} onClick={() => onUse(id)}>
    <span className="pick-icon">{kind === 'heal' ? '✿' : kind === 'energy' ? '✦' : '✚'}</span>
    <span className="pick-body"><b>{(ITEMS as Record<string, { name: string }>)[id]?.name || id}</b><small>{desc}</small></span>
    <em className="pick-count">×{count}</em>
  </button>;
}
const pendingDisabled = (b: BattleView) => !!b.locked || b.ballFx !== null;

export default function BattleUI({ battle, onAction, onSwitch, onUseItem, save }: {
  battle: BattleView;
  onAction: (a: any, idx?: number, ballId?: BallId) => void;
  onSwitch: (idx: number) => void;
  onUseItem: (item: string) => void;
  save: SaveData;
}) {
  const ally = battle.ally, enemy = battle.enemy;
  const [showBossIntro, setShowBossIntro] = useState(false);
  useEffect(() => {
    if (!battle.boss) { setShowBossIntro(false); return; }
    setShowBossIntro(true);
    const t = setTimeout(() => setShowBossIntro(false), 2400);
    return () => clearTimeout(t);
  }, [battle.boss?.id]);
  const bannerType = battle.skillFx ? TYPES[battle.skillFx.type] : null;
  const aliveCount = save.team.filter(m => m.hp > 0).length;
  const lockCls = battle.locked || battle.ballFx ? ' battle-locked' : '';
  return (
    <div className="overlay battle">
      <div className="battle-layout">
        <div className="battle-left">
          <div className="battle-scene">
            {showBossIntro && battle.boss && <div className="boss-intro">⚡ {battle.boss.name} ⚡<br />道馆首领战 · 击败可获稀有奖励</div>}
            {battle.skillFx && battle.skillName && bannerType && (
              <div key={battle.skillFx.seq} className="skill-banner" style={{
                borderColor: bannerType.color,
                color: bannerType.color,
                background: bannerType.light + 'e8',
                textShadow: '0 1px 0 rgba(255,255,255,.9)'
              }}>{battle.skillName}</div>
            )}
            <InfoBox m={enemy} side="enemy" boss={battle.boss} />
            <InfoBox m={ally} side="ally" />
          </div>
          <div className="battle-msgbox">
            <span className="msg-avatar"><SpiritArt species={ally.species} size={44} /></span>
            <span className="msg-text">{battle.message}</span>
          </div>
          {/* 技能直接展示在主面板：显示威力与剩余次数，PP=0 置灰 */}
          <div className={'battle-skillbar battle-actions' + lockCls}>
            <div className="skillbar-head">
              <span className="skillbar-title">技能</span>
              <span className="skillbar-sub">{MONSTERS[ally.species].name} · Lv.{ally.level}</span>
              <span className="skillbar-tip">威力 / 剩余次数 · 用尽后用精力草补充</span>
            </div>
            <div className="skillbar-grid">
              {ally.skills.map((sid, i) => {
                const sk = SKILLS[sid];
                const t = TYPES[sk.type];
                const max = sk.pp || 20;
                const cur = ally.pp?.[i] ?? max;
                const empty = cur <= 0;
                const mult = typeMultiplier(sk.type, ally.species, enemy.species);
                const eff = multiplierText(mult);
                const effCls = mult >= 2 ? ' eff-super' : mult <= 0.5 ? ' eff-weak' : '';
                const statusTag = sk.status ? STATUS_DEFS[sk.status].icon : '';
                return <button key={i} className={'actbtn skill-btn' + (empty ? ' pp-empty' : '')}
                  style={{ ['--type-color' as any]: t.color, ['--type-light' as any]: t.light }}
                  disabled={empty} title={empty ? `${sk.name} 次数已用尽，使用精力草补充` :
                    `${sk.name}：威力 ${sk.power || '-'}，剩余 ${cur}/${max}${eff ? `，对 ${MONSTERS[enemy.species].name} ${eff}` : ''}${sk.status ? `，${Math.round((sk.statusRate || 0) * 100)}% 概率造成${STATUS_DEFS[sk.status].name}` : ''}`}
                  onClick={() => onAction('skill', i)}>
                  <span className="skill-main"><span className="skill-type-dot" />{sk.name}{statusTag && <i className="skill-status-tag">{statusTag}</i>}</span>
                  <span className="skill-nums"><b>{sk.kind === 'heal' ? '回复' : sk.power}</b><em>PP {cur}/{max}</em></span>
                  {eff && <span className={'skill-eff' + effCls}>{eff} ×{mult}</span>}
                </button>;
              })}
            </div>
          </div>
        </div>
        <aside className={'battle-rail' + lockCls}>
          <div className="rail-cap"><span className="rail-cap-ball" /><b>指令</b></div>
          <button className="actbtn rail-btn rail-switch" onClick={() => onAction('switch')}>
            <span className="rail-ico">⇄</span>
            <span className="rail-label"><b>换精灵</b><small>{aliveCount}/{save.team.length} 可战</small></span>
          </button>
          <button className="actbtn rail-btn rail-ball" onClick={() => onAction('ball')}>
            <span className="rail-ico mb-ball" />
            <span className="rail-label"><b>精灵球</b><small>×{owned(save, BALL_ORDER)} 选择球种</small></span>
          </button>
          <button className="actbtn rail-btn rail-item" onClick={() => onAction('item')}>
            <span className="rail-ico">✿</span>
            <span className="rail-label"><b>道具</b><small>×{owned(save, [...HEAL_ORDER, ...ENERGY_ORDER])} 草</small></span>
          </button>
          <button className="actbtn rail-btn rail-run" onClick={() => onAction('run')}>
            <span className="rail-ico">↩</span>
            <span className="rail-label"><b>逃跑</b><small>离开战斗</small></span>
          </button>
          <div className="rail-foot">BATTLE<br />COMMANDS</div>
        </aside>
      </div>
      {/* 换精灵：独立弹窗覆盖战斗画面（宝可梦式队伍选择） */}
      {battle.mode === 'switch' && <SwitchScreen battle={battle} save={save}
        onSwitch={onSwitch} onBack={() => onAction('back')} />}
      {/* 精灵球：与换精灵同款独立选择弹窗 */}
      {battle.mode === 'balls' && <BallScreen battle={battle} save={save}
        onThrow={id => onAction('throw_ball', undefined, id)} onBack={() => onAction('back')} />}
      {/* 道具：活力草 / 精力草独立选择弹窗 */}
      {battle.mode === 'item' && <ItemScreen battle={battle} save={save}
        onUse={onUseItem} onBack={() => onAction('back')} />}
    </div>
  );
}
