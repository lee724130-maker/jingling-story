import React from 'react';
import type { SaveData } from '@shared/types';
import SpiritArt from './SpiritArt';

/** 场景左上角出战徽框：只显示当前出战（队伍首位）精灵与顺序，避免遮挡场景交互。 */
export default function TeamRail({ save, onOpenTeam }: { save: SaveData; onOpenTeam?: () => void }) {
  const lead = save.team[0];
  const count = Math.min(save.team.length, 6);
  return (
    <aside className="team-rail" onClick={onOpenTeam} title={`出战精灵 ${count}/6 · 点击查看队伍`}>
      {lead ? <SpiritArt species={lead.species} size={46} /> : <div className="tr-empty">—</div>}
      <span className="tr-order">{count}/6</span>
    </aside>
  );
}
