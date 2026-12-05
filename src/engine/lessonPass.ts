/**
 * Pass rules for "play" lesson exercises. A run passes only when it was played
 * in the exercise's own mode, over the whole exercise, with the required hands,
 * and – for timed modes – at no less than 70% of the exercise tempo.
 *
 *   Wait for me:  completed, and note accuracy ≥ minAccuracy.
 *   Rhythm:       completed, and rhythm score ≥ minScore.
 *   Section:      the best fully played repetition scores ≥ minScore.
 *
 * Listening runs never pass and never count as attempts.
 */
import type { PlayExercise } from '../content/types';
import { formatPercent } from '../lib/format';
import { targetHands, type HandsOption } from '../music/timeline';
import type { Arrangement } from '../music/types';
import type { Settings } from '../state/schema';
import { MODE_LABELS, type PracticeMode, type PracticeOptions, type SessionResult } from './session';

export const MIN_TEMPO_FRACTION = 0.7;

const HANDS_TEXT: Record<HandsOption, string> = { both: 'both hands', right: 'the right hand', left: 'the left hand' };

export function requiredHands(ex: PlayExercise, arr: Arrangement): HandsOption {
  if (ex.hands) return ex.hands;
  return arr.hands.length > 1 ? 'both' : (arr.hands[0] ?? 'right');
}

export function exerciseTempo(ex: PlayExercise, arr: Arrangement): number {
  return ex.tempoBpm ?? arr.tempo.bpm;
}

export function minimumTempo(ex: PlayExercise, arr: Arrangement): number {
  return Math.ceil(exerciseTempo(ex, arr) * MIN_TEMPO_FRACTION);
}

/** Modes offered in the exercise workspace. */
export function exerciseModes(ex: PlayExercise): PracticeMode[] {
  switch (ex.mode) {
    case 'wait':
      return ['listen', 'wait'];
    case 'rhythm':
      return ex.anyPitch ? ['listen', 'rhythm'] : ['listen', 'wait', 'rhythm'];
    case 'section':
      return ['listen', 'wait', 'section'];
  }
}

export function exerciseOptions(
  ex: PlayExercise,
  arr: Arrangement,
  settings: Pick<Settings, 'countInBars' | 'tolerance' | 'playOtherHand'>,
): Partial<PracticeOptions> {
  return {
    mode: ex.mode,
    hands: requiredHands(ex, arr),
    tempoBpm: exerciseTempo(ex, arr),
    metronome: ex.metronome ?? ex.mode !== 'wait',
    anyPitch: ex.anyPitch ?? false,
    ...(ex.mode === 'section' ? { repeats: ex.repeats ?? 4 } : {}),
    countInBars: settings.countInBars,
    tolerance: settings.tolerance,
    playOtherHand: settings.playOtherHand,
  };
}

export interface ExerciseEvaluation {
  /** The run was in the exercise's mode, so it counts as an attempt. */
  counts: boolean;
  passed: boolean;
  /** Criteria the run did not meet, in plain words. */
  unmet: string[];
  accuracy: number | null;
  score: number | null;
}

/** Repetition scores that cover a whole repetition (a stopped run's last one may be partial). */
function fullRepetitionScores(result: Extract<SessionResult, { kind: 'rhythm' }>): number[] {
  const scores = result.completed ? result.passScores : result.passScores.slice(0, -1);
  return scores.filter((s): s is number => s !== null);
}

export function evaluateExerciseRun(ex: PlayExercise, arr: Arrangement, result: SessionResult): ExerciseEvaluation {
  if (result.kind === 'listening' || result.mode !== ex.mode) {
    return {
      counts: false,
      passed: false,
      unmet: [
        result.kind === 'listening'
          ? 'Listening is never scored.'
          : `This exercise is passed in ${MODE_LABELS[ex.mode]} mode – this run was ${MODE_LABELS[result.mode]}.`,
      ],
      accuracy: null,
      score: null,
    };
  }

  const unmet: string[] = [];
  const whole = result.fromMeasure === 0 && result.toMeasure === arr.measures.length - 1;
  if (!whole) unmet.push('Play the whole exercise, not a selected part of it.');

  const required = requiredHands(ex, arr);
  const played = new Set(targetHands(arr, result.hands));
  if (!targetHands(arr, required).every((h) => played.has(h))) unmet.push(`Play it with ${HANDS_TEXT[required]}.`);

  let accuracy: number | null = null;
  let score: number | null = null;

  if (result.kind === 'wait') {
    accuracy = result.stats.accuracy;
    if (!result.completed) unmet.push('Play through to the end.');
    const min = ex.pass.minAccuracy ?? 0;
    if (accuracy === null || accuracy < min) unmet.push(`Reach ${formatPercent(min)} note accuracy (this run: ${accuracy === null ? 'no notes' : formatPercent(accuracy)}).`);
  } else {
    const minTempo = minimumTempo(ex, arr);
    if (result.tempoBpm < minTempo) unmet.push(`Play at ${minTempo} BPM or faster (this run: ${result.tempoBpm} BPM).`);
    const min = ex.pass.minScore ?? 0;
    if (ex.mode === 'section') {
      const scores = fullRepetitionScores(result);
      score = scores.length > 0 ? Math.max(...scores) : null;
      if (score === null) unmet.push('Play at least one full repetition.');
      else if (score < min) unmet.push(`Score ${min} or more in one repetition (best this run: ${score}).`);
    } else {
      score = result.stats.score;
      if (!result.completed) unmet.push('Play through to the end.');
      if (score === null || score < min) unmet.push(`Score ${min} or more (this run: ${score === null ? 'no score' : score}).`);
    }
  }

  return { counts: true, passed: unmet.length === 0, unmet, accuracy, score };
}
