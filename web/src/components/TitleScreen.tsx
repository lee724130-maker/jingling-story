import React, { useEffect, useState } from 'react';
import type { AccountCharacter, Gender } from '@shared/types';
import { ART } from '../game/config';

type View = 'intro' | 'account' | 'select' | 'create' | 'gender';
type AccountMode = 'login' | 'register';

export interface AccountInfo { uid: number; username: string; token: string; }

export default function TitleScreen({ characters, account, onAccountSubmit, onPick, onCreate, onDelete, onSwitchAccount, onLegacyCreate }: {
  characters: AccountCharacter[];
  account: AccountInfo | null;
  onAccountSubmit: (mode: AccountMode, username: string, password: string) => Promise<boolean>;
  onPick: (c: AccountCharacter) => Promise<void>;
  onCreate: (name: string, gender: Gender) => Promise<void>;
  onDelete: (name: string) => Promise<void>;
  onSwitchAccount: () => void;
  onLegacyCreate?: (name: string, gender: Gender) => Promise<void>;
}) {
  const [view, setView] = useState<View>(() => {
    if (new URLSearchParams(window.location.search).has('autostart')) return 'create';
    return account ? 'select' : 'intro';
  });
  const [mode, setMode] = useState<AccountMode>('login');
  const [name, setName] = useState('小训练师');
  const [gender, setGender] = useState<Gender>('male');
  const [accountName, setAccountName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const compat = new URLSearchParams(window.location.search).has('autostart');

  useEffect(() => {
    if (compat) return;
    setView(account ? (characters.length ? 'select' : 'create') : 'intro');
    // characters 故意不进依赖：账号切换时按当时列表决定落点，后续列表变化不打断当前页
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.uid, compat]);

  const avatar = (g: Gender) => g === 'male' ? ART.trainerMaleAnime : ART.trainerFemaleAnime;
  const portrait = (g: Gender, cls = '') => <img className={cls} src={avatar(g)} alt="训练师" />;
  // 视觉4.0：二次元主视觉全身立绘（透明底）
  const hero = (g: Gender, cls = '') => <img className={cls}
    src={g === 'male' ? ART.trainerMaleB : ART.trainerFemaleB} alt={g === 'male' ? '男训练师' : '女训练师'} draggable={false} />;
  const logo = <div className="b-logo"><span className="b-logo-main">精灵物语</span>
    <span className="b-logo-sub">SPIRIT TALES</span></div>;
  const genderButtons = () => (
    <div className="gender-pick">
      {(['male', 'female'] as Gender[]).map(g => (
        <button key={g} className={'bigbtn gender-opt' + (gender === g ? ' selected' : '')}
          onClick={() => setGender(g)}>{g === 'male' ? '♂ 男生' : '♀ 女生'}</button>
      ))}
    </div>
  );

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await fn(); }
    catch (e: any) { setError(e?.message || '操作失败，请重试'); }
    finally { setBusy(false); }
  };

  const submitAccount = () => run(async () => {
    if (accountName.trim().length < 2) { setError('账号名至少 2 个字符'); return; }
    if (password.length < 4) { setError('密码至少 4 位'); return; }
    const hasCharacters = await onAccountSubmit(mode, accountName.trim(), password);
    setPassword('');
    setView(hasCharacters ? 'select' : 'create');
  });

  const submitCreate = () => run(async () => {
    if (name.trim().length < 2) { setError('角色名至少 2 个字符'); return; }
    if (compat && onLegacyCreate) await onLegacyCreate(name.trim(), gender);
    else await onCreate(name.trim(), gender);
  });

  return (
    <div className="overlay center title-screen">
      <div className={'title-card title-card-' + view + (view === 'select' ? ' title-card-wide' : '')}>
        {view === 'intro' && <>
          <div className="b-hero-stage">
            {hero('male', 'b-hero b-hero-left')}
            {logo}
            {hero('female', 'b-hero b-hero-right')}
          </div>
          <div className="title-brand">
            <div className="title-emblem">灵</div>
            <div className="title-brand-text">
              <h1>精灵物语</h1>
              <p className="tagline">晴空之下 · 万物有灵</p>
            </div>
          </div>
          <div className="title-divider"><i />初见 · 青芽村<i /></div>
          <p className="title-lead">在山与海之间，遇见你的第一只伙伴。<br />捕获、培养、进化，写下属于你的冒险手记。</p>
          <div className="title-actions">
            <button className="bigbtn primary" onClick={() => setView('account')}>开始游戏</button>
          </div>
          <p className="title-note">原创 IP · 男女双形象 · 手绘冒险</p>
        </>}

        {view === 'account' && <>
          <div className="b-account-aside">{hero('female', 'b-hero b-hero-aside')}</div>
          <div className="account-head">
            <div className="title-emblem small">灵</div>
            <div className="account-head-text">
              <h2 className="title-subtitle">账号登录 / 注册</h2>
              <p className="title-select-note">登录后自动记住，下次打开直接进入</p>
            </div>
          </div>
          <div className="title-actions account-form">
            <div className="account-mode">
              <button className={'bigbtn' + (mode === 'login' ? ' selected' : '')}
                onClick={() => { setMode('login'); setError(''); }}>登录</button>
              <button className={'bigbtn' + (mode === 'register' ? ' selected' : '')}
                onClick={() => { setMode('register'); setError(''); }}>注册</button>
            </div>
            <label className="field">
              <input className="login-input" value={accountName} maxLength={20}
                onChange={e => setAccountName(e.target.value)} placeholder="请输入账号名" />
            </label>
            <label className="field">
              <input className="login-input" type="password" value={password} maxLength={32}
                onChange={e => setPassword(e.target.value)} placeholder="请输入密码（至少 4 位）" />
            </label>
            <button className="bigbtn primary account-submit" disabled={busy || accountName.trim().length < 2 || password.length < 4}
              onClick={submitAccount}>{busy ? '请稍候…' : mode === 'login' ? '登录账号' : '注册并登录'}</button>
            {error && <div className="title-error">{error}</div>}
          </div>
          <div className="title-actions title-actions-row">
            <button className="bigbtn" onClick={() => setView('intro')}>返回</button>
          </div>
        </>}

        {view === 'select' && <>
          <div className="select-head">
            <div className="select-badge">训</div>
            <div className="select-head-text">
              <h2 className="title-subtitle">选择角色</h2>
              <p className="title-select-note">账号「{account?.username || ''}」· 角色存档彼此独立</p>
            </div>
            <span className="role-count">{characters.length} 个角色</span>
          </div>
          <div className="char-list">
            {characters.map((c, i) => (
              <div key={c.name} className="char-card">
                <div className="char-card-top">
                  <div className="char-avatar">{hero(c.gender, 'char-hero')}</div>
                  <div className="char-meta">
                    <span className="char-order">No.{String(i + 1).padStart(2, '0')}</span>
                    <b>{c.name}</b>
                    <small>{c.gender === 'male' ? '♂ 男生' : '♀ 女生'}</small>
                    <small className="char-time">上次进入 {new Date(c.lastPlayedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</small>
                  </div>
                </div>
                <div className="char-actions">
                  <button className="bigbtn primary char-enter" disabled={busy}
                    onClick={() => run(() => onPick(c))}>进入游戏</button>
                  {confirmDelete === c.name ? (
                    <div className="char-del-confirm">
                      <span>确认删除？</span>
                      <button className="char-del-yes" disabled={busy}
                        onClick={() => run(async () => { await onDelete(c.name); setConfirmDelete(null); })}>删除</button>
                      <button className="char-del-no" onClick={() => setConfirmDelete(null)}>取消</button>
                    </div>
                  ) : (
                    <button className="char-del" aria-label={`删除角色 ${c.name}`} disabled={busy}
                      onClick={() => setConfirmDelete(c.name)}>删除角色</button>
                  )}
                </div>
              </div>
            ))}
            {!characters.length && <div className="center-note">该账号还没有角色，先创建一个吧。</div>}
          </div>
          {error && <div className="title-error">{error}</div>}
          <div className="title-actions title-actions-row">
            <button className="bigbtn primary" onClick={() => setView('create')}>新建角色</button>
            <button className="bigbtn" onClick={onSwitchAccount}>切换账号</button>
          </div>
        </>}

        {view === 'create' && <>
          <div className="create-head">
            <div className="title-emblem small">灵</div>
            <h2 className="title-subtitle">新建角色</h2>
            <p className="title-select-note">角色名与训练师形象在同一页完成，只属于当前账号。</p>
          </div>
          <div className="role-create-grid">
            <div className="role-preview-panel">
              <div className="preview-halo">{hero(gender, 'char-hero')}</div>
              <div className="preview-caption">训练师形象预览</div>
              <div className="preview-account">账号：{account?.username || '当前账号'}</div>
            </div>
            <div className="title-actions role-form">
              <input className="login-input" value={name} maxLength={12}
                onChange={e => setName(e.target.value)} placeholder="输入新角色名" />
              {genderButtons()}
              <button className="bigbtn primary account-submit" disabled={busy || name.trim().length < 2}
                onClick={submitCreate}>{busy ? '请稍候…' : compat ? '开始游戏' : '创建并进入'}</button>
              {error && <div className="title-error">{error}</div>}
            </div>
          </div>
          <div className="title-actions title-actions-row">
            {characters.length > 0 && <button className="bigbtn" onClick={() => setView('select')}>返回角色列表</button>}
            {!compat && <button className="bigbtn" onClick={onSwitchAccount}>切换账号</button>}
          </div>
        </>}

        {view === 'gender' && <>
          <div className="trainer-preview">{hero(gender, 'char-hero')}</div>
          <h1>选择形象</h1>
          <p className="tagline">{name.trim()}</p>
          <div className="title-actions" style={{ width: 260 }}>
            <div className="center-note">选择你的形象</div>
            {genderButtons()}
            <button className="bigbtn primary" onClick={() => onLegacyCreate?.(name.trim(), gender)}>进入精灵世界</button>
            <button className="bigbtn" onClick={() => setView('create')}>返回改名字</button>
          </div>
        </>}
      </div>
    </div>
  );
}
