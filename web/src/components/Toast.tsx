import React from 'react';

export default function Toast({ text, docked = false }: { text: string; docked?: boolean }) {
  // 面板打开时提示下沉到画框底部，避免盖住面板标题与内容
  return <div className={'toast' + (docked ? ' toast-docked' : '')}>{text}</div>;
}
