import React from 'react';
import { SPIRIT_SHEETS, SPIRIT_CELL, SPIRIT_LAYOUT } from '../game/config';

/** 从精灵群像图集中裁出指定物种的头像，纯 CSS 无依赖。
 *  图集 0/1 = 初代/第二世代（3列×2行），图集 2 = 妖精族（3列×3行）。
 *  background-position 百分比：列 col/(cols-1)*100%，行 row/(rows-1)*100%，与项目裁切约定一致。 */
export default function SpiritArt({ species, size = 56, className = '' }: { species: number; size?: number; className?: string }) {
  const cell = SPIRIT_CELL[species] || [0, 0, 0];
  const [col, row, sheet = 0] = cell;
  const layout = SPIRIT_LAYOUT[sheet] || SPIRIT_LAYOUT[0];
  const posX = layout.cols > 1 ? col / (layout.cols - 1) * 100 : 0;
  const posY = layout.rows > 1 ? row / (layout.rows - 1) * 100 : 0;
  return (
    <div className={'spirit-art ' + className} title={'No.'+species} style={{
      width: size, height: size, flex: 'none', borderRadius: 10,
      backgroundImage: `url(${SPIRIT_SHEETS[sheet] || SPIRIT_SHEETS[0]})`,
      backgroundSize: `${layout.cols * 100}% ${layout.rows * 100}%`,
      backgroundPosition: `${posX}% ${posY}%`,
      backgroundColor: 'transparent'
    }} />
  );
}
