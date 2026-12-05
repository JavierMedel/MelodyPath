/**
 * Plain-text description of an arrangement, measure by measure. Shown under the
 * score as an accessible alternative (and as a fallback if drawing fails).
 */
import { pitchLabel } from '../music/pitch';
import type { Arrangement, Hand, MusicEvent, NotatedDuration, NoteValue } from '../music/types';

const VALUE_NAMES: Record<NoteValue, string> = { w: 'whole', h: 'half', q: 'quarter', '8': 'eighth', '16': 'sixteenth' };
const HAND_NAMES: Record<Hand, string> = { right: 'Right hand', left: 'Left hand' };

export function durationName(d: NotatedDuration): string {
  return `${d.dots ? 'dotted ' : ''}${VALUE_NAMES[d.value]}${d.triplet ? ' triplet' : ''}`;
}

export function describeEvent(e: MusicEvent): string {
  if (e.kind === 'rest') return e.measureRest ? 'rest for the whole measure' : `${durationName(e.notated)} rest`;
  const names = e.pitches.map((p) => pitchLabel(p)).join(' + ');
  const held = e.tiedFromPrevious.length > 0 && e.tiedFromPrevious.length === e.pitches.length ? ' (held on, not played again)' : '';
  const fingers = e.fingering?.some((f) => f !== null && f !== undefined)
    ? `, finger ${e.fingering.map((f) => (f === null || f === undefined ? '–' : String(f))).join('-')}`
    : '';
  return `${e.pitches.length > 1 ? 'chord ' : ''}${names} ${durationName(e.notated)}${held}${fingers}`;
}

export interface MeasureText {
  index: number;
  number: number;
  isPickup: boolean;
  parts: { hand: Hand; text: string }[];
}

export function measureTexts(arr: Arrangement): MeasureText[] {
  return arr.measures.map((m) => {
    const parts = arr.staves.map((staff, si) => {
      const events = arr.events.filter((e) => e.measure === m.index && e.staff === si);
      const voices = [...new Set(events.map((e) => e.voice))].sort((a, b) => a - b);
      const voiceTexts = voices.map((v) =>
        events
          .filter((e) => e.voice === v)
          .map(describeEvent)
          .join(', '),
      );
      const text =
        voiceTexts.length === 0 ? 'nothing' : voiceTexts.length === 1 ? voiceTexts[0] : voiceTexts.map((t, i) => `voice ${i + 1}: ${t}`).join('; ');
      return { hand: staff.hand, text };
    });
    return { index: m.index, number: m.number, isPickup: m.isPickup, parts };
  });
}

export function handName(hand: Hand): string {
  return HAND_NAMES[hand];
}
