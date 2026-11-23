import React, { useState } from 'react';
import type { SaveData, Monster } from '@shared/types';
import { MONSTERS, TYPES, ITEMS, SKILLS, speciesRace } from '../game/config';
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
  busy?: boolean;
}

export default function Panel({ name, save, onClose, onNavigate, onReorder, onStore, onRelease, onUseItem, busy }: PanelProps) {
  const [detail, setDetail] = useState<Monster | null>(null);
  const [herbMode, setHerbMode] = useState(false); // 背包活力草：选精灵使用

  const titles: Record<string,string> = { menu:'菜单', profile:'训练师名片', team:'队伍与仓库', bag:'背包', dex:'精灵图鉴', save:'存档管理', help:'玩法说明' };

  // 精灵详情子视图：技能 / 个体值 / 经验 / 属性
  const detailView = (m: Monster) => {
    const def = MONSTERS[m.species];
    const ivNames = ['生命','攻击','防御','速度'];
    const expNext = (m.level + 1) * 20;
    return <div className="mon-detail">
      <button className="btn-back" onClick={() => setDetail(null)}>← 返回</button>
      <div className="mon-detail-head">
        <MonThumb species={m.species} size={96} />
        <div>
          <h3>{def.name} <span style={{color:TYPES[def.type].color}}>[{TYPES[def.type].name}]</span></h3>
          <div className="sb">Lv.{m.level} · {m.gender==='male'?'♂':'♀'} · 性格 {m.nature}</div>
          <div className="sb">HP {Math.max(0,m.hp)}/{m.maxHp} · 经验 {m.exp}/{expNext}</div>
        </div>
      </div>
      <div className="mon-detail-sec">技能</div>
      <div className="mon-detail-skills">{m.skills.map((sid,i) =>
        <div key={i} className="skill-chip">{SKILLS[sid]?.name || sid}<small>{TYPES[SKILLS[sid]?.type]?.name || ''} · 威力 {SKILLS[sid]?.power || '-'}</small></div>
      )}</div>
      <div className="mon-detail-sec">个体值（IV）</div>
      <div className="mon-detail-ivs">{m.iv.map((v,i) =>
        <div key={i}><span>{ivNames[i]}</span><div className="ivbar"><i style={{width:(v/15*100)+'%'}} /></div><b>{v}</b></div>
      )}</div>
    </div>;
  };

  const content = () => {
    if (name === 'menu') return <div className="menu-list">
      {[['profile','训练师名片','形象 · 战绩 · 冒险进度'],['team','队伍','查看 / 编队 / 仓库'],['bag','背包','灵兽球 · 活力草'],['dex','精灵图鉴','已见 / 已捕获'],['quest','冒险任务','完成任务领奖励'],['save','存档管理','云端存档信息'],['help','玩法说明','']].map(([k,t,s]) =>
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
        return <div key={m.id} className={'mon-card' + (isLead?' active':'')} style={{opacity: m.hp<=0?0.5:1}}>
          <div className="mon-card-top" onClick={() => setDetail(m)} title="点击查看精灵详情">
            <MonThumb species={m.species} />
            <div className="mon-meta">
              <div className="nm">{def.name} <span style={{color:TYPES[def.type].color}}>[{TYPES[def.type].name}]</span></div>
              <div className="sb">Lv.{m.level} · {m.gender==='male'?'♂':'♀'} · {m.nature}</div>
              <div className="sb">HP {Math.max(0,m.hp)}/{m.maxHp}{isLead?' · ★出战':''}</div>
              <div className="bar" style={{height:6,background:'#2a3749',borderRadius:4,marginTop:5,overflow:'hidden'}}>
                <i style={{display:'block',height:'100%',width:pct+'%',background:pct<25?'#e2604c':'#4fd18b'}} /></div>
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
        <div className="team-sec-title">出战队伍（{save.team.length}/6）</div>
        <div className="card-grid">{save.team.map((m,i) => renderCard(m,i,'team'))}</div>
        <div className="team-sec-title">仓库（{save.storage.length}）</div>
        {save.storage.length ? <div className="card-grid">{save.storage.map((m,i) => renderCard(m,i,'storage'))}</div>
          : <div className="center-note">仓库空空如也，捕获更多精灵吧！</div>}
        <p className="team-tip">提示：拖动不了？用「设为出战 / ↑上移」调整顺序；放生只针对仓库精灵，按等级返还灵石。</p>
      </div>;
    }
    if (name === 'bag') {
      const healables = [...save.team, ...save.storage];
      if (herbMode) return <div className="herb-use">
        <button className="btn-back" onClick={() => setHerbMode(false)}>← 返回背包</button>
        <div className="team-sec-title">选择要治疗的精灵（活力草 ×{save.bag.herb||0}）</div>
        {healables.filter(m => m.hp < m.maxHp).length === 0
          ? <div className="center-note">全队生命值已满，无需使用活力草。</div>
          : <div className="card-grid">{healables.filter(m => m.hp < m.maxHp).map(m =>
            <button key={m.id} className="herb-target" disabled={busy} onClick={() => { onUseItem?.('herb', m.id); setHerbMode(false); }}>
              <MonThumb species={m.species} size={48} />
              <span>{MONSTERS[m.species].name}<small>{Math.max(0,m.hp)}/{m.maxHp}</small></span>
            </button>
          )}</div>}
      </div>;
      const beastBalls: import('@shared/types').BallId[] = ['ball', 'ball_good', 'ball_best'];
      const fairyBalls: import('@shared/types').BallId[] = ['fairy_ball', 'fairy_ball_good', 'fairy_ball_best'];
      const ballRow = (id: import('@shared/types').BallId) =>
        <div className="bag-row" key={id}><span className="bag-ball-icon">{id.startsWith('fairy') ? '✿' : '◉'}</span> {ITEMS[id].name} — {ITEMS[id].desc} <span className="bag-count">×{save.bag[id]||0}</span></div>;
      return <>
        <div className="bag-group-title">◉ 灵兽球系（抓灵兽种对症）</div>
        {beastBalls.map(ballRow)}
        <div className="bag-group-title">✿ 妖精球系（抓妖精种对症）</div>
        {fairyBalls.map(ballRow)}
        <div className="bag-group-title">其他</div>
        <div className="bag-row">✿ {ITEMS.herb.name} — {ITEMS.herb.desc}
          <span className="bag-count">×{save.bag.herb||0}</span>
          <button className="bag-use" disabled={busy || !save.bag.herb} onClick={() => setHerbMode(true)}>使用</button>
        </div>
        <div className="bag-row">◈ 灵石 <span className="bag-count">{save.resources.coins}</span></div>
      </>;
    }
    if (name === 'dex') {
      const renderDexCard = (m: typeof MONSTERS[number]) => {
        const seen = save.pokedex.seen.includes(m.id), caught = save.pokedex.caught.includes(m.id);
        const isFairy = speciesRace(m.id) === 'fairy';
        return <div key={m.id} className={'dex-card'+(seen?'':' locked')}>
          {seen ? <MonThumb species={m.id} size={72}/> : <div style={{width:72,height:72,borderRadius:10,background:'#2a3749',display:'grid',placeItems:'center',margin:'0 auto',fontSize:28,color:'#5a6b80'}}>?</div>}
          <div className="dn">{seen?m.name:'？？？'}</div>
          <div className="dt">{seen?`${TYPES[m.type].name}属性 · No.${String(m.id).padStart(2,'0')}`:'未发现'}</div>
          <div className="dt" style={{color:isFairy?'#c79bff':'#9fb0c6'}}>{isFairy?'妖精种':'灵兽种'}</div>
          <div className="dt" style={{color:caught?'#5fd0a6':'#9fb0c6'}}>{caught?'已捕获':seen?'已遇见':'-'}</div>
        </div>;
      };
      const beasts = Object.values(MONSTERS).filter(m => speciesRace(m.id) === 'beast');
      const fairies = Object.values(MONSTERS).filter(m => speciesRace(m.id) === 'fairy');
      return <div className="dex-wrap">
        <div className="dex-section-title">灵兽族 · {beasts.length} 种 <span>用灵兽球捕获</span></div>
        <div className="dex-grid">{beasts.map(renderDexCard)}</div>
        <div className="dex-section-title fairy">妖精族 · {fairies.length} 种 <span>用妖精球捕获</span></div>
        <div className="dex-grid">{fairies.map(renderDexCard)}</div>
      </div>;
    }
    if (name === 'save') return <div className="center-note">
      <p>存档经 API 自动保存在服务端 MySQL 独立库（jingling_story），每次操作后即时同步。</p>
      <p>当前账号：<b style={{color:'var(--accent)'}}>{save.profile.name}</b></p>
      <p>登录方式：本地测试账号（微信登录待资质就绪）</p>
      <p style={{color:'var(--accent)'}}>数据库与主项目 ai_anime 完全隔离，互不干扰。</p>
    </div>;
    if (name === 'help') return <div className="center-note help-note">
      <p>1. 在<b>主面板</b>点击林间小路（橙色高亮）或「探索」进入副本选择。</p>
      <p>2. 选副本后点场景右下角<b>「探索」</b>，服务端按种子判定遭遇精灵 / 物品。</p>
      <p>3. 遇敌进<b>回合制战斗</b>：用技能削弱对方，或点「精灵球」<b>选球种</b>捕获。</p>
      <p>4. <b>灵兽球</b>抓灵兽种、<b>妖精球</b>抓妖精种更准；用错球概率降为 60%。等级越高越准，顶级球对症必中。</p>
      <p>5. 战斗与探索得经验，升级进化；精灵性别与性格捕获时随机。<b>妖精秘境</b>在副本列表末位，栖息妖精一族。</p>
      <p>6. 右上角<b>☰ 菜单</b>里有队伍 / 背包 / 图鉴 / 任务 / 存档 / 主线，按 Esc 也可打开。</p>
      <p>7. 队伍面板可<b>设为出战、调整顺序、仓库存取、放生</b>；背包活力草可战斗外回血。</p>
      <p>8. 右上角「任务」完成目标后点<b>领取</b>拿金币和道具；主线剧情有红点提示。</p>
    </div>;
    return null;
  };

  return <div className="overlay panel">
    <div className="panel-box">
      <div className="panel-head"><h2>{titles[name]||name}</h2><button className="iconbtn" onClick={onClose}>×</button></div>
      <div className="panel-body">{content()}</div>
    </div>
  </div>;
}
