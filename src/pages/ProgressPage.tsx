import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Link } from '../components/Link';
import { ProfileSectionTabs } from '../components/SectionTabs';
import { PageTitle, ProgressBar, Stat } from '../components/ui';
import { WeekChart } from '../components/WeekChart';
import { lessons, songs } from '../content';
import { useUserSongs } from '../content/userSongs';
import { formatDateTime, formatDuration, formatPercent } from '../lib/format';
import {
  achievements,
  dailyGoalStatus,
  experienceSummary,
  personalizedFeedback,
  practiceStreak,
  weeklySummary,
} from '../lib/gamification';
import {
  completedLessonCount,
  currentLevel,
  levelProgress,
  performanceAnalytics,
  practisedArrangements,
  sessionModeLabel,
  sessionResultText,
  skillProgress,
  songStatus,
  todayMs,
  totalActiveMs,
  weekActivity,
} from '../lib/progress';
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
  useDocumentTitle('Profile & progress');
  const { progress, settings } = useAppState();
  const userSongs = useUserSongs();
  const allSongs = [...userSongs, ...songs];
  const [now] = useState(() => new Date());
  const completed = completedLessonCount(progress);
  const level = currentLevel(progress);
  const levels = levelProgress(progress);
  const songsPractised = allSongs.filter((s) => songStatus(progress, s) !== 'new').length;
  const total = totalActiveMs(progress);
  const today = todayMs(progress, now);
  const goalMs = settings.dailyGoalMinutes * 60_000;
  const week = weekActivity(progress, now);
  const skills = skillProgress(progress);
  const arrangements = practisedArrangements(progress, userSongs);
  const analytics = performanceAnalytics(progress);
  const recent = progress.sessions.slice(-RECENT_LIMIT).reverse();
  const nothingYet = completed === 0 && progress.sessions.length === 0;

  const xp = experienceSummary(progress);
  const streak = practiceStreak(progress, now);
  const goal = dailyGoalStatus(progress, settings, now);
  const weekly = weeklySummary(progress, settings, now);
  const feedback = personalizedFeedback(progress, settings, now);
  const badgeList = achievements(progress, allSongs, now);
  const unlockedCount = badgeList.filter((a) => a.unlocked).length;

  return (
    <div className="page progress-page">
      <ProfileSectionTabs current="overview" />

      <header className="page-header">
        <p className="eyebrow">Profile · stored locally on this device</p>
        <PageTitle>Your progress</PageTitle>
        <p className="lead">
          Track your milestones, weekly consistency, and performance trends — a calm record of how far you have come.
        </p>
      </header>

      <section className="card profile-rank-card section" aria-labelledby="profile-rank-title">
        <div className="profile-rank-main">
          <div className="profile-rank-emblem" aria-hidden="true">
            <Icon name="trophy" size={26} />
          </div>
          <div className="profile-rank-text">
            <div className="row-between">
              <div>
                <p className="eyebrow">Rank {xp.rankIndex + 1} · {xp.xp} XP</p>
                <h2 id="profile-rank-title" className="card-title">{xp.rankTitle}</h2>
              </div>
              <div className="badges">
                <span className="badge badge-amber">
                  <Icon name="flame" size={15} />
                  {streak.current} {streak.current === 1 ? 'day' : 'days'} streak
                </span>
                <span className={`badge ${goal.met ? 'badge-green' : 'badge-teal'}`}>
                  {goal.met ? <Icon name="check" size={15} /> : <Icon name="clock" size={15} />}
                  Today: {goal.percent}%
                </span>
              </div>
            </div>
            <div className="progress progress-sm">
              <span style={{ width: `${xp.progressPct}%` }} />
            </div>
            <p className="small muted">
              {xp.nextRankTitle && xp.xpForNextRank !== null
                ? `${xp.xpForNextRank} XP to reach ${xp.nextRankTitle} · Longest streak: ${streak.longest} ${streak.longest === 1 ? 'day' : 'days'}`
                : `Top studio rank reached · Longest streak: ${streak.longest} ${streak.longest === 1 ? 'day' : 'days'}`}
            </p>
          </div>
        </div>
      </section>

      {nothingYet ? (
        <div className="card empty-state">
          <p>Nothing recorded yet. Your lessons, songs, XP, and achievements will grow here as you practise.</p>
          <Link to="/learn" className="btn btn-primary">
            Start learning
            <Icon name="arrowRight" />
          </Link>
        </div>
      ) : null}

      <section className="stats section" aria-label="Summary">
        <Stat value={`${completed} of ${lessons.length}`} label="Lessons completed" />
        <Stat value={`Level ${level.number}`} label={`Current level: ${level.title}`} />
        <Stat value={`${songsPractised} of ${allSongs.length}`} label="Songs practised" />
        <Stat value={formatDuration(total)} label="Total active practice" />
      </section>

      <section className="card coaching-card section" aria-labelledby="coaching-title">
        <div className="row-between">
          <div>
            <p className="eyebrow">Weekly coaching</p>
            <h2 id="coaching-title" className="card-title">{feedback.headline}</h2>
          </div>
          <Link to={feedback.actionTo} className="btn btn-primary btn-sm">
            {feedback.actionLabel}
            <Icon name="arrowRight" size={16} />
          </Link>
        </div>
        <p className="muted">{feedback.message}</p>
        <p className="small muted">{weekly.highlight}</p>
      </section>

      <section className="section" aria-labelledby="achievements-title">
        <div className="row-between">
          <h2 id="achievements-title" className="section-title">
            Achievements &amp; milestones
          </h2>
          <span className="badge badge-teal">
            {unlockedCount} of {badgeList.length} unlocked
          </span>
        </div>
        <ul className="achievement-grid list-plain">
          {badgeList.map((a) => (
            <li key={a.id} className={`card achievement-card${a.unlocked ? ' is-unlocked' : ' is-locked'}`}>
              <div className="achievement-icon" aria-hidden="true">
                <Icon name={a.unlocked ? a.icon : 'lock'} size={20} />
              </div>
              <div className="achievement-body">
                <div className="row-between">
                  <strong className="achievement-title">{a.title}</strong>
                  {a.unlocked ? (
                    <span className="badge badge-green">
                      <Icon name="check" size={14} />
                      Earned
                    </span>
                  ) : (
                    <span className="small muted">
                      {a.progress}/{a.target}
                    </span>
                  )}
                </div>
                <p className="small muted">{a.description}</p>
                {!a.unlocked && a.target > 1 ? (
                  <div className="progress progress-sm">
                    <span style={{ width: `${Math.round((a.progress / a.target) * 100)}%` }} />
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {analytics.recentTrend.length > 0 ? (
        <section className="card section" aria-labelledby="analytics-title">
          <h2 id="analytics-title" className="card-title">
            Performance analytics
          </h2>
          <div className="stats analytics-stats">
            <Stat value={analytics.avgAccuracy !== null ? formatPercent(analytics.avgAccuracy) : '–'} label="Average note accuracy" />
            <Stat value={analytics.avgTiming !== null ? formatPercent(analytics.avgTiming) : '–'} label="Average timing accuracy" />
            <Stat value={String(analytics.longestStreak)} label="Longest note streak" />
            <Stat value={analytics.avgCompletion !== null ? formatPercent(analytics.avgCompletion) : '–'} label="Average completion" />
          </div>
          <div className="trend-chart" role="img" aria-label="Accuracy trend across recent sessions">
            {analytics.recentTrend.map((point) => {
              const pct = Math.round(point.accuracy * 100);
              return (
                <div
                  key={point.id}
                  className="trend-bar-col"
                  title={`${point.title} (${formatDateTime(point.endedAt)}): ${pct}% accuracy${point.streak ? `, ${point.streak} streak` : ''}`}
                >
                  <span className="trend-bar-value">{pct}%</span>
                  <div className="trend-bar-track">
                    <div className="trend-bar-fill" style={{ height: `${Math.max(8, pct)}%` }} />
                  </div>
                  <span className="trend-bar-label">{point.title.slice(0, 8)}</span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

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
