/**
 * App shell: navigation, routing, app-wide input and audio wiring, and the
 * notices that concern the whole app (stored data, sound, offline updates).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { audio } from './audio/engine';
import { Icon, type IconName } from './components/Icon';
import { Notice } from './components/ui';
import { keyboardPiano, microphone, midi } from './input/devices';
import { inputRouter } from './input/inputRouter';
import { useSystemReducedMotion } from './lib/motion';
import { dailyGoalStatus } from './lib/gamification';
import { applyUpdate, dismissOfflineReady, dismissUpdate, usePwaStatus } from './lib/pwa';
import { navigate, useRoute, type Route } from './lib/router';
import { useResolvedTheme } from './lib/theme';
import { Link } from './components/Link';
import { CreditsPage } from './pages/CreditsPage';
import { FreePlayPage } from './pages/FreePlayPage';
import { HomePage } from './pages/HomePage';
import { LearnPage } from './pages/LearnPage';
import { LessonExercisePage } from './pages/LessonExercisePage';
import { LessonPage } from './pages/LessonPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PracticeHubPage } from './pages/PracticeHubPage';
import { PracticePage } from './pages/PracticePage';
import { ProgressPage } from './pages/ProgressPage';
import { SettingsPage } from './pages/SettingsPage';
import { SongDetailPage } from './pages/SongDetailPage';
import { SongsPage } from './pages/SongsPage';
import { WelcomePage } from './pages/WelcomePage';
import { store, useAppState, useStoreMeta } from './state/store';

type NavId = 'learn' | 'songs' | 'practice' | 'profile';

const NAV: { id: NavId; to: string; label: string; icon: IconName }[] = [
  { id: 'learn', to: '/', label: 'Learn', icon: 'learn' },
  { id: 'songs', to: '/songs', label: 'Songs', icon: 'songs' },
  { id: 'practice', to: '/practice', label: 'Practice', icon: 'piano' },
  { id: 'profile', to: '/progress', label: 'Profile', icon: 'user' },
];

interface Screen {
  /** Highlighted navigation item. */
  nav: NavId | null;
  /** Focus mode hides the navigation (practice workspace, lesson exercises, onboarding). */
  focus: boolean;
  element: ReactNode;
}

function screenFor(route: Route): Screen {
  const [section, id, sub] = route.segments;
  const screen = (nav: NavId | null, element: ReactNode, focus = false): Screen => ({ nav, element, focus });
  const notFound = screen(null, <NotFoundPage />);
  switch (section) {
    case undefined:
      return screen('learn', <HomePage />);
    case 'welcome':
      return id ? notFound : screen(null, <WelcomePage />, true);
    case 'learn':
      if (!id) return screen('learn', <LearnPage />);
      if (sub === 'exercise' && route.segments.length === 3) return screen('learn', <LessonExercisePage lessonId={id} />, true);
      return sub ? notFound : screen('learn', <LessonPage lessonId={id} />);
    case 'songs':
      if (!id) return screen('songs', <SongsPage />);
      return sub ? notFound : screen('songs', <SongDetailPage songId={id} />);
    case 'practice':
      if (!id) return screen('practice', <PracticeHubPage />);
      return !sub ? screen('practice', <PracticePage arrangementId={id} query={route.query} />, true) : notFound;
    case 'free-play':
      return id ? notFound : screen('practice', <FreePlayPage />);
    case 'profile':
    case 'progress':
      return id ? notFound : screen('profile', <ProgressPage />);
    case 'settings':
      return id ? notFound : screen('profile', <SettingsPage />);
    case 'credits':
      return id ? notFound : screen('profile', <CreditsPage />);
    default:
      return notFound;
  }
}

const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;

export function App() {
  const route = useRoute();
  const { settings, onboarding, progress } = useAppState();
  const meta = useStoreMeta();
  const pwa = usePwaStatus();
  const systemReducedMotion = useSystemReducedMotion();
  const resolvedTheme = useResolvedTheme(settings.theme);
  const dailyGoal = dailyGoalStatus(progress, settings);
  const goalDoneMin = Math.floor(dailyGoal.todayMs / 60_000);
  const mainRef = useRef<HTMLElement>(null);
  const lastPath = useRef(route.path);
  const [soundInterrupted, setSoundInterrupted] = useState(false);
  const [hiddenSaveError, setHiddenSaveError] = useState<string | null>(null);

  // First visit: the start page leads into onboarding (deep links open directly).
  const firstRun = onboarding === null && route.segments.length === 0;
  const screen = firstRun ? screenFor({ ...route, segments: ['welcome'], path: '/welcome' }) : screenFor(route);

  useEffect(() => {
    if (firstRun) navigate('/welcome', { replace: true });
  }, [firstRun]);

  // ----- input and sound -------------------------------------------------
  useEffect(() => inputRouter.start(), []);

  useEffect(() => {
    if (!settings.computerKeyboard) return;
    return keyboardPiano.attach();
  }, [settings.computerKeyboard]);

  useEffect(() => {
    inputRouter.midiSound = settings.midiSound;
  }, [settings.midiSound]);

  useEffect(() => {
    microphone.setSensitivity(settings.micSensitivity);
  }, [settings.micSensitivity]);

  useEffect(() => {
    audio.setInstrumentVolume(settings.instrumentVolume);
    audio.setMetronomeVolume(settings.metronomeVolume);
    audio.setMuted(settings.muted);
  }, [settings.instrumentVolume, settings.metronomeVolume, settings.muted]);

  useEffect(() => {
    // Browsers only start sound after a real user action; unlock on the first one.
    const unlock = () => {
      if (!audio.ready) audio.unlockFromGesture();
    };
    for (const type of UNLOCK_EVENTS) window.addEventListener(type, unlock, { capture: true, passive: true });
    const off = audio.on((event) => setSoundInterrupted(event === 'interrupted'));
    return () => {
      for (const type of UNLOCK_EVENTS) window.removeEventListener(type, unlock, { capture: true });
      off();
    };
  }, []);

  useEffect(() => {
    // Never leave a note sounding when the app loses focus or goes to the background.
    const onBlur = () => inputRouter.panic();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') inputRouter.panic();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    // Reconnect a MIDI keyboard for returning MIDI users – only when permission
    // was already granted, so no prompt ever appears without a user action.
    if (!midi.supported || store.getState().onboarding?.inputPreference !== 'midi') return;
    const permissions = navigator.permissions as Permissions | undefined;
    if (!permissions?.query) return;
    permissions
      .query({ name: 'midi' as PermissionName })
      .then((status) => {
        if (status.state === 'granted' && midi.getStatus().state === 'idle') void midi.connect();
      })
      .catch(() => undefined);
  }, []);

  // ----- display preferences ---------------------------------------------
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.classList.toggle('high-contrast', settings.highContrast);
    root.classList.toggle('reduce-motion', settings.motion === 'reduce' || systemReducedMotion);
  }, [resolvedTheme, settings.highContrast, settings.motion, systemReducedMotion]);

  const toggleTheme = () => {
    store.updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' });
  };

  // ----- focus management on navigation ------------------------------------
  const path = firstRun ? '/welcome' : route.path;
  useEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    window.scrollTo(0, 0);
    // Move focus to the new page's heading so screen readers announce it.
    let tries = 0;
    let frame = requestAnimationFrame(function focusTitle() {
      const title = mainRef.current?.querySelector<HTMLElement>('[data-page-title]');
      if (title) title.focus({ preventScroll: true });
      else if (++tries < 20) frame = requestAnimationFrame(focusTitle);
      else mainRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [path]);

  const notices: ReactNode[] = [];
  if (meta.notice) {
    notices.push(
      <Notice key="stored" tone="warn" onDismiss={() => store.dismissNotice()}>
        <p>{meta.notice}</p>
      </Notice>,
    );
  }
  if (meta.saveError && meta.saveError !== hiddenSaveError) {
    notices.push(
      <Notice key="save" tone="error" onDismiss={() => setHiddenSaveError(meta.saveError)}>
        <p>{meta.saveError}</p>
      </Notice>,
    );
  }
  if (soundInterrupted) {
    notices.push(
      <Notice
        key="sound"
        tone="warn"
        actions={
          <button type="button" className="btn btn-sm" onClick={() => audio.unlockFromGesture()}>
            Resume sound
          </button>
        }
      >
        <p>Sound was interrupted – another app, a call or the device may have paused it.</p>
      </Notice>,
    );
  }
  // On full-screen practice and onboarding views notices float over the controls, so news
  // that can wait (offline ready, a new version) appears once the learner leaves that view.
  if (pwa.updateReady && !screen.focus) {
    notices.push(
      <Notice
        key="update"
        tone="info"
        onDismiss={dismissUpdate}
        actions={
          <button type="button" className="btn btn-sm btn-primary" onClick={applyUpdate}>
            Reload now
          </button>
        }
      >
        <p>A new version of MelodyPath is ready. Reload when it suits you – your progress is kept.</p>
      </Notice>,
    );
  }
  if (pwa.offlineReady && !screen.focus) {
    notices.push(
      <Notice key="offline" tone="success" onDismiss={dismissOfflineReady}>
        <p>MelodyPath is now saved on this device and works without an internet connection.</p>
      </Notice>,
    );
  }

  return (
    <div className={`app${screen.focus ? ' is-focus' : ''}`}>
      <button type="button" className="skip-link" onClick={() => mainRef.current?.focus()}>
        Skip to content
      </button>
      <nav className="app-nav" aria-label="Main">
        <Link to="/" className="brand" aria-label="MelodyPath – home">
          <Icon name="logo" />
          <span>MelodyPath</span>
        </Link>
        <ul>
          {NAV.map((item) => (
            <li key={item.id}>
              <Link to={item.to} className="nav-link" aria-current={screen.nav === item.id ? 'page' : undefined}>
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="nav-footer">
          <Link to="/progress" className="nav-goal-mini" aria-label="Daily practice goal progress">
            <div className="nav-goal-mini-head">
              <span>Daily goal</span>
              <span>
                {goalDoneMin}/{settings.dailyGoalMinutes}m
              </span>
            </div>
            <div className={`progress progress-sm${dailyGoal.met ? ' progress-green' : ''}`}>
              <span style={{ width: `${dailyGoal.percent}%` }} />
            </div>
          </Link>
          <div className="nav-theme-row">
            <span>{resolvedTheme === 'dark' ? 'Dark theme' : 'Light theme'}</span>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} />
            </button>
          </div>
          <p style={{ margin: 0 }}>Stored locally on this device.</p>
        </div>
      </nav>
      <main id="main" ref={mainRef} tabIndex={-1} className="app-main">
        {!screen.focus ? (
          <div className="mobile-topbar">
            <Link to="/" className="brand" aria-label="MelodyPath – home">
              <Icon name="logo" />
              <span>MelodyPath</span>
            </Link>
            <div className="mobile-topbar-actions">
              <Link to="/progress" className="badge badge-amber" aria-label="Daily goal progress">
                {goalDoneMin}/{settings.dailyGoalMinutes}m
              </Link>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                onClick={toggleTheme}
                aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              >
                <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} />
              </button>
            </div>
          </div>
        ) : null}
        {notices.length > 0 ? <div className="notices">{notices}</div> : null}
        <PageFrame key={path}>{screen.element}</PageFrame>
      </main>
    </div>
  );
}

/** Remounts the page on navigation so every page starts fresh. */
function PageFrame({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
