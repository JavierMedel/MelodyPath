import { useMemo, useState } from 'react';
import { FindKeysExercise } from '../components/FindKeysExercise';
import { Icon } from '../components/Icon';
import { PracticeWorkspace } from '../components/practice/PracticeWorkspace';
import { getLesson, lessonArrangement, nextLesson } from '../content';
import type { Lesson, PlayExercise } from '../content/types';
import { evaluateExerciseRun, exerciseModes, exerciseOptions, requiredHands } from '../engine/lessonPass';
import type { SessionResult } from '../engine/session';
import { Link } from '../components/Link';
import { useDocumentTitle } from '../lib/title';
import type { Arrangement } from '../music/types';
import { store, useAppState } from '../state/store';
import { NotFoundPage } from './NotFoundPage';

export function LessonExercisePage({ lessonId }: { lessonId: string }) {
  const lesson = getLesson(lessonId);
  useDocumentTitle(lesson ? `Exercise: ${lesson.title}` : 'Lesson not found');
  if (!lesson) return <NotFoundPage what="lesson" />;
  const ex = lesson.exercise;
  if (ex.kind === 'find-keys') {
    return <FindKeysExercise lesson={lesson} exercise={ex} backTo={`/learn/${lesson.id}`} resultActions={(passed) => (passed ? <NextLessonLink lesson={lesson} /> : null)} />;
  }
  return <PlayLessonExercise lesson={lesson} exercise={ex} />;
}

function NextLessonLink({ lesson }: { lesson: Lesson }) {
  const next = nextLesson(lesson.id);
  return next ? (
    <Link to={`/learn/${next.id}`} className="btn btn-primary">
      Next lesson: {next.title}
      <Icon name="arrowRight" />
    </Link>
  ) : (
    <Link to="/songs" className="btn btn-primary">
      On to the song library
      <Icon name="arrowRight" />
    </Link>
  );
}

function PlayLessonExercise({ lesson, exercise }: { lesson: Lesson; exercise: PlayExercise }) {
  const arrangement = useMemo(() => lessonArrangement(lesson), [lesson]);
  if (!arrangement) {
    return (
      <div className="page page-narrow">
        <Link to={`/learn/${lesson.id}`} className="breadcrumb">
          <Icon name="chevronLeft" />
          Back to the lesson
        </Link>
        <h1 tabIndex={-1} data-page-title>
          This exercise could not be loaded
        </h1>
        <p>The music for this exercise is missing or invalid. Please report it – the rest of the app still works.</p>
      </div>
    );
  }
  return <PlayWorkspace lesson={lesson} exercise={exercise} arrangement={arrangement} />;
}

function PlayWorkspace({ lesson, exercise, arrangement }: { lesson: Lesson; exercise: PlayExercise; arrangement: Arrangement }) {
  const { settings } = useAppState();
  // Captured once: the exercise's own setup, plus the learner's count-in and tolerance preferences.
  const [initialOptions] = useState(() => exerciseOptions(exercise, arrangement, settings));
  const modes = useMemo(() => exerciseModes(exercise), [exercise]);
  const title = `Lesson: ${lesson.title}`;
  const hands = requiredHands(exercise, arrangement);

  const onRecord = (result: SessionResult) => {
    const evaluation = evaluateExerciseRun(exercise, arrangement, result);
    if (evaluation.counts) {
      store.recordLessonAttempt(lesson.id, {
        passed: evaluation.passed,
        accuracy: evaluation.accuracy,
        score: evaluation.score,
        bestStreak: result.bestStreak,
        completionPct: result.completionPct,
        timingAccuracy: result.timingAccuracy,
        activeMs: result.activeMs,
        title,
      });
    } else {
      // Listening or another mode: the time counts as practice, but not as an attempt.
      store.recordPractice({ kind: 'lesson', refId: lesson.id, title, result });
    }
  };

  const resultExtra = (result: SessionResult) => {
    const evaluation = evaluateExerciseRun(exercise, arrangement, result);
    if (!evaluation.counts) {
      return (
        <div className="result-extra">
          <p>{evaluation.unmet[0]}</p>
        </div>
      );
    }
    if (evaluation.passed) {
      return (
        <div className="result-extra passed">
          <p>
            <strong>
              <Icon name="success" /> Lesson complete.
            </strong>{' '}
            {lesson.completion}
          </p>
        </div>
      );
    }
    return (
      <div className="result-extra">
        <p>
          <strong>Not passed yet.</strong> {lesson.successCriteria}
        </p>
        <ul>
          {evaluation.unmet.map((u) => (
            <li key={u}>{u}</li>
          ))}
        </ul>
      </div>
    );
  };

  const resultActions = (result: SessionResult) => (evaluateExerciseRun(exercise, arrangement, result).passed ? <NextLessonLink lesson={lesson} /> : null);

  return (
    <PracticeWorkspace
      arrangement={arrangement}
      title={lesson.title}
      subtitle={`Level ${lesson.level} exercise · ${lesson.successCriteria}`}
      backTo={`/learn/${lesson.id}`}
      backLabel="the lesson"
      initialOptions={initialOptions}
      modes={modes}
      lockedHands={hands !== 'both' && arrangement.hands.length > 1}
      keyHints={exercise.hints ?? 'show'}
      onRecord={onRecord}
      resultExtra={resultExtra}
      resultActions={resultActions}
      intro={
        <>
          <p>{exercise.instructions}</p>
          {lesson.notMeasured ? <p className="small muted">Not checked by the app: {lesson.notMeasured}</p> : null}
        </>
      }
    />
  );
}
