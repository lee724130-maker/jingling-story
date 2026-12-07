import React from 'react';
import type { Gender } from '@shared/types';
import { ART } from '../game/config';

/** 视觉4.0 二次元主视觉半身头像（透明底头肩特写），用于对话/选宠/名片。
 *  全身立绘见 trainerMaleB/trainerFemaleB，仅用于登录/主页大视觉。 */
export function portraitOf(gender: Gender): string {
  return gender === 'female' ? ART.trainerFemaleBPortrait : ART.trainerMaleBPortrait;
}

export default function TrainerPortrait({ gender, size = 96, className = '', title }: {
  gender: Gender; size?: number; className?: string; title?: string;
}) {
  return <img
    className={'trainer-portrait ' + className}
    src={portraitOf(gender)}
    alt={gender === 'female' ? '女训练师' : '男训练师'}
    title={title}
    style={{ width: size, height: size }}
    draggable={false}
  />;
}
