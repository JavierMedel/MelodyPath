/**
 * Rhythm-practice evaluation.
 *
 * The transport plays a fixed timeline; the learner's note-ons are matched to
 * expected notes. Times are compared in seconds on the audio clock through an
 * injected `timeOf(target)` function, so tempo changes, pauses and looped
 * passes are all handled by the transport's current plan.
 *
 * Matching rules
 *  - An input can match only an expected note that is still unmatched and whose
 *    expected time is within ±tolerance of the input.
 *  - Among candidates with the same pitch (any pitch for rhythm-tap exercises),
 *    the nearest in time is chosen. Each expected note is credited at most once,
 *    and each input credits at most one expected note.
 *  - An input near expected notes but with the wrong pitch is a "wrong pitch";
 *    an input with no expected note nearby is an "extra". Both count as extra
 *    presses in the score, so random key presses are never rewarded.
 *  - Expected notes whose window has passed without a match are "missed".
 *
 * Score (0–100), documented in the UI:
 *   credit(note) = 1                                if |error| ≤ tolerance / 2
 *                = 1 − 0.5 × (|error| − tol/2)/(tol/2) if tol/2 < |error| ≤ tol  (falls to 0.5)
 *                = 0                                if missed
 *   score = 100 × (Σ credit / expected notes) × (hits / (hits + extra presses))
 */

export type ToleranceLevel = 'relaxed' | 'standard' | 'strict';

export const TOLERANCE_PRESETS: Record<ToleranceLevel, { beats: number; minMs: number; maxMs: number; label: string }> = {
  relaxed: { beats: 0.35, minMs: 180, maxMs: 400, label: 'Relaxed' },
  standard: { beats: 0.25, minMs: 120, maxMs: 250, label: 'Standard' },
  strict: { beats: 0.15, minMs: 70, maxMs: 150, label: 'Strict' },
};

/** Timing window (± milliseconds) for a tolerance level at a given beat length. */
export function toleranceMs(level: ToleranceLevel, msPerBeat: number): number {
  const p = TOLERANCE_PRESETS[level];
  return Math.round(Math.min(p.maxMs, Math.max(p.minMs, p.beats * msPerBeat)));
}

export interface RhythmTarget {
  /** Unique per pass. */
  id: string;
  pass: number;
  midi: number;
  tick: number;
  measure: number;
  eventId: string;
}

export type Timing = 'on-time' | 'early' | 'late';

export type RhythmJudgement =
  | { kind: 'hit'; midi: number; target: RhythmTarget; errorMs: number; credit: number; timing: Timing }
  | { kind: 'wrong-pitch'; midi: number; near: RhythmTarget }
  | { kind: 'extra'; midi: number }
  | { kind: 'ignored'; midi: number };

export interface RhythmStats {
  expected: number;
  hits: number;
  onTime: number;
  early: number;
  late: number;
  missed: number;
  pending: number;
  extras: number;
  wrongPitch: number;
  creditSum: number;
  meanAbsErrorMs: number | null;
  /** 0–100 per the documented formula, null when nothing was expected. */
  score: number | null;
  missedByMeasure: Record<number, number>;
  problemsByMeasure: Record<number, number>;
}

interface TargetState {
  target: RhythmTarget;
  status: 'pending' | 'hit' | 'missed';
  credit: number;
  errorMs: number;
}

interface InputRecord {
  pass: number | null;
  kind: 'extra' | 'wrong-pitch';
  measure: number | null;
}

export interface RhythmOptions {
  toleranceMs: number;
  anyPitch?: boolean;
  /** Expected audio-clock time (seconds) of a target under the current plan. */
  timeOf: (target: RhythmTarget) => number;
}

export class RhythmEvaluator {
  private targets: TargetState[] = [];
  private extras: InputRecord[] = [];
  private tolMs: number;
  private streak = 0;
  private maxStreak = 0;
  private readonly anyPitch: boolean;
  private readonly timeOf: (target: RhythmTarget) => number;

  constructor(options: RhythmOptions) {
    this.tolMs = options.toleranceMs;
    this.anyPitch = options.anyPitch ?? false;
    this.timeOf = options.timeOf;
  }

  get toleranceMs(): number {
    return this.tolMs;
  }

  get currentStreak(): number {
    return this.streak;
  }

  get bestStreak(): number {
    return this.maxStreak;
  }

  setTolerance(ms: number): void {
    this.tolMs = ms;
  }

  addTargets(targets: RhythmTarget[]): void {
    for (const target of targets) this.targets.push({ target, status: 'pending', credit: 0, errorMs: 0 });
  }

  /**
   * Judge one note-on.
   * @param countExtras when false (count-in, gaps between repetitions) an unmatched press is ignored instead of penalised.
   */
  input(midi: number, timeSec: number, countExtras = true, currentPass: number | null = null): RhythmJudgement {
    const tolSec = this.tolMs / 1000;
    let best: TargetState | null = null;
    let bestErr = Infinity;
    let nearestOther: TargetState | null = null;
    let nearestOtherErr = Infinity;
    for (const s of this.targets) {
      if (s.status !== 'pending') continue;
      const err = timeSec - this.timeOf(s.target);
      const abs = Math.abs(err);
      if (abs > tolSec) continue;
      if (this.anyPitch || s.target.midi === midi) {
        if (abs < Math.abs(bestErr)) {
          best = s;
          bestErr = err;
        }
      } else if (abs < nearestOtherErr) {
        nearestOther = s;
        nearestOtherErr = abs;
      }
    }

    if (best) {
      const errorMs = bestErr * 1000;
      const abs = Math.abs(errorMs);
      const half = this.tolMs / 2;
      const credit = abs <= half ? 1 : Math.max(0.5, 1 - (0.5 * (abs - half)) / half);
      best.status = 'hit';
      best.credit = credit;
      best.errorMs = errorMs;
      this.streak += 1;
      if (this.streak > this.maxStreak) this.maxStreak = this.streak;
      const timing: Timing = abs <= half ? 'on-time' : errorMs < 0 ? 'early' : 'late';
      return { kind: 'hit', midi, target: best.target, errorMs, credit, timing };
    }
    if (nearestOther) {
      this.streak = 0;
      this.extras.push({ pass: nearestOther.target.pass, kind: 'wrong-pitch', measure: nearestOther.target.measure });
      return { kind: 'wrong-pitch', midi, near: nearestOther.target };
    }
    if (!countExtras) return { kind: 'ignored', midi };
    this.streak = 0;
    this.extras.push({ pass: currentPass, kind: 'extra', measure: null });
    return { kind: 'extra', midi };
  }

  /** Mark targets whose window has closed as missed. Returns the newly missed targets. */
  advance(nowSec: number): RhythmTarget[] {
    const tolSec = this.tolMs / 1000;
    const missed: RhythmTarget[] = [];
    for (const s of this.targets) {
      if (s.status === 'pending' && nowSec - this.timeOf(s.target) > tolSec) {
        s.status = 'missed';
        missed.push(s.target);
      }
    }
    if (missed.length > 0) this.streak = 0;
    return missed;
  }

  /** End of the run: anything still pending is missed. */
  finish(): RhythmTarget[] {
    const missed: RhythmTarget[] = [];
    for (const s of this.targets) {
      if (s.status === 'pending') {
        s.status = 'missed';
        missed.push(s.target);
      }
    }
    if (missed.length > 0) this.streak = 0;
    return missed;
  }

  /** Remove targets of passes that never started (e.g. after stopping a loop early). */
  dropPendingFromPass(pass: number): void {
    this.targets = this.targets.filter((s) => !(s.target.pass >= pass && s.status === 'pending'));
  }

  reset(): void {
    this.targets = [];
    this.extras = [];
    this.streak = 0;
    this.maxStreak = 0;
  }

  timingAccuracy(pass?: number): number | null {
    const s = this.stats(pass);
    return s.hits > 0 ? s.creditSum / s.hits : null;
  }

  overallAccuracy(pass?: number): number | null {
    const s = this.stats(pass);
    const denom = s.hits + s.missed + s.extras + s.wrongPitch;
    return denom > 0 ? s.hits / denom : null;
  }

  passes(): number[] {
    return [...new Set(this.targets.map((s) => s.target.pass))].sort((a, b) => a - b);
  }

  stats(pass?: number): RhythmStats {
    const states = pass === undefined ? this.targets : this.targets.filter((s) => s.target.pass === pass);
    const extras = pass === undefined ? this.extras : this.extras.filter((e) => e.pass === pass);
    let hits = 0;
    let onTime = 0;
    let early = 0;
    let late = 0;
    let missed = 0;
    let pending = 0;
    let creditSum = 0;
    let absErr = 0;
    const missedByMeasure: Record<number, number> = {};
    const problemsByMeasure: Record<number, number> = {};
    const half = this.tolMs / 2;
    for (const s of states) {
      if (s.status === 'hit') {
        hits += 1;
        creditSum += s.credit;
        absErr += Math.abs(s.errorMs);
        if (Math.abs(s.errorMs) <= half) onTime += 1;
        else {
          if (s.errorMs < 0) early += 1;
          else late += 1;
          problemsByMeasure[s.target.measure] = (problemsByMeasure[s.target.measure] ?? 0) + 1;
        }
      } else if (s.status === 'missed') {
        missed += 1;
        missedByMeasure[s.target.measure] = (missedByMeasure[s.target.measure] ?? 0) + 1;
        problemsByMeasure[s.target.measure] = (problemsByMeasure[s.target.measure] ?? 0) + 1;
      } else pending += 1;
    }
    for (const e of extras) {
      if (e.measure !== null) problemsByMeasure[e.measure] = (problemsByMeasure[e.measure] ?? 0) + 1;
    }
    const extraCount = extras.length;
    const expected = states.length;
    const score =
      expected === 0 ? null : hits === 0 ? 0 : Math.round(100 * (creditSum / expected) * (hits / (hits + extraCount)));
    return {
      expected,
      hits,
      onTime,
      early,
      late,
      missed,
      pending,
      extras: extras.filter((e) => e.kind === 'extra').length,
      wrongPitch: extras.filter((e) => e.kind === 'wrong-pitch').length,
      creditSum,
      meanAbsErrorMs: hits === 0 ? null : absErr / hits,
      score,
      missedByMeasure,
      problemsByMeasure,
    };
  }
}
