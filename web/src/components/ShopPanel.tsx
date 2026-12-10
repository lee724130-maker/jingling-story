import React, { useState } from 'react';
import type { SaveData } from '@shared/types';
import { SHOP_ITEMS } from '@shared/maps';

export default function ShopPanel({ save, onBuy, buying, onClose }: {
  save: SaveData;
  onBuy: (item: string, count: number) => void;
  buying: boolean;
  onClose: () => void;
}) {
  const [count, setCount] = useState(1);
  const items = Object.entries(SHOP_ITEMS);
  return <div className="overlay panel">
    <div className="panel-box compact">
      <div className="panel-head"><h2>青芽村商店 <span style={{fontSize:12,color:'var(--accent2)',fontWeight:400}}>◈ {save.resources.coins}</span></h2>
        <button className="iconbtn" onClick={onClose}>×</button></div>
      <div className="panel-body">
        <div className="panel-split ps-two">
          <div className="ps-col ps-side">
            <div className="ps-label">补给出售</div>
            <p className="shop-lead">「欢迎光临！挑点补给再出发吧。」—— 商店老板 阿布</p>
            <div className="ps-stat"><span>持有灵石</span><b>◈ {save.resources.coins}</b></div>
            <div className="ps-stat"><span>商品种类</span><b>{items.length}</b></div>
            <div className="shop-count">
              <span>购买数量：</span>
              {[1, 5, 10].map(n => <button key={n} className={'shop-qty' + (count === n ? ' on' : '')} onClick={() => setCount(n)}>×{n}</button>)}
            </div>
            <div className="ps-hint">灵兽球抓灵兽种、妖精球抓妖精种更准；成长道具可在精灵详情中使用。</div>
          </div>
          <div className="ps-col ps-scroll">
            <div className="shop-list">
              {items.map(([id, item]) => {
                const cost = item.price * count, owned = save.bag[id] || 0;
                return <div key={id} className="shop-item">
                  <div className="shop-icon">{id.startsWith('tm_') ? '✦' : ['reroll_stone','ability_capsule','forget_stone'].includes(id) ? '✧' : id.startsWith('fairy') ? '✿' : (id === 'herb' ? '❀' : '◉')}</div>
                  <div className="shop-info">
                    <div className="shop-name">{item.name} <span className="shop-owned">持有 {owned}</span></div>
                    <div className="shop-price">单价 ◈{item.price}</div>
                  </div>
                  <button className="shop-buy" disabled={buying || save.resources.coins < cost}
                    onClick={() => onBuy(id, count)}>
                    {buying ? '…' : `购买 ◈${cost}`}
                  </button>
                </div>;
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
