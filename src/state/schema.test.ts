import { describe, expect, it } from 'vitest';
import {
  createBackup,
  defaultState,
  loadState,
  MAX_SESSIONS,
  parseBackup,
  sanitizeState,
  STORAGE_KEY,
  type AppState,
  type SessionRecord,
} from './schema';

function session(id: string, overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id,
    endedAt: '2024-05-02T10:00:00.000Z',
    kind: 'song',
    refId: 'ode.melody',
    title: 'Ode to Joy',
    mode: 'wait',
    hands: 'right',
    activeMs: 60_000,
    outcome: 'completed',
    score: null,
    accuracy: 0.9,
    ...overrides,
  };
}

function sampleState(): AppState {
  const state = defaultState();
  state.onboarding = { completedAt: '2024-05-01T10:00:00.000Z', experience: 'some', inputPreference: 'midi' };
  state.settings = { ...state.settings, theme: 'dark', tolerance: 'strict', countInBars: 2, instrumentVolume: 0.5 };
  state.progress.lessons['l1.find-c'] = { completedAt: '2024-05-02T10:00:00.000Z', attempts: 2, bestAccuracy: 0.9, bestScore: null, selfReported: false };
  state.progress.songs['ode.melody'] = {
    modes: { wait: { attempts: 2, completions: 1, bestScore: null, bestAccuracy: 0.95, lastAt: '2024-05-02T10:00:00.000Z' } },
    activeMs: 60_000,
    lastPosition: { measure: 3, mode: 'wait', hands: 'right', at: '2024-05-02T10:00:00.000Z' },
  };
  state.progress.favourites = ['ode'];
  state.progress.sessions = [session('s1')];
  state.progress.daily = { '2024-05-02': 60_000 };
  return state;
}

function backupText(mutate: (file: Record<string, unknown> & { data: Record<string, unknown> & { progress: Record<string, unknown> } }) => void = () => {}) {
  const file = JSON.parse(JSON.stringify(createBackup(sampleState(), new Date('2024-06-01T00:00:00Z'))));
  mutate(file);
  return JSON.stringify(file);
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('parseBackup', () => {
  it('exports with the new name and still restores backups from before the rename', () => {
    expect(createBackup(sampleState()).app).toBe('MelodyPath');
    const result = parseBackup(backupText((file) => (file.app = 'PianoSteps')));
    expect(result).toEqual({ ok: true, state: sampleState(), exportedAt: '2024-06-01T00:00:00.000Z' });
  });

  it('restores an exported backup exactly', () => {
    const result = parseBackup(backupText());
    expect(result).toEqual({ ok: true, state: sampleState(), exportedAt: '2024-06-01T00:00:00.000Z' });
  });

  it('rejects malformed or foreign files as a whole without throwing', () => {
    const invalid: [string, string][] = [
      ['not JSON', '{"app": "MelodyPath", '],
      ['JSON null', 'null'],
      ['JSON array', '[]'],
      ['another app', backupText((f) => (f.app = 'OtherApp'))],
      ['a newer format', backupText((f) => (f.version = 2))],
      ['no export date', backupText((f) => delete f.exportedAt)],
      ['a bad export date', backupText((f) => (f.exportedAt = 'yesterday'))],
      ['no data', backupText((f) => delete (f as Record<string, unknown>).data)],
      ['an old data version', backupText((f) => (f.data.version = 0))],
      ['no progress', backupText((f) => delete (f.data as Record<string, unknown>).progress)],
      ['lessons as a list', backupText((f) => (f.data.progress.lessons = []))],
      ['a lesson without attempts', backupText((f) => (f.data.progress.lessons = { 'l1.find-c': { completedAt: null } }))],
      ['an unsafe song id', backupText((f) => (f.data.progress.songs = { '../../etc': { modes: {} } }))],
      ['script in favourites', backupText((f) => (f.data.progress.favourites = ['<script>']))],
      ['an invalid session', backupText((f) => (f.data.progress.sessions = [session('s1'), { id: 's2', endedAt: 'never' }]))],
      ['negative daily time', backupText((f) => (f.data.progress.daily = { '2024-05-02': -5 }))],
      ['a bad date key', backupText((f) => (f.data.progress.daily = { today: 5 }))],
      ['settings as text', backupText((f) => (f.data.settings = 'loud'))],
      ['a huge file', `{"app":"MelodyPath","padding":"${'x'.repeat(5_000_000)}"}`],
    ];
    for (const [label, text] of invalid) {
      let result: ReturnType<typeof parseBackup> | undefined;
      expect(() => (result = parseBackup(text)), label).not.toThrow();
      expect(result?.ok, label).toBe(false);
      expect(result?.ok === false && result.error.length > 0, label).toBe(true);
    }
  });

  it('does not let crafted keys pollute object prototypes', () => {
    const text = backupText((f) => {
      f.data.progress.lessons = JSON.parse('{"__proto__": {"completedAt": null, "attempts": 1, "polluted": true}}');
      f.data.progress.songs = JSON.parse('{"__proto__": {"modes": {}, "polluted": true}}');
    });
    expect(text).toContain('"__proto__"');
    expect(() => parseBackup(text)).not.toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
  });
});

describe('sanitizeState', () => {
  it('replaces invalid settings with defaults and drops invalid records', () => {
    const defaults = defaultState();
    const state = sanitizeState({
      version: 1,
      onboarding: { completedAt: 'not a date' },
      settings: { theme: 'neon', instrumentVolume: 7, tolerance: 'loose', countInBars: 3, muted: 'yes', dailyGoalMinutes: 12.6, highContrast: true },
      progress: {
        lessons: {
          'bad id!': { attempts: 1, completedAt: null },
          'l1.untouched': { attempts: 0, completedAt: null },
          'l1.tried': { attempts: 3, completedAt: 'soon', bestScore: 150, bestAccuracy: 0.5 },
        },
        songs: {
          'ode.melody': {
            modes: { wait: { attempts: 1, completions: 1, lastAt: 'never' }, rhythm: { attempts: 2, completions: 0, bestScore: 80, lastAt: '2024-05-02T10:00:00Z' } },
            activeMs: -1,
            lastPosition: { measure: -2, mode: 'wait', hands: 'right', at: '2024-05-02T10:00:00Z' },
          },
        },
        favourites: ['ode', 'ode', '', 5, 'a b'],
        sessions: [session('ok'), { id: 'no-date' }, null],
        daily: { '2024-01-01': 1000, bad: 5, '2024-01-02': -1, '2024-01-03': 9e9 },
      },
    });
    expect(state.onboarding).toBeNull();
    expect(state.settings).toEqual({ ...defaults.settings, dailyGoalMinutes: 13, highContrast: true });
    expect(state.progress.lessons).toEqual({ 'l1.tried': { completedAt: null, attempts: 3, bestAccuracy: 0.5, bestScore: null, selfReported: false } });
    expect(state.progress.songs).toEqual({
      'ode.melody': {
        modes: { rhythm: { attempts: 2, completions: 0, bestScore: 80, bestAccuracy: null, lastAt: '2024-05-02T10:00:00Z' } },
        activeMs: 0,
        lastPosition: null,
      },
    });
    expect(state.progress.favourites).toEqual(['ode']);
    expect(state.progress.sessions.map((s) => s.id)).toEqual(['ok']);
    expect(state.progress.daily).toEqual({ '2024-01-01': 1000 });
  });

  it('keeps only the most recent sessions', () => {
    const sessions = Array.from({ length: MAX_SESSIONS + 5 }, (_, i) => session(`s${i}`));
    const kept = sanitizeState({ progress: { sessions } }).progress.sessions;
    expect(kept).toHaveLength(MAX_SESSIONS);
    expect(kept[0].id).toBe('s5');
    expect(kept.at(-1)?.id).toBe(`s${MAX_SESSIONS + 4}`);
  });

  it('turns anything that is not an object into the default state', () => {
    for (const value of [null, undefined, 'text', 42, []]) expect(sanitizeState(value)).toEqual(defaultState());
  });
});

describe('loadState', () => {
  const NOW = 1_700_000_000_000;

  it('starts fresh without a notice when nothing is stored or storage is unavailable', () => {
    expect(loadState(null)).toEqual({ state: defaultState(), notice: null, backupKey: null });
    const storage = memoryStorage();
    expect(loadState(storage, NOW)).toEqual({ state: defaultState(), notice: null, backupKey: null });
    expect(storage.data.size).toBe(0);
  });

  it('loads and sanitises the stored state', () => {
    const stored = sampleState();
    const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify(stored) });
    expect(loadState(storage, NOW)).toEqual({ state: stored, notice: null, backupKey: null });
  });

  it('keeps a copy of unreadable data and starts fresh', () => {
    for (const raw of ['{"version": 1, "progress": ', '"just text"', JSON.stringify({ progress: sampleState().progress }), JSON.stringify({ ...sampleState(), version: 0 })]) {
      const storage = memoryStorage({ [STORAGE_KEY]: raw });
      const result = loadState(storage, NOW);
      expect(result.state).toEqual(defaultState());
      expect(result.notice).toMatch(/could not be read/);
      expect(result.backupKey).toBe(`${STORAGE_KEY}.corrupt-${NOW}`);
      expect(storage.data.get(`${STORAGE_KEY}.corrupt-${NOW}`)).toBe(raw);
    }
  });

  it('does not overwrite data saved by a newer version', () => {
    const raw = JSON.stringify({ ...sampleState(), version: 2 });
    const storage = memoryStorage({ [STORAGE_KEY]: raw });
    const result = loadState(storage, NOW);
    expect(result.state).toEqual(defaultState());
    expect(result.notice).toMatch(/newer version/);
    expect(storage.data.get(`${STORAGE_KEY}.corrupt-${NOW}`)).toBe(raw);
  });

  it('reports blocked storage instead of throwing', () => {
    const blocked = {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
    };
    const result = loadState(blocked, NOW);
    expect(result.state).toEqual(defaultState());
    expect(result.notice).toMatch(/blocking storage/);

    const readOnly = { getItem: () => 'corrupt', setItem: blocked.setItem };
    expect(() => loadState(readOnly, NOW)).not.toThrow();
    expect(loadState(readOnly, NOW).notice).toMatch(/could not be read/);
  });
});
