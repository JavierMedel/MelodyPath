/** Small helpers shared by the practice workspace components. */
import type { PracticeMode, SessionResult } from '../../engine/session';
import type { HandsOption } from '../../music/timeline';
import { ticksPerBeat, ticksPerMeasure, type Arrangement } from '../../music/types';

export interface ResumePoint {
  measure: number;
  mode: PracticeMode;
  hands: HandsOption;
}

export const ALL_MODES: readonly PracticeMode[] = ['listen', 'wait', 'rhythm', 'section'];

export const HAND_LABELS: Record<HandsOption, string> = {
  both: 'Both hands',
  right: 'Right hand',
  left: 'Left hand',
};

/** Runs worth keeping in the history: finished ones, or at least three seconds of real practice. */
export function isRecordable(result: SessionResult): boolean {
  return result.completed || result.activeMs >= 3000;
}

export function measureName(arr: Arrangement, index: number): string {
  const m = arr.measures[index];
  if (!m) return `Measure ${index + 1}`;
  return m.isPickup ? 'Pickup' : `Measure ${m.number}`;
}

export function isWholePiece(arr: Arrangement, from: number, to: number): boolean {
  return from === 0 && to === arr.measures.length - 1;
}

/** "Whole piece", "Measure 3", "Measures 3–6", "Pickup–measure 4". */
export function rangeLabel(arr: Arrangement, from: number, to: number): string {
  if (isWholePiece(arr, from, to)) return 'Whole piece';
  const a = arr.measures[from];
  const b = arr.measures[to];
  if (!a || !b) return 'Selection';
  if (from === to) return measureName(arr, from);
  if (a.isPickup) return `Pickup–measure ${b.number}`;
  return `Measures ${a.number}–${b.number}`;
}

/** Tempo range offered by the − / + buttons (40%–125% of the suggested tempo). */
export function tempoLimits(arr: Arrangement): { min: number; max: number; step: number } {
  const base = arr.tempo.bpm;
  return { min: Math.max(20, Math.round(base * 0.4)), max: Math.round(base * 1.25), step: Math.max(2, Math.round(base * 0.05)) };
}

/**
 * Beat within the bar for a count-in click, aligned with the music's own
 * barlines (so a count-in before a pickup reads "1 2 3 1 2" in 3/4).
 */
export function countInBarBeat(arr: Arrangement, playTick: number, beat: number, total: number): number {
  const beatTicks = ticksPerBeat(arr.time);
  const perBar = Math.max(1, Math.round(ticksPerMeasure(arr.time) / beatTicks));
  const tick = playTick - (total - beat + 1) * beatTicks;
  const index = Math.round((tick - arr.pickupTicks) / beatTicks);
  return (((index % perBar) + perBar) % perBar) + 1;
}
