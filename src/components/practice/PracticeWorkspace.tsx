/**
 * The practice workspace: sheet music above an on-screen keyboard, with mode,
 * hands, tempo and section controls.
 *
 * A PracticeSession (src/engine/session.ts) owns every piece of musical state.
 * This component subscribes to its snapshots, forwards learner input to it,
 * drives the animation-frame loop while a run is active, and hands finished
 * runs to the page so they can be recorded. Leaving the workspace stops all
 * sound and records the run if it was long enough to count.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { audio } from '../../audio/engine';
import type { Suggestion } from '../../engine/feedback';
import { PracticeSession, MODE_LABELS, type PracticeMode, type PracticeOptions, type SessionResult, type SessionSnapshot } from '../../engine/session';
import { microphone, midi, useComputerKeyboardBase, useMicStatus, useMidiStatus } from '../../input/devices';
import { inputRouter, useInputActivity } from '../../input/inputRouter';
import { useReducedMotion } from '../../lib/motion';
import { PORTRAIT_TOUCH, useMediaQuery } from '../../lib/media';
import { Link } from '../Link';
import { handOptions, pitchSpan } from '../../music/timeline';
import type { Arrangement } from '../../music/types';
import type { Settings } from '../../state/schema';
import { store, useSettings } from '../../state/store';
import { Icon } from '../Icon';
import { KeyboardPanel } from '../KeyboardPanel';
import { ScoreView, type ScoreHandle } from '../ScoreView';
import { ScrollingScoreView } from '../ScrollingScoreView';
import { Notice, ProgressBar } from '../ui';
import { InputIndicator } from './InputIndicator';
import { ALL_MODES, HAND_LABELS, countInBarBeat, isRecordable, isWholePiece, measureName, rangeLabel, speedPercent, type ResumePoint } from './model';
import { OptionsDialog } from './OptionsDialog';
import { PracticeToolbar } from './PracticeToolbar';
import { RangeDialog } from './RangeDialog';
import { ResultPanel } from './ResultPanel';

export interface PracticeWorkspaceProps {
  arrangement: Arrangement;
  title: string;
  subtitle?: string;
  backTo: string;
  /** Used in the back button's accessible name: "Back to {backLabel}". */
  backLabel: string;
  initialOptions?: Partial<PracticeOptions>;
  modes?: readonly PracticeMode[];
  lockedHands?: boolean;
  /** 'after-mistake' hides the target keys until a wrong note (reading practice). */
  keyHints?: 'show' | 'after-mistake';
  resume?: ResumePoint | null;
  onDismissResume?: () => void;
  /**
   * Called once for every run worth recording (finished, or at least three
   * seconds of practice). `silent` is true when the run ended because the
   * learner left or changed a setting, so no result was shown.
   */
  onRecord?: (result: SessionResult, silent: boolean) => void;
  resultExtra?: (result: SessionResult) => ReactNode;
  resultActions?: (result: SessionResult) => ReactNode;
  /** Instructions shown above the music before the first run (lessons). */
  intro?: ReactNode;
}

type Deliver = (result: SessionResult, silent: boolean) => void;

const ROTATE_TIP_KEY = 'pianosteps.rotateTipDismissed';

function rotateTipDismissed(): boolean {
  try {
    return sessionStorage.getItem(ROTATE_TIP_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberRotateTipDismissed(): void {
  try {
    sessionStorage.setItem(ROTATE_TIP_KEY, '1');
  } catch {
    // Storage can be blocked (private browsing); the tip then reappears next time.
  }
}

/** Stop an unfinished run so its practice time is kept, and deliver its result. */
function finalizeRun(session: PracticeSession, deliver: Deliver): void {
  const status = session.getSnapshot().status;
  if (status !== 'ready' && status !== 'finished') session.stop();
  const result = session.getSnapshot().result;
  if (result) deliver(result, true);
}

let sessionCounter = 0;

export function PracticeWorkspace(props: PracticeWorkspaceProps) {
  const { arrangement } = props;
  const [current, setCurrent] = useState<{ session: PracticeSession; key: number } | null>(null);
  const initialOptions = useRef(props.initialOptions);
  const onRecord = useRef(props.onRecord);
  const delivered = useRef(new WeakSet<SessionResult>());

  useLayoutEffect(() => {
    initialOptions.current = props.initialOptions;
    onRecord.current = props.onRecord;
  });

  const deliver = useCallback<Deliver>((result, silent) => {
    if (delivered.current.has(result)) return;
    delivered.current.add(result);
    if (isRecordable(result)) onRecord.current?.(result, silent);
  }, []);

  // Created in an effect (not during render) so StrictMode's double mount
  // never leaves a disposed session in use.
  useEffect(() => {
    const session = new PracticeSession(
      arrangement,
      {
        out: audio,
        perfToAudio: (ms) => audio.perfToAudio(ms),
        audibleTime: () => audio.audibleTime(),
        perfNow: () => performance.now(),
      },
      initialOptions.current,
    );
    sessionCounter += 1;
    setCurrent({ session, key: sessionCounter });
    return () => {
      finalizeRun(session, deliver);
      session.dispose();
    };
  }, [arrangement, deliver]);

  if (!current || current.session.arrangement !== arrangement) {
    return <div className="workspace no-keyboard" aria-busy="true" />;
  }
  return <Workspace key={current.key} {...props} session={current.session} deliver={deliver} />;
}

interface WorkspaceProps extends PracticeWorkspaceProps {
  session: PracticeSession;
  deliver: Deliver;
}

const TONE_CLASS = { positive: 'tone-good', gentle: 'tone-warn', info: 'tone-info' } as const;

function statusLine(snap: SessionSnapshot, arr: Arrangement, hintsHidden: boolean): string {
  const o = snap.options;
  const measure = measureName(arr, snap.currentMeasure);
  switch (snap.status) {
    case 'ready':
      if (o.mode === 'listen') return 'Press Listen to hear the music.';
      if (o.mode === 'wait') return 'Press Play, then play the highlighted notes at your own pace.';
      if (o.mode === 'section') {
        const times = o.repeats === null ? 'until you stop' : `${o.repeats} times`;
        return `Press Play to repeat ${rangeLabel(arr, o.fromMeasure, o.toMeasure).toLowerCase()} ${times}.`;
      }
      return 'Press Play. After the count-in, play along in time.';
    case 'count-in':
      return 'Count-in – get ready';
    case 'playing':
      if (o.mode === 'listen') return `Listening · ${measure}${o.loopListen || o.loopSection ? ' · looping' : ''}`;
      if (o.mode === 'section') return `${measure} · repetition ${snap.pass + 1}${o.repeats === null ? '' : ` of ${o.repeats}`}`;
      if (o.mode === 'rhythm' && o.loopSection) return `${measure} · loop pass ${snap.pass + 1}`;
      return measure;
    case 'waiting': {
      const passPrefix = o.loopSection && snap.pass > 0 ? `Pass ${snap.pass + 1} · ` : '';
      if (hintsHidden) return `${passPrefix}Read the highlighted note in the music, then play it`;
      return `${passPrefix}${snap.targetKeys.length > 1 ? `Play the ${snap.targetKeys.length} highlighted notes together` : 'Play the highlighted note'}`;
    }
    case 'paused':
      return 'Paused';
    case 'finished':
      return 'Finished';
  }
}

function Workspace({
  session,
  deliver,
  arrangement,
  title,
  subtitle,
  backTo,
  backLabel,
  modes = ALL_MODES,
  lockedHands = false,
  keyHints = 'show',
  resume,
  onDismissResume,
  resultExtra,
  resultActions,
  intro,
}: WorkspaceProps) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const settings = useSettings();
  const reduceMotion = useReducedMotion();
  const { lastSource } = useInputActivity();
  const keyboardBase = useComputerKeyboardBase();
  const micStatus = useMicStatus();
  const midiStatus = useMidiStatus();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<ScoreHandle>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState<'range' | 'options' | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [audioProblem, setAudioProblem] = useState<string | null>(null);
  const [dismissedMicErr, setDismissedMicErr] = useState<string | null>(null);
  const [dismissedMidiErr, setDismissedMidiErr] = useState<string | null>(null);
  const [showResume, setShowResume] = useState(Boolean(resume));
  const portraitTouch = useMediaQuery(PORTRAIT_TOUCH);
  const [rotateTipHidden, setRotateTipHidden] = useState(rotateTipDismissed);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [revealStep, setRevealStep] = useState<number | null>(null);
  const prevWrong = useRef(0);

  const opts = snap.options;
  const status = snap.status;
  const running = status === 'count-in' || status === 'playing' || status === 'waiting';
  const lastMeasure = arrangement.measures.length - 1;
  const isScrollView = settings.scoreView === 'scroll';

  // Sync browser Fullscreen state back into React when user exits via Escape.
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setImmersive(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const next = !immersive;
    const el = workspaceRef.current;
    if (next) {
      setImmersive(true);
      setToolsOpen(false);
      if (el && typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
        try {
          await el.requestFullscreen();
        } catch {
          // Browser denied or unsupported — CSS immersive mode still applies cleanly.
        }
      }
    } else {
      setImmersive(false);
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore exit errors.
        }
      }
    }
  };

  // One animation-frame loop while a run is active: advances time-based
  // evaluation and moves the score playhead/cursor without re-rendering React.
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const loop = () => {
      session.frame();
      scoreRef.current?.setCursor(isScrollView ? session.scrollTick() : session.cursorTick());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [session, running, isScrollView]);

  useLayoutEffect(() => {
    if (running) return;
    const tick = status === 'finished' ? null : isScrollView ? session.scrollTick() : session.cursorTick();
    scoreRef.current?.setCursor(tick);
  }, [session, running, status, snap, isScrollView]);

  useEffect(() => {
    if (snap.result) deliver(snap.result, false);
  }, [snap.result, deliver]);

  // Reading practice: reveal the target key after a wrong note in the current step.
  useEffect(() => {
    if (snap.live.wrong > prevWrong.current) setRevealStep(snap.stepIndex);
    prevWrong.current = snap.live.wrong;
  }, [snap.live.wrong, snap.stepIndex]);

  // Backgrounding the app or an audio interruption (phone call, Siri) pauses the run.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && session.isRunning()) session.pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const offAudio = audio.on((event) => {
      if (event === 'interrupted' && session.isRunning()) session.pause();
    });
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      offAudio();
    };
  }, [session]);

  useEffect(
    () =>
      inputRouter.register((e) => {
        if (e.type === 'on') session.noteOn(e.midi, e.time);
        else session.noteOff(e.midi);
      }),
    [session],
  );

  // ------------------------------------------------------------ actions

  const ensureAudio = async (mode: PracticeMode): Promise<boolean> => {
    if (mode === 'wait') {
      audio.unlockFromGesture();
      return true;
    }
    if (!audio.supported) {
      setAudioProblem('This browser cannot produce sound with Web Audio, so this mode cannot run here. Wait for me works without sound.');
      return false;
    }
    const ok = await audio.unlock();
    if (!ok) setAudioProblem('Sound could not be started. Check that the device is not muted or busy in another app, then press Play again.');
    return ok;
  };

  const startRun = async (fromTick?: number) => {
    setAudioProblem(null);
    setAnchor(null);
    setRevealStep(null);
    setShowResume(false);
    if (!(await ensureAudio(session.options.mode))) return;
    finalizeRun(session, deliver);
    session.start(fromTick);
  };

  const togglePlay = async () => {
    const st = session.getSnapshot().status;
    if (st === 'count-in' || st === 'playing' || st === 'waiting') {
      session.pause();
      return;
    }
    if (st === 'paused') {
      if (!(await ensureAudio(session.options.mode))) return;
      session.resume();
      return;
    }
    await startRun();
  };

  const applyOptions = (patch: Partial<PracticeOptions>) => {
    const currentOptions = session.options;
    const keys = (Object.keys(patch) as (keyof PracticeOptions)[]).filter((k) => patch[k] !== currentOptions[k]);
    if (keys.length === 0) return;
    const live: (keyof PracticeOptions)[] =
      currentOptions.mode === 'wait' ? ['tempoBpm', 'metronome', 'playOtherHand', 'loopSection'] : ['tempoBpm', 'metronome'];
    // Changing anything else ends the current run – keep its practice time.
    if (!keys.every((k) => live.includes(k))) finalizeRun(session, deliver);
    session.setOptions(patch);
    const prefs: Partial<Settings> = {};
    if (patch.countInBars !== undefined) prefs.countInBars = patch.countInBars;
    if (patch.tolerance !== undefined) prefs.tolerance = patch.tolerance;
    if (patch.playOtherHand !== undefined) prefs.playOtherHand = patch.playOtherHand;
    if (Object.keys(prefs).length > 0) store.updateSettings(prefs);
  };

  const changeMode = (mode: PracticeMode) => {
    const patch: Partial<PracticeOptions> = { mode };
    // Section practice of a whole piece is rarely what anyone wants: start with four measures.
    if (mode === 'section' && isWholePiece(arrangement, opts.fromMeasure, opts.toMeasure) && arrangement.measures.length > 5) {
      const first = arrangement.measures[0].isPickup ? 1 : 0;
      patch.fromMeasure = 0;
      patch.toMeasure = Math.min(lastMeasure, first + 3);
    }
    applyOptions(patch);
  };

  const setRange = (from: number, to: number) => applyOptions({ fromMeasure: from, toMeasure: to });

  const onMeasureTap = (measure: number) => {
    const st = session.getSnapshot().status;
    if (st !== 'ready' && st !== 'finished') return;
    if (anchor === null) {
      setAnchor(measure);
      setRange(measure, measure);
    } else {
      setRange(Math.min(anchor, measure), Math.max(anchor, measure));
      setAnchor(null);
    }
  };

  const onSuggestion = (s: Suggestion) => {
    applyOptions(s.patch);
    void startRun();
  };

  const closeResult = () => {
    session.reset();
    playRef.current?.focus();
  };

  const continueFromResume = () => {
    if (!resume) return;
    const patch: Partial<PracticeOptions> = { fromMeasure: 0, toMeasure: lastMeasure };
    if (modes.includes(resume.mode)) patch.mode = resume.mode;
    if (!lockedHands && handOptions(arrangement).includes(resume.hands)) patch.hands = resume.hands;
    applyOptions(patch);
    const m = arrangement.measures[resume.measure];
    void startRun(m ? m.startTick : undefined);
  };

  // Space bar plays/pauses, unless focus is on a control that uses Space itself.
  const toggleRef = useRef(togglePlay);
  useLayoutEffect(() => {
    toggleRef.current = togglePlay;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('button, a, input, select, textarea, summary, dialog, [contenteditable], [role="radio"], [role="switch"], .piano')) return;
      if (session.getSnapshot().status === 'finished') return;
      e.preventDefault();
      void toggleRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);

  // ------------------------------------------------------------ derived view

  const hintsHidden =
    !settings.showVisualHints || (opts.mode === 'wait' && keyHints === 'after-mistake' && revealStep !== snap.stepIndex);
  const targetKeys = useMemo(() => new Set(snap.targetKeys), [snap.targetKeys]);
  const upcomingKeys = useMemo(() => new Set(snap.upcomingKeys), [snap.upcomingKeys]);
  const demoKeys = useMemo(() => new Set(snap.demoKeys), [snap.demoKeys]);
  const keyboardRange = useMemo<readonly [number, number]>(() => {
    const span = pitchSpan(arrangement);
    return span ? [span.low, span.high] : [60, 72];
  }, [arrangement]);
  const scoreRange = useMemo(
    () => (isWholePiece(arrangement, opts.fromMeasure, opts.toMeasure) ? null : { from: opts.fromMeasure, to: opts.toMeasure }),
    [arrangement, opts.fromMeasure, opts.toMeasure],
  );
  const outOfReach =
    settings.computerKeyboard &&
    lastSource === 'keyboard' &&
    running &&
    snap.targetKeys.some((m) => m < keyboardBase || m > keyboardBase + 17);

  const progress =
    status === 'finished' && snap.result?.completed
      ? 1
      : opts.mode === 'wait'
        ? snap.stepCount > 0
          ? snap.stepIndex / snap.stepCount
          : 0
        : status === 'ready'
          ? 0
          : Math.min(1, Math.max(0, (snap.currentMeasure - opts.fromMeasure) / (opts.toMeasure - opts.fromMeasure + 1)));

  const playLabel = running ? 'Pause' : status === 'paused' ? 'Resume' : status === 'finished' ? 'Play again' : opts.mode === 'listen' ? 'Listen' : 'Play';
  const announcement =
    status === 'count-in' ? 'Count-in' : status === 'playing' ? (opts.mode === 'listen' ? 'Playing' : 'Play now') : status === 'waiting' ? 'Your turn' : status === 'paused' ? 'Paused' : '';
  const feedback = snap.feedback;
  const tempoPct = speedPercent(arrangement, opts.tempoBpm);
  const customToolCount =
    (tempoPct !== 100 ? 1 : 0) +
    (opts.hands !== 'both' && handOptions(arrangement).length > 1 ? 1 : 0) +
    (opts.loopSection || (opts.mode === 'listen' && opts.loopListen) ? 1 : 0) +
    (!isWholePiece(arrangement, opts.fromMeasure, opts.toMeasure) ? 1 : 0);

  return (
    <div ref={workspaceRef} className={`workspace${immersive ? ' is-immersive' : ''}`}>
      <header className="ws-header">
        <Link to={backTo} className="btn btn-ghost btn-icon" aria-label={`Back to ${backLabel}`} title={`Back to ${backLabel}`}>
          <Icon name="chevronLeft" />
        </Link>
        <div className="ws-title">
          <h1 tabIndex={-1} data-page-title>
            {title}
          </h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        <div className="ws-quick-pills">
          <button
            type="button"
            className="ws-pill-btn"
            onClick={() => setToolsOpen((v) => !v)}
            title="Open practice tools to change mode, tempo, hands, or looping"
          >
            <span className="ws-pill-mode">{MODE_LABELS[opts.mode]}</span>
            <span className="ws-pill-sep" aria-hidden="true">·</span>
            <span className="ws-pill-tempo">{tempoPct}% ({opts.tempoBpm} BPM)</span>
          </button>
        </div>
        <div className="ws-header-actions">
          <InputIndicator />
          {midi.supported ? (
            <button
              type="button"
              className={`btn btn-sm ${midiStatus.state === 'ready' ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={midiStatus.state === 'ready'}
              disabled={midiStatus.state === 'requesting'}
              title={midiStatus.message}
              onClick={() => {
                setDismissedMidiErr(null);
                if (midiStatus.state === 'ready') midi.disconnect();
                else void midi.connect();
              }}
            >
              <Icon name="midi" size={16} />
              <span className="toolbar-label">{midiStatus.state === 'ready' ? 'MIDI on' : 'MIDI'}</span>
            </button>
          ) : null}
          {microphone.supported ? (
            <button
              type="button"
              className={`btn btn-sm ${micStatus.state === 'listening' ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={micStatus.state === 'listening'}
              disabled={micStatus.state === 'requesting'}
              title={micStatus.message}
              onClick={() => {
                setDismissedMicErr(null);
                if (micStatus.state === 'listening') microphone.disconnect();
                else void microphone.connect();
              }}
            >
              <Icon name={micStatus.state === 'listening' ? 'mic' : 'micOff'} size={16} />
              <span className="toolbar-label">{micStatus.state === 'listening' ? 'Mic on' : 'Mic'}</span>
            </button>
          ) : null}
          <button
            type="button"
            className={`btn btn-sm ${toolsOpen ? 'btn-primary' : ''}`}
            aria-expanded={toolsOpen}
            aria-controls="ws-tools-drawer"
            onClick={() => setToolsOpen((v) => !v)}
            title={toolsOpen ? 'Hide practice tools' : 'Show practice tools (mode, speed, hands, loop, metronome)'}
          >
            <Icon name="sliders" size={16} />
            <span className="toolbar-label">Tools{customToolCount > 0 ? ` (${customToolCount})` : ''}</span>
          </button>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            aria-pressed={immersive}
            aria-label={immersive ? 'Exit full-screen mode' : 'Enter full-screen mode'}
            title={immersive ? 'Exit full-screen mode' : 'Full-screen focus mode'}
            onClick={() => void toggleFullscreen()}
          >
            <Icon name={immersive ? 'compress' : 'expand'} />
          </button>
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

      {toolsOpen ? (
        <div id="ws-tools-drawer" className="ws-tools-drawer">
          <PracticeToolbar
            arrangement={arrangement}
            options={opts}
            modes={modes}
            lockedHands={lockedHands}
            scoreView={settings.scoreView}
            showVisualHints={settings.showVisualHints}
            onMode={changeMode}
            onChange={applyOptions}
            onScoreView={(scoreView) => store.updateSettings({ scoreView })}
            onToggleHints={() => store.updateSettings({ showVisualHints: !settings.showVisualHints })}
            onOpenRange={() => setDialog('range')}
            onOpenOptions={() => setDialog('options')}
          />
        </div>
      ) : null}

      <div className="ws-body">
        <div className="ws-score" ref={scrollRef}>
          {audioProblem ? (
            <Notice tone="error" onDismiss={() => setAudioProblem(null)}>
              <p>{audioProblem}</p>
            </Notice>
          ) : null}
          {(midiStatus.state === 'denied' || midiStatus.state === 'error') && dismissedMidiErr !== midiStatus.message ? (
            <Notice tone="warn" onDismiss={() => setDismissedMidiErr(midiStatus.message)}>
              <p>{midiStatus.message}</p>
            </Notice>
          ) : null}
          {(micStatus.state === 'denied' || micStatus.state === 'error') && dismissedMicErr !== micStatus.message ? (
            <Notice tone="warn" onDismiss={() => setDismissedMicErr(micStatus.message)}>
              <p>{micStatus.message}</p>
            </Notice>
          ) : null}
          {portraitTouch && !rotateTipHidden && status === 'ready' ? (
            <div className="ws-banner">
              <p>Tip: turn your device sideways for a wider keyboard and more of the music on screen. Everything works upright too.</p>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  rememberRotateTipDismissed();
                  setRotateTipHidden(true);
                }}
              >
                Got it
              </button>
            </div>
          ) : null}
          {intro && status === 'ready' ? <div className="ws-banner ws-intro">{intro}</div> : null}
          {showResume && resume && status === 'ready' ? (
            <div className="ws-banner">
              <p>
                Last time you stopped in {measureName(arrangement, resume.measure).toLowerCase()} ({MODE_TEXT[resume.mode]},{' '}
                {HAND_LABELS[resume.hands].toLowerCase()}).
              </p>
              <div className="btn-row">
                <button type="button" className="btn btn-primary btn-sm" onClick={continueFromResume}>
                  Continue from {measureName(arrangement, resume.measure).toLowerCase()}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setShowResume(false);
                    onDismissResume?.();
                  }}
                >
                  Start from the beginning
                </button>
              </div>
            </div>
          ) : null}
          {anchor !== null && (status === 'ready' || status === 'finished') ? (
            <div className="ws-banner" role="status">
              <p>
                Section starts at {measureName(arrangement, anchor).toLowerCase()}. Tap another measure to choose where it ends.
              </p>
              <div className="btn-row">
                <button type="button" className="btn btn-sm" onClick={() => setAnchor(null)}>
                  Done
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setAnchor(null);
                    setRange(0, lastMeasure);
                  }}
                >
                  Whole piece
                </button>
              </div>
            </div>
          ) : null}
          {outOfReach ? (
            <div className="ws-banner" role="status">
              <p>
                The next note is outside the computer-keyboard octave. Press <kbd className="kbd">Z</kbd> to move down or{' '}
                <kbd className="kbd">X</kbd> to move up.
              </p>
            </div>
          ) : null}
          {isScrollView ? (
            <ScrollingScoreView
              ref={scoreRef}
              arrangement={arrangement}
              scale={settings.notationScale}
              showFingering={settings.showFingering}
              showNoteNames={settings.showNoteNames && keyHints !== 'after-mistake'}
              activeHands={opts.hands}
              showVisualHints={settings.showVisualHints}
              smoothStep={opts.mode === 'wait'}
              playing={running}
              target={snap.targetEvents}
              upcoming={snap.upcomingEvents}
              demo={snap.demoEvents}
              hit={snap.hitEvents}
              missed={snap.missedEvents}
              wrongFlash={snap.wrongFlashEvents}
              range={scoreRange}
              currentMeasure={status === 'ready' || status === 'finished' ? null : snap.currentMeasure}
              onMeasureTap={onMeasureTap}
              reduceMotion={reduceMotion}
            />
          ) : (
            <ScoreView
              ref={scoreRef}
              arrangement={arrangement}
              scale={settings.notationScale}
              showFingering={settings.showFingering}
              showNoteNames={settings.showNoteNames && keyHints !== 'after-mistake'}
              activeHands={opts.hands}
              showVisualHints={settings.showVisualHints}
              target={snap.targetEvents}
              upcoming={snap.upcomingEvents}
              demo={snap.demoEvents}
              hit={snap.hitEvents}
              missed={snap.missedEvents}
              wrongFlash={snap.wrongFlashEvents}
              range={scoreRange}
              currentMeasure={status === 'ready' || status === 'finished' ? null : snap.currentMeasure}
              onMeasureTap={onMeasureTap}
              scrollRef={scrollRef}
              reduceMotion={reduceMotion}
            />
          )}
        </div>
        {snap.countIn ? (
          <div className="countin" aria-hidden="true">
            <span>{countInBarBeat(arrangement, session.cursorTick() ?? 0, snap.countIn.beat, snap.countIn.total)}</span>
          </div>
        ) : null}
        {status === 'finished' && snap.result ? (
          <ResultPanel
            result={snap.result}
            arrangement={arrangement}
            modes={modes}
            lockedHands={lockedHands}
            extra={resultExtra?.(snap.result)}
            actions={resultActions?.(snap.result)}
            onSuggestion={onSuggestion}
            onClose={closeResult}
          />
        ) : null}
      </div>

      <div className="ws-transport">
        <button ref={playRef} type="button" className="btn btn-primary btn-play" onClick={() => void togglePlay()}>
          <Icon name={running ? 'pause' : 'play'} />
          {playLabel}
        </button>
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Restart from the beginning of the selection"
          title="Restart"
          disabled={status === 'ready'}
          onClick={() => void startRun()}
        >
          <Icon name="restart" />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Stop and show the result"
          title="Stop"
          disabled={status === 'ready' || status === 'finished'}
          onClick={() => session.stop()}
        >
          <Icon name="stop" />
        </button>
        <div className="ws-status">
          <div className="ws-status-line">
            <strong>{statusLine(snap, arrangement, hintsHidden)}</strong>
          </div>
          <div className={`ws-feedback ${feedback ? TONE_CLASS[feedback.tone] : ''}`} aria-live={opts.mode === 'wait' ? 'polite' : 'off'}>
            {feedback ? `${feedback.text}${feedback.seq % 2 ? '\u200b' : ''}` : null}
          </div>
          <ProgressBar value={progress} label="Progress through the selected music" />
        </div>
        {opts.mode === 'wait' ? (
          <div className="ws-live">
            <span className="ok">✓ {snap.live.correct} correct</span>
            <span className="bad">✗ {snap.live.wrong} wrong</span>
            {snap.overallAccuracy !== null ? <span>{Math.round(snap.overallAccuracy * 100)}% acc</span> : null}
            {snap.streak > 0 ? (
              <span className="streak" title={`Longest streak: ${snap.bestStreak}`}>
                <Icon name="flame" size={14} /> {snap.streak}
              </span>
            ) : null}
            <span>{Math.round(snap.completionPct)}%</span>
          </div>
        ) : opts.mode !== 'listen' ? (
          <div className="ws-live">
            <span className="ok">✓ {snap.live.hits} hit</span>
            <span className="bad">{snap.live.missed} missed</span>
            {snap.live.extras > 0 ? <span className="bad">{snap.live.extras} extra</span> : null}
            {snap.timingAccuracy !== null ? <span>Timing {Math.round(snap.timingAccuracy * 100)}%</span> : null}
            {snap.streak > 0 ? (
              <span className="streak" title={`Longest streak: ${snap.bestStreak}`}>
                <Icon name="flame" size={14} /> {snap.streak}
              </span>
            ) : null}
            <span>{Math.round(snap.completionPct)}%</span>
            {opts.mode === 'section' && snap.passScores.length > 0 ? (
              <span>Reps: {snap.passScores.map((p) => (p === null ? '–' : p)).join(' → ')}</span>
            ) : null}
          </div>
        ) : null}
        <div className="visually-hidden" aria-live="polite">
          {announcement}
        </div>
      </div>

      <div className="ws-keyboard">
        <KeyboardPanel
          range={keyboardRange}
          targets={hintsHidden ? undefined : targetKeys}
          upcoming={hintsHidden ? undefined : upcomingKeys}
          demo={demoKeys}
          feedback={snap.keyFeedback}
          labels={settings.keyLabels}
          label="Piano keyboard"
        />
      </div>

      <RangeDialog
        open={dialog === 'range'}
        arrangement={arrangement}
        from={opts.fromMeasure}
        to={opts.toMeasure}
        onChange={(from, to) => {
          setAnchor(null);
          setRange(from, to);
        }}
        onClose={() => setDialog(null)}
      />
      <OptionsDialog open={dialog === 'options'} onClose={() => setDialog(null)} arrangement={arrangement} options={opts} onChange={applyOptions} />
    </div>
  );
}

const MODE_TEXT: Record<PracticeMode, string> = {
  listen: 'listening',
  wait: 'Wait for me',
  rhythm: 'rhythm practice',
  section: 'section practice',
};
