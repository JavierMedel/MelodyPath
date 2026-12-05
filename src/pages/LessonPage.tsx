import { useMemo } from 'react';
import { Icon } from '../components/Icon';
import { LessonIllustration } from '../components/LessonIllustration';
import { NotationPreview } from '../components/NotationPreview';
import { PageTitle } from '../components/ui';
import { getLesson, getLevel, lessonArrangement, lessons, nextLesson } from '../content';
import { SKILL_LABELS, type Lesson } from '../content/types';
import { minimumTempo } from '../engine/lessonPass';
import { formatDateTime, formatPercent } from '../lib/format';
import { Link } from '../components/Link';
import { useDocumentTitle } from '../lib/title';
import { useAppState } from '../state/store';
import { NotFoundPage } from './NotFoundPage';

const MODE_TEXT = { wait: 'Wait for me', rhythm: 'Rhythm practice', section: 'Section practice' } as const;

export function LessonPage({ lessonId }: { lessonId: string }) {
  const lesson = getLesson(lessonId);
  useDocumentTitle(lesson ? lesson.title : 'Lesson not found');
  if (!lesson) return <NotFoundPage what="lesson" />;
  return <LessonContent lesson={lesson} />;
}

function LessonContent({ lesson }: { lesson: Lesson }) {
  const { progress } = useAppState();
  const level = getLevel(lesson.level);
  const index = level ? level.lessons.findIndex((l) => l.id === lesson.id) : -1;
  const record = progress.lessons[lesson.id];
  const next = nextLesson(lesson.id);
  const arrangement = useMemo(() => lessonArrangement(lesson), [lesson]);
  const ex = lesson.exercise;
  const overall = lessons.findIndex((l) => l.id === lesson.id) + 1;

  return (
    <div className="page page-narrow lesson">
      <Link to="/learn" className="breadcrumb">
        <Icon name="chevronLeft" />
        All lessons
      </Link>
      <header className="page-header">
        <p className="eyebrow">
          Level {lesson.level}
          {level ? ` · ${level.title}` : ''} · Lesson {index + 1} of {level?.lessons.length ?? '?'}
        </p>
        <PageTitle>{lesson.title}</PageTitle>
        <p className="lead">{lesson.objective}</p>
        <div className="badges">
          <span className="badge">
            <Icon name="clock" /> About {lesson.minutes} min
          </span>
          {lesson.skills.map((s) => (
            <span key={s} className="badge">
              {SKILL_LABELS[s]}
            </span>
          ))}
          {record?.completedAt ? (
            <span className="badge badge-green">
              <Icon name="check" /> Completed {formatDateTime(record.completedAt)}
            </span>
          ) : record && record.attempts > 0 ? (
            <span className="badge badge-amber">
              {record.attempts} {record.attempts === 1 ? 'attempt' : 'attempts'} so far
            </span>
          ) : null}
        </div>
      </header>

      <section className="prose lesson-explain" aria-label="Explanation">
        {lesson.explanation.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </section>

      {lesson.illustration ? (
        <div className="section">
          <LessonIllustration illustration={lesson.illustration} />
        </div>
      ) : null}

      <section className="section" aria-labelledby="demo-title">
        <h2 id="demo-title">Demonstration</h2>
        <p className="prose">{lesson.demonstration}</p>
        {ex.kind === 'play' ? (
          arrangement ? (
            <NotationPreview arrangement={arrangement} hearLabel="Listen" caption={`${arrangement.title} – played at ${arrangement.tempo.bpm} BPM. Listening is never scored.`} />
          ) : (
            <p className="score-error">This exercise’s music could not be loaded.</p>
          )
        ) : (
          <p className="small muted">In the exercise, “Show me” plays and highlights each answer.</p>
        )}
      </section>

      <section className="section card lesson-exercise" aria-labelledby="exercise-title">
        <h2 id="exercise-title" className="card-title">
          Your exercise
        </h2>
        <p>{ex.instructions}</p>
        <dl className="lesson-criteria">
          <div>
            <dt>To complete the lesson</dt>
            <dd>{lesson.successCriteria}</dd>
          </div>
          <div>
            <dt>What the app checks</dt>
            <dd>{lesson.measured}</dd>
          </div>
          {lesson.notMeasured ? (
            <div>
              <dt>Not checked</dt>
              <dd>{lesson.notMeasured} Listen to yourself for this part – the app cannot judge it from key presses.</dd>
            </div>
          ) : null}
          {ex.kind === 'play' && arrangement ? (
            <div>
              <dt>How it is played</dt>
              <dd>
                {MODE_TEXT[ex.mode]} mode
                {ex.mode !== 'wait' ? `, at ${minimumTempo(ex, arrangement)} BPM or faster` : ''}
                {ex.pass.minAccuracy !== undefined ? ` · note accuracy ${formatPercent(ex.pass.minAccuracy)} or higher` : ''}
                {ex.pass.minScore !== undefined ? ` · score ${ex.pass.minScore} or higher` : ''}
              </dd>
            </div>
          ) : null}
        </dl>
        {record ? (
          <p className="small muted">
            {record.bestAccuracy !== null ? `Best note accuracy: ${formatPercent(record.bestAccuracy)}. ` : ''}
            {record.bestScore !== null ? `Best score: ${record.bestScore}. ` : ''}
            Attempts: {record.attempts}.
          </p>
        ) : null}
        <div className="btn-row">
          <Link to={`/learn/${lesson.id}/exercise`} className="btn btn-primary btn-lg">
            <Icon name="play" />
            {record?.completedAt ? 'Practise again' : record && record.attempts > 0 ? 'Try again' : 'Start the exercise'}
          </Link>
        </div>
      </section>

      <nav className="section lesson-next" aria-label="Next steps">
        {lesson.related ? (
          <Link to={lesson.related.to} className="card card-link">
            <span className="eyebrow">Related</span>
            <span>{lesson.related.text}</span>
          </Link>
        ) : null}
        {next ? (
          <Link to={`/learn/${next.id}`} className="card card-link">
            <span className="eyebrow">Next lesson{next.level !== lesson.level ? ` · Level ${next.level}` : ''}</span>
            <strong>{next.title}</strong>
            <span className="small muted">{next.objective}</span>
          </Link>
        ) : (
          <Link to="/songs" className="card card-link">
            <span className="eyebrow">This is the last lesson ({overall} of {lessons.length})</span>
            <strong>Carry on with the song library</strong>
          </Link>
        )}
      </nav>
    </div>
  );
}
