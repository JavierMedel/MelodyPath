import { describe, expect, it } from 'vitest';
import { compileArrangement, type StaffSource } from '../music/compile';
import type { MusicEvent } from '../music/types';
import { restKeyForLine, restLine, staffLine } from './restPosition';

function compileStaff(staff: StaffSource, time = '4/4'): MusicEvent[] {
  return compileArrangement({
    id: 'test.rests',
    title: 'Test',
    arrangementTitle: 'Rests',
    difficulty: 1,
    key: 'C',
    time,
    tempo: 60,
    staves: [staff],
  }).events;
}

const restsIn = (events: MusicEvent[]) => events.filter((e) => e.kind === 'rest');

describe('rest placement', () => {
  it('lifts a voice-1 rest clear of a note voice 2 holds at the same time', () => {
    // Bach's Prelude in C, measure 1: the middle voice rests while the bass holds middle C.
    const events = compileStaff({ clef: 'bass', hand: 'left', voices: ['r/16 E4/8.~ E4/q r/16 E4/8.~ E4/q', 'C4/h C4/h'] });
    const middleC = staffLine({ step: 'C', octave: 4 }, 'bass');
    expect(restsIn(events)).toHaveLength(2);
    for (const rest of restsIn(events)) {
      // A sixteenth rest reaches two spaces below its anchor.
      expect(restLine(rest, 'bass', 2, events) - 2).toBeGreaterThan(middleC + 0.5);
    }
  });

  it('keeps the usual upper-voice position when the other voice is low', () => {
    const events = compileStaff({ clef: 'bass', hand: 'left', voices: ['r/q [B3 D4 F#4]/h', 'G2/h.'] }, '3/4');
    expect(restLine(restsIn(events)[0], 'bass', 2, events)).toBe(4.5);
  });

  it('drops a voice-2 rest below the notes of voice 1', () => {
    const events = compileStaff({ clef: 'bass', hand: 'left', voices: ['[C3 E3]/h [C3 E3]', 'r/h G2'] });
    const line = restLine(restsIn(events)[0], 'bass', 2, events);
    // A half rest reaches one space above its anchor; C3's head reaches half a space below its line.
    expect(line + 1).toBeLessThan(staffLine({ step: 'C', octave: 3 }, 'bass') - 0.5);
    expect(Number.isInteger(line)).toBe(true);
  });

  it('hangs a whole-measure rest from the fourth line of a single-voice staff', () => {
    const treble = compileStaff({ clef: 'treble', hand: 'right', voices: ['R | C4/w'] });
    const bass = compileStaff({ clef: 'bass', hand: 'left', voices: ['R | C3/w'] });
    expect(restKeyForLine(restLine(restsIn(treble)[0], 'treble', 1, treble), 'treble')).toBe('d/5');
    expect(restKeyForLine(restLine(restsIn(bass)[0], 'bass', 1, bass), 'bass')).toBe('f/3');
  });
});
