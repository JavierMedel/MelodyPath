import { describe, expect, it } from 'vitest';
import { bothHands } from '../content/curriculum/helpers';
import type { PlayExercise } from '../content/types';
import { compileArrangement } from '../music/compile';
import { evaluateExerciseRun, minimumTempo } from './lessonPass';
import type { RhythmStats } from './rhythm';
import type { SessionResult } from './session';
import type { WaitStats } from './wait';

const SOURCE = bothHands('test.pass', { title: 'Test', arrangementTitle: 'Pass', tempo: 80 }, 'C4 D4 E4 F4 | G4/w', 'C3/w | C3/w');
const ARR = compileArrangement(SOURCE);

function exercise(mode: PlayExercise['mode'], pass: PlayExercise['pass'], extra: Partial<PlayExercise> = {}): PlayExercise {
  return { kind: 'play', instructions: '', music: SOURCE, mode, pass, ...extra };
}

const BASE = { hands: 'both', fromMeasure: 0, toMeasure: 1, tempoBpm: 80, activeMs: 30_000, completed: true, stoppedAtMeasure: null } as const;

function waitRun(accuracy: number | null, overrides: Partial<SessionResult> = {}): SessionResult {
  const stats: WaitStats = { totalSteps: 5, stepsCompleted: 5, correctPresses: 5, wrongPresses: 0, accuracy, wrongByMeasure: {}, stepsWithMistakes: 0 };
  return { ...BASE, mode: 'wait', kind: 'wait', stats, ...overrides } as SessionResult;
}

function rhythmRun(mode: 'rhythm' | 'section', score: number | null, passScores: (number | null)[], overrides: Partial<SessionResult> = {}): SessionResult {
  const stats: RhythmStats = {
    expected: 7,
    hits: 7,
    onTime: 7,
    early: 0,
    late: 0,
    missed: 0,
    pending: 0,
    extras: 0,
    wrongPitch: 0,
    creditSum: 7,
    meanAbsErrorMs: 20,
    score,
    missedByMeasure: {},
    problemsByMeasure: {},
  };
  return { ...BASE, mode, kind: 'rhythm', stats, passScores, toleranceMs: 250, ...overrides } as SessionResult;
}

describe('evaluateExerciseRun', () => {
  it('never counts listening or a run in another mode as an attempt', () => {
    const ex = exercise('wait', { minAccuracy: 0.8 });
    const listening = { ...BASE, mode: 'listen', kind: 'listening' } as SessionResult;
    expect(evaluateExerciseRun(ex, ARR, listening)).toMatchObject({ counts: false, passed: false });
    expect(evaluateExerciseRun(ex, ARR, rhythmRun('rhythm', 100, []))).toMatchObject({ counts: false, passed: false });
  });

  it('passes a Wait for me run only when it is complete, whole, two-handed and accurate enough', () => {
    const ex = exercise('wait', { minAccuracy: 0.8 });
    expect(evaluateExerciseRun(ex, ARR, waitRun(0.8))).toEqual({ counts: true, passed: true, unmet: [], accuracy: 0.8, score: null });

    for (const run of [
      waitRun(0.79),
      waitRun(null),
      waitRun(1, { completed: false, stoppedAtMeasure: 1 }),
      waitRun(1, { fromMeasure: 1 }),
      waitRun(1, { hands: 'right' }),
    ]) {
      const evaluation = evaluateExerciseRun(ex, ARR, run);
      expect(evaluation.counts).toBe(true);
      expect(evaluation.passed).toBe(false);
      expect(evaluation.unmet).toHaveLength(1);
    }
  });

  it('accepts both hands for an exercise that asks for one hand', () => {
    const ex = exercise('wait', { minAccuracy: 0.8 }, { hands: 'right' });
    expect(evaluateExerciseRun(ex, ARR, waitRun(0.9)).passed).toBe(true);
    expect(evaluateExerciseRun(ex, ARR, waitRun(0.9, { hands: 'left' })).passed).toBe(false);
  });

  it('requires at least 70% of the exercise tempo in rhythm mode', () => {
    const ex = exercise('rhythm', { minScore: 70 }, { tempoBpm: 90 });
    expect(minimumTempo(ex, ARR)).toBe(63);
    expect(evaluateExerciseRun(ex, ARR, rhythmRun('rhythm', 85, [], { tempoBpm: 63 })).passed).toBe(true);
    const slow = evaluateExerciseRun(ex, ARR, rhythmRun('rhythm', 85, [], { tempoBpm: 62 }));
    expect(slow).toMatchObject({ counts: true, passed: false, score: 85 });
    expect(slow.unmet.join(' ')).toContain('63 BPM');
    expect(evaluateExerciseRun(ex, ARR, rhythmRun('rhythm', 69, [], { tempoBpm: 90 })).passed).toBe(false);
  });

  it('judges section practice on the best fully played repetition', () => {
    const ex = exercise('section', { minScore: 80 });
    expect(evaluateExerciseRun(ex, ARR, rhythmRun('section', 50, [60, 95]))).toMatchObject({ passed: true, score: 95 });
    // When stopped, the last repetition may be partial and is ignored.
    const stopped = { completed: false, stoppedAtMeasure: 1 };
    expect(evaluateExerciseRun(ex, ARR, rhythmRun('section', 50, [60, 95], stopped))).toMatchObject({ passed: false, score: 60 });
    expect(evaluateExerciseRun(ex, ARR, rhythmRun('section', 50, [95], stopped))).toMatchObject({ passed: false, score: null });
  });
});
