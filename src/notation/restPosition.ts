/**
 * Vertical placement of rests. Kept free of VexFlow so it can be unit tested.
 *
 * Staff positions use VexFlow's numbering: 1 = bottom line, 5 = top line,
 * x.5 = the space above line x, values outside 1–5 are above/below the staff.
 */
import type { Clef, MusicEvent, NoteValue, SpelledPitch } from '../music/types';

const STEP_INDEX: Record<SpelledPitch['step'], number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
/** Diatonic number (octave × 7 + step) of each clef's bottom line: E4 and G2. */
const BOTTOM_LINE: Record<Clef, number> = { treble: 4 * 7 + 2, bass: 2 * 7 + 4 };
/**
 * How far each rest glyph reaches above and below its anchor, in staff spaces
 * rounded up – the same rounding VexFlow uses when it checks a rest against
 * another voice (if the check fails, VexFlow nudges the rest by one line only).
 */
const REST_REACH: Record<NoteValue, { up: number; down: number }> = {
  w: { up: 1, down: 1 },
  h: { up: 1, down: 1 },
  q: { up: 2, down: 2 },
  '8': { up: 1, down: 1 },
  '16': { up: 1, down: 2 },
};
/** Clearance VexFlow requires between a rest and a note of another voice. */
const VOICE_GAP = 0.5;

export function staffLine(pitch: Pick<SpelledPitch, 'step' | 'octave'>, clef: Clef): number {
  return (pitch.octave * 7 + STEP_INDEX[pitch.step] - BOTTOM_LINE[clef]) / 2 + 1;
}

/** VexFlow key (e.g. "d/5") that puts a rest at the given staff position. */
export function restKeyForLine(line: number, clef: Clef): string {
  const diatonic = BOTTOM_LINE[clef] + Math.round((line - 1) * 2);
  return `${'cdefgab'[((diatonic % 7) + 7) % 7]}/${Math.floor(diatonic / 7)}`;
}

/**
 * Staff position for a rest. Whole rests hang from a line and half rests sit on
 * one. On a staff with two voices, voice 1's rests start high and voice 2's low,
 * and each moves further out until it clears the notes the other voice starts at
 * the same moment (anywhere in the measure, for a whole-measure rest).
 *
 * `staffEvents` may include the rest's own voice; those events are ignored.
 */
export function restLine(rest: MusicEvent, clef: Clef, voiceCount: number, staffEvents: readonly MusicEvent[]): number {
  const value: NoteValue = rest.measureRest ? 'w' : rest.notated.value;
  const onLine = value === 'w' || value === 'h';
  if (voiceCount < 2) return value === 'w' ? 4 : 3;

  const upper = rest.voice === 1;
  const step = onLine ? 1 : 0.5;
  const reach = REST_REACH[value];
  let line = onLine ? (upper ? 5 : 1) : upper ? 4.5 : 1.5;
  for (const other of staffEvents) {
    if (other.kind !== 'note' || other.staff !== rest.staff || other.voice === rest.voice) continue;
    if (rest.measureRest ? other.measure !== rest.measure : other.tick !== rest.tick) continue;
    const lines = other.pitches.map((p) => staffLine(p, clef));
    if (upper) {
      const top = Math.max(...lines);
      while (line - reach.down <= top + VOICE_GAP) line += step;
    } else {
      const bottom = Math.min(...lines);
      while (line + reach.up >= bottom - VOICE_GAP) line -= step;
    }
  }
  return line;
}
