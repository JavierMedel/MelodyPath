import { describe, expect, it } from 'vitest';
import { rightHand } from '../content/curriculum/helpers';
import { compileArrangement } from '../music/compile';
import { practiceSteps, type PracticeStep } from '../music/timeline';
import { WaitEvaluator } from './wait';

const C4 = 60;
const D4 = 62;
const E4 = 64;
const F4 = 65;
const G4 = 67;

function stepsOf(music: string): PracticeStep[] {
  const arr = compileArrangement(rightHand('test.wait', { title: 'Test', arrangementTitle: 'Wait', tempo: 60 }, music));
  return practiceSteps(arr, ['right']);
}

describe('WaitEvaluator', () => {
  it('reports a wrong note without advancing the step', () => {
    const wait = new WaitEvaluator(stepsOf('C4 D4 E4 F4'));
    expect(wait.noteOn(D4, 0)).toEqual({ type: 'wrong', midi: D4, step: 0, expected: [C4] });
    wait.noteOff(D4);
    expect(wait.noteOn(E4, 100).type).toBe('wrong');
    wait.noteOff(E4);
    expect(wait.currentIndex).toBe(0);
    expect(wait.current?.required).toEqual([C4]);

    expect(wait.noteOn(C4, 200)).toEqual({ type: 'step-complete', midi: C4, step: 0 });
    expect(wait.currentIndex).toBe(1);
    expect(wait.stats()).toMatchObject({ correctPresses: 1, wrongPresses: 2, stepsWithMistakes: 1, wrongByMeasure: { 0: 2 } });
    expect(wait.stats().accuracy).toBeCloseTo(1 / 3);
  });

  it('advances past a chord only after every required note is collected', () => {
    const wait = new WaitEvaluator(stepsOf('[C4 E4 G4]/h C4/h'));
    expect(wait.noteOn(C4, 0).type).toBe('correct');
    expect(wait.noteOn(E4, 40).type).toBe('correct');
    // A wrong key in between neither completes nor discards the notes already collected.
    expect(wait.noteOn(F4, 60).type).toBe('wrong');
    expect(wait.currentIndex).toBe(0);
    expect(wait.satisfiedPitches()).toEqual([C4, E4]);

    expect(wait.noteOn(G4, 80)).toEqual({ type: 'step-complete', midi: G4, step: 0 });
    expect(wait.currentIndex).toBe(1);
  });

  it('lets a chord be built one key at a time while the keys stay held', () => {
    const wait = new WaitEvaluator(stepsOf('[C4 E4 G4]/w'), { chordWindowMs: 1000 });
    wait.noteOn(C4, 0);
    wait.noteOn(E4, 4000);
    expect(wait.noteOn(G4, 9000)).toEqual({ type: 'finished', midi: G4, step: 0 });
    expect(wait.finished).toBe(true);
  });

  it('needs a released chord note to be replayed once the chord window has passed, counting it once', () => {
    const wait = new WaitEvaluator(stepsOf('[C4 E4 G4]/w'), { chordWindowMs: 1000 });
    wait.noteOn(C4, 0);
    wait.noteOff(C4);
    wait.noteOn(E4, 1500);
    expect(wait.noteOn(G4, 1600).type).toBe('correct');
    expect(wait.satisfiedPitches()).toEqual([E4, G4]);
    expect(wait.noteOn(C4, 1700).type).toBe('finished');
    expect(wait.stats()).toMatchObject({ correctPresses: 3, wrongPresses: 0 });
  });

  it('never lets one key press complete two steps', () => {
    const wait = new WaitEvaluator(stepsOf('C4 C4 [C4 E4]/h'));
    expect(wait.noteOn(C4, 0).type).toBe('step-complete');
    expect(wait.currentIndex).toBe(1);
    expect(wait.stats().correctPresses).toBe(1);

    // The repeated C4 has to be struck again.
    wait.noteOff(C4);
    expect(wait.noteOn(C4, 500).type).toBe('step-complete');
    expect(wait.currentIndex).toBe(2);

    // Still holding C4 from the previous step does not count for the chord.
    expect(wait.noteOn(E4, 600).type).toBe('correct');
    expect(wait.satisfiedPitches()).toEqual([E4]);
    expect(wait.finished).toBe(false);
    wait.noteOff(C4);
    expect(wait.noteOn(C4, 700).type).toBe('finished');
  });

  it('counts a chord note pressed twice for the same step only once', () => {
    const wait = new WaitEvaluator(stepsOf('[C4 E4 G4]/w'));
    expect(wait.noteOn(C4, 0).type).toBe('correct');
    wait.noteOff(C4);
    expect(wait.noteOn(C4, 100).type).toBe('repeat');
    wait.noteOff(C4);
    expect(wait.noteOn(C4, 200).type).toBe('repeat');
    expect(wait.stats()).toMatchObject({ correctPresses: 1, stepsCompleted: 0 });
  });

  it('ignores input once every step is done', () => {
    const wait = new WaitEvaluator(stepsOf('C4/w'));
    expect(wait.noteOn(C4, 0).type).toBe('finished');
    expect(wait.noteOn(D4, 10)).toEqual({ type: 'ignored', midi: D4 });
    expect(wait.stats()).toMatchObject({ stepsCompleted: 1, correctPresses: 1, wrongPresses: 0, accuracy: 1 });
  });

  it('reset clears progress, statistics and notes collected for a chord', () => {
    const wait = new WaitEvaluator(stepsOf('C4 [D4 F4]/h.'));
    wait.noteOn(E4, 0);
    wait.noteOff(E4);
    wait.noteOn(C4, 10);
    wait.noteOn(D4, 20);
    expect(wait.currentIndex).toBe(1);
    expect(wait.satisfiedPitches()).toEqual([D4]);

    wait.reset(1);
    expect(wait.currentIndex).toBe(1);
    expect(wait.satisfiedPitches()).toEqual([]);
    expect(wait.stats()).toEqual({
      totalSteps: 2,
      stepsCompleted: 1,
      correctPresses: 0,
      wrongPresses: 0,
      accuracy: null,
      wrongByMeasure: {},
      stepsWithMistakes: 0,
    });
    // D4 from before the reset no longer counts towards the chord.
    expect(wait.noteOn(F4, 30).type).toBe('correct');
    expect(wait.finished).toBe(false);

    wait.reset();
    expect(wait.currentIndex).toBe(0);
  });
});
