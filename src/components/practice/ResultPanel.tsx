import { useEffect, useId, useMemo, useRef, type ReactNode } from 'react';
import { summarize, type Suggestion } from '../../engine/feedback';
import type { PracticeMode, SessionResult } from '../../engine/session';
import { formatPercent } from '../../lib/format';
import { sessionXpEarned } from '../../lib/gamification';
import type { Arrangement } from '../../music/types';
import { Icon } from '../Icon';

interface ResultPanelProps {
  result: SessionResult;
  arrangement: Arrangement;
  modes: readonly PracticeMode[];
  lockedHands: boolean;
  /** Extra content, e.g. whether a lesson exercise was passed. */
  extra?: ReactNode;
  /** Extra leading actions, e.g. "Next lesson". */
  actions?: ReactNode;
  onSuggestion: (suggestion: Suggestion) => void;
  onClose: () => void;
}

interface MetricItem {
  label: string;
  value: string;
  tone?: 'ok' | 'bad' | 'accent';
}

function buildMetrics(result: SessionResult): MetricItem[] {
  if (result.kind === 'listening') return [];
  const items: MetricItem[] = [];
  if (result.kind === 'wait') {
    const { correctPresses, wrongPresses, stepsCompleted, totalSteps } = result.stats;
    const unplayedSteps = Math.max(0, totalSteps - stepsCompleted);
    const overallAcc = result.overallAccuracy ?? result.stats.accuracy;
    items.push({ label: 'Overall accuracy', value: overallAcc !== null ? formatPercent(overallAcc) : '–', tone: 'accent' });
    items.push({ label: 'Correct notes', value: String(correctPresses), tone: 'ok' });
    items.push({ label: 'Wrong attempts', value: String(wrongPresses), tone: wrongPresses > 0 ? 'bad' : undefined });
    if (unplayedSteps > 0) items.push({ label: 'Steps remaining', value: String(unplayedSteps), tone: 'bad' });
    items.push({ label: 'Longest streak', value: String(result.bestStreak ?? 0) });
    items.push({
      label: 'Completion',
      value: `${Math.round(result.completionPct ?? (totalSteps > 0 ? (stepsCompleted / totalSteps) * 100 : 0))}%`,
    });
    return items;
  }

  // Rhythm / Section (Performance Mode)
  const { hits, wrongPitch, missed, extras, expected } = result.stats;
  const incorrect = wrongPitch + extras;
  const overallAcc = result.overallAccuracy ?? (expected > 0 ? hits / expected : null);
  items.push({ label: 'Overall accuracy', value: overallAcc !== null ? formatPercent(overallAcc) : '–', tone: 'accent' });
  items.push({ label: 'Correct notes', value: `${hits} / ${expected}`, tone: 'ok' });
  items.push({ label: 'Incorrect / extra', value: String(incorrect), tone: incorrect > 0 ? 'bad' : undefined });
  items.push({ label: 'Missed notes', value: String(missed), tone: missed > 0 ? 'bad' : undefined });
  if (result.timingAccuracy !== undefined && result.timingAccuracy !== null) {
    items.push({ label: 'Timing accuracy', value: formatPercent(result.timingAccuracy) });
  }
  items.push({ label: 'Longest streak', value: String(result.bestStreak ?? 0) });
  items.push({ label: 'Completion', value: `${Math.round(result.completionPct ?? (result.completed ? 100 : 0))}%` });
  return items;
}

/** End-of-run summary: performance analytics backed by recorded input, plus next steps. */
export function ResultPanel({ result, arrangement, modes, lockedHands, extra, actions, onSuggestion, onClose }: ResultPanelProps) {
  const summary = useMemo(() => summarize(result, arrangement), [result, arrangement]);
  const metrics = useMemo(() => buildMetrics(result), [result]);
  const xpEarned = useMemo(() => sessionXpEarned(result), [result]);
  const highAccuracy =
    result.kind !== 'listening' &&
    ((result.overallAccuracy ?? 0) >= 0.85 || (result.kind !== 'wait' && (result.stats.score ?? 0) >= 85));
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const usable = (s: Suggestion) => {
    if (s.patch.mode && !modes.includes(s.patch.mode)) return false;
    if (s.patch.hands && lockedHands) return false;
    return true;
  };
  const suggestions = summary.suggestions.filter(usable).slice(0, 4);

  return (
    <div
      className="ws-result"
      role="dialog"
      aria-labelledby={headingId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className={`result-card${result.completed ? ' celebrate-enter' : ''}`}>
        {result.completed || xpEarned > 0 ? (
          <div className="result-celebration">
            {result.completed ? (
              <span className={`badge ${highAccuracy ? 'badge-green' : 'badge-teal'}`}>
                <Icon name={highAccuracy ? 'trophy' : 'sparkle'} size={15} />
                {highAccuracy ? 'Great run!' : 'Run completed'}
              </span>
            ) : null}
            {xpEarned > 0 ? (
              <span className="badge badge-amber">
                <Icon name="sparkle" size={14} />+{xpEarned} XP
              </span>
            ) : null}
          </div>
        ) : null}
        <h2 id={headingId} ref={headingRef} tabIndex={-1}>
          {summary.headline}
        </h2>
        {summary.scoreLine ? <p className="result-score">{summary.scoreLine}</p> : null}
        {metrics.length > 0 ? (
          <dl className="result-metrics" aria-label="Performance metrics">
            {metrics.map((m) => (
              <div key={m.label} className={`result-metric${m.tone ? ` is-${m.tone}` : ''}`}>
                <dt>{m.label}</dt>
                <dd>{m.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {summary.details.length > 0 ? (
          <ul>
            {summary.details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        ) : null}
        {extra}
        <div className="btn-row">
          {actions}
          {suggestions.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={`btn${i === 0 && !actions ? ' btn-primary' : ''}`}
              onClick={() => onSuggestion(s)}
            >
              {s.id === 'retry' ? <Icon name="restart" /> : null}
              {s.label}
            </button>
          ))}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
