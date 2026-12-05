import { formatDuration } from '../lib/format';
import type { DayActivity } from '../lib/progress';

interface WeekChartProps {
  days: DayActivity[];
  goalMs: number;
  title?: string;
}

/** Seven daily bars of active practice time, with the daily goal as the full height. */
export function WeekChart({ days, goalMs, title = 'Last 7 days' }: WeekChartProps) {
  const max = Math.max(goalMs, ...days.map((d) => d.ms));
  const practisedDays = days.filter((d) => d.ms > 0).length;
  return (
    <div className="week">
      <h3 className="week-title">{title}</h3>
      <ol className="week-chart">
        {days.map((d) => {
          const label = d.date.toLocaleDateString(undefined, { weekday: 'short' });
          const long = d.date.toLocaleDateString(undefined, { weekday: 'long' });
          return (
            <li key={d.key} className={`${d.isToday ? 'is-today' : ''}${d.ms >= goalMs && d.ms > 0 ? ' is-goal' : ''}`}>
              <span className="week-bar" aria-hidden="true">
                <span style={{ height: `${d.ms > 0 ? Math.max(6, (d.ms / max) * 100) : 0}%` }} />
              </span>
              <span className="week-day" aria-hidden="true">
                {label}
              </span>
              <span className="visually-hidden">
                {d.isToday ? 'Today' : long}: {d.ms > 0 ? formatDuration(d.ms) : 'no practice'}
                {d.ms >= goalMs && d.ms > 0 ? ', goal reached' : ''}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="small muted">
        {practisedDays === 0
          ? 'Your practice this week will show up here.'
          : `You practised on ${practisedDays} of the last 7 days. Missed days are fine – just pick it up again.`}
      </p>
    </div>
  );
}
