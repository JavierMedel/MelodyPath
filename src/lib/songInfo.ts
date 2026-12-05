/** Plain-language descriptions of arrangement metadata for the song screens. */
import type { Extent } from '../content/types';
import type { Arrangement, Hand, Tempo } from '../music/types';
import { formatDuration } from './format';

export function handsDescription(hands: readonly Hand[]): string {
  if (hands.length > 1) return 'Both hands';
  return hands[0] === 'left' ? 'Left hand only' : 'Right hand only';
}

const BEAT_NAMES: Record<Tempo['beatUnit'], string> = {
  q: 'quarter-note',
  h: 'half-note',
  'q.': 'dotted quarter-note',
  '8': 'eighth-note',
};

/** "92 BPM (quarter-note beats)" */
export function tempoDescription(tempo: Tempo): string {
  return `${tempo.bpm} BPM (${BEAT_NAMES[tempo.beatUnit]} beats)`;
}

export function timeSignatureText(arr: Arrangement): string {
  return `${arr.time.beats}/${arr.time.beatValue}`;
}

export const EXTENT_NOTES: Record<Extent, string> = {
  excerpt: 'An excerpt – not the complete piece.',
  theme: 'The main theme only, arranged for learning – not the complete work.',
  complete: 'The complete piece.',
};

/** "about 40 s" – rounded, because it depends on the tempo you choose. */
export function durationDescription(seconds: number): string {
  const rounded = seconds < 60 ? Math.max(5, Math.round(seconds / 5) * 5) : Math.round(seconds / 10) * 10;
  return `about ${formatDuration(rounded * 1000)}`;
}
