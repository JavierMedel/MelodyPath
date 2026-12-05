/**
 * Find-the-keys lesson exercise: one prompt at a time ("Press middle C"),
 * answered with any input. Wrong keys count against the lesson's limit; after
 * two misses on the same prompt the answer is highlighted. "Show me" plays and
 * highlights every answer in turn and is never scored.
 */
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { audio } from '../audio/engine';
import type { FindKeysExercise as FindKeysData, Lesson } from '../content/types';
import { ActiveTimeTracker } from '../engine/activeTime';
import { findKeysAccuracy, findKeysInitial, findKeysPassed, findKeysReducer, REVEAL_AFTER } from '../engine/findKeys';
import { midi, useMidiStatus } from '../input/devices';
import { inputRouter } from '../input/inputRouter';
import { Link } from './Link';
import { isBlackKey, midiName } from '../music/pitch';
import { store, useSettings } from '../state/store';
import { Icon } from './Icon';
import { KeyboardPanel } from './KeyboardPanel';
import { InputIndicator } from './practice/InputIndicator';
import { ProgressBar } from './ui';

interface FindKeysExerciseProps {
  lesson: Lesson;
  exercise: FindKeysData;
  backTo: string;
  /** Extra result actions, e.g. "Next lesson". */
  resultActions?: (passed: boolean) => ReactNode;
}

const ADVANCE_MS = 650;
const FLASH_MS = 520;
const DEMO_STEP_MS = 1150;

function recordAttempt(lesson: Lesson, passed: boolean, accuracy: number | null, activeMs: number): void {
  store.recordLessonAttempt(lesson.id, { passed, accuracy, activeMs: Math.round(activeMs), title: lesson.title });
}

export function FindKeysExercise({ lesson, exercise, backTo, resultActions }: FindKeysExerciseProps) {
  const settings = useSettings();
  const midiStatus = useMidiStatus();
  const midiReady = midiStatus.state === 'ready';
  const [state, dispatch] = useReducer(findKeysReducer, undefined, () => findKeysInitial());
  const [tracker] = useState(() => new ActiveTimeTracker());
  const [demoIndex, setDemoIndex] = useState<number | null>(null);
  const recorded = useRef(-1);
  const latest = useRef(state);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const prompts = exercise.prompts;
  const total = prompts.length;
  const prompt = prompts[Math.min(state.index, total - 1)];
  const passed = findKeysPassed(state, exercise.maxWrong);

  useLayoutEffect(() => {
    latest.current = state;
  });

  useEffect(
    () =>
      inputRouter.register((e) => {
        if (e.type !== 'on') return;
        setDemoIndex(null);
        tracker.start();
        tracker.mark();
        dispatch({ type: 'press', midi: e.midi, prompts });
      }),
    [prompts, tracker],
  );

  useEffect(() => {
    if (state.phase !== 'advancing') return;
    const t = setTimeout(() => dispatch({ type: 'advance', total }), ADVANCE_MS);
    return () => clearTimeout(t);
  }, [state.phase, state.index, total]);

  const flashSeq = state.flash ? state.last?.seq : undefined;
  useEffect(() => {
    if (flashSeq === undefined) return;
    const t = setTimeout(() => dispatch({ type: 'end-flash', seq: flashSeq }), FLASH_MS);
    return () => clearTimeout(t);
  }, [flashSeq]);

  // Record a finished attempt once.
  useEffect(() => {
    if (state.phase !== 'finished' || recorded.current === state.attempt) return;
    recorded.current = state.attempt;
    tracker.pause();
    recordAttempt(lesson, findKeysPassed(state, exercise.maxWrong), findKeysAccuracy(state), tracker.totalMs);
    resultHeading.current?.focus();
  }, [state, lesson, exercise.maxWrong, tracker]);

  // Leaving part-way through keeps the practice time (as an unfinished attempt).
  useEffect(
    () => () => {
      const s = latest.current;
      if (s.phase !== 'finished' && recorded.current !== s.attempt && tracker.totalMs >= 3000) {
        recorded.current = s.attempt;
        recordAttempt(lesson, false, findKeysAccuracy(s), tracker.totalMs);
      }
    },
    [lesson, tracker],
  );

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') tracker.pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [tracker]);

  // Demonstration: sound and highlight each answer in turn.
  useEffect(() => {
    if (demoIndex === null) return;
    const p = prompts[demoIndex];
    if (!p) return;
    audio.preview(p.accept[0], 0.62, 0.8);
    const t = setTimeout(() => setDemoIndex(demoIndex + 1 < prompts.length ? demoIndex + 1 : null), DEMO_STEP_MS);
    return () => clearTimeout(t);
  }, [demoIndex, prompts]);

  const showMe = () => {
    audio.unlockFromGesture();
    setDemoIndex(0);
  };

  const restart = () => {
    const s = latest.current;
    if (s.phase !== 'finished' && recorded.current !== s.attempt && tracker.totalMs >= 3000) {
      recorded.current = s.attempt;
      recordAttempt(lesson, false, findKeysAccuracy(s), tracker.totalMs);
    }
    tracker.reset();
    setDemoIndex(null);
    dispatch({ type: 'restart' });
  };

  const demoPrompt = demoIndex !== null ? prompts[demoIndex] : null;
  const reveal = state.phase === 'active' && state.wrongHere >= REVEAL_AFTER;
  const targets = useMemo(() => (reveal && prompt ? new Set(prompt.accept) : undefined), [reveal, prompt]);
  const demo = useMemo(() => (demoPrompt ? new Set([demoPrompt.accept[0]]) : undefined), [demoPrompt]);
  const feedback = useMemo(
    () => (state.flash && state.last ? new Map([[state.last.midi, state.last.kind]]) : undefined),
    [state.flash, state.last],
  );
  const labels = exercise.labels ? settings.keyLabels : settings.keyLabels === 'computer' ? 'computer' : 'none';

  let message: { tone: string; text: string } | null = null;
  if (state.last) {
    const name = isBlackKey(state.last.midi) && !exercise.labels ? null : midiName(state.last.midi);
    if (state.last.kind === 'correct') message = { tone: 'tone-good', text: name ? `Yes – that’s ${name}.` : 'Yes – that’s the one.' };
    else if (reveal) message = { tone: 'tone-warn', text: `${name ? `That was ${name}. ` : ''}The answer is highlighted on the keyboard.` };
    else message = { tone: 'tone-warn', text: `${name ? `That was ${name}. ` : 'Not that one. '}Try again.` };
  }

  return (
    <div className="workspace">
      <header className="ws-header">
        <Link to={backTo} className="btn btn-ghost btn-icon" aria-label="Back to the lesson" title="Back to the lesson">
          <Icon name="chevronLeft" />
        </Link>
        <div className="ws-title">
          <h1 tabIndex={-1} data-page-title>
            {lesson.title}
          </h1>
          <p>Exercise · find the keys</p>
        </div>
        <div className="ws-header-actions">
          <InputIndicator />
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            aria-pressed={settings.muted}
            aria-label="Mute sound"
            title={settings.muted ? 'Sound is muted' : 'Mute sound'}
            onClick={() => store.updateSettings({ muted: !settings.muted })}
          >
            <Icon name={settings.muted ? 'mute' : 'volume'} />
          </button>
        </div>
      </header>

      <div className="ws-toolbar">
        <p className="ws-instructions">{exercise.instructions}</p>
        <div className="btn-row">
          {midi.supported ? (
            <button
              type="button"
              className={`btn btn-sm${midiReady ? ' btn-primary' : ''}`}
              disabled={midiStatus.state === 'requesting'}
              onClick={() => (midiReady ? midi.disconnect() : void midi.connect())}
            >
              <Icon name="midi" size={16} />
              {midiReady ? 'Disconnect MIDI' : 'Connect MIDI'}
            </button>
          ) : null}
          <button type="button" className="btn btn-sm" onClick={showMe} disabled={state.phase === 'finished'}>
            <Icon name="listen" />
            Show me
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={restart}>
            <Icon name="restart" />
            Start over
          </button>
        </div>
        {midi.supported ? (
          <div className={midiStatus.state === 'idle' ? 'visually-hidden' : 'ws-midi-status small muted'} role="status">
            {midiStatus.state !== 'idle' ? midiStatus.message : null}
          </div>
        ) : null}
      </div>

      <div className="ws-body">
        <div className="find-keys">
          {demoPrompt ? (
            <>
              <p className="prompt-meta">
                Demonstration · {(demoIndex ?? 0) + 1} of {total} – press any key to stop
              </p>
              <p className="prompt">{demoPrompt.text}</p>
            </>
          ) : (
            <>
              <p className="prompt-meta">
                Prompt {Math.min(state.index + 1, total)} of {total}
              </p>
              <p className="prompt" aria-live="polite">
                {prompt?.text}
              </p>
              <p className={`ws-feedback ${message?.tone ?? ''}`} aria-live="polite" key={state.last?.seq ?? 0}>
                {message?.text}
              </p>
            </>
          )}
        </div>

        {state.phase === 'finished' ? (
          <div className="ws-result" role="dialog" aria-labelledby="find-keys-result">
            <div className="result-card">
              <h2 id="find-keys-result" ref={resultHeading} tabIndex={-1}>
                {passed ? 'Exercise passed' : 'Finished – not passed yet'}
              </h2>
              <p className="result-score">
                {total} of {total} keys found · {state.wrong} wrong {state.wrong === 1 ? 'key' : 'keys'}
              </p>
              <ul>
                <li>
                  To pass: find every key with no more than {exercise.maxWrong} wrong {exercise.maxWrong === 1 ? 'key' : 'keys'}.
                </li>
                <li>Measured: {lesson.measured}</li>
              </ul>
              <div className={`result-extra${passed ? ' passed' : ''}`}>
                <p>{passed ? lesson.completion : 'Use Show me to watch the answers, then try again. Nothing is lost – every attempt is practice.'}</p>
              </div>
              <div className="btn-row">
                {resultActions?.(passed)}
                <button type="button" className={`btn${passed ? '' : ' btn-primary'}`} onClick={restart}>
                  <Icon name="restart" />
                  Try again
                </button>
                <Link to={backTo} className="btn btn-ghost">
                  Back to the lesson
                </Link>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="ws-transport">
        <div className="ws-status">
          <ProgressBar value={state.phase === 'finished' ? total : state.index + (state.phase === 'advancing' ? 1 : 0)} max={total} label="Prompts answered" />
        </div>
        <div className="ws-live">
          <span className="ok">✓ {state.correct} found</span>
          <span className="bad">
            ✗ {state.wrong} wrong (pass: up to {exercise.maxWrong})
          </span>
        </div>
      </div>

      <div className="ws-keyboard">
        <KeyboardPanel
          range={[exercise.low, exercise.high]}
          targets={targets}
          demo={demo}
          feedback={feedback}
          labels={labels}
          dimOutside={[exercise.low, exercise.high]}
          label="Piano keyboard"
        />
      </div>
    </div>
  );
}
