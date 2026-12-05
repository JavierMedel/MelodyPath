/**
 * Turns a session result into specific, data-backed feedback and next steps.
 * Every sentence is derived from the recorded input – nothing is praised or
 * criticised unless the numbers support it.
 */
import type { Arrangement } from '../music/types';
import { capitalize, describeMeasures, describeSpan, formatDuration, plural } from '../lib/format';
import type { PracticeOptions, SessionResult } from './session';

export interface Suggestion {
  id: 'retry' | 'retry-section' | 'slow-down' | 'faster' | 'one-hand' | 'hands-together' | 'try-wait' | 'try-rhythm';
  label: string;
  patch: Partial<PracticeOptions>;
}

export interface FeedbackSummary {
  headline: string;
  /** Short score line, e.g. "Accuracy 92%" or "Rhythm score 81/100". */
  scoreLine: string | null;
  details: string[];
  suggestions: Suggestion[];
}

function partLabel(result: SessionResult, arr: Arrangement): string {
  const whole = result.fromMeasure === 0 && result.toMeasure === arr.measures.length - 1;
  const span = whole ? '' : ` in ${describeSpan(arr.measures[result.fromMeasure].number, arr.measures[result.toMeasure].number)}`;
  if (arr.hands.length < 2) return `the piece${span}`;
  if (result.hands === 'right') return `the right-hand part${span}`;
  if (result.hands === 'left') return `the left-hand part${span}`;
  return `both hands together${span}`;
}

function measureNumbers(arr: Arrangement, byMeasure: Record<number, number>, minCount: number): number[] {
  return Object.entries(byMeasure)
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([index]) => arr.measures[Number(index)]?.number)
    .filter((n): n is number => n !== undefined);
}

function indexRange(arr: Arrangement, numbers: number[]): { fromMeasure: number; toMeasure: number } {
  const indices = numbers.map((n) => arr.measures.findIndex((m) => m.number === n)).filter((i) => i >= 0);
  const from = Math.min(...indices);
  const to = Math.max(...indices);
  // Keep a practised section short: at most four measures around the first problem.
  return { fromMeasure: Math.max(0, from), toMeasure: Math.min(to, from + 3) };
}

export function summarize(result: SessionResult, arr: Arrangement): FeedbackSummary {
  const details: string[] = [];
  const suggestions: Suggestion[] = [];
  const slower = Math.max(30, Math.round(result.tempoBpm * 0.8));
  const twoHandsAvailable = arr.hands.length > 1;

  if (result.kind === 'listening') {
    details.push(`No playing score – this was a listening session (${formatDuration(result.activeMs)}).`);
    suggestions.push({ id: 'try-wait', label: 'Play it yourself in Wait for me', patch: { mode: 'wait' } });
    return { headline: 'Listening session', scoreLine: null, details, suggestions };
  }

  if (result.kind === 'wait') {
    const s = result.stats;
    const stoppedAt = result.stoppedAtMeasure !== null ? arr.measures[result.stoppedAtMeasure]?.number : null;
    const headline = result.completed
      ? `You completed ${partLabel(result, arr)}.`
      : `You played ${plural(s.stepsCompleted, 'step')} of ${s.totalSteps}${stoppedAt !== null && stoppedAt !== undefined ? `, stopping in measure ${stoppedAt}` : ''}.`;
    const scoreLine = s.accuracy === null ? null : `Note accuracy ${Math.round(s.accuracy * 100)}%`;
    if (s.accuracy !== null) {
      details.push(
        `${plural(s.correctPresses, 'correct note')} and ${plural(s.wrongPresses, 'wrong note')}. Timing is not scored in this mode.`,
      );
    }
    const trouble = measureNumbers(arr, s.wrongByMeasure, 2);
    if (trouble.length > 0) {
      details.push(`${capitalize(describeMeasures(trouble))} needed a few extra attempts.`);
      const range = indexRange(arr, trouble);
      suggestions.push({
        id: 'retry-section',
        label: `Practise ${describeSpan(arr.measures[range.fromMeasure].number, arr.measures[range.toMeasure].number)} again`,
        patch: { mode: 'wait', ...range },
      });
    } else if (s.wrongPresses === 0 && s.correctPresses > 0 && result.completed) {
      details.push('Every note was found without a wrong key.');
    }
    if (s.accuracy !== null && s.accuracy < 0.7 && result.hands === 'both' && twoHandsAvailable) {
      suggestions.push({ id: 'one-hand', label: 'Practise the right hand on its own', patch: { hands: 'right' } });
    }
    if (result.completed && s.accuracy !== null && s.accuracy >= 0.85) {
      if (result.hands !== 'both' && twoHandsAvailable) {
        suggestions.push({ id: 'hands-together', label: 'Try both hands together', patch: { hands: 'both' } });
      }
      suggestions.push({ id: 'try-rhythm', label: 'Try it in time with Rhythm practice', patch: { mode: 'rhythm', tempoBpm: slower } });
    }
    suggestions.push({ id: 'retry', label: 'Play it again', patch: {} });
    return { headline, scoreLine, details, suggestions };
  }

  const s = result.stats;
  const stoppedAt = result.stoppedAtMeasure !== null ? arr.measures[result.stoppedAtMeasure]?.number : null;
  const scoreText = s.score === null ? '–' : `${s.score}/100`;
  const headline = result.completed
    ? result.mode === 'section'
      ? `You finished ${plural(result.passScores.length, 'repetition')} of ${partLabel(result, arr)}.`
      : `You played ${partLabel(result, arr)} in time with the music.`
    : `You stopped${stoppedAt !== null && stoppedAt !== undefined ? ` in measure ${stoppedAt}` : ''}.`;
  details.push(
    `${s.hits} of ${s.expected} notes played within the ±${result.toleranceMs} ms window (${s.onTime} right on the beat). ${plural(s.missed, 'missed note')}, ${plural(s.extras + s.wrongPitch, 'extra or wrong note')}.`,
  );
  if (s.early + s.late >= 3) {
    if (s.early > s.late * 2) details.push('Most timing slips were early – try to wait for the beat.');
    else if (s.late > s.early * 2) details.push('Most timing slips were late – try reading one note ahead.');
  }
  if (result.mode === 'section' && result.passScores.length > 1) {
    details.push(`Scores by repetition: ${result.passScores.map((p) => (p === null ? '–' : p)).join(' → ')}.`);
  }
  const trouble = measureNumbers(arr, s.problemsByMeasure, 2);
  if (trouble.length > 0) {
    details.push(`${capitalize(describeMeasures(trouble))} had the most missed or uneven notes.`);
    const range = indexRange(arr, trouble);
    suggestions.push({
      id: 'retry-section',
      label: 'Loop the tricky measures slowly',
      patch: { mode: 'section', ...range, tempoBpm: slower },
    });
  }
  if (s.score !== null && s.score < 70) {
    suggestions.push({ id: 'slow-down', label: `Slow down to ${slower} BPM`, patch: { tempoBpm: slower } });
    if (result.hands === 'both' && twoHandsAvailable) {
      suggestions.push({ id: 'one-hand', label: 'Practise one hand first', patch: { hands: 'right' } });
    }
    suggestions.push({ id: 'try-wait', label: 'Learn the notes in Wait for me', patch: { mode: 'wait' } });
  }
  if (s.score !== null && s.score >= 85 && result.completed) {
    if (result.tempoBpm < arr.tempo.bpm) {
      suggestions.push({
        id: 'faster',
        label: 'Try a little faster',
        patch: { tempoBpm: Math.min(arr.tempo.bpm, Math.round(result.tempoBpm * 1.1)) },
      });
    }
    if (result.hands !== 'both' && twoHandsAvailable) {
      suggestions.push({ id: 'hands-together', label: 'Try both hands together', patch: { hands: 'both' } });
    }
  }
  suggestions.push({ id: 'retry', label: 'Play it again', patch: {} });
  return { headline, scoreLine: `Rhythm score ${scoreText}`, details, suggestions };
}
