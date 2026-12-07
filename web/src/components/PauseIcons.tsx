import React from 'react';

export type PauseIconName =
  | 'profile' | 'team' | 'bag' | 'dex' | 'story' | 'world' | 'quest'
  | 'daily' | 'arena' | 'egg' | 'achievement' | 'shop' | 'save' | 'help'
  | 'audioOn' | 'audioOff' | 'volume' | 'close' | 'exit' | 'pause';

/** 暂停菜单专用线性图标：统一 24×24 视口与 1.8 描边，和暖白/红白主题一致。 */
export default function PauseIcon({ name, className }: { name: PauseIconName; className?: string }) {
  const body = (() => {
    switch (name) {
      case 'profile':
        return <>
          <circle cx="12" cy="8" r="3.2" />
          <path d="M5.5 19.5c.6-3.4 3-5.2 6.5-5.2s5.9 1.8 6.5 5.2" />
        </>;
      case 'team':
        return <>
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 19c.5-3 2.5-4.6 5.5-4.6s5 1.6 5.5 4.6" />
          <path d="M16 5.6a2.9 2.9 0 0 1 0 5.6M16.5 14.6c2.1.5 3.5 2 4 4.4" />
        </>;
      case 'bag':
        return <>
          <path d="M7 9.5V7a5 5 0 0 1 10 0v2.5" />
          <rect x="5.5" y="9.5" width="13" height="10.5" rx="3" />
          <path d="M9 13h6M9 9.5V7h6v2.5" />
        </>;
      case 'dex':
        return <>
          <rect x="4.5" y="4" width="15" height="16" rx="3" />
          <path d="M9 4v16M12 9h4.5M12 13h4.5M12 17h3" />
        </>;
      case 'story':
        return <>
          <path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" />
          <path d="M8 9h8M8 13h8M8 17h5" />
        </>;
      case 'world':
        return <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M3.5 12h17M12 3.5c2.3 2.3 3.5 5.2 3.5 8.5S14.3 18.2 12 20.5C9.7 18.2 8.5 15.3 8.5 12S9.7 5.8 12 3.5z" />
        </>;
      case 'quest':
        return <>
          <path d="M6 21V4" />
          <path d="M6 5h11l-2.5 4L17 13H6" />
        </>;
      case 'daily':
        return <>
          <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
          <path d="M4 10h16M8 3.5v4M16 3.5v4" />
          <path d="M8.5 14l2 2 4-4" />
        </>;
      case 'arena':
        return <>
          <path d="M5 4l9 9M4 5l3-1 8 8M19 4l-9 9M20 5l-3-1-8 8" />
          <path d="M9.5 17.5l5 5M14.5 17.5l-5 5" />
        </>;
      case 'egg':
        return <>
          <path d="M12 3.5c3.3 0 6 5.1 6 9.2A6 6 0 0 1 6 12.7c0-4.1 2.7-9.2 6-9.2z" />
          <path d="M9.2 12.6c.4 1.9 1.5 2.9 3.2 3.2" />
          <circle cx="10.2" cy="9.2" r=".9" />
        </>;
      case 'achievement':
        return <>
          <path d="M8.5 4h7v5a3.5 3.5 0 0 1-7 0z" />
          <path d="M8.5 6H5.5v2a3 3 0 0 0 3 3M15.5 6h3v2a3 3 0 0 1-3 3M12 12.5V16M9.5 20h5M10.5 17h3" />
        </>;
      case 'shop':
        return <>
          <path d="M4.5 9.5h15V20h-15z" />
          <path d="M4.5 9.5 6.5 4.5h11l2 5" />
          <path d="M9.5 20v-6h5v6" />
        </>;
      case 'save':
        return <>
          <path d="M7 18a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 9.5a4.2 4.2 0 0 1 .5 8.5" />
          <path d="M12 20v-7M9 16l3-3 3 3" />
        </>;
      case 'help':
        return <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.5 9.5a2.6 2.6 0 1 1 3.6 2.5c-.8.4-1.1 1-1.1 1.8v.3" />
          <circle cx="12" cy="17.2" r="0.9" fill="currentColor" stroke="none" />
        </>;
      case 'audioOn':
        return <>
          <path d="M5 10v4h3l4 3V7L8 10z" />
          <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
        </>;
      case 'audioOff':
        return <>
          <path d="M5 10v4h3l4 3V7L8 10z" />
          <path d="M16 10l5 4M21 10l-5 4" />
        </>;
      case 'volume':
        return <>
          <path d="M5 7h14M5 12h14M5 17h14" />
          <circle cx="9" cy="7" r="2" />
          <circle cx="15" cy="12" r="2" />
          <circle cx="10" cy="17" r="2" />
        </>;
      case 'close':
        return <path d="M6 6l12 12M18 6 6 18" />;
      case 'exit':
        return <>
          <path d="M15 5h2.5A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5H15" />
          <path d="M10 8 6 12l4 4M6.5 12H15" />
        </>;
      case 'pause':
        return <path d="M9 6v12M15 6v12" />;
    }
  })();
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {body}
  </svg>;
}
