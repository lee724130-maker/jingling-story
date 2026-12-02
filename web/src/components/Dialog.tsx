import React from 'react';

export default function Dialog({ lines, onNext, onDone, portrait, speaker, scene }: {
  lines: string[]; onNext: () => void; onDone?: () => void; portrait?: string; speaker?: string; scene?: string;
}) {
  if (!lines.length) return null;
  const advance = () => { if (lines.length <= 1) onDone?.(); onNext(); };
  return <div className={'dialog' + (scene ? ' dialog-scened' : '')} onClick={advance}>
    {scene && <div className="dialog-scene" style={{ backgroundImage: `url(${scene})` }} aria-hidden="true" />}
    <div className={'dialog-box' + (portrait ? '' : ' no-portrait')}>
      {portrait && <img className="dialog-portrait" src={portrait} alt={speaker || '说话人'} draggable={false} />}
      {speaker && <div className="dialog-speaker">{speaker}</div>}
      <p key={lines[0]}>{lines[0]}</p>
      <span className="dialog-next">{lines.length <= 1 ? '完成 ▾' : '点击继续 ▾'}</span>
    </div>
  </div>;
}
