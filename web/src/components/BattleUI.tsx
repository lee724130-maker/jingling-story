import React, { useState, useEffect } from 'react';
import type { SaveData, Monster, BallId, Race } from '@shared/types';
import type { BattleView } from '../game/engine';
import { MONSTERS, TYPES, SKILLS, BALLS, ITEMS, HEAL_ITEMS, ENERGY_ITEMS, STATUS_DEFS, CURE_ITEMS, isStatusId, speciesRace, ABILITIES, WEATHERS, TERRAINS, DAY_PHASES } from '../game/config';
import { captureRate, monsterTypeMultiplier, monsterAbility, multiplierText, hitChance, dayPhaseAt } from '@shared/rules';
import SpiritArt from './SpiritArt';

const hpPct = (m: Monster) => Math.max(0, m.hp / m.maxHp * 100);
const hpColor = (pct: number) => pct < 25 ? '#b5478f' : pct < 50 ? '#e0a02c' : '#3fa878';
/** 选球菜单的固定顺序：先灵兽球系 3 档，再妖精球系 3 档 */
const BALL_ORDER: BallId[] = ['ball', 'ball_good', 'ball_best', 'fairy_ball', 'fairy_ball_good', 'fairy_ball_best'];
const HEAL_ORDER = ['herb_small', 'herb_medium', 'herb_large'];
const ENERGY_ORDER = ['energy_small', 'energy_medium', 'energy_large'];
const CURE_ORDER = ['cure_poison', 'cure_paralysis', 'cure_sleep'];
const owned = (save: SaveData, ids: string[]) => ids.reduce((n, id) => n + (save.bag[id] || 0), 0);

/** 队伍精灵球：按实际队伍数量渲染，倒下变灰、当前出战高亮。
 *  - 我方：save.team（满队 6 只，不足 6 只就只显示实际数量）
 *  - 敌方：本作战斗为单只出战，按实际敌人数渲染（1 只）
 *  直接读取队员对象，战斗中的掉血/倒下会实时反映为灰色球。 */
function TeamBalls({ team, currentId, side }: { team: Monster[]; currentId?: string; side: 'enemy' | 'ally' }) {
  if (!team || !team.length) return null;
  const down = team.filter(m => m.hp <= 0).length;
  const label = `队伍 ${team.length} 只 · 剩余 ${team.length - down} 只`;
  return <span className={'team-balls team-balls-' + side} title={label} aria-label={label}>
    {team.map((m, i) => {
      const alive = m.hp > 0;
      const type = TYPES[MONSTERS[m.species].type];
      // 队伍里可能出现同 id 的精灵（例如捕获后服务端返回重复 id），key 必须按位置唯一
      return <i key={'tb-' + side + '-' + i}
        className={'tb' + (alive ? '' : ' tb-down') + (currentId && m.id === currentId ? ' tb-current' : '')}
        style={{ ['--tb-color' as any]: type.color }}
        title={`${MONSTERS[m.species].name} · ${alive ? `${Math.max(0, m.hp)}/${m.maxHp}` : '已倒下'}`} />;
    })}
  </span>;
}

/** 战斗信息框：属性色顶条 + 血量语义色条 + 右下角队伍精灵球 */
function InfoBox({ m, side, boss, team, currentId }: { m: Monster; side: 'enemy' | 'ally'; boss?: BattleView['boss']; team?: Monster[]; currentId?: string }) {
  const def = MONSTERS[m.species];
  const type = TYPES[def.type];
  const ability = ABILITIES[monsterAbility(m)];
  const hp = hpPct(m);
  return <div className={'battle-info ' + (side === 'enemy' ? 'enemy-info' : 'ally-info') + (boss ? ' is-boss' : '') + (boss?.phase === 2 ? ' boss-rage' : '')}
    style={{ ['--type-color' as any]: type.color }}>
    <div className="bname">
      {/* 大立绘已承担形象展示，信息框不再重复放 30px 头像，压到两行 */}
      <span className="info-name" style={{ flex: 1 }}>{boss ? boss.name : def.name} <span style={{ color: type.color }}>[{type.name}]</span></span>
      <span className="info-ability" title={`特性 · ${ability.name}：${ability.desc}`} style={{ color: ability.color }}>{ability.icon}</span>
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
    {team && team.length > 0 && <div className="hp-balls"><TeamBalls team={team} currentId={currentId} side={side} /></div>}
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

/** 伤害/治疗飘字：命中时在受击方精灵旁弹出数字，拔群附「效果拔群！」徽章。
 *  由 damageFx.seq 作 key，每次命中重新挂载以重播动画；纯演出不影响结算。 */
function DamageFloat({ battle }: { battle: BattleView }) {
  const fx = battle.damageFx;
  if (!fx) return null;
  const superHit = fx.eff === 'super';
  const weakHit = fx.eff === 'weak';
  return <div key={fx.seq}
    className={'dmg-float dmg-' + fx.side + ' dmg-' + fx.kind +
      (superHit ? ' dmg-super' : weakHit ? ' dmg-weak' : '')}>
    <span className="dmg-num">{fx.kind === 'heal' ? '+' : '−'}{fx.amount}</span>
    {superHit && <span className="dmg-eff dmg-eff-super">效果拔群！</span>}
    {weakHit && <span className="dmg-eff dmg-eff-weak">效果不佳…</span>}
  </div>;
}

/** 未命中飘字：技能 acc 判定失败时在被攻击方头顶弹出 MISS（纯演出） */
function MissFloat({ battle }: { battle: BattleView }) {
  const fx = battle.missFx;
  if (!fx) return null;
  return <div key={fx.seq} className={'miss-float miss-' + fx.side}>MISS</div>;
}

export default function BattleUI({ battle, onAction, onSwitch, onUseItem, save, fxSpeed, onFxSpeed, onSkipFx }: {
  battle: BattleView;
  onAction: (a: any, idx?: number, ballId?: BallId) => void;
  onSwitch: (idx: number) => void;
  onUseItem: (item: string) => void;
  save: SaveData;
  fxSpeed: number;
  onFxSpeed: () => void;
  onSkipFx: () => void;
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
  const weather = WEATHERS[battle.weather] || WEATHERS.clear;
  // 时段只影响展示（战斗内天气在开战时已锁定，中途不随时段跳变）
  const phase = DAY_PHASES[dayPhaseAt(Date.now())] || DAY_PHASES.day;
  const terrain = TERRAINS[battle.terrain] || TERRAINS.plain;
  const aliveCount = save.team.filter(m => m.hp > 0).length;
  const ballTotal = owned(save, BALL_ORDER);
  const itemTotal = owned(save, [...HEAL_ORDER, ...ENERGY_ORDER, ...CURE_ORDER]);
  // 回合制：resolve/fx/nextRound 阶段一律禁用全部操作，避免连点重复行动
  const railDisabled = !!battle.locked || !!battle.ballFx || (battle.phase || 'select') !== 'select';
  const lockCls = railDisabled ? ' battle-locked' : '';
  const orderText = (battle.order || []).map(s => s === 'ally' ? '我方' : '对手').join(' → ');
  return (
    <div className="overlay battle">
      <div className="battle-layout">
        <div className="battle-left">
          <div className={'battle-scene' + (battle.skillFx ? ' scene-casting' : '')}
            style={battle.skillFx ? { ['--cast-light' as any]: TYPES[battle.skillFx.type].light } : undefined}>
            <div className="env-chip-stack">
              <div className={'weather-chip' + (battle.weather === 'clear' ? '' : ' weather-active')}
                style={{ ['--weather-color' as any]: weather.color, ['--weather-light' as any]: weather.light }}
                title={`${phase.name} · 当前天气 ${weather.desc}${weather.tip ? '（' + weather.tip + '）' : ''}`}>
                <span className="weather-icon">{weather.icon}</span>{weather.name}
                <i className="weather-phase" title={`时段 · ${phase.name}（${phase.desc}）`}>{phase.icon}</i>
              </div>
              <div className={'terrain-chip' + (battle.terrain === 'plain' ? '' : ' terrain-active')}
                style={{ ['--terrain-color' as any]: terrain.color, ['--terrain-light' as any]: terrain.light }}
                title={`当前场地 · ${terrain.desc}`}><span className="terrain-icon">{terrain.icon}</span>{terrain.name}</div>
            </div>
            {showBossIntro && battle.boss && <div className="boss-intro">⚡ {battle.boss.name} ⚡<br />道馆首领战 · 击败可获稀有奖励</div>}
            {battle.skillFx && battle.skillName && bannerType && (
              <div key={battle.skillFx.seq} className="skill-banner" data-type={bannerType.name} style={{
                ['--type-color' as any]: bannerType.color,
                ['--type-light' as any]: bannerType.light
              }}>{battle.skillName}</div>
            )}
            {/* 双精灵对峙立绘：敌方右上、我方左下，图集裁切后放大展示对战主体 */}
            <div className="battle-fighters">
              <div className={'fighter fighter-enemy' + (battle.damageFx?.side === 'enemy' ? ' fighter-hit' : (battle.skillFx && battle.damageFx?.side !== 'ally' ? ' fighter-cast' : ''))}>
                <span className="fighter-platform" />
                <SpiritArt species={enemy.species} size={1} className="fighter-art" />
              </div>
              <div className={'fighter fighter-ally' + (battle.damageFx?.side === 'ally' ? ' fighter-hit' : (battle.skillFx && battle.damageFx?.side !== 'enemy' ? ' fighter-cast' : ''))}>
                <span className="fighter-platform" />
                <SpiritArt species={ally.species} size={1} className="fighter-art" />
              </div>
            </div>
            <DamageFloat battle={battle} />
            <MissFloat battle={battle} />
            <InfoBox m={enemy} side="enemy" boss={battle.boss} team={[enemy]} />
            <InfoBox m={ally} side="ally" team={save.team} currentId={ally.id} />
          </div>
          <div className="battle-msgbox">
            {battle.allyMissStreak >= 2 && <span className="pity-hint">连续落空 2 次 · 下一击必中</span>}
            <span className="msg-avatar"><SpiritArt species={ally.species} size={44} /></span>
            <span className="msg-text">{battle.message}</span>
          </div>
        </div>
        {/* 技能表与指令栏共用同一条控制区：等高对齐，右侧改为 2×2 紧凑指令键 */}
        <div className="battle-controls">
          <div className={'battle-skillbar battle-actions' + lockCls}>
            <div className="skillbar-head">
              <span className="skillbar-title">技能</span>
              <span className="skillbar-sub">{MONSTERS[ally.species].name} · Lv.{ally.level}</span>
              <span className="round-chip" title={orderText ? `本回合出手顺序：${orderText}` : '选择技能后双方按先制度与速度依次出手'}>
                第 {battle.round || 1} 回合
              </span>
              {battle.enemySkill && <span className="enemy-move">对手 · {battle.enemySkill}</span>}
              <span className="skillbar-legend">威力 · 次数 · 命中率</span>
              <span className="skillbar-tip">威力 / 剩余次数 · 命中率按当前速度差计算</span>
              <span className="fx-controls">
                <button className={'fx-speed-btn' + (fxSpeed >= 2 ? ' active' : '')} onClick={onFxSpeed}
                  title="切换演出速度（1x / 2x）">{fxSpeed}×</button>
                <button className="fx-skip-btn" onClick={onSkipFx} title="跳过当前回合演出">跳过</button>
              </span>
            </div>
            <div className="skillbar-grid" style={{ ['--cols' as any]: Math.max(1, ally.skills.length) }}>
              {ally.skills.map((sid, i) => {
                const sk = SKILLS[sid];
                const t = TYPES[sk.type];
                const max = sk.pp || 20;
                const cur = ally.pp?.[i] ?? max;
                const empty = cur <= 0;
                const unusable = empty || railDisabled;
                const casting = battle.skillFx?.skillId === sid;
                const mult = monsterTypeMultiplier(sk.type, ally, enemy, battle.weather, battle.terrain);
                const eff = multiplierText(mult);
                const effCls = mult >= 2 ? ' eff-super' : mult <= 0.5 ? ' eff-weak' : '';
                const statusTag = sk.status ? STATUS_DEFS[sk.status].icon : '';
                const acc = hitChance(ally, enemy, sid, battle.allyMissStreak, battle.weather);
                const guaranteed = battle.allyMissStreak >= 2;
                return <button key={i} className={'actbtn skill-btn' + (empty ? ' pp-empty' : '') + (casting ? ' skill-casting' : '')}
                  style={{ ['--type-color' as any]: t.color, ['--type-light' as any]: t.light,
                    ['--pp-pct' as any]: Math.round(Math.max(0, Math.min(1, cur / max)) * 100) + '%' }}
                  disabled={unusable} title={empty ? `${sk.name} 次数已用尽，使用精力草补充` : railDisabled ? '本回合行动尚未结束，请稍候' :
                    `${sk.name}：威力 ${sk.power || '-'}，命中 ${acc}%${guaranteed ? '（保底必中）' : ''}，剩余 ${cur}/${max}${eff ? `，对 ${MONSTERS[enemy.species].name} ${eff}` : ''}${sk.status ? `，${Math.round((sk.statusRate || 0) * 100)}% 概率造成${STATUS_DEFS[sk.status].name}` : ''}`}
                  onClick={() => onAction('skill', i)}>
                  <span className="skill-main"><span className="skill-type-dot" data-type={t.name} /><span className="skill-name">{sk.name}</span>{statusTag && <i className="skill-status-tag">{statusTag}</i>}</span>
                  <span className="skill-nums"><b>{sk.kind === 'heal' ? '回复' : sk.power}</b><em>PP {cur}/{max}</em><i className={'skill-acc' + (guaranteed ? ' acc-guaranteed' : '')} title={`命中率 ${acc}%`}>{guaranteed ? '必中' : `${acc}%`}</i></span>
                  {eff && <span className={'skill-eff' + effCls}>{eff} ×{Number(mult.toFixed(2))}</span>}
                </button>;
              })}
            </div>
          </div>
          <aside className={'battle-rail' + lockCls} aria-label="战斗指令">
            <button className="actbtn rail-btn rail-switch" disabled={railDisabled}
              title={`换精灵 · ${aliveCount}/${save.team.length} 只可战`} onClick={() => onAction('switch')}>
              <span className="rail-ico">⇄</span>
              <span className="rail-label"><b>换精灵</b></span>
              <em className="rail-count">{aliveCount}</em>
            </button>
            <button className="actbtn rail-btn rail-ball" disabled={railDisabled}
              title={`精灵球 · 持有 ${ballTotal} 个`} onClick={() => onAction('ball')}>
              <span className="rail-ico mb-ball" />
              <span className="rail-label"><b>精灵球</b></span>
              <em className="rail-count">×{ballTotal}</em>
            </button>
            <button className="actbtn rail-btn rail-item" disabled={railDisabled}
              title={`道具 · 持有 ${itemTotal} 个`} onClick={() => onAction('item')}>
              <span className="rail-ico">✿</span>
              <span className="rail-label"><b>道具</b></span>
              <em className="rail-count">×{itemTotal}</em>
            </button>
            <button className="actbtn rail-btn rail-run" disabled={railDisabled}
              title="逃跑 · 离开战斗" onClick={() => onAction('run')}>
              <span className="rail-ico">↩</span>
              <span className="rail-label"><b>逃跑</b></span>
              <em className="rail-count rail-count-dim">70%</em>
            </button>
          </aside>
        </div>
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
