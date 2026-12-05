import { useState } from 'react';
import { Icon } from '../components/Icon';
import { PageTitle, ProgressBar } from '../components/ui';
import { WeekChart } from '../components/WeekChart';
import { getLevel, lessons, songs } from '../content';
import { formatDuration } from '../lib/format';
import {
  completedLessonCount,
  currentLevel,
  levelProgress,
  nextRecommendedLesson,
  recentSong,
  todayMs,
  weekActivity,
} from '../lib/progress';
import { Link } from '../components/Link';
import { useDocumentTitle } from '../lib/title';
import { useAppState } from '../state/store';

function greeting(date: Date): string {
  const h = date.getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function HomePage() {
  useDocumentTitle('Home');
  const { progress, settings, onboarding } = useAppState();
  const [now] = useState(() => new Date());
  const next = nextRecommendedLesson(progress);
  const level = currentLevel(progress);
  const levelStats = levelProgress(progress).find((l) => l.level.number === level.number);
  const completed = completedLessonCount(progress);
  const isNew = completed === 0 && progress.sessions.length === 0;
  const today = todayMs(progress, now);
  const goalMs = settings.dailyGoalMinutes * 60_000;
  const week = weekActivity(progress, now);
  const recent = recentSong(progress);

  return (
    <div className="page home">
      <header className="page-header">
        <p className="eyebrow">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <PageTitle>{isNew ? 'Welcome to MelodyPath' : greeting(now)}</PageTitle>
        <p>
          {isNew
            ? onboarding?.experience === 'new'
              ? 'Start from the very first key. Each lesson takes a few minutes, and you can go at your own pace.'
              : 'Short lessons, real classical pieces, and honest feedback on what you play.'
            : 'Pick up where you left off, or play something you enjoy.'}
        </p>
      </header>

      {next ? (
        <section className="card card-hero home-hero" aria-labelledby="continue-title">
          <div className="home-hero-art" aria-hidden="true">
            <span className="studio-orbit" />
            <div className="studio-keys">
              {Array.from({ length: 7 }, (_, i) => <span key={i} className={`studio-key key-${i}`} />)}
            </div>
            <span className="studio-caption">A little practice. A new possibility.</span>
          </div>
          <p className="eyebrow">{isNew ? 'Your first lesson' : 'Recommended next lesson'}</p>
          <h2 id="continue-title" className="card-title">
            {next.title}
          </h2>
          <p className="muted">
            Level {next.level} · {getLevel(next.level)?.title} · about {next.minutes} min
          </p>
          <p>{next.objective}</p>
          <div className="btn-row">
            <Link to={`/learn/${next.id}`} className="btn btn-primary btn-lg">
              {isNew ? 'Start your first lesson' : 'Continue learning'}
              <Icon name="arrowRight" />
            </Link>
            <Link to="/learn" className="btn btn-ghost hero-secondary">
              All lessons
            </Link>
          </div>
        </section>
      ) : (
        <section className="card card-hero home-hero" aria-labelledby="continue-title">
          <p className="eyebrow">Curriculum complete</p>
          <h2 id="continue-title" className="card-title">
            You have finished all {lessons.length} lessons
          </h2>
          <p>That is a real achievement. Keep your reading and playing fresh with the song library – try the harder arrangements next.</p>
          <div className="btn-row">
            <Link to="/songs" className="btn btn-primary btn-lg">
              Continue with songs
              <Icon name="arrowRight" />
            </Link>
          </div>
        </section>
      )}

      <div className="grid home-grid">
        <section className="card" aria-labelledby="today-title">
          <h2 id="today-title" className="card-title">
            Today
          </h2>
          <p className="home-figure">
            <strong>{formatDuration(today)}</strong> <span className="muted">of your {settings.dailyGoalMinutes}-minute goal</span>
          </p>
          <ProgressBar value={today} max={goalMs} label="Today's practice towards your daily goal" tone="amber" />
          <p className="small muted">
            {today >= goalMs
              ? 'Goal reached – anything more is a bonus.'
              : today > 0
                ? `${formatDuration(goalMs - today)} to go. Only active practice is counted.`
                : 'Nothing yet today. Even a few minutes helps.'}
          </p>
          <WeekChart days={week} goalMs={goalMs} />
        </section>

        <section className="card" aria-labelledby="level-title">
          <h2 id="level-title" className="card-title">
            Your level
          </h2>
          <p className="home-figure">
            <strong>Level {level.number}</strong> <span className="muted">· {level.title}</span>
          </p>
          {levelStats ? (
            <>
              <ProgressBar value={levelStats.completed} max={levelStats.total} label={`Lessons completed in level ${level.number}`} />
              <p className="small muted">
                {levelStats.completed} of {levelStats.total} lessons in this level · {completed} of {lessons.length} overall
              </p>
            </>
          ) : null}
          <p className="small">{level.summary}</p>
          <Link to="/learn" className="text-link">
            See the learning path <Icon name="chevronRight" />
          </Link>
        </section>

        <section className="card" aria-labelledby="recent-title">
          <h2 id="recent-title" className="card-title">
            Recently practised song
          </h2>
          {recent ? (
            <>
              <p className="home-figure">
                <strong>{recent.song.title}</strong>
              </p>
              <p className="small muted">
                {recent.song.composer} · {recent.variantLabel}
              </p>
              <div className="btn-row">
                <Link to={`/practice/${recent.arrangementId}`} className="btn btn-primary">
                  <Icon name="play" />
                  Practise again
                </Link>
                <Link to={`/songs/${recent.song.id}`} className="btn btn-ghost">
                  Details
                </Link>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <p>You haven’t practised a song yet. The library has {songs.length} classical pieces arranged for learners.</p>
              <Link to="/songs" className="btn">
                <Icon name="songs" />
                Browse songs
              </Link>
            </div>
          )}
        </section>
      </div>

      <section className="section home-quick" aria-labelledby="quick-title">
        <h2 id="quick-title" className="visually-hidden">
          Quick actions
        </h2>
        <Link to="/free-play" className="card card-link home-action">
          <Icon name="piano" />
          <span>
            <strong>Free play</strong>
            <span className="small muted">Play anything – see the note names as you go.</span>
          </span>
        </Link>
        <Link to="/songs" className="card card-link home-action">
          <Icon name="songs" />
          <span>
            <strong>Song library</strong>
            <span className="small muted">Beethoven, Bach, Satie and more, at your level.</span>
          </span>
        </Link>
      </section>
    </div>
  );
}
