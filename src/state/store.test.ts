import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionResult } from '../engine/session';
import type { RhythmStats } from '../engine/rhythm';
import { localDateKey } from '../lib/format';
import { variantCompleted } from '../lib/progress';
import { defaultState, parseBackup, STORAGE_KEY } from './schema';
import { AppStore } from './store';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage = {
    data,
    writes: 0,
    failing: false,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storage.failing) throw new DOMException('full', 'QuotaExceededError');
      storage.writes += 1;
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
  return storage;
}

const RUN = { hands: 'right', fromMeasure: 0, toMeasure: 7, tempoBpm: 80, activeMs: 60_000 } as const;

function rhythmStats(score: number): RhythmStats {
  return {
    expected: 10,
    hits: 10,
    onTime: 10,
    early: 0,
    late: 0,
    missed: 0,
    pending: 0,
    extras: 0,
    wrongPitch: 0,
    creditSum: 10,
    meanAbsErrorMs: 30,
    score,
    missedByMeasure: {},
    problemsByMeasure: {},
  };
}

function rhythmRun(score: number, stoppedAtMeasure: number | null = null): SessionResult {
  return { ...RUN, mode: 'rhythm', kind: 'rhythm', completed: stoppedAtMeasure === null, stoppedAtMeasure, stats: rhythmStats(score), passScores: [], toleranceMs: 250 };
}

const NOW = new Date('2024-05-02T10:00:00');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AppStore persistence', () => {
  it('saves changes after a short debounce and reloads them', () => {
    const storage = memoryStorage();
    const store = new AppStore(storage);
    store.updateSettings({ tolerance: 'strict' });
    store.toggleFavourite('ode');
    store.toggleFavourite('elise');
    store.toggleFavourite('ode');
    vi.advanceTimersByTime(399);
    expect(storage.data.has(STORAGE_KEY)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(storage.writes).toBe(1);

    const reloaded = new AppStore(storage);
    expect(reloaded.notice).toBeNull();
    expect(reloaded.getState().settings.tolerance).toBe('strict');
    expect(reloaded.getState().progress.favourites).toEqual(['elise']);
  });

  it('backs up unreadable data, starts fresh and repairs storage immediately', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{"version":1,"progress":' });
    const store = new AppStore(storage);
    expect(store.notice).toMatch(/could not be read/);
    expect(store.getState()).toEqual(defaultState());
    expect(storage.data.get(`${STORAGE_KEY}.corrupt-${NOW.getTime()}`)).toBe('{"version":1,"progress":');
    expect(JSON.parse(storage.data.get(STORAGE_KEY)!)).toEqual(defaultState());

    store.dismissNotice();
    expect(store.notice).toBeNull();
  });

  it('reports a failed save instead of throwing and recovers on the next save', () => {
    const storage = memoryStorage();
    const store = new AppStore(storage);
    storage.failing = true;
    store.updateSettings({ muted: true });
    expect(() => vi.advanceTimersByTime(400)).not.toThrow();
    expect(store.saveError).toMatch(/could not be saved/);

    storage.failing = false;
    store.updateSettings({ muted: false });
    vi.advanceTimersByTime(400);
    expect(store.saveError).toBeNull();
  });

  it('exports a backup that imports back to the same state', () => {
    const store = new AppStore(memoryStorage());
    store.toggleFavourite('ode');
    store.recordPractice({ kind: 'song', refId: 'ode', title: 'Ode to Joy', arrangementId: 'ode.melody', result: rhythmRun(80) });
    store.recordLessonAttempt('l1.find-c', { passed: true, accuracy: 0.9, activeMs: 20_000 });
    expect(parseBackup(store.exportJson())).toEqual({ ok: true, state: store.getState(), exportedAt: NOW.toISOString() });
  });
});

describe('AppStore.recordPractice', () => {
  it('never counts listening as playing a song through', () => {
    const store = new AppStore(memoryStorage());
    const listening: SessionResult = { ...RUN, mode: 'listen', kind: 'listening', completed: true, stoppedAtMeasure: null };
    const record = store.recordPractice({ kind: 'song', refId: 'ode', title: 'Ode to Joy', arrangementId: 'ode.melody', result: listening });
    expect(record).toMatchObject({ outcome: 'listening', score: null, accuracy: null });
    const song = store.getState().progress.songs['ode.melody'];
    expect(variantCompleted(song)).toBe(false);
    expect(song.modes.listen).toMatchObject({ bestScore: null, bestAccuracy: null });
    // Listening still counts as practice time.
    expect(store.getState().progress.daily).toEqual({ [localDateKey(NOW)]: 60_000 });
  });

  it('keeps the best score of completed runs and remembers where a stopped run ended', () => {
    const store = new AppStore(memoryStorage());
    const record = (result: SessionResult) =>
      store.recordPractice({ kind: 'song', refId: 'ode', title: 'Ode to Joy', arrangementId: 'ode.melody', result });
    const song = () => store.getState().progress.songs['ode.melody'];

    record(rhythmRun(70));
    expect(song().modes.rhythm).toMatchObject({ attempts: 1, completions: 1, bestScore: 70 });
    expect(variantCompleted(song())).toBe(true);

    // A stopped run's score is not a best score, but its position is kept for resuming.
    record(rhythmRun(95, 3));
    expect(song().modes.rhythm).toMatchObject({ attempts: 2, completions: 1, bestScore: 70 });
    expect(song().lastPosition).toMatchObject({ measure: 3, mode: 'rhythm', hands: 'right' });

    // Stopping at the start of the range keeps the earlier position.
    record(rhythmRun(10, 0));
    expect(song().lastPosition).toMatchObject({ measure: 3 });

    record(rhythmRun(60));
    expect(song().modes.rhythm).toMatchObject({ attempts: 4, completions: 2, bestScore: 70 });
    expect(song().lastPosition).toBeNull();
    expect(song().activeMs).toBe(4 * 60_000);
    expect(store.getState().progress.sessions.map((s) => s.outcome)).toEqual(['completed', 'stopped', 'stopped', 'completed']);
  });
});

describe('AppStore.recordLessonAttempt', () => {
  it('keeps completion and best results across later attempts', () => {
    const store = new AppStore(memoryStorage());
    const lesson = () => store.getState().progress.lessons['l1.find-c'];

    store.recordLessonAttempt('l1.find-c', { passed: false, accuracy: 0.6 });
    expect(lesson()).toEqual({ completedAt: null, attempts: 1, bestAccuracy: 0.6, bestScore: null, selfReported: false });

    store.recordLessonAttempt('l1.find-c', { passed: true, accuracy: 0.9, activeMs: 30_000, title: 'Find C' });
    const completedAt = lesson().completedAt;
    expect(completedAt).toBe(NOW.toISOString());

    vi.setSystemTime(new Date(NOW.getTime() + 86_400_000));
    store.recordLessonAttempt('l1.find-c', { passed: false, accuracy: 0.5, activeMs: 10_000 });
    expect(lesson()).toEqual({ completedAt, attempts: 3, bestAccuracy: 0.9, bestScore: null, selfReported: false });
    expect(store.getState().progress.sessions.map((s) => [s.kind, s.outcome, s.refId])).toEqual([
      ['lesson', 'passed', 'l1.find-c'],
      ['lesson', 'not-passed', 'l1.find-c'],
    ]);
  });
});

describe('store module', () => {
  it('starts with default state when the browser blocks localStorage', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
    try {
      vi.resetModules();
      const { store } = await import('./store');
      expect(store.getState()).toEqual(defaultState());
      expect(() => store.persistNow()).not.toThrow();
      expect(store.saveError).toBeNull();
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
