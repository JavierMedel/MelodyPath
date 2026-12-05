import { useEffect, useId, useMemo, useRef, type ReactNode } from 'react';
import { summarize, type Suggestion } from '../../engine/feedback';
import type { PracticeMode, SessionResult } from '../../engine/session';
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

/** End-of-run summary: only statements backed by the recorded input, plus next steps. */
export function ResultPanel({ result, arrangement, modes, lockedHands, extra, actions, onSuggestion, onClose }: ResultPanelProps) {
  const summary = useMemo(() => summarize(result, arrangement), [result, arrangement]);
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
      <div className="result-card">
        <h2 id={headingId} ref={headingRef} tabIndex={-1}>
          {summary.headline}
        </h2>
        {summary.scoreLine ? <p className="result-score">{summary.scoreLine}</p> : null}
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
