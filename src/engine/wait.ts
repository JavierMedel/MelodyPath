/**
 * "Wait for me" evaluation.
 *
 * Progress pauses on each step (a note or chord) until the learner plays every
 * required pitch. Rules:
 *  - Only key presses made after a step becomes active count for it, so a single
 *    press can never satisfy two steps (repeated notes must be re-struck).
 *  - A chord is complete when every required pitch has been pressed for this step
 *    and each one is either still held or was pressed within `chordWindowMs` of the
 *    most recent press. Beginners can therefore build a chord one note at a time
 *    while holding keys, or release and retry.
 *  - Each required pitch counts as one correct note per step, however often it is
 *    replayed, so repeating notes cannot raise the accuracy.
 *  - A wrong pitch is reported but never advances the step.
 *  - Timing is not evaluated.
 */
import type { PracticeStep } from '../music/timeline';

export const DEFAULT_CHORD_WINDOW_MS = 1200;

export type WaitResult =
  | { type: 'correct'; midi: number; step: number }
  | { type: 'repeat'; midi: number; step: number }
  | { type: 'wrong'; midi: number; step: number; expected: number[] }
  | { type: 'step-complete'; midi: number; step: number }
  | { type: 'finished'; midi: number; step: number }
  | { type: 'ignored'; midi: number };

export interface WaitStats {
  totalSteps: number;
  stepsCompleted: number;
  correctPresses: number;
  wrongPresses: number;
  /** correct / (correct + wrong), or null when nothing was played. */
  accuracy: number | null;
  /** Wrong presses per 0-based measure index. */
  wrongByMeasure: Record<number, number>;
  /** Steps that needed at least one retry (a wrong note while they were active). */
  stepsWithMistakes: number;
}

export class WaitEvaluator {
  private steps: PracticeStep[];
  private index = 0;
  private pressedAt = new Map<number, number>();
  /** Required pitches of the active step already counted as correct. */
  private counted = new Set<number>();
  private held = new Set<number>();
  private correct = 0;
  private wrong = 0;
  private wrongByMeasure: Record<number, number> = {};
  private stepHadMistake = false;
  private mistakeSteps = 0;
  private streak = 0;
  private maxStreak = 0;
  private completedPasses = 0;
  private readonly chordWindowMs: number;

  constructor(steps: PracticeStep[], options: { chordWindowMs?: number } = {}) {
    this.steps = steps;
    this.chordWindowMs = options.chordWindowMs ?? DEFAULT_CHORD_WINDOW_MS;
  }

  get currentIndex(): number {
    return this.index;
  }

  get current(): PracticeStep | null {
    return this.steps[this.index] ?? null;
  }

  get finished(): boolean {
    return this.index >= this.steps.length;
  }

  get stepCount(): number {
    return this.steps.length;
  }

  get currentStreak(): number {
    return this.streak;
  }

  get bestStreak(): number {
    return this.maxStreak;
  }

  get completionPct(): number {
    if (this.completedPasses > 0) return 100;
    return this.steps.length === 0 ? 100 : Math.round((this.index / this.steps.length) * 100);
  }

  get passesCompleted(): number {
    return this.completedPasses;
  }

  /** Pitches of the active step already pressed (and still valid) by the learner. */
  satisfiedPitches(): number[] {
    const step = this.current;
    if (!step) return [];
    return step.required.filter((m) => this.pressedAt.has(m));
  }

  noteOn(midi: number, timeMs: number): WaitResult {
    this.held.add(midi);
    const step = this.current;
    if (!step) return { type: 'ignored', midi };

    if (!step.required.includes(midi)) {
      this.wrong += 1;
      this.streak = 0;
      this.wrongByMeasure[step.measure] = (this.wrongByMeasure[step.measure] ?? 0) + 1;
      this.stepHadMistake = true;
      return { type: 'wrong', midi, step: this.index, expected: step.required };
    }

    const firstPress = !this.pressedAt.has(midi);
    this.pressedAt.set(midi, timeMs);
    if (!this.counted.has(midi)) {
      this.counted.add(midi);
      this.correct += 1;
      this.streak += 1;
      if (this.streak > this.maxStreak) this.maxStreak = this.streak;
    }

    const complete = step.required.every((m) => {
      const at = this.pressedAt.get(m);
      if (at === undefined) return false;
      return this.held.has(m) || timeMs - at <= this.chordWindowMs;
    });

    if (!complete) {
      // Drop presses that have expired so the UI shows them as needing a replay.
      for (const [m, at] of this.pressedAt) {
        if (!this.held.has(m) && timeMs - at > this.chordWindowMs) this.pressedAt.delete(m);
      }
      return firstPress ? { type: 'correct', midi, step: this.index } : { type: 'repeat', midi, step: this.index };
    }

    const completedIndex = this.index;
    if (this.stepHadMistake) this.mistakeSteps += 1;
    this.index += 1;
    this.pressedAt.clear();
    this.counted.clear();
    this.stepHadMistake = false;
    return this.finished
      ? { type: 'finished', midi, step: completedIndex }
      : { type: 'step-complete', midi, step: completedIndex };
  }

  noteOff(midi: number): void {
    this.held.delete(midi);
  }

  /** Loop back to step 0 while preserving cumulative accuracy and streak stats. */
  nextPass(): void {
    this.completedPasses += 1;
    this.index = 0;
    this.pressedAt.clear();
    this.counted.clear();
    this.stepHadMistake = false;
  }

  /** Restart from a step, clearing all evaluation state. */
  reset(index = 0): void {
    this.index = Math.max(0, Math.min(index, this.steps.length));
    this.pressedAt.clear();
    this.counted.clear();
    this.held.clear();
    this.correct = 0;
    this.wrong = 0;
    this.wrongByMeasure = {};
    this.stepHadMistake = false;
    this.mistakeSteps = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.completedPasses = 0;
  }

  stats(): WaitStats {
    const presses = this.correct + this.wrong;
    return {
      totalSteps: this.steps.length,
      stepsCompleted: this.completedPasses > 0 ? this.steps.length : this.index,
      correctPresses: this.correct,
      wrongPresses: this.wrong,
      accuracy: presses === 0 ? null : this.correct / presses,
      wrongByMeasure: { ...this.wrongByMeasure },
      stepsWithMistakes: this.mistakeSteps,
    };
  }
}
