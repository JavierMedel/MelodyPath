import { Icon } from '../components/Icon';
import { PageTitle, ProgressBar } from '../components/ui';
import { SKILL_LABELS, type Lesson } from '../content/types';
import { completedLessonCount, lessonStatus, levelProgress, nextRecommendedLesson, type LessonStatus } from '../lib/progress';
import { Link } from '../components/Link';
import { useDocumentTitle } from '../lib/title';
import { useAppState } from '../state/store';
import { lessons } from '../content';

const STATUS_TEXT: Record<LessonStatus, string> = { done: 'Completed', started: 'Started', new: 'Not started' };

export function LessonStatusDot({ status, recommended }: { status: LessonStatus; recommended?: boolean }) {
  const cls = status === 'done' ? 'done' : status === 'started' ? 'started' : recommended ? 'next' : '';
  return (
    <span className={`status-dot ${cls}`} aria-hidden="true">
      {status === 'done' ? <Icon name="check" /> : status === 'started' ? <Icon name="clock" /> : recommended ? <Icon name="arrowRight" /> : null}
    </span>
  );
}

export function LearnPage() {
  useDocumentTitle('Learn');
  const { progress } = useAppState();
  const next = nextRecommendedLesson(progress);
  const completed = completedLessonCount(progress);

  return (
    <div className="page learn">
      <header className="page-header">
        <p className="eyebrow">Learning path</p>
        <PageTitle>Learn</PageTitle>
        <p>
          Six levels of short lessons. The order is a recommendation, not a rule – every lesson is open. {completed} of {lessons.length} lessons
          completed.
        </p>
        {next ? (
          <Link to={`/learn/${next.id}`} className="btn btn-primary">
            {completed === 0 ? 'Start with lesson 1' : `Continue: ${next.title}`}
            <Icon name="arrowRight" />
          </Link>
        ) : null}
      </header>

      <ol className="level-list list-plain">
        {levelProgress(progress).map(({ level, completed: done, total }) => (
          <li key={level.number} className="card level-card">
            <section aria-labelledby={`level-${level.number}`}>
              <div className="level-head">
                <div>
                  <p className="eyebrow">Level {level.number}</p>
                  <h2 id={`level-${level.number}`} className="card-title">
                    {level.title}
                  </h2>
                  <p className="muted">{level.summary}</p>
                </div>
                <div className="level-meter">
                  <span className="small muted">
                    {done} of {total} done
                  </span>
                  <ProgressBar value={done} max={total} label={`Level ${level.number}: ${done} of ${total} lessons completed`} />
                </div>
              </div>
              <ol className="lesson-list list-plain">
                {level.lessons.map((lesson, i) => (
                  <LessonRow key={lesson.id} lesson={lesson} index={i} status={lessonStatus(progress, lesson.id)} recommended={lesson.id === next?.id} />
                ))}
              </ol>
            </section>
          </li>
        ))}
      </ol>
    </div>
  );
}

function LessonRow({ lesson, index, status, recommended }: { lesson: Lesson; index: number; status: LessonStatus; recommended: boolean }) {
  return (
    <li>
      <Link to={`/learn/${lesson.id}`} className={`lesson-row${recommended ? ' is-recommended' : ''}`}>
        <LessonStatusDot status={status} recommended={recommended} />
        <span className="lesson-row-text">
          <span className="lesson-row-title">
            <span className="muted">{index + 1}.</span> {lesson.title}
          </span>
          <span className="small muted">{lesson.objective}</span>
          <span className="lesson-row-skills small">{lesson.skills.map((s) => SKILL_LABELS[s]).join(' · ')}</span>
        </span>
        <span className="lesson-row-meta">
          {recommended ? <span className="badge badge-teal">Recommended next</span> : null}
          <span className="small muted nowrap">
            <Icon name="clock" size={14} className="inline-icon" /> {lesson.minutes} min
          </span>
          <span className="visually-hidden">{STATUS_TEXT[status]}</span>
        </span>
      </Link>
    </li>
  );
}
