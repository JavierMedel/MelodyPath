import { describe, expect, it } from 'vitest';
import { RhythmEvaluator, toleranceMs, type RhythmTarget } from './rhythm';

const C4 = 60;
const D4 = 62;
const E4 = 64;

/** Targets keyed by id; `timeOf` reads the expected audio time (seconds) from this table. */
function setup(specs: { id: string; midi: number; at: number; pass?: number; measure?: number }[], options: { tol?: number; anyPitch?: boolean } = {}) {
  const times = new Map<string, number>();
  const targets: RhythmTarget[] = specs.map((s, i) => {
    times.set(s.id, s.at);
    return { id: s.id, pass: s.pass ?? 0, midi: s.midi, tick: i * 480, measure: s.measure ?? 0, eventId: `ev.${s.id}` };
  });
  const evaluator = new RhythmEvaluator({
    toleranceMs: options.tol ?? 250,
    anyPitch: options.anyPitch,
    timeOf: (t) => times.get(t.id) ?? NaN,
  });
  evaluator.addTargets(targets);
  return evaluator;
}

describe('toleranceMs', () => {
  it('scales with the beat length but stays inside the preset bounds', () => {
    expect(toleranceMs('relaxed', 1000)).toBe(350);
    expect(toleranceMs('relaxed', 2000)).toBe(400);
    expect(toleranceMs('relaxed', 250)).toBe(180);
    expect(toleranceMs('strict', 500)).toBe(75);
    expect(toleranceMs('strict', 300)).toBe(70);
  });
});

describe('RhythmEvaluator', () => {
  it('grades timing inside the window and treats presses outside it as extras', () => {
    // ±250 ms window; full credit within ±125 ms, falling linearly to 0.5 at the edge.
    const rhythm = setup([
      { id: 'a', midi: C4, at: 1 },
      { id: 'b', midi: C4, at: 2 },
      { id: 'c', midi: C4, at: 3 },
      { id: 'd', midi: C4, at: 4 },
    ]);
    expect(rhythm.input(C4, 1.125)).toMatchObject({ kind: 'hit', target: { id: 'a' }, errorMs: 125, credit: 1, timing: 'on-time' });
    expect(rhythm.input(C4, 1.8125)).toMatchObject({ kind: 'hit', target: { id: 'b' }, errorMs: -187.5, credit: 0.75, timing: 'early' });
    expect(rhythm.input(C4, 3.25)).toMatchObject({ kind: 'hit', target: { id: 'c' }, errorMs: 250, credit: 0.5, timing: 'late' });
    expect(rhythm.input(C4, 4.375)).toEqual({ kind: 'extra', midi: C4 });

    expect(rhythm.stats()).toMatchObject({ expected: 4, hits: 3, onTime: 1, early: 1, late: 1, pending: 1, extras: 1, creditSum: 2.25 });
    // 100 × (2.25 / 4) × (3 / 4)
    expect(rhythm.stats().score).toBe(42);
  });

  it('credits each expected note at most once, so repeating a press scores nothing extra', () => {
    const rhythm = setup([{ id: 'a', midi: C4, at: 1 }]);
    expect(rhythm.input(C4, 1).kind).toBe('hit');
    expect(rhythm.input(C4, 1.0625)).toEqual({ kind: 'extra', midi: C4 });
    expect(rhythm.input(C4, 1.125)).toEqual({ kind: 'extra', midi: C4 });
    expect(rhythm.stats()).toMatchObject({ expected: 1, hits: 1, extras: 2, creditSum: 1 });
    expect(rhythm.stats().score).toBe(33);
  });

  it('reports a wrong pitch near a target, keeps the target open and counts the press against the score', () => {
    const rhythm = setup([{ id: 'a', midi: C4, at: 1, measure: 3 }]);
    expect(rhythm.input(D4, 1)).toMatchObject({ kind: 'wrong-pitch', midi: D4, near: { id: 'a' } });
    expect(rhythm.input(C4, 1.0625)).toMatchObject({ kind: 'hit', target: { id: 'a' } });
    expect(rhythm.stats()).toMatchObject({ hits: 1, wrongPitch: 1, extras: 0, score: 50, problemsByMeasure: { 3: 1 } });
  });

  it('matches the nearest pending target of the same pitch', () => {
    const rhythm = setup([
      { id: 'a', midi: C4, at: 1 },
      { id: 'b', midi: C4, at: 1.25 },
      { id: 'c', midi: E4, at: 1.1875 },
    ]);
    expect(rhythm.input(C4, 1.1875)).toMatchObject({ kind: 'hit', target: { id: 'b' } });
    expect(rhythm.input(C4, 1.1875)).toMatchObject({ kind: 'hit', target: { id: 'a' } });
    expect(rhythm.input(C4, 1.1875)).toMatchObject({ kind: 'wrong-pitch', near: { id: 'c' } });
  });

  it('accepts any key for rhythm-only targets', () => {
    const rhythm = setup([{ id: 'a', midi: C4, at: 1 }], { anyPitch: true });
    expect(rhythm.input(D4, 1)).toMatchObject({ kind: 'hit', target: { id: 'a' } });
  });

  it('marks a note missed only after its window has closed', () => {
    const rhythm = setup([{ id: 'a', midi: C4, at: 1, measure: 2 }]);
    expect(rhythm.advance(1.25)).toEqual([]);
    expect(rhythm.advance(1.375).map((t) => t.id)).toEqual(['a']);
    expect(rhythm.advance(2)).toEqual([]);
    // A late press can no longer claim the missed note.
    expect(rhythm.input(C4, 1.125).kind).toBe('extra');
    expect(rhythm.stats()).toMatchObject({ missed: 1, hits: 0, score: 0, missedByMeasure: { 2: 1 } });
  });

  it('ignores stray presses when extras are not counted (count-in, gaps)', () => {
    const rhythm = setup([{ id: 'a', midi: C4, at: 5 }]);
    expect(rhythm.input(E4, 1, false)).toEqual({ kind: 'ignored', midi: E4 });
    expect(rhythm.input(C4, 5)).toMatchObject({ kind: 'hit' });
    expect(rhythm.stats()).toMatchObject({ extras: 0, wrongPitch: 0, score: 100 });
  });

  it('keeps separate statistics per pass and drops passes that never started', () => {
    const rhythm = setup([
      { id: 'p0a', midi: C4, at: 1, pass: 0 },
      { id: 'p0b', midi: D4, at: 2, pass: 0 },
      { id: 'p1a', midi: C4, at: 5, pass: 1 },
      { id: 'p1b', midi: D4, at: 6, pass: 1 },
      { id: 'p2a', midi: C4, at: 9, pass: 2 },
    ]);
    rhythm.input(C4, 1);
    rhythm.input(E4, 3.5, true, 0);
    rhythm.advance(2.5);
    rhythm.input(C4, 5.0625);
    expect(rhythm.passes()).toEqual([0, 1, 2]);
    // Pass 0: one hit, one miss, one extra → 100 × (1 / 2) × (1 / 2).
    expect(rhythm.stats(0)).toMatchObject({ expected: 2, hits: 1, missed: 1, extras: 1, score: 25 });
    expect(rhythm.stats(1)).toMatchObject({ expected: 2, hits: 1, pending: 1, extras: 0, score: 50 });

    rhythm.dropPendingFromPass(1);
    expect(rhythm.passes()).toEqual([0, 1]);
    expect(rhythm.stats(1)).toMatchObject({ expected: 1, hits: 1, pending: 0, score: 100 });
    expect(rhythm.stats()).toMatchObject({ expected: 3, hits: 2, missed: 1 });

    expect(rhythm.finish()).toEqual([]);
    rhythm.reset();
    expect(rhythm.stats()).toMatchObject({ expected: 0, hits: 0, extras: 0, score: null });
  });

  it('finish marks every outstanding note as missed', () => {
    const rhythm = setup([
      { id: 'a', midi: C4, at: 1 },
      { id: 'b', midi: D4, at: 2 },
    ]);
    rhythm.input(C4, 1);
    expect(rhythm.finish().map((t) => t.id)).toEqual(['b']);
    expect(rhythm.stats()).toMatchObject({ hits: 1, missed: 1, pending: 0, score: 50 });
  });
});
