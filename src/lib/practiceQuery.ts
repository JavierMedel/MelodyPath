/** Practice options requested in a /practice/:id link, validated against the arrangement (pure). */
import type { PracticeMode, PracticeOptions } from '../engine/session';
import { handOptions, type HandsOption } from '../music/timeline';
import type { Arrangement } from '../music/types';

const MODES: readonly PracticeMode[] = ['listen', 'wait', 'rhythm', 'section'];

function intParam(value: string | null): number | null {
  if (value === null || !/^\d{1,4}$/.test(value)) return null;
  return Number(value);
}

/**
 * Reads `mode`, `hands`, `from` and `to` (0-based measure indices). Anything
 * invalid for this arrangement is ignored rather than trusted.
 */
export function practiceOptionsFromQuery(arr: Arrangement, query: URLSearchParams): Partial<PracticeOptions> {
  const out: Partial<PracticeOptions> = {};
  const mode = query.get('mode') as PracticeMode | null;
  if (mode && MODES.includes(mode)) out.mode = mode;
  const hands = query.get('hands') as HandsOption | null;
  if (hands && handOptions(arr).includes(hands)) out.hands = hands;
  const last = arr.measures.length - 1;
  const from = intParam(query.get('from'));
  const to = intParam(query.get('to'));
  if (from !== null && from <= last) {
    out.fromMeasure = from;
    out.toMeasure = to !== null && to >= from && to <= last ? to : last;
  }
  return out;
}

/** True when the link asks for something specific, so an old resume point should not be offered. */
export function isSpecificRequest(query: URLSearchParams): boolean {
  return query.has('mode') || query.has('from');
}
