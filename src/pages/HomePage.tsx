import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Link } from '../components/Link';
import { LearnSectionTabs } from '../components/SectionTabs';
import { PageTitle, ProgressBar } from '../components/ui';
import { WeekChart } from '../components/WeekChart';
import { lessons, songs } from '../content';
import { getUserSongs } from '../content/userSongs';
import { formatDuration } from '../lib/format';
import {
  continueLearningTarget,
  dailyGoalStatus,
  experienceSummary,
  lessonNodeState,
  personalizedFeedback,
  practiceStreak,
  recommendedSongs,
  songProgressInfo,
} from '../lib/gamification';
import { completedLessonCount, currentLevel, levelProgress, nextRecommendedLesson, weekActivity } from '../lib/progress';
import { useDocumentTitle } from '../lib/title';
import { DIFFICULTY_LABELS } from '../music/types';
import { useAppState } from '../state/store';

function greeting(date: Date): string {
  const h = date.getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function DifficultyBars({ level }: { level: number }) {
  const filled = level <= 1 ? 1 : level <= 2 ? 2 : 3;
  return (
    <span className="difficulty-bars" aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <span key={n} className={`difficulty-bar${n <= filled ? ' is-filled' : ''}`} />
      ))}
    </span>
  );
}

export function HomePage() {
  useDocumentTitle('Home');
  const { progress, settings, onboarding } = useAppState();
  const [now] = useState(() => new Date());

  const userSongs = getUserSongs();
  const allCatalog = [...userSongs, ...songs];
  const continueTarget = continueLearningTarget(progress, allCatalog);
  const next = nextRecommendedLesson(progress);
  const level = currentLevel(progress);
  const levelStats = levelProgress(progress).find((l) => l.level.number === level.number);
  const completed = completedLessonCount(progress);
  const isNew = completed === 0 && progress.sessions.length === 0;

  const goal = dailyGoalStatus(progress, settings, now);
  const streak = practiceStreak(progress, now);
  const xp = experienceSummary(progress);
  const feedback = personalizedFeedback(progress, settings, now);
  const week = weekActivity(progress, now);
  const recs = recommendedSongs(progress, allCatalog, 3);

  // Show up to 4 lessons around the learner's current point in the active level.
  const activeLessons = level.lessons.slice(0, 4);

  return (
    <div className="page home">
      <LearnSectionTabs current="overview" />

      <header className="page-header">
        <p className="eyebrow">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <PageTitle>{isNew ? 'Welcome to MelodyPath' : greeting(now)}</PageTitle>
        <p>
          {isNew
            ? onboarding?.experience === 'new'
              ? 'Start from the very first key. Each lesson takes a few minutes, and you can go at your own pace.'
              : 'Short guided lessons, scrolling sheet music, and real-time feedback on every note.'
            : 'Ready to play? Pick up right where you left off or explore a new piece.'}
        </p>
      </header>

      {/* Primary Hero CTA: Continue Learning */}
      <section className="card card-hero home-hero" aria-labelledby="continue-title">
        <div className="home-hero-art" aria-hidden="true">
          <span className="studio-orbit" />
          <div className="studio-keys">
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className={`studio-key key-${i}`} />
            ))}
          </div>
          <span className="studio-caption">Play with clarity and steady rhythm</span>
        </div>
        <div className="home-hero-meta">
          <span className={`badge ${goal.met ? 'badge-green' : 'badge-amber'}`}>
            <Icon name={goal.met ? 'check' : 'target'} />
            {goal.met ? 'Daily goal met' : `${formatDuration(goal.todayMs)} / ${settings.dailyGoalMinutes} min today`}
          </span>
          {streak.current > 0 ? (
            <span className="badge badge-teal">
              <Icon name="flame" />
              {streak.current}-day streak
            </span>
          ) : null}
          <span className="badge">
            <Icon name="sparkle" />
            {xp.xp} XP · {xp.rankTitle}
          </span>
        </div>
        <p className="eyebrow">{continueTarget.eyebrow}</p>
        <h2 id="continue-title" className="card-title">
          {continueTarget.title}
        </h2>
        <p className="muted">{continueTarget.subtitle}</p>
        <p>{continueTarget.description}</p>
        <div className="btn-row">
          <Link to={continueTarget.primaryTo} className="btn btn-primary btn-lg">
            {continueTarget.primaryLabel}
            <Icon name="arrowRight" />
          </Link>
          <Link to={continueTarget.secondaryTo} className="btn">
            {continueTarget.secondaryLabel}
          </Link>
        </div>
      </section>

      {/* Daily Goal, Streak & XP Strip */}
      <section className="home-motivation-strip" aria-label="Daily goals and progress">
        <div className="card motivation-card">
          <div className="motivation-card-head">
            <span className="small muted">Daily Goal</span>
            <span className={`motivation-icon${goal.met ? ' is-green' : ' is-amber'}`}>
              <Icon name={goal.met ? 'check' : 'target'} />
            </span>
          </div>
          <div className="motivation-value">
            {formatDuration(goal.todayMs)}{' '}
            <span className="small muted" style={{ fontWeight: 500 }}>
              / {settings.dailyGoalMinutes} min
            </span>
          </div>
          <ProgressBar
            value={goal.todayMs}
            max={goal.goalMs}
            label="Today's practice towards your daily goal"
            tone={goal.met ? undefined : 'amber'}
          />
          <p className="small muted" style={{ margin: 0 }}>
            {goal.met
              ? 'Goal complete — great consistency today.'
              : `${formatDuration(goal.remainingMs)} to reach today’s target.`}
          </p>
        </div>

        <div className="card motivation-card">
          <div className="motivation-card-head">
            <span className="small muted">Practice Streak</span>
            <span className="motivation-icon is-amber">
              <Icon name="flame" />
            </span>
          </div>
          <div className="motivation-value">
            {streak.current} {streak.current === 1 ? 'day' : 'days'}
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            {streak.longest > 0
              ? `Best streak: ${streak.longest} ${streak.longest === 1 ? 'day' : 'days'} · ${streak.activeDaysThisWeek}/7 days this week`
              : 'Play for a few minutes today to start your streak.'}
          </p>
        </div>

        <div className="card motivation-card">
          <div className="motivation-card-head">
            <span className="small muted">Musical Rank</span>
            <span className="motivation-icon">
              <Icon name="trophy" />
            </span>
          </div>
          <div className="motivation-value">{xp.rankTitle}</div>
          <ProgressBar value={xp.progressPct} max={100} label={`Progress towards ${xp.nextRankTitle ?? 'top rank'}`} />
          <p className="small muted" style={{ margin: 0 }}>
            {xp.nextRankTitle && xp.xpForNextRank !== null
              ? `${xp.xp} XP · ${xp.xpForNextRank} XP to ${xp.nextRankTitle}`
              : `${xp.xp} XP · Highest rank reached`}
          </p>
        </div>
      </section>

      {/* Personalized Learning Path Preview */}
      <section className="section" aria-labelledby="path-preview-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">Personalized Learning Path</p>
            <h2 id="path-preview-title">
              Level {level.number}: {level.title}
            </h2>
          </div>
          <Link to="/learn" className="text-link">
            Full learning path ({completed}/{lessons.length}) <Icon name="chevronRight" />
          </Link>
        </div>
        {levelStats ? (
          <div style={{ marginBottom: 14 }}>
            <ProgressBar
              value={levelStats.completed}
              max={levelStats.total}
              label={`Level ${level.number}: ${levelStats.completed} of ${levelStats.total} lessons completed`}
            />
          </div>
        ) : null}
        <div className="home-path-preview">
          {activeLessons.map((lesson, idx) => {
            const nodeState = lessonNodeState(progress, lesson, next);
            const isNext = next?.id === lesson.id;
            return (
              <Link
                key={lesson.id}
                to={`/learn/${lesson.id}`}
                className={`card card-link path-preview-node is-${nodeState}`}
              >
                <div className="motivation-card-head">
                  <span className="small muted">Lesson {idx + 1}</span>
                  {nodeState === 'completed' ? (
                    <span className="badge badge-green">
                      <Icon name="check" /> Done
                    </span>
                  ) : isNext ? (
                    <span className="badge badge-teal">Up next</span>
                  ) : nodeState === 'locked' ? (
                    <span className="badge">
                      <Icon name="lock" /> Later
                    </span>
                  ) : (
                    <span className="badge">Open</span>
                  )}
                </div>
                <strong style={{ color: 'var(--navy)' }}>{lesson.title}</strong>
                <span className="small muted">{lesson.objective}</span>
                <span className="small muted">~{lesson.minutes} min</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recommended Songs for You */}
      <section className="section" aria-labelledby="recs-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">Song Library</p>
            <h2 id="recs-title">Recommended for your level</h2>
          </div>
          <Link to="/songs" className="text-link">
            Browse all {allCatalog.length} songs <Icon name="chevronRight" />
          </Link>
        </div>
        <div className="song-shelf-grid">
          {recs.map(({ song, variantId, reason }) => {
            const variant = song.variants.find((v) => v.id === variantId) ?? song.variants[0];
            const info = songProgressInfo(progress, song);
            return (
              <div key={song.id} className="card song-mini-card">
                <div className="song-card-head">
                  <div>
                    <strong className="block" style={{ color: 'var(--navy)' }}>
                      {song.title}
                    </strong>
                    <span className="small muted">{song.composer}</span>
                  </div>
                  <span className="badge">
                    <DifficultyBars level={variant.source.difficulty} />
                    {DIFFICULTY_LABELS[variant.source.difficulty]}
                  </span>
                </div>
                <p className="small muted" style={{ margin: 0 }}>
                  {reason}
                </p>
                {info.percent > 0 ? (
                  <div className="progress progress-sm">
                    <span style={{ width: `${info.percent}%` }} />
                  </div>
                ) : null}
                <div className="btn-row" style={{ marginTop: 'auto' }}>
                  <Link to={`/practice/${variant.id}`} className="btn btn-primary btn-sm">
                    <Icon name="play" /> Practise
                  </Link>
                  <Link to={`/songs/${song.id}`} className="btn btn-ghost btn-sm">
                    Details
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Weekly Activity + Coaching Feedback + Practice Sessions */}
      <section className="section" aria-label="Progress and practice shortcuts">
        <div className="grid grid-2">
          <div className="card">
            <div className="section-head" style={{ marginBottom: 8 }}>
              <h2 className="card-title" style={{ margin: 0 }}>
                Weekly activity
              </h2>
              <Link to="/progress" className="text-link">
                Full progress <Icon name="chevronRight" />
              </Link>
            </div>
            <WeekChart days={week} goalMs={goal.goalMs} />
            <p className="small muted" style={{ margin: '10px 0 0' }}>
              <strong>{feedback.headline}:</strong> {feedback.message}
            </p>
          </div>

          <div className="grid" style={{ alignContent: 'start' }}>
            <Link to="/practice" className="card card-link home-action">
              <Icon name="play" />
              <span>
                <strong>Practice Sessions</strong>
                <span className="small muted">Resume a song, warm up, or check MIDI &amp; microphone input.</span>
              </span>
            </Link>
            <Link to="/free-play" className="card card-link home-action">
              <Icon name="piano" />
              <span>
                <strong>Free Play Studio</strong>
                <span className="small muted">Play freely on the keyboard with live staff notation.</span>
              </span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
