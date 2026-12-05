import { Icon } from '../components/Icon';
import { Link } from '../components/Link';
import { LearnSectionTabs } from '../components/SectionTabs';
import { PageTitle, ProgressBar } from '../components/ui';
import { lessons } from '../content';
import { SKILL_LABELS, type Lesson } from '../content/types';
import { formatPercent } from '../lib/format';
import { achievements, experienceSummary, lessonNodeState, type NodeState } from '../lib/gamification';
import { completedLessonCount, lessonStatus, levelProgress, nextRecommendedLesson, type LessonStatus } from '../lib/progress';
import { useDocumentTitle } from '../lib/title';
import { useAppState } from '../state/store';

export function LessonStatusDot({ status, recommended }: { status: LessonStatus; recommended?: boolean }) {
  const cls = status === 'done' ? 'done' : status === 'started' ? 'started' : recommended ? 'next' : '';
  return (
    <span className={`status-dot ${cls}`} aria-hidden="true">
      {status === 'done' ? <Icon name="check" /> : status === 'started' ? <Icon name="clock" /> : recommended ? <Icon name="arrowRight" /> : null}
    </span>
  );
}

export function LearnPage() {
  useDocumentTitle('Learning Path');
  const { progress } = useAppState();
  const next = nextRecommendedLesson(progress);
  const completed = completedLessonCount(progress);
  const lvls = levelProgress(progress);
  const completedChapters = lvls.filter((l) => l.total > 0 && l.completed === l.total).length;
  const xp = experienceSummary(progress);
  const unlockedBadges = achievements(progress).filter((a) => a.unlocked).length;

  return (
    <div className="page learn">
      <LearnSectionTabs current="path" />

      <header className="page-header">
        <p className="eyebrow">Structured Journey</p>
        <PageTitle>Learning Path</PageTitle>
        <p>
          Six chapters of step-by-step lessons with milestone checkpoints. Follow the guided order or tap any lesson to
          jump ahead at any time.
        </p>
      </header>

      {/* Path Overview Summary Banner */}
      <section className="card path-summary-card" aria-label="Learning path progress">
        <div style={{ flex: '1 1 260px' }}>
          <div className="badges" style={{ marginBottom: 8 }}>
            <span className="badge badge-teal">
              <Icon name="learn" />
              {completed} / {lessons.length} lessons completed
            </span>
            <span className="badge badge-green">
              <Icon name="trophy" />
              {completedChapters} / {lvls.length} chapter milestones
            </span>
            <span className="badge">
              <Icon name="sparkle" />
              {xp.xp} XP · {unlockedBadges} achievements
            </span>
          </div>
          <ProgressBar value={completed} max={lessons.length} label={`${completed} of ${lessons.length} lessons completed`} />
        </div>
        {next ? (
          <Link to={`/learn/${next.id}`} className="btn btn-primary btn-lg">
            {completed === 0 ? 'Start Chapter 1' : `Continue: ${next.title}`}
            <Icon name="arrowRight" />
          </Link>
        ) : (
          <span className="badge badge-green celebrate-enter">
            <Icon name="trophy" /> All {lessons.length} lessons completed!
          </span>
        )}
      </section>

      {/* Connected Chapters & Nodes */}
      <ol className="path-chapter-list list-plain">
        {lvls.map(({ level, completed: done, total }) => {
          const chapterComplete = total > 0 && done === total;
          const remaining = Math.max(0, total - done);
          return (
            <li key={level.number} className={`card path-chapter${chapterComplete ? ' is-complete' : ''}`}>
              <section aria-labelledby={`level-${level.number}`}>
                <div className="path-chapter-head">
                  <div>
                    <p className="eyebrow">Chapter {level.number}</p>
                    <div className="path-chapter-title">
                      <h2 id={`level-${level.number}`} className="card-title" style={{ margin: 0 }}>
                        {level.title}
                      </h2>
                      {chapterComplete ? (
                        <span className="badge badge-green celebrate-enter">
                          <Icon name="trophy" /> Milestone achieved
                        </span>
                      ) : next?.level === level.number ? (
                        <span className="badge badge-teal">Current chapter</span>
                      ) : null}
                    </div>
                    <p className="small muted" style={{ margin: '4px 0 0', maxWidth: '60ch' }}>
                      {level.summary}
                    </p>
                  </div>
                  <div className="level-meter">
                    <span className="small muted">
                      {done} of {total} completed
                    </span>
                    <ProgressBar
                      value={done}
                      max={total}
                      label={`Chapter ${level.number}: ${done} of ${total} lessons completed`}
                    />
                  </div>
                </div>

                <ol className="path-track">
                  {level.lessons.map((lesson, i) => {
                    const nodeState = lessonNodeState(progress, lesson, next);
                    const status = lessonStatus(progress, lesson.id);
                    const rec = progress.lessons[lesson.id];
                    const isNext = lesson.id === next?.id;
                    return (
                      <PathLessonNode
                        key={lesson.id}
                        lesson={lesson}
                        index={i}
                        nodeState={nodeState}
                        status={status}
                        recommended={isNext}
                        bestAccuracy={rec?.bestAccuracy ?? null}
                      />
                    );
                  })}

                  {/* Chapter Milestone Node */}
                  <li className="path-node-item">
                    <div className={`path-milestone${chapterComplete ? ' is-achieved celebrate-enter' : ''}`}>
                      <span className="path-milestone-icon" aria-hidden="true">
                        <Icon name="trophy" />
                      </span>
                      <div>
                        <strong style={{ display: 'block', color: chapterComplete ? 'var(--green)' : 'var(--navy)' }}>
                          Chapter {level.number} Milestone: {level.title}
                        </strong>
                        <span className="small">
                          {chapterComplete
                            ? `All ${total} lessons mastered — chapter complete!`
                            : `Complete ${remaining} more ${remaining === 1 ? 'lesson' : 'lessons'} to earn this chapter milestone.`}
                        </span>
                      </div>
                    </div>
                  </li>
                </ol>
              </section>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function PathLessonNode({
  lesson,
  index,
  nodeState,
  status,
  recommended,
  bestAccuracy,
}: {
  lesson: Lesson;
  index: number;
  nodeState: NodeState;
  status: LessonStatus;
  recommended: boolean;
  bestAccuracy: number | null;
}) {
  return (
    <li className="path-node-item">
      <Link to={`/learn/${lesson.id}`} className={`path-node is-${nodeState}`}>
        <span className="path-node-marker" aria-hidden="true">
          {nodeState === 'completed' ? (
            <Icon name="check" />
          ) : nodeState === 'locked' ? (
            <Icon name="lock" />
          ) : recommended ? (
            <Icon name="play" />
          ) : (
            index + 1
          )}
        </span>

        <span className="path-node-body">
          <span className="path-node-title">
            {index + 1}. {lesson.title}
          </span>
          <span className="small muted">{lesson.objective}</span>
          <span className="path-node-meta">
            <span className="small muted nowrap">
              <Icon name="clock" size={14} className="inline-icon" /> {lesson.minutes} min
            </span>
            <span className="small lesson-row-skills">{lesson.skills.map((s) => SKILL_LABELS[s]).join(' · ')}</span>
          </span>
        </span>

        <span className="path-node-cta">
          {nodeState === 'completed' ? (
            <span className="badge badge-green">
              Completed{bestAccuracy !== null ? ` · ${formatPercent(bestAccuracy)}` : ''}
            </span>
          ) : recommended ? (
            <span className="badge badge-teal">
              {status === 'started' ? 'Continue' : 'Up next'} <Icon name="arrowRight" />
            </span>
          ) : nodeState === 'locked' ? (
            <span className="badge">Recommended later</span>
          ) : (
            <span className="badge">{status === 'started' ? 'In progress' : 'Available'}</span>
          )}
        </span>
      </Link>
    </li>
  );
}
