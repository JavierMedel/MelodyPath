import { useState } from 'react';
import { Icon } from '../components/Icon';
import { PageTitle, ProgressBar, Stat } from '../components/ui';
import { WeekChart } from '../components/WeekChart';
import { lessons, songs } from '../content';
import { formatDateTime, formatDuration, formatPercent } from '../lib/format';
import {
  completedLessonCount,
  currentLevel,
  levelProgress,
  practisedArrangements,
  sessionModeLabel,
  sessionResultText,
  skillProgress,
  songStatus,
  todayMs,
  totalActiveMs,
  weekActivity,
} from '../lib/progress';
import { Link } from '../components/Link';
import { useDocumentTitle } from '../lib/title';
import type { SongRecord } from '../state/schema';
import { useAppState } from '../state/store';

const RECENT_LIMIT = 20;

function bestResult(record: SongRecord): string {
  const parts: string[] = [];
  const accuracy = record.modes.wait?.bestAccuracy ?? null;
  if (accuracy !== null) parts.push(`Wait for me: ${formatPercent(accuracy)} note accuracy`);
  const score = record.modes.rhythm?.bestScore ?? null;
  if (score !== null) parts.push(`Rhythm: score ${score}`);
  const sectionScore = record.modes.section?.bestScore ?? null;
  if (sectionScore !== null) parts.push(`Section: score ${sectionScore}`);
  return parts.length > 0 ? parts.join(' · ') : '–';
}

function playedThrough(record: SongRecord): number {
  return (record.modes.wait?.completions ?? 0) + (record.modes.rhythm?.completions ?? 0) + (record.modes.section?.completions ?? 0);
}

export function ProgressPage() {
  useDocumentTitle('Progress');
  const { progress, settings } = useAppState();
  const [now] = useState(() => new Date());
  const completed = completedLessonCount(progress);
  const level = currentLevel(progress);
  const levels = levelProgress(progress);
  const songsPractised = songs.filter((s) => songStatus(progress, s) !== 'new').length;
  const total = totalActiveMs(progress);
  const today = todayMs(progress, now);
  const goalMs = settings.dailyGoalMinutes * 60_000;
  const week = weekActivity(progress, now);
  const skills = skillProgress(progress);
  const arrangements = practisedArrangements(progress);
  const recent = progress.sessions.slice(-RECENT_LIMIT).reverse();
  const nothingYet = completed === 0 && progress.sessions.length === 0;

  return (
    <div className="page progress-page">
      <header className="page-header">
        <p className="eyebrow">Stored on this device only</p>
        <PageTitle>Your progress</PageTitle>
        <p className="lead">A plain record of what you have practised. It is not a grade or a test result – just a way to see how far you have come.</p>
      </header>

      {nothingYet ? (
        <div className="card empty-state">
          <p>Nothing recorded yet. Your lessons, songs and practice time will appear here as you go.</p>
          <Link to="/learn" className="btn btn-primary">
            Start learning
            <Icon name="arrowRight" />
          </Link>
        </div>
      ) : null}

      <section className="stats section" aria-label="Summary">
        <Stat value={`${completed} of ${lessons.length}`} label="Lessons completed" />
        <Stat value={`Level ${level.number}`} label={`Current level: ${level.title}`} />
        <Stat value={`${songsPractised} of ${songs.length}`} label="Songs practised" />
        <Stat value={formatDuration(total)} label="Total active practice" />
      </section>

      <div className="grid grid-2 section">
        <section className="card" aria-labelledby="week-title">
          <h2 id="week-title" className="card-title">
            This week
          </h2>
          <p className="home-figure">
            <strong>{formatDuration(today)}</strong> <span className="muted">today, of your {settings.dailyGoalMinutes}-minute goal</span>
          </p>
          <WeekChart days={week} goalMs={goalMs} title="Active practice per day" />
          <p className="small muted">
            Only active time counts: paused time is left out, and long gaps without playing are capped at 30 seconds.
          </p>
        </section>

        <section className="card" aria-labelledby="levels-title">
          <h2 id="levels-title" className="card-title">
            Learning path
          </h2>
          <ol className="list-plain progress-levels">
            {levels.map(({ level: l, completed: done, total: count }) => (
              <li key={l.number} className={l.number === level.number ? 'is-current' : ''}>
                <div className="row-between">
                  <span>
                    <strong>Level {l.number}</strong> · {l.title}
                    {l.number === level.number && done < count ? <span className="badge badge-teal">Current</span> : null}
                  </span>
                  <span className="small muted nowrap">
                    {done} of {count}
                  </span>
                </div>
                <ProgressBar value={done} max={count} label={`Level ${l.number} lessons completed`} />
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="card section" aria-labelledby="skills-title">
        <h2 id="skills-title" className="card-title">
          Skills practised
        </h2>
        <p className="small muted">
          Counted from the lessons you have completed – each lesson practises one or more skills. This is a record of practice, not a
          proficiency rating.
        </p>
        <ul className="list-plain skill-list">
          {skills.map((s) => (
            <li key={s.skill}>
              <div className="row-between">
                <span>{s.label}</span>
                <span className="small muted nowrap">
                  {s.completed} of {s.total} {s.total === 1 ? 'lesson' : 'lessons'}
                </span>
              </div>
              <ProgressBar value={s.completed} max={s.total} label={`${s.label}: lessons completed`} />
              {!s.measured ? (
                <p className="small muted">Taught but not measured – the app cannot judge expression from key presses.</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="section" aria-labelledby="songs-title">
        <h2 id="songs-title">Songs</h2>
        {arrangements.length === 0 ? (
          <p className="muted">
            No songs practised yet. <Link to="/songs">Browse the song library</Link>.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Song</th>
                  <th scope="col">Practice time</th>
                  <th scope="col">Played through</th>
                  <th scope="col">Best results</th>
                  <th scope="col">Last practised</th>
                </tr>
              </thead>
              <tbody>
                {arrangements.map((a) => (
                  <tr key={a.variant.id}>
                    <th scope="row">
                      <Link to={`/songs/${a.song.id}?v=${encodeURIComponent(a.variant.id)}`}>{a.song.title}</Link>
                      <span className="small muted block">{a.variant.label}</span>
                    </th>
                    <td>{formatDuration(a.record.activeMs)}</td>
                    <td>{playedThrough(a.record)}</td>
                    <td>{bestResult(a.record)}</td>
                    <td className="nowrap">{a.lastAt ? formatDateTime(a.lastAt) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="section" aria-labelledby="history-title">
        <h2 id="history-title">Recent sessions</h2>
        {recent.length === 0 ? (
          <p className="muted">Your practice sessions will be listed here.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">What</th>
                    <th scope="col">Mode</th>
                    <th scope="col">Active time</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((s) => (
                    <tr key={s.id}>
                      <td className="nowrap">{formatDateTime(s.endedAt)}</td>
                      <td>{s.title}</td>
                      <td>{sessionModeLabel(s)}</td>
                      <td className="nowrap">{formatDuration(s.activeMs)}</td>
                      <td>{sessionResultText(s)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {progress.sessions.length > RECENT_LIMIT ? (
              <p className="small muted">
                Showing the latest {RECENT_LIMIT} of {progress.sessions.length} stored sessions. The full history is included when you export your
                progress.
              </p>
            ) : null}
          </>
        )}
      </section>

      <p className="small muted section">
        Progress is saved in this browser on this device. It is not synchronised anywhere. To keep a copy or move it to another device, use{' '}
        <Link to="/settings">Export progress in Settings</Link>.
      </p>
    </div>
  );
}
