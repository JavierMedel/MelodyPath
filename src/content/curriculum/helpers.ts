/** Small helpers for writing exercise music in the arrangement DSL. */
import type { ArrangementSource } from '../../music/compile';
import type { Difficulty } from '../../music/types';

export interface ExerciseMeta {
  title: string;
  arrangementTitle: string;
  tempo: number;
  difficulty?: Difficulty;
  key?: string;
  time?: string;
  pickup?: string;
}

function base(id: string, meta: ExerciseMeta): Omit<ArrangementSource, 'staves'> {
  return {
    id,
    title: meta.title,
    arrangementTitle: meta.arrangementTitle,
    difficulty: meta.difficulty ?? 1,
    key: meta.key ?? 'C',
    time: meta.time ?? '4/4',
    tempo: meta.tempo,
    ...(meta.pickup ? { pickup: meta.pickup } : {}),
  };
}

export function rightHand(id: string, meta: ExerciseMeta, music: string): ArrangementSource {
  return { ...base(id, meta), staves: [{ clef: 'treble', hand: 'right', voices: [music] }] };
}

export function leftHand(id: string, meta: ExerciseMeta, music: string): ArrangementSource {
  return { ...base(id, meta), staves: [{ clef: 'bass', hand: 'left', voices: [music] }] };
}

export function bothHands(id: string, meta: ExerciseMeta, right: string, left: string): ArrangementSource {
  return {
    ...base(id, meta),
    staves: [
      { clef: 'treble', hand: 'right', voices: [right] },
      { clef: 'bass', hand: 'left', voices: [left] },
    ],
  };
}
