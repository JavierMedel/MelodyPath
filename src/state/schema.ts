/**
 * Versioned, defensively parsed persisted state.
 *
 * Everything MelodyPath remembers lives in one localStorage entry
 * (`pianosteps.state`). Loading never trusts the stored shape: invalid fields
 * fall back to defaults and invalid records are dropped. Imports are validated
 * strictly and rejected as a whole when they are malformed.
 */
import type { PracticeMode } from '../engine/session';
import type { ToleranceLevel } from '../engine/rhythm';
import type { HandsOption } from '../music/timeline';

// Keep the original key so the rename preserves saved progress and settings.
export const STORAGE_KEY = 'pianosteps.state';
export const STATE_VERSION = 1;
export const MAX_SESSIONS = 300;
export const EXPORT_APP_ID = 'MelodyPath';

export type ExperienceLevel = 'new' | 'some' | 'returning';
export type InputPreference = 'touch' | 'keyboard' | 'midi';

export interface OnboardingState {
  completedAt: string;
  experience: ExperienceLevel;
  inputPreference: InputPreference;
}

export interface Settings {
  instrumentVolume: number;
  metronomeVolume: number;
  muted: boolean;
  showNoteNames: boolean;
  showFingering: boolean;
  keyLabels: 'none' | 'notes' | 'computer';
  notationScale: 'small' | 'medium' | 'large';
  motion: 'system' | 'reduce';
  highContrast: boolean;
  tolerance: ToleranceLevel;
  countInBars: 0 | 1 | 2;
  playOtherHand: boolean;
  midiSound: boolean;
  dailyGoalMinutes: number;
  defaultMode: 'listen' | 'wait' | 'rhythm';
  /** Map the computer keyboard (A S D F …) to piano keys. */
  computerKeyboard: boolean;
  /** Sheet music presentation: smooth horizontal scroll or traditional pages. */
  scoreView: 'scroll' | 'page';
  /** Show optional visual playing hints (key targets, upcoming cues) in Practice mode. */
  showVisualHints: boolean;
  /** Acoustic microphone pitch detection sensitivity (0.1–1). */
  micSensitivity: number;
  /** Visual colour theme preference. */
  theme: 'system' | 'light' | 'dark';
}

export interface LessonRecord {
  completedAt: string | null;
  attempts: number;
  bestAccuracy: number | null;
  bestScore: number | null;
  /** Completed on the learner's own report for skills the app cannot measure. */
  selfReported: boolean;
}

export interface ModeRecord {
  attempts: number;
  completions: number;
  bestScore: number | null;
  bestAccuracy: number | null;
  lastAt: string;
}

export interface LastPosition {
  measure: number;
  mode: PracticeMode;
  hands: HandsOption;
  at: string;
}

export interface SongRecord {
  modes: Partial<Record<PracticeMode, ModeRecord>>;
  activeMs: number;
  lastPosition: LastPosition | null;
}

export type SessionKind = 'song' | 'lesson' | 'free-play';

export interface SessionRecord {
  id: string;
  endedAt: string;
  kind: SessionKind;
  refId: string;
  title: string;
  mode: PracticeMode | 'free-play' | 'exercise';
  hands: HandsOption | null;
  activeMs: number;
  /** 'passed' / 'not-passed' are lesson exercise attempts judged against the lesson's criteria. */
  outcome: 'listening' | 'completed' | 'stopped' | 'free-play' | 'passed' | 'not-passed';
  score: number | null;
  accuracy: number | null;
  bestStreak?: number;
  completionPct?: number;
  timingAccuracy?: number | null;
}

export interface ProgressState {
  lessons: Record<string, LessonRecord>;
  songs: Record<string, SongRecord>;
  favourites: string[];
  sessions: SessionRecord[];
  /** Active practice milliseconds per local date (YYYY-MM-DD). */
  daily: Record<string, number>;
}

export interface AppState {
  version: typeof STATE_VERSION;
  onboarding: OnboardingState | null;
  settings: Settings;
  progress: ProgressState;
}

export const DEFAULT_SETTINGS: Settings = {
  instrumentVolume: 0.8,
  metronomeVolume: 0.6,
  muted: false,
  showNoteNames: false,
  showFingering: true,
  keyLabels: 'notes',
  notationScale: 'medium',
  motion: 'system',
  highContrast: false,
  tolerance: 'relaxed',
  countInBars: 1,
  playOtherHand: true,
  midiSound: true,
  dailyGoalMinutes: 10,
  defaultMode: 'wait',
  computerKeyboard: true,
  scoreView: 'scroll',
  showVisualHints: true,
  micSensitivity: 0.5,
  theme: 'system',
};

export function emptyProgress(): ProgressState {
  return { lessons: {}, songs: {}, favourites: [], sessions: [], daily: {} };
}

export function defaultState(): AppState {
  return { version: STATE_VERSION, onboarding: null, settings: { ...DEFAULT_SETTINGS }, progress: emptyProgress() };
}

// ------------------------------------------------------------------ helpers

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isIsoDate = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const isDateKey = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const MODES: PracticeMode[] = ['listen', 'wait', 'rhythm', 'section'];
const HANDS: HandsOption[] = ['both', 'right', 'left'];

function num(v: unknown, min: number, max: number, fallback: number): number {
  return finite(v) && v >= min && v <= max ? v : fallback;
}
function oneOf<T extends string | number>(v: unknown, options: readonly T[], fallback: T): T {
  return options.includes(v as T) ? (v as T) : fallback;
}
function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}
function nullableScore(v: unknown, max: number): number | null {
  return finite(v) && v >= 0 && v <= max ? v : null;
}
function safeId(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= 120 && /^[\w.:-]+$/.test(v);
}

// --------------------------------------------------------------- sanitizers

export function sanitizeSettings(v: unknown): Settings {
  const s = isObj(v) ? v : {};
  const d = DEFAULT_SETTINGS;
  return {
    instrumentVolume: num(s.instrumentVolume, 0, 1, d.instrumentVolume),
    metronomeVolume: num(s.metronomeVolume, 0, 1, d.metronomeVolume),
    muted: bool(s.muted, d.muted),
    showNoteNames: bool(s.showNoteNames, d.showNoteNames),
    showFingering: bool(s.showFingering, d.showFingering),
    keyLabels: oneOf(s.keyLabels, ['none', 'notes', 'computer'] as const, d.keyLabels),
    notationScale: oneOf(s.notationScale, ['small', 'medium', 'large'] as const, d.notationScale),
    motion: oneOf(s.motion, ['system', 'reduce'] as const, d.motion),
    highContrast: bool(s.highContrast, d.highContrast),
    tolerance: oneOf(s.tolerance, ['relaxed', 'standard', 'strict'] as const, d.tolerance),
    countInBars: oneOf(s.countInBars, [0, 1, 2] as const, d.countInBars),
    playOtherHand: bool(s.playOtherHand, d.playOtherHand),
    midiSound: bool(s.midiSound, d.midiSound),
    dailyGoalMinutes: Math.round(num(s.dailyGoalMinutes, 1, 120, d.dailyGoalMinutes)),
    defaultMode: oneOf(s.defaultMode, ['listen', 'wait', 'rhythm'] as const, d.defaultMode),
    computerKeyboard: bool(s.computerKeyboard, d.computerKeyboard),
    scoreView: oneOf(s.scoreView, ['scroll', 'page'] as const, d.scoreView),
    showVisualHints: bool(s.showVisualHints, d.showVisualHints),
    micSensitivity: num(s.micSensitivity, 0.1, 1, d.micSensitivity),
    theme: oneOf(s.theme, ['system', 'light', 'dark'] as const, d.theme),
  };
}

function sanitizeOnboarding(v: unknown): OnboardingState | null {
  if (!isObj(v) || !isIsoDate(v.completedAt)) return null;
  return {
    completedAt: v.completedAt,
    experience: oneOf(v.experience, ['new', 'some', 'returning'] as const, 'new'),
    inputPreference: oneOf(v.inputPreference, ['touch', 'keyboard', 'midi'] as const, 'touch'),
  };
}

function sanitizeLesson(v: unknown): LessonRecord | null {
  if (!isObj(v)) return null;
  const completedAt = isIsoDate(v.completedAt) ? v.completedAt : null;
  const attempts = Math.round(num(v.attempts, 0, 1e6, 0));
  if (!completedAt && attempts === 0) return null;
  return {
    completedAt,
    attempts,
    bestAccuracy: nullableScore(v.bestAccuracy, 1),
    bestScore: nullableScore(v.bestScore, 100),
    selfReported: bool(v.selfReported, false),
  };
}

function sanitizeMode(v: unknown): ModeRecord | null {
  if (!isObj(v) || !isIsoDate(v.lastAt)) return null;
  return {
    attempts: Math.round(num(v.attempts, 0, 1e6, 0)),
    completions: Math.round(num(v.completions, 0, 1e6, 0)),
    bestScore: nullableScore(v.bestScore, 100),
    bestAccuracy: nullableScore(v.bestAccuracy, 1),
    lastAt: v.lastAt,
  };
}

function sanitizeSong(v: unknown): SongRecord | null {
  if (!isObj(v)) return null;
  const modes: SongRecord['modes'] = {};
  if (isObj(v.modes)) {
    for (const m of MODES) {
      const rec = sanitizeMode(v.modes[m]);
      if (rec) modes[m] = rec;
    }
  }
  let lastPosition: LastPosition | null = null;
  const lp = v.lastPosition;
  if (isObj(lp) && finite(lp.measure) && lp.measure >= 0 && isIsoDate(lp.at)) {
    lastPosition = {
      measure: Math.round(lp.measure),
      mode: oneOf(lp.mode, MODES, 'wait'),
      hands: oneOf(lp.hands, HANDS, 'both'),
      at: lp.at,
    };
  }
  return { modes, activeMs: num(v.activeMs, 0, 1e12, 0), lastPosition };
}

function sanitizeSession(v: unknown): SessionRecord | null {
  if (!isObj(v) || !safeId(v.id) || !isIsoDate(v.endedAt) || !safeId(v.refId)) return null;
  const rec: SessionRecord = {
    id: v.id,
    endedAt: v.endedAt,
    kind: oneOf(v.kind, ['song', 'lesson', 'free-play'] as const, 'song'),
    refId: v.refId,
    title: typeof v.title === 'string' ? v.title.slice(0, 200) : '',
    mode: oneOf(v.mode, [...MODES, 'free-play', 'exercise'] as const, 'wait'),
    hands: v.hands === null ? null : oneOf(v.hands, HANDS, 'both'),
    activeMs: num(v.activeMs, 0, 1e9, 0),
    outcome: oneOf(v.outcome, ['listening', 'completed', 'stopped', 'free-play', 'passed', 'not-passed'] as const, 'stopped'),
    score: nullableScore(v.score, 100),
    accuracy: nullableScore(v.accuracy, 1),
  };
  if (finite(v.bestStreak) && v.bestStreak >= 0 && v.bestStreak <= 1e6) rec.bestStreak = Math.round(v.bestStreak);
  if (finite(v.completionPct) && v.completionPct >= 0 && v.completionPct <= 100) rec.completionPct = Math.round(v.completionPct);
  if (v.timingAccuracy === null) rec.timingAccuracy = null;
  else if (finite(v.timingAccuracy) && v.timingAccuracy >= 0 && v.timingAccuracy <= 1) rec.timingAccuracy = v.timingAccuracy;
  return rec;
}

export function sanitizeProgress(v: unknown): ProgressState {
  const p = isObj(v) ? v : {};
  const lessons: ProgressState['lessons'] = {};
  if (isObj(p.lessons)) {
    for (const [id, rec] of Object.entries(p.lessons)) {
      const clean = safeId(id) ? sanitizeLesson(rec) : null;
      if (clean) lessons[id] = clean;
    }
  }
  const songs: ProgressState['songs'] = {};
  if (isObj(p.songs)) {
    for (const [id, rec] of Object.entries(p.songs)) {
      const clean = safeId(id) ? sanitizeSong(rec) : null;
      if (clean) songs[id] = clean;
    }
  }
  const favourites = Array.isArray(p.favourites) ? [...new Set(p.favourites.filter(safeId))] : [];
  const sessions = Array.isArray(p.sessions)
    ? p.sessions
        .map(sanitizeSession)
        .filter((s): s is SessionRecord => s !== null)
        .slice(-MAX_SESSIONS)
    : [];
  const daily: Record<string, number> = {};
  if (isObj(p.daily)) {
    for (const [key, ms] of Object.entries(p.daily)) if (isDateKey(key) && finite(ms) && ms >= 0 && ms < 864e5) daily[key] = ms;
  }
  return { lessons, songs, favourites, sessions, daily };
}

export function sanitizeState(v: unknown): AppState {
  const s = isObj(v) ? v : {};
  return {
    version: STATE_VERSION,
    onboarding: sanitizeOnboarding(s.onboarding),
    settings: sanitizeSettings(s.settings),
    progress: sanitizeProgress(s.progress),
  };
}

// ------------------------------------------------------- load with recovery

export interface LoadResult {
  state: AppState;
  /** Set when stored data could not be read and was backed up. */
  notice: string | null;
  backupKey: string | null;
}

export function loadState(storage: Pick<Storage, 'getItem' | 'setItem'> | null, now = Date.now()): LoadResult {
  if (!storage) return { state: defaultState(), notice: null, backupKey: null };
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { state: defaultState(), notice: 'This browser is blocking storage, so progress will not be saved.', backupKey: null };
  }
  if (raw === null) return { state: defaultState(), notice: null, backupKey: null };
  let parsed: unknown;
  let problem: string | null = null;
  try {
    parsed = JSON.parse(raw);
    if (!isObj(parsed)) problem = 'unreadable';
    else if (parsed.version !== STATE_VERSION) problem = finite(parsed.version) && parsed.version > STATE_VERSION ? 'newer' : 'unreadable';
  } catch {
    problem = 'unreadable';
  }
  if (problem) {
    const backupKey = `${STORAGE_KEY}.corrupt-${now}`;
    try {
      storage.setItem(backupKey, raw);
    } catch {
      /* best effort */
    }
    return {
      state: defaultState(),
      notice:
        problem === 'newer'
          ? 'Your saved progress was created by a newer version of MelodyPath, so this version started fresh. A copy of the saved data was kept on this device.'
          : 'Saved progress on this device could not be read, so MelodyPath started fresh. A copy of the damaged data was kept on this device.',
      backupKey,
    };
  }
  return { state: sanitizeState(parsed), notice: null, backupKey: null };
}

// ------------------------------------------------------------ export/import

export interface BackupFile {
  app: typeof EXPORT_APP_ID;
  version: typeof STATE_VERSION;
  exportedAt: string;
  data: AppState;
}

export function createBackup(state: AppState, now = new Date()): BackupFile {
  return { app: EXPORT_APP_ID, version: STATE_VERSION, exportedAt: now.toISOString(), data: state };
}

export type ImportResult = { ok: true; state: AppState; exportedAt: string } | { ok: false; error: string };

/** Structural check used for imports: lists problems instead of silently repairing them. */
export function validateStateShape(v: unknown): string[] {
  const errors: string[] = [];
  if (!isObj(v)) return ['the data section is missing'];
  if (v.version !== STATE_VERSION) errors.push('unsupported data version');
  if (v.onboarding !== null && v.onboarding !== undefined && !isObj(v.onboarding)) errors.push('onboarding is not valid');
  if (v.settings !== undefined && !isObj(v.settings)) errors.push('settings are not valid');
  const p = v.progress;
  if (!isObj(p)) {
    errors.push('progress is missing');
    return errors;
  }
  if (!isObj(p.lessons)) errors.push('lesson progress is not valid');
  else
    for (const [id, rec] of Object.entries(p.lessons)) {
      if (!safeId(id) || !isObj(rec) || (rec.completedAt !== null && !isIsoDate(rec.completedAt)) || !finite(rec.attempts))
        errors.push(`lesson record "${String(id).slice(0, 40)}" is not valid`);
    }
  if (!isObj(p.songs)) errors.push('song progress is not valid');
  else
    for (const [id, rec] of Object.entries(p.songs)) {
      if (!safeId(id) || !isObj(rec) || !isObj(rec.modes)) errors.push(`song record "${String(id).slice(0, 40)}" is not valid`);
    }
  if (!Array.isArray(p.favourites) || !p.favourites.every(safeId)) errors.push('favourites are not valid');
  if (!Array.isArray(p.sessions)) errors.push('session history is not valid');
  else if (p.sessions.some((s) => sanitizeSession(s) === null)) errors.push('session history contains invalid entries');
  if (!isObj(p.daily)) errors.push('daily activity is not valid');
  else if (Object.entries(p.daily).some(([k, ms]) => !isDateKey(k) || !finite(ms) || ms < 0)) errors.push('daily activity contains invalid entries');
  return errors;
}

export function parseBackup(text: string): ImportResult {
  if (text.length > 5_000_000) return { ok: false, error: 'This file is too large to be a MelodyPath export.' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON, so nothing was imported.' };
  }
  if (!isObj(parsed) || (parsed.app !== EXPORT_APP_ID && parsed.app !== 'PianoSteps'))
    return { ok: false, error: 'This is not a MelodyPath progress file, so nothing was imported.' };
  if (parsed.version !== STATE_VERSION)
    return { ok: false, error: `This file uses format version ${String(parsed.version)}, which this version of MelodyPath cannot read.` };
  if (!isIsoDate(parsed.exportedAt)) return { ok: false, error: 'The export date in this file is missing or invalid, so nothing was imported.' };
  const errors = validateStateShape(parsed.data);
  if (errors.length > 0) return { ok: false, error: `The file could not be imported: ${errors.slice(0, 3).join('; ')}.` };
  return { ok: true, state: sanitizeState(parsed.data), exportedAt: parsed.exportedAt };
}
