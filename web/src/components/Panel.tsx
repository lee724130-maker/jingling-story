import React, { useState, useEffect } from 'react';
import type { SaveData, Monster } from '@shared/types';
import type { AbilityId } from '@shared/gamedata';
import { MONSTERS, TYPES, ITEMS, SKILLS, HEAL_ITEMS, ENERGY_ITEMS, CURE_ITEMS, STATUS_DEFS, speciesRace, natureDesc, SKILL_MACHINES, TM_ORDER, ABILITIES, ABILITY_IDS, speciesAbility, GROWTH_ITEM_IDS, STAT_KEYS, STAT_LABELS, NATURE_MODS, skillCategory, BOND_ACTIONS, BOND_ACTION_IDS, bondCounterKey, type StatKey6 } from '../game/config';
import { effectiveStats, monsterAbility, bondOf, bondTier, bondBonusText, bondDailyLeft, isBondAction } from '@shared/rules';
import SpiritArt from './SpiritArt';
import TrainerPortrait from './TrainerPortrait';

function MonThumb({ species, size = 56 }: { species: number; size?: number }) {
  return <SpiritArt species={species} size={size} />;
}

interface PanelProps {
  name: string;
  save: SaveData;
  onClose: () => void;
  onNavigate: (n: string) => void;
  /** 队伍操作：重排(设为出战)、存取、放生；道具使用。均由服务端权威执行并回写存档 */
  onReorder?: (monsterId: string, toIndex: number) => void;
  onStore?: (monsterId: string, to: 'team' | 'storage') => void;
  onRelease?: (monsterId: string) => void;
  onUseItem?: (item: string, monsterId: string) => void;
  /** 技能机学习：指定精灵 + 技能机 + 替换槽位，服务端权威执行 */
  onLearnSkill?: (monsterId: string, tmId: string, slot: number) => void;
  /** 方向C 成长：个体洗练 / 特性胶囊 / 技能遗忘回忆，服务端权威执行 */
  onRerollGrowth?: (monsterId: string, lock: number[]) => void;
  onSetAbility?: (monsterId: string, ability: AbilityId) => void;
  onResetSkills?: (monsterId: string) => void;
  /** 亲密度互动：喂食/抚摸/玩耍，服务端权威执行；onDone 回传台词与增量用于反馈动画 */
  onInteractBond?: (monsterId: string, action: 'feed' | 'pet' | 'play', onDone?: (line: string, gained: number) => void) => void;
  busy?: boolean;
}

export default function Panel({ name, save, onClose, onNavigate, onReorder, onStore, onRelease, onUseItem, onLearnSkill,
  onRerollGrowth, onSetAbility, onResetSkills, onInteractBond, busy }: PanelProps) {
  const [detail, setDetail] = useState<Monster | null>(null);
  const [useItemMode, setUseItemMode] = useState<string | null>(null); // 背包道具：选精灵后服务端权威使用
  const [learnTm, setLearnTm] = useState<string | null>(null); // 技能机学习：当前选中的技能机 id
  const [growthLocks, setGrowthLocks] = useState<boolean[]>([false, false, false, false]); // 洗练锁定槽位
  const [abilityPick, setAbilityPick] = useState(false); // 特性胶囊选择展开
  const [bondFx, setBondFx] = useState<{ monsterId: string; line: string; gained: number } | null>(null); // 互动反馈（存档刷新后展示）

  // 服务端权威操作后存档对象会整体替换，按 id 找回最新精灵让详情实时刷新
  useEffect(() => {
    if (!detail) return;
    const fresh = [...save.team, ...save.storage].find(m => m.id === detail.id);
    if (fresh && fresh !== detail) setDetail(fresh);
  }, [save]);

  const titles: Record<string,string> = { menu:'菜单', profile:'训练师名片', team:'队伍与仓库', bag:'背包', dex:'精灵图鉴', save:'存档管理', help:'玩法说明' };

  // 精灵详情子视图：技能 / 个体值 / 有效属性 / 经验 / 性格 / 技能机学习 / 方向C 成长
  const detailView = (m: Monster) => {
    const def = MONSTERS[m.species];
    const ivNames = ['生命','攻击','防御','速度'];
    const expNext = (m.level + 1) * 20;
    const st = effectiveStats(m);
    // 六维雷达：种族值 × 性格修正，统一归一到 130 作为满格，形状直接反映精灵特长与性格倾向
    const natureMod = NATURE_MODS[m.nature || ''] || {};
    const radarSize = 240, radarC = radarSize / 2, radarR = 88;
    const radarPt = (i: number, r: number) => {
      const a = -Math.PI / 2 + i * Math.PI / 3;
      return [radarC + Math.cos(a) * r, radarC + Math.sin(a) * r] as const;
    };
    const radarPoly = (vals: number[]) => vals.map((v, i) => radarPt(i, v * radarR).map(n => n.toFixed(1)).join(',')).join(' ');
    const radarVals = STAT_KEYS.map(k => Math.min(1, def.base[k] * (natureMod[k] || 1) / 130));
    const radarRings = [0.25, 0.5, 0.75, 1].map(r => radarPoly(STAT_KEYS.map(() => r)));
    const ownedTms = TM_ORDER.filter(id => (save.bag[id] || 0) > 0);
    const bond = bondOf(m), tier = bondTier(m);
    const ability = ABILITIES[monsterAbility(m)];
    const baseAbility = speciesAbility(m.species);
    const overridden = !!m.abilityOverride && m.abilityOverride !== baseAbility;
    const abilityOptions: { id: AbilityId; label: string }[] = [
      { id: baseAbility, label: `物种默认 · ${ABILITIES[baseAbility].name}` },
      ...ABILITY_IDS.filter(id => id !== baseAbility).map(id => ({ id, label: `${ABILITIES[id].icon} ${ABILITIES[id].name}` }))
    ];
    const lockedCount = growthLocks.filter(Boolean).length;
    return <div className="mon-detail" style={{ ['--mon-color' as any]: TYPES[def.type].color }}>
      <div className="panel-split ps-three detail-split">
      {/* 左 20%：精灵本体 + 基础档案 + 羁绊互动 + 特性 */}
      <div className="ps-col ps-side ps-detail-left">
      <button className="btn-back" onClick={() => { setDetail(null); setLearnTm(null); setAbilityPick(false); setGrowthLocks([false,false,false,false]); }}>← 返回</button>
      <div className="mon-detail-head">
        <div className="mon-detail-ball"><MonThumb species={m.species} size={96} /></div>
        <div>
          <h3>{def.name} <span className="mon-type-tag">{TYPES[def.type].name}属性</span></h3>
          <div className="sb">Lv.{m.level} · {m.gender==='male'?'♂':'♀'} · 性格 {m.nature}<span className="nature-mod">{natureDesc(m.nature)}</span></div>
          <div className="sb">HP {Math.max(0,m.hp)}/{m.maxHp} · 经验 {m.exp}/{expNext}</div>
          {m.status && <div className="sb"><span className={'status-badge status-' + m.status}>{STATUS_DEFS[m.status].icon} {STATUS_DEFS[m.status].name} · 剩 {m.statusTurns||0} 回合</span></div>}
          <div className="bond-row">
            <span className="bond-label">羁绊 Lv.{tier}</span>
            <span className="bond-hearts">{'♥'.repeat(tier)}<span className="bond-off">{'♡'.repeat(5 - tier)}</span></span>
            <b>{bond}/100</b>
            <small>{bondBonusText(m)}</small>
          </div>
          <div className="bond-interact">
            {BOND_ACTION_IDS.map(a => {
              const def = BOND_ACTIONS[a];
              const left = bondDailyLeft(save.daily?.counters, a);
              const noItem = !!def.item && (save.bag[def.item] || 0) < 1;
              const disabled = busy || left <= 0 || noItem || bond >= 100;
              return <button key={a} className="bond-act" disabled={disabled}
                title={`${def.name} · 羁绊 +${def.gain}${def.item ? ` · 消耗${ITEMS[def.item as keyof typeof ITEMS].name}` : ''}`}
                onClick={() => onInteractBond?.(m.id, a, (line, gained) => {
                  setBondFx({ monsterId: m.id, line, gained });
                  window.setTimeout(() => setBondFx(null), 3200);
                })}>
                <span className="bond-act-icon">{def.icon}</span>
                <span className="bond-act-name">{def.name}</span>
                <small>{noItem ? '缺零食' : `今日 ${left} 次`}</small>
              </button>;
            })}
          </div>
          {bondFx && bondFx.monsterId === m.id &&
            <div className="bond-fx">+{bondFx.gained} 羁绊 · {bondFx.line}</div>}
        </div>
      </div>
      <div className="detail-ability-line" title={`特性 · ${ability.name}：${ability.desc}`}>
        <span className="ability-tag">特性</span>
        <b style={{ color: ability.color }}>{ability.icon} {ability.name}</b>
        {overridden && <span className="ability-override-badge">胶囊</span>}
        <small>{ability.desc}</small>
      </div>
      <div className="growth-inline">
        <button className="growth-btn" disabled={busy || (save.bag.ability_capsule || 0) < 1}
          onClick={() => setAbilityPick(!abilityPick)}>
          {abilityPick ? '✕ 收起特性胶囊' : `✧ 特性胶囊（×${save.bag.ability_capsule || 0}）`}
        </button>
      </div>
      {abilityPick && <div className="ability-pick">
        <div className="tm-hint">消耗 1 枚特性胶囊，把「{def.name}」的特性切换为：</div>
        <div className="ability-pick-grid">{abilityOptions.map(o => <button key={o.id} className="ability-option"
          disabled={busy || o.id === monsterAbility(m)} onClick={() => { onSetAbility?.(m.id, o.id); setAbilityPick(false); }}>
          {o.label}{o.id === monsterAbility(m) && <small>当前</small>}
        </button>)}</div>
      </div>}
      </div>
      {/* 中 60%：六维雷达 + 有效属性 + 技能与技能机 */}
      <div className="ps-col ps-scroll ps-detail-mid">
      <div className="mon-detail-sec">六维种族值 · 性格倾向雷达</div>
      <div className="stat-radar-wrap">
        <svg className="stat-radar" viewBox={`0 0 ${radarSize} ${radarSize}`} role="img" aria-label="六维种族值雷达图">
          {radarRings.map((pts, i) => <polygon key={i} className="radar-ring" points={pts} />)}
          {STAT_KEYS.map((_, i) => {
            const [x, y] = radarPt(i, radarR);
            return <line key={i} className="radar-axis" x1={radarC} y1={radarC} x2={x} y2={y} />;
          })}
          <polygon className="radar-area" points={radarPoly(radarVals)} />
          {STAT_KEYS.map((k, i) => {
            const [x, y] = radarPt(i, radarR + 16);
            const mod = natureMod[k] || 1;
            const cls = mod > 1 ? ' radar-up' : mod < 1 ? ' radar-down' : '';
            return <text key={k} className={'radar-label' + cls} x={x} y={y}
              textAnchor={x < radarC - 8 ? 'end' : x > radarC + 8 ? 'start' : 'middle'} dominantBaseline="middle">
              {STAT_LABELS[k]}{mod > 1 ? '↑' : mod < 1 ? '↓' : ''}<tspan className="radar-num"> {def.base[k]}</tspan>
            </text>;
          })}
        </svg>
        <div className="radar-side">
          <div className="radar-note">实线 = 种族值 × 性格修正（满格 130）</div>
          <div className="radar-legend"><span className="lg-up">↑ 强化</span><span className="lg-down">↓ 削弱</span></div>
          <div className="radar-note">魔攻 / 魔防分别与物攻 / 物防共用个体值槽位。</div>
        </div>
      </div>
      <div className="mon-detail-sec">有效属性（种族 + 等级 + 个体值 + 性格）</div>
      <div className="effective-stats six">
        {STAT_KEYS.map(k => <div key={k}><span>{STAT_LABELS[k]}</span><b>{st[k]}</b></div>)}
      </div>
      <div className="mon-detail-sec">技能</div>
      <div className="mon-detail-skills">{m.skills.map((sid,i) => {
        const t = TYPES[SKILLS[sid]?.type];
        return <div key={i} className="skill-chip" style={{ ['--type-color' as any]: t?.color || '#9aa3ad' }}>
          <span className="skill-type-dot" />{SKILLS[sid]?.name || sid}
          <small>{t?.name || ''}属性 · {SKILLS[sid]?.kind === 'heal' ? '回复' : skillCategory(sid) === 'special' ? '魔攻' : '物攻'} · 威力 {SKILLS[sid]?.power || '-'}</small>
        </div>;
      })}</div>
      <div className="growth-inline">
        <button className="growth-btn" disabled={busy || (save.bag.forget_stone || 0) < 1}
          onClick={() => onResetSkills?.(m.id)}>
          ✦ 遗忘/回忆初始技能（遗忘石 ×{save.bag.forget_stone || 0}）
        </button>
      </div>
      {/* 技能机学习：打破物种技能池，让个体可定制 */}
      <div className="tm-learn">
        <button className="tm-toggle" disabled={busy} onClick={() => setLearnTm(learnTm ? null : '__pick__')}>
          {learnTm ? '✕ 收起技能机' : '✦ 学习技能机（替换技能）'}
        </button>
        {learnTm === '__pick__' && (
          ownedTms.length ? <div className="tm-list">
            <div className="tm-hint">选择一枚技能机（背包中共 {ownedTms.length} 种）：</div>
            {ownedTms.map(id => <button key={id} className="tm-item" disabled={busy} onClick={() => setLearnTm(id)}>
              <b>{SKILL_MACHINES[id].name}</b><small>{SKILL_MACHINES[id].desc} · 持有 ×{save.bag[id]}</small>
            </button>)}
          </div> : <div className="tm-hint">背包里没有技能机，去商店购买吧。</div>
        )}
        {learnTm && learnTm !== '__pick__' && (
          <div className="tm-list">
            <div className="tm-hint">用「{SKILL_MACHINES[learnTm].name}」替换哪个技能槽？</div>
            {m.skills.map((sid, i) => <button key={i} className="tm-slot" disabled={busy || sid === SKILL_MACHINES[learnTm].skill}
              onClick={() => { onLearnSkill?.(m.id, learnTm, i); setLearnTm(null); }}>
              <span>槽 {i + 1}</span><b>{SKILLS[sid]?.name || sid}</b>
              {sid === SKILL_MACHINES[learnTm].skill && <small>已会此技能</small>}
            </button>)}
            <button className="tm-cancel" onClick={() => setLearnTm('__pick__')}>← 换一枚技能机</button>
          </div>
        )}
      </div>
      </div>
      {/* 右 20%：个体值与洗练 */}
      <div className="ps-col ps-scroll ps-detail-right">
      <div className="ps-label">个体养成</div>
      <div className="mon-detail-sec">个体值（IV）· 勾选锁定项后洗练</div>
      <div className="mon-detail-ivs">{m.iv.map((v,i) =>
        <div key={i}><span>{ivNames[i]}</span><div className="ivbar"><i style={{width:(v/15*100)+'%'}} /></div><b>{v}</b>
          <label className="iv-lock"><input type="checkbox" checked={!!growthLocks[i]}
            disabled={busy || (!growthLocks[i] && lockedCount >= 3)}
            onChange={() => setGrowthLocks(ls => ls.map((x, j) => j === i ? !x : x))} />锁</label>
        </div>
      )}</div>
      <div className="growth-inline">
        <button className="growth-btn" disabled={busy || (save.bag.reroll_stone || 0) < 1 || lockedCount >= 4}
          onClick={() => onRerollGrowth?.(m.id, growthLocks.map((v, i) => v ? i : -1).filter(i => i >= 0))}>
          ✧ 洗练个体值（洗练石 ×{save.bag.reroll_stone || 0}）
        </button>
        <small className="growth-note">锁定 {lockedCount}/4 项 · 未锁定项由服务端按随机种子重算</small>
      </div>
      </div>
      </div>
    </div>;
  };

  const content = () => {
    if (name === 'menu') return <div className="menu-list">
      {[['profile','训练师名片','形象 · 战绩 · 冒险进度'],['team','队伍','查看 / 编队 / 仓库'],['bag','背包','球 · 活力草 · 精力草'],['dex','精灵图鉴','已见 / 已捕获'],['quest','冒险任务','完成任务领奖励'],['save','存档管理','云端存档信息'],['help','玩法说明','']].map(([k,t,s]) =>
        <button key={k} className="menu-item" onClick={() => onNavigate(k)}>{t}<small>{s}</small></button>)}
    </div>;
    if (name === 'profile') {
      const caught = save.pokedex.caught.length, seen = save.pokedex.seen.length;
      const total = Object.keys(MONSTERS).length;
      const lead = save.team[0];
      const wins = save.profile.wins || 0;
      const rank = Math.floor(wins / 3) + 1;
      const rankPct = ((wins % 3) / 3) * 100;
      const winRate = save.profile.battles > 0 ? Math.round(wins / save.profile.battles * 100) : 0;
      const dexPct = total > 0 ? Math.round(caught / total * 100) : 0;
      const title = rank >= 10 ? '传奇训练师' : rank >= 6 ? '精英训练师' : rank >= 3 ? '资深训练师' : '见习训练师';
      return <div className="profile-card-v2">
        <div className="profile-hero">
          <div className="profile-portrait-wrap">
            <TrainerPortrait gender={save.profile.gender} size={92} title="你的训练师形象" />
            <div className="profile-badge">{save.profile.gender === 'female' ? '♀ 女训练师' : '♂ 男训练师'}</div>
          </div>
          <div className="profile-identity">
            <div className="profile-ribbon">{title}</div>
            <h3>{save.profile.name}</h3>
            <div className="profile-sub">精灵物语 · 第 {rank} 级冒险者</div>
            <div className="profile-rankbar"><i style={{ width: rankPct + '%' }} /></div>
            <div className="profile-rankhint">距下一级还需 {3 - (wins % 3)} 场胜利</div>
          </div>
        </div>
        <div className="profile-section-title">冒险战绩</div>
        <div className="profile-stats">
          <div><span>⚔ 胜场</span><b>{wins}</b></div>
          <div><span>⚑ 对战</span><b>{save.profile.battles}</b></div>
          <div><span>✦ 胜率</span><b>{winRate}%</b></div>
          <div><span>◈ 灵石</span><b>{save.resources.coins}</b></div>
          <div><span>▤ 图鉴捕获</span><b>{caught}/{total}</b></div>
          <div><span>◉ 图鉴完成度</span><b>{dexPct}%</b></div>
        </div>
        <div className="profile-section-title">出战伙伴</div>
        <div className="profile-lead">
          {lead ? <><MonThumb species={lead.species} size={56} />
            <div className="profile-lead-meta"><b>{MONSTERS[lead.species].name}</b><span>Lv.{lead.level} · {lead.nature} · {lead.gender === 'male' ? '♂' : '♀'}</span></div>
            <span className="profile-lead-hp">HP {Math.max(0, lead.hp)}/{lead.maxHp}</span></>
            : <span>尚未选择初始伙伴</span>}
        </div>
      </div>;
    }
    if (name === 'team') {
      if (detail) return detailView(detail);
      const renderCard = (m: Monster, i: number, zone: 'team' | 'storage') => {
        const def = MONSTERS[m.species], pct = Math.max(0, m.hp/m.maxHp*100);
        const isLead = zone === 'team' && i === 0;
        const hpColor = pct < 25 ? '#b5478f' : pct < 50 ? '#e0a02c' : '#3fa878';
        return <div key={m.id} className={'mon-card' + (isLead?' active':'')} style={{opacity: m.hp<=0?0.5:1, ['--mon-color' as any]: TYPES[def.type].color}}>
          <div className="mon-card-top" onClick={() => setDetail(m)} title="点击查看精灵详情">
            <div className="mon-ball-thumb"><MonThumb species={m.species} />{isLead && <span className="lead-star">★</span>}</div>
            <div className="mon-meta">
              <div className="nm">{def.name} <span className="mon-type-tag">{TYPES[def.type].name}</span></div>
              <div className="sb">Lv.{m.level} · {m.gender==='male'?'♂':'♀'} · {m.nature}</div>
              <div className="sb">HP {Math.max(0,m.hp)}/{m.maxHp}{isLead?' · 出战中':''}</div>
              <div className="bar" style={{height:6,background:'#ece5d5',borderRadius:4,marginTop:5,overflow:'hidden'}}>
                <i style={{display:'block',height:'100%',width:pct+'%',background:hpColor}} /></div>
            </div>
          </div>
          <div className="mon-card-ops">
            <button disabled={busy} onClick={() => setDetail(m)}>详情</button>
            {zone === 'team' && !isLead && <button disabled={busy} onClick={() => onReorder?.(m.id, 0)}>设为出战</button>}
            {zone === 'team' && <button disabled={busy} onClick={() => onStore?.(m.id, 'storage')}>移入仓库</button>}
            {zone === 'team' && i > 0 && <button disabled={busy} onClick={() => onReorder?.(m.id, i-1)}>↑上移</button>}
            {zone === 'storage' && <button disabled={busy} onClick={() => onStore?.(m.id, 'team')}>调入队伍</button>}
            {zone === 'storage' && <button disabled={busy} className="danger" onClick={() => onRelease?.(m.id)}>放生</button>}
          </div>
        </div>;
      };
      return <div className="team-manage">
        <div className="panel-split ps-three team-split">
          {/* 左 20%：队伍总览 */}
          <div className="ps-col ps-side ps-team-left">
            <div className="ps-label">队伍总览</div>
            <div className="ps-stat"><span>出战</span><b>{save.team.length}/6</b></div>
            <div className="ps-stat"><span>仓库</span><b>{save.storage.length}</b></div>
            <div className="ps-stat"><span>图鉴捕获</span><b>{save.pokedex.caught.length}</b></div>
            <div className="ps-hint">点击精灵卡片查看详情。用「设为出战 / ↑上移」调整顺序；放生只针对仓库精灵，按等级返还灵石。</div>
          </div>
          {/* 中 60%：出战队伍 */}
          <div className="ps-col ps-scroll ps-team-mid">
            <div className="team-sec-title">出战队伍（{save.team.length}/6）</div>
            <div className="card-grid">{save.team.map((m,i) => renderCard(m,i,'team'))}</div>
          </div>
          {/* 右 20%：仓库 */}
          <div className="ps-col ps-scroll ps-team-right">
            <div className="team-sec-title">仓库（{save.storage.length}）</div>
            {save.storage.length ? <div className="card-grid">{save.storage.map((m,i) => renderCard(m,i,'storage'))}</div>
              : <div className="team-empty-hint"><span className="empty-seal">空</span>
                  <div><b>行囊尚未装满</b><p>去副本探索，掷球收服新的伙伴吧。</p></div>
                </div>}
          </div>
        </div>
        <p className="team-tip">提示：拖动不了？用「设为出战 / ↑上移」调整顺序；放生只针对仓库精灵，按等级返还灵石。</p>
      </div>;
    }
    if (name === 'bag') {
      const healables = [...save.team, ...save.storage];
      const ENERGY_IDS = ['energy_small', 'energy_medium', 'energy_large'];
      const itemId = useItemMode;
      const isEnergy = !!itemId && Object.prototype.hasOwnProperty.call(ENERGY_ITEMS, itemId);
      const cureStatus = !!itemId && Object.prototype.hasOwnProperty.call(CURE_ITEMS, itemId)
        ? CURE_ITEMS[itemId] : null;
      const ppNow = (m: Monster) => m.skills.reduce((n, s, i) => n + (m.pp?.[i] ?? SKILLS[s]?.pp ?? 20), 0);
      const ppFull = (m: Monster) => m.skills.reduce((n, s) => n + (SKILLS[s]?.pp ?? 20), 0);
      if (itemId) {
        const targets = healables.filter(m => cureStatus ? m.status === cureStatus : isEnergy ? ppNow(m) < ppFull(m) : m.hp < m.maxHp);
        const itemName = (ITEMS as Record<string, { name: string }>)[itemId]?.name || itemId;
        return <div className="herb-use">
          <button className="btn-back" onClick={() => setUseItemMode(null)}>← 返回背包</button>
          <div className="team-sec-title">选择要使用「{itemName}」的精灵（×{save.bag[itemId]||0}）</div>
          {targets.length === 0
            ? <div className="center-note">{cureStatus ? `全队没有${STATUS_DEFS[cureStatus].name}的精灵。` : isEnergy ? '全队技能次数已满，无需使用精力草。' : '全队生命值已满，无需使用活力草。'}</div>
            : <div className="card-grid">{targets.map(m =>
              <button key={m.id} className="herb-target" disabled={busy} onClick={() => { onUseItem?.(itemId, m.id); setUseItemMode(null); }}>
                <MonThumb species={m.species} size={48} />
                <span>{MONSTERS[m.species].name}<small>{cureStatus ? `${STATUS_DEFS[cureStatus].name} ${m.statusTurns||0} 回合`
                  : isEnergy ? `技能 ${ppNow(m)}/${ppFull(m)}` : `${Math.max(0,m.hp)}/${m.maxHp}`}</small></span>
              </button>
            )}</div>}
        </div>;
      }
      const beastBalls: import('@shared/types').BallId[] = ['ball', 'ball_good', 'ball_best'];
      const fairyBalls: import('@shared/types').BallId[] = ['fairy_ball', 'fairy_ball_good', 'fairy_ball_best'];
      const ownedTmsBag = () => TM_ORDER.filter(id => (save.bag[id] || 0) > 0);
      const itemMeta = (ITEMS as Record<string, { name: string; desc: string }>);
      const ballRow = (id: import('@shared/types').BallId) =>
        <div className="bag-row" key={id}><span className="bag-ball-icon">{id.startsWith('fairy') ? '✿' : '◉'}</span> {itemMeta[id].name} — {itemMeta[id].desc} <span className="bag-count">×{save.bag[id]||0}</span></div>;
      const useRow = (id: string) => <div className="bag-row" key={id}>
        <span className="bag-ball-icon">{id.startsWith('energy') ? '✦' : id.startsWith('cure') ? '✚' : '✿'}</span>
        {itemMeta[id]?.name || id} — {itemMeta[id]?.desc || ''}
        <span className="bag-count">×{save.bag[id]||0}</span>
        <button className="bag-use" disabled={busy || !save.bag[id]} onClick={() => setUseItemMode(id)}>使用</button>
      </div>;
      return <div className="bag-manage">
        <div className="panel-split ps-three bag-split">
          {/* 左 20%：背包概览 */}
          <div className="ps-col ps-side ps-bag-left">
            <div className="ps-label">背包概览</div>
            <div className="ps-stat"><span>灵石</span><b>◈ {save.resources.coins}</b></div>
            <div className="ps-stat"><span>球种</span><b>{[...beastBalls, ...fairyBalls].filter(id => (save.bag[id] || 0) > 0).length} 类</b></div>
            <div className="ps-stat"><span>技能机</span><b>{ownedTmsBag().length} 种</b></div>
            <div className="ps-hint">回复类道具可直接点击「使用」并指定精灵；技能机与养成道具请到精灵详情中使用。</div>
          </div>
          {/* 中 60%：球系与消耗品 */}
          <div className="ps-col ps-scroll ps-bag-mid">
            <div className="bag-group-title">◉ 灵兽球系（抓灵兽种对症）</div>
            {beastBalls.map(ballRow)}
            <div className="bag-group-title">✿ 妖精球系（抓妖精种对症）</div>
            {fairyBalls.map(ballRow)}
            <div className="bag-group-title">✿ 活力草系（回复生命）</div>
            {['herb_small', 'herb_medium', 'herb_large'].map(useRow)}
            <div className="bag-group-title">✦ 精力草系（全技能补次数）</div>
            {ENERGY_IDS.map(useRow)}
            <div className="bag-group-title">✚ 状态解除（中毒 / 麻痹 / 睡眠）</div>
            {['cure_poison', 'cure_paralysis', 'cure_sleep'].map(useRow)}
          </div>
          {/* 右 20%：技能机与养成道具 */}
          <div className="ps-col ps-scroll ps-bag-right">
            {ownedTmsBag().length > 0 && <>
              <div className="bag-group-title">✦ 技能机（在精灵详情中使用）</div>
              {ownedTmsBag().map(id => <div className="bag-row" key={id}><span className="bag-ball-icon">✦</span> {SKILL_MACHINES[id].name} — {SKILL_MACHINES[id].desc} <span className="bag-count">×{save.bag[id]||0}</span></div>)}
            </>}
            <div className="bag-group-title">✧ 养成成长（在精灵详情中使用）</div>
            {GROWTH_ITEM_IDS.map(id => <div className="bag-row" key={id}><span className="bag-ball-icon">✧</span> {ITEMS[id].name} — {ITEMS[id].desc} <span className="bag-count">×{save.bag[id]||0}</span></div>)}
            <div className="bag-group-title">其他</div>
            {useRow('herb')}
            <div className="bag-row">◈ 灵石 <span className="bag-count">{save.resources.coins}</span></div>
          </div>
        </div>
      </div>;
    }
    if (name === 'dex') {
      const renderDexCard = (m: typeof MONSTERS[number]) => {
        const seen = save.pokedex.seen.includes(m.id), caught = save.pokedex.caught.includes(m.id);
        const isFairy = speciesRace(m.id) === 'fairy';
        const type = TYPES[m.type];
        return <div key={m.id}
          className={'dex-card' + (seen ? '' : ' locked') + (caught ? ' dex-caught' : '')}
          style={{ ['--dex-color' as any]: seen ? type.color : '#c9bfa6' }}>
          <div className="dex-no">No.{String(m.id).padStart(2, '0')}</div>
          {caught && <div className="dex-caught-mark">✓</div>}
          <div className="dex-art">
            {seen ? <MonThumb species={m.id} size={72} /> : <div className="dex-unknown">?</div>}
          </div>
          <div className="dn">{seen ? m.name : '？？？'}</div>
          {seen ? <>
            <div className="dex-type" style={{ color: type.color }}>{type.name}属性</div>
            <div className="dt">{isFairy ? '✿ 妖精种' : '◉ 灵兽种'}</div>
          </> : <div className="dt">未发现</div>}
          <div className={'dex-status ' + (caught ? 'caught' : seen ? 'seen' : '')}>
            {caught ? '已捕获' : seen ? '已遇见' : '—'}
          </div>
        </div>;
      };
      const beasts = Object.values(MONSTERS).filter(m => speciesRace(m.id) === 'beast');
      const fairies = Object.values(MONSTERS).filter(m => speciesRace(m.id) === 'fairy');
      const beastCaught = beasts.filter(m => save.pokedex.caught.includes(m.id)).length;
      const fairyCaught = fairies.filter(m => save.pokedex.caught.includes(m.id)).length;
      return <div className="dex-wrap">
        <div className="panel-split ps-three dex-split">
          {/* 左 20%：图鉴统计 */}
          <div className="ps-col ps-side ps-dex-left">
            <div className="ps-label">图鉴统计</div>
            <div className="ps-stat"><span>已捕获</span><b>{save.pokedex.caught.length}/{Object.keys(MONSTERS).length}</b></div>
            <div className="ps-stat"><span>已遇见</span><b>{save.pokedex.seen.length}</b></div>
            <div className="ps-hint">灵兽种用灵兽球、妖精种用妖精球捕获更准。点击图鉴卡片可查看种族值方向。</div>
          </div>
          {/* 中 60%：灵兽族 */}
          <div className="ps-col ps-scroll ps-dex-mid">
            <div className="dex-section-title">灵兽族 · {beasts.length} 种 <span className="dex-sub-count">已捕获 {beastCaught}</span><span>用灵兽球捕获</span></div>
            <div className="dex-grid">{beasts.map(renderDexCard)}</div>
          </div>
          {/* 右 20%：妖精族 */}
          <div className="ps-col ps-scroll ps-dex-right">
            <div className="dex-section-title fairy">妖精族 · {fairies.length} 种 <span className="dex-sub-count">已捕获 {fairyCaught}</span><span>用妖精球捕获</span></div>
            <div className="dex-grid">{fairies.map(renderDexCard)}</div>
          </div>
        </div>
      </div>;
    }
    if (name === 'save') return <div className="center-note">
      <p>存档经 API 自动保存在服务端，每次操作后即时同步；当前联调使用本地 JSON 存储，正式部署可切换 MySQL 独立库。</p>
      <p>当前账号：<b style={{color:'var(--accent)'}}>{save.profile.name}</b></p>
      <p>登录方式：本地测试账号（微信登录待资质就绪）</p>
      <p style={{color:'var(--accent)'}}>数据库与主项目 ai_anime 完全隔离，互不干扰。</p>
    </div>;
    if (name === 'help') return <div className="center-note help-note">
      <p>1. 在<b>主面板</b>点击林间小路（橙色高亮）或「探索」进入副本选择。</p>
      <p>2. 选副本后点场景右下角<b>「探索」</b>，服务端按种子判定遭遇精灵 / 物品。</p>
      <p>3. 遇敌进<b>回合制战斗</b>：左侧直接展示<b>四个技能与剩余次数</b>，右侧竖栏可<b>换精灵 / 选精灵球 / 用道具 / 逃跑</b>；换人、投球、用道具都消耗一回合（对手会反击一次），倒下的精灵无法出战。</p>
      <p>4. <b>灵兽球</b>抓灵兽种、<b>妖精球</b>抓妖精种更准；用错球概率降为 60%。等级越高越准，顶级球对症必中。</p>
      <p>5. 战斗与探索得经验，升级进化；精灵性别与性格捕获时随机。<b>妖精秘境</b>在副本列表末位，栖息妖精一族。</p>
      <p>6. 右上角<b>☰ 菜单</b>里有队伍 / 背包 / 图鉴 / 任务 / 每日 / 竞技场 / 成就 / 世界志 / 主线 / 商店 / 存档 / 说明，按 Esc 也可打开。</p>
      <p>7. 队伍面板可<b>设为出战、调整顺序、仓库存取、放生</b>；点精灵看详情，可用<b>技能机</b>替换技能（商店购买）。</p>
      <p>8. 每只精灵有<b>生命 / 物攻 / 魔攻 / 物防 / 魔防 / 速度</b>六维种族值，按特长分配（岩石系物防高、水系魔攻高、雷系速度快）；<b>性格 ±10% 强化一项、削弱另一项</b>（如固执＝物攻↑魔攻↓）。物理技能比物攻/物防，魔法技能比魔攻/魔防，<b>速度决定先手</b>；详情面板的六边形雷达直接展示数值方向。</p>
      <p>9. 「任务」是一次性引导，「成就」是收集/战斗/养成/探索/剧情/球种六类长期目标；完成后点<b>领取</b>拿奖励，有红点提示。</p>
      <p>10. 技能有<b>威力与独立使用次数（PP）</b>：低威力次数多、高威力次数少（如冲撞 40 威力 45 次）。PP 用尽不会自动恢复，只能用其他技能，或用<b>精力草</b>补充；<b>活力草</b>分小/中/大档回复 50/100/200 HP，均已在商店上架、背包分组显示。</p>
      <p>11. 部分技能命中后会附加<b>异常状态</b>：中毒每回合扣 1/8 生命、麻痹降速且可能无法行动、睡眠无法行动；技能卡直接显示对当前敌人的<b>效果倍率</b>。用<b>解毒草 / 舒筋草 / 醒神草</b>可战斗内外解除，状态战斗后保留直至解除或战败全队恢复。</p>
      <p>12. 精灵详情可培养<b>羁绊度</b>（出战获胜积累，满级伤害 +10% / 减伤 8%），还可用<b>抚摸 / 玩耍 / 喂食</b>主动互动加速培养（每日限次，喂食需商店的精灵零食）。用<b>洗练石</b>重算 IV（可锁定项目）、<b>特性胶囊</b>切换 8 种特性、<b>遗忘石</b>回忆初始技能并补满 PP；道具均在商店出售。</p>
      <p>13. <b>每日任务</b>每天 0 点重置：探索/胜场/捕获/养成/竞技场达成后领奖，进度由服务端自动记录，有红点提示。</p>
      <p>14. <b>天空竞技场</b>每天 5 次挑战，对手是 11 位预设流派强者（新秀→大师），胜利赢竞技积分、落败也有安慰分；积分可在竞技场商店兑换球与道具。</p>
      <p>15. 技能有<b>命中率</b>（技能卡上的 acc，75%~100%）：高威力技能更容易落空，速度高于对手可小幅提升命中；<b>连续两次未命中后，第三次必定命中</b>，不会一直空砍。</p>
      <p>16. <b>精灵蛋</b>：探索时约 8% 概率捡到，也可用竞技场积分兑换星辉蛋；每次探索推进 1 步，进度满后到 ☰ 菜单「孵化」里开蛋，孵出的精灵进入<b>仓库</b>，可在队伍面板编入队伍。</p>
      <p>17. 技能卡右下角直接显示<b>当前命中率</b>（含速度差修正），连续两次落空后标「必中」并在消息框提示。技能栏右上角可切换 <b>1×/2× 演出速度</b>，或点「跳过」快进当前回合。</p>
      <p>18. <b>暖石</b>：商店有售，在孵化工坊对培育中的蛋使用，可立即推进 <b>3 步</b>孵化进度；蛋稀有度以星级显示，★ 越多种族越稀有。精灵蛋与「破壳之日」主线、竞技场终章剧情相连。</p>
      <p>19. <b>竞技场赛季</b>：每周一重置，挑战所得积分同时计入本周赛季；「赛季 · 周榜」页可领里程碑奖励，并与预设强者比拼本周排名。</p>
    </div>;
    return null;
  };

  // 密集信息页（队伍/背包/图鉴/精灵详情）保留 92% 宽度，其余面板收窄到 76%
  const dense = name === 'team' || name === 'bag' || name === 'dex';
  return <div className="overlay panel">
    <div className={'panel-box ' + (dense ? 'spacious' : 'compact')}>
      <div className="panel-head"><h2>{titles[name]||name}</h2><button className="iconbtn" onClick={onClose}>×</button></div>
      <div className="panel-body">{content()}</div>
    </div>
  </div>;
}
