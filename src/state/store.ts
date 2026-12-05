/**
 * Application store: the single in-memory copy of persisted state, with
 * debounced saving to localStorage and a few domain actions. React components
 * read it through `useAppState` (useSyncExternalStore).
 */
import { useSyncExternalStore } from 'react';
import type { SessionResult } from '../engine/session';
import { localDateKey } from '../lib/format';
import {
  MAX_SESSIONS,
  STORAGE_KEY,
  createBackup,
  emptyProgress,
  loadState,
  type AppState,
  type LessonRecord,
  type ModeRecord,
  type OnboardingState,
  type SessionKind,
  type SessionRecord,
  type Settings,
} from './schema';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

let idCounter = 0;
function newId(): string {
  idCounter += 1;
  return `s${Date.now().toString(36)}${idCounter.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export interface PracticeRecordInput {
  kind: SessionKind;
  refId: string;
  title: string;
  /** Song arrangement id to update song progress (song sessions only). */
  arrangementId?: string;
  result: SessionResult;
}

export interface StoreMeta {
  /** One-off message about the stored data, e.g. that it could not be read. */
  notice: string | null;
  /** Set while saving to localStorage fails. */
  saveError: string | null;
}

export class AppStore {
  private state: AppState;
  private meta: StoreMeta;
  private listeners = new Set<() => void>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly storage: StorageLike | null;

  constructor(storage: StorageLike | null = browserStorage()) {
    this.storage = storage;
    const loaded = loadState(storage);
    this.state = loaded.state;
    this.meta = { notice: loaded.notice, saveError: null };
    if (loaded.notice) this.persistNow();
  }

  getState = (): AppState => this.state;

  getMeta = (): StoreMeta => this.meta;

  get notice(): string | null {
    return this.meta.notice;
  }

  get saveError(): string | null {
    return this.meta.saveError;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const l of [...this.listeners]) l();
  }

  private setMeta(patch: Partial<StoreMeta>): void {
    const next = { ...this.meta, ...patch };
    if (next.notice === this.meta.notice && next.saveError === this.meta.saveError) return;
    this.meta = next;
    this.emit();
  }

  private set(next: AppState): void {
    this.state = next;
    this.emit();
    this.scheduleSave();
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persistNow(), 400);
  }

  /** Write immediately (also used on pagehide). */
  persistNow = (): void => {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.setMeta({ saveError: null });
    } catch {
      this.setMeta({ saveError: 'Progress could not be saved – storage may be full or blocked by the browser.' });
    }
  };

  dismissNotice(): void {
    this.setMeta({ notice: null });
  }

  // ----------------------------------------------------------------- actions

  completeOnboarding(onboarding: Omit<OnboardingState, 'completedAt'>, dailyGoalMinutes: number): void {
    this.set({
      ...this.state,
      onboarding: { ...onboarding, completedAt: new Date().toISOString() },
      settings: { ...this.state.settings, dailyGoalMinutes },
    });
  }

  updateSettings(patch: Partial<Settings>): void {
    this.set({ ...this.state, settings: { ...this.state.settings, ...patch } });
  }

  toggleFavourite(songId: string): void {
    const favs = this.state.progress.favourites;
    const favourites = favs.includes(songId) ? favs.filter((f) => f !== songId) : [...favs, songId];
    this.set({ ...this.state, progress: { ...this.state.progress, favourites } });
  }

  private withSession(record: SessionRecord, activeMs: number): AppState['progress'] {
    const p = this.state.progress;
    const day = localDateKey(new Date(record.endedAt));
    const daily = activeMs > 0 ? { ...p.daily, [day]: (p.daily[day] ?? 0) + activeMs } : p.daily;
    const sessions = [...p.sessions, record].slice(-MAX_SESSIONS);
    return { ...p, daily, sessions };
  }

  /** Record a finished (or stopped) practice run. Returns the stored session record. */
  recordPractice(input: PracticeRecordInput): SessionRecord {
    const r = input.result;
    const now = new Date().toISOString();
    const score = r.kind === 'rhythm' ? r.stats.score : null;
    const accuracy = r.kind === 'wait' ? r.stats.accuracy : (r.overallAccuracy ?? null);
    const record: SessionRecord = {
      id: newId(),
      endedAt: now,
      kind: input.kind,
      refId: input.refId,
      title: input.title,
      mode: input.kind === 'lesson' ? 'exercise' : r.mode,
      hands: r.hands,
      activeMs: r.activeMs,
      outcome: r.kind === 'listening' ? 'listening' : r.completed ? 'completed' : 'stopped',
      score,
      accuracy,
    };
    if (r.bestStreak !== undefined) record.bestStreak = r.bestStreak;
    if (r.completionPct !== undefined) record.completionPct = r.completionPct;
    if (r.timingAccuracy !== undefined) record.timingAccuracy = r.timingAccuracy;
    let progress = this.withSession(record, r.activeMs);
    if (input.arrangementId) {
      const id = input.arrangementId;
      const song = progress.songs[id] ?? { modes: {}, activeMs: 0, lastPosition: null };
      const prev: ModeRecord | undefined = song.modes[r.mode];
      const completedRun = r.completed;
      const mode: ModeRecord = {
        attempts: (prev?.attempts ?? 0) + 1,
        completions: (prev?.completions ?? 0) + (completedRun ? 1 : 0),
        bestScore: completedRun && score !== null ? Math.max(prev?.bestScore ?? 0, score) : prev?.bestScore ?? null,
        bestAccuracy: completedRun && accuracy !== null ? Math.max(prev?.bestAccuracy ?? 0, accuracy) : prev?.bestAccuracy ?? null,
        lastAt: now,
      };
      const lastPosition =
        !r.completed && r.stoppedAtMeasure !== null && r.stoppedAtMeasure > r.fromMeasure
          ? { measure: r.stoppedAtMeasure, mode: r.mode, hands: r.hands, at: now }
          : r.completed
            ? null
            : song.lastPosition;
      progress = {
        ...progress,
        songs: { ...progress.songs, [id]: { modes: { ...song.modes, [r.mode]: mode }, activeMs: song.activeMs + r.activeMs, lastPosition } },
      };
    }
    this.set({ ...this.state, progress });
    return record;
  }

  /** Free play or other unscored practice time. */
  recordFreePlay(activeMs: number): void {
    if (activeMs < 1000) return;
    const record: SessionRecord = {
      id: newId(),
      endedAt: new Date().toISOString(),
      kind: 'free-play',
      refId: 'free-play',
      title: 'Free play',
      mode: 'free-play',
      hands: null,
      activeMs,
      outcome: 'free-play',
      score: null,
      accuracy: null,
    };
    this.set({ ...this.state, progress: this.withSession(record, activeMs) });
  }

  /** Lesson exercise attempt. `passed` marks the lesson complete. */
  recordLessonAttempt(
    lessonId: string,
    outcome: {
      passed: boolean;
      accuracy?: number | null;
      score?: number | null;
      bestStreak?: number;
      completionPct?: number;
      timingAccuracy?: number | null;
      selfReported?: boolean;
      activeMs?: number;
      title?: string;
    },
  ): void {
    const p = this.state.progress;
    const prev: LessonRecord | undefined = p.lessons[lessonId];
    const rec: LessonRecord = {
      completedAt: prev?.completedAt ?? (outcome.passed ? new Date().toISOString() : null),
      attempts: (prev?.attempts ?? 0) + 1,
      bestAccuracy:
        outcome.accuracy !== undefined && outcome.accuracy !== null ? Math.max(prev?.bestAccuracy ?? 0, outcome.accuracy) : prev?.bestAccuracy ?? null,
      bestScore: outcome.score !== undefined && outcome.score !== null ? Math.max(prev?.bestScore ?? 0, outcome.score) : prev?.bestScore ?? null,
      selfReported: prev?.completedAt ? prev.selfReported : outcome.passed && (outcome.selfReported ?? false),
    };
    let progress = { ...p, lessons: { ...p.lessons, [lessonId]: rec } };
    if (outcome.activeMs && outcome.activeMs > 0) {
      const record: SessionRecord = {
        id: newId(),
        endedAt: new Date().toISOString(),
        kind: 'lesson',
        refId: lessonId,
        title: outcome.title ?? lessonId,
        mode: 'exercise',
        hands: null,
        activeMs: outcome.activeMs,
        outcome: outcome.passed ? 'passed' : 'not-passed',
        score: outcome.score ?? null,
        accuracy: outcome.accuracy ?? null,
      };
      if (outcome.bestStreak !== undefined) record.bestStreak = outcome.bestStreak;
      if (outcome.completionPct !== undefined) record.completionPct = outcome.completionPct;
      if (outcome.timingAccuracy !== undefined) record.timingAccuracy = outcome.timingAccuracy;
      this.state = { ...this.state, progress };
      progress = this.withSession(record, outcome.activeMs);
      progress = { ...progress, lessons: { ...progress.lessons, [lessonId]: rec } };
    }
    this.set({ ...this.state, progress });
  }

  clearLastPosition(arrangementId: string): void {
    const song = this.state.progress.songs[arrangementId];
    if (!song?.lastPosition) return;
    this.set({
      ...this.state,
      progress: { ...this.state.progress, songs: { ...this.state.progress.songs, [arrangementId]: { ...song, lastPosition: null } } },
    });
  }

  /** Erase progress (lessons, songs, history, favourites). Settings and onboarding are kept. */
  resetProgress(): void {
    this.set({ ...this.state, progress: emptyProgress() });
  }

  /** Replace everything with imported data (already validated). */
  replaceState(state: AppState): void {
    this.set(state);
    this.persistNow();
  }

  exportJson(): string {
    return JSON.stringify(createBackup(this.state), null, 2);
  }
}

export const store = new AppStore();

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', store.persistNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') store.persistNow();
  });
}

export function useAppState(): AppState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

export function useSettings(): Settings {
  return useAppState().settings;
}

export function useStoreMeta(): StoreMeta {
  return useSyncExternalStore(store.subscribe, store.getMeta);
}
