import { describe, expect, it } from 'vitest';
import { lessons, levels, songs } from '../content';
import { emptyProgress, type ModeRecord, type ProgressState, type SessionRecord, type SongRecord } from '../state/schema';
import {
  currentLevel,
  lessonStatus,
  nextRecommendedLesson,
  practisedArrangements,
  recentSong,
  sessionResultText,
  songStatus,
  todayMs,
  totalActiveMs,
  variantCompleted,
  weekActivity,
} from './progress';

function progress(patch: Partial<ProgressState> = {}): ProgressState {
  return { ...emptyProgress(), ...patch };
}

function mode(completions: number, lastAt = '2024-05-02T10:00:00.000Z'): ModeRecord {
  return { attempts: Math.max(1, completions), completions, bestScore: null, bestAccuracy: null, lastAt };
}

function songRecord(modes: SongRecord['modes'], activeMs = 60_000): SongRecord {
  return { modes, activeMs, lastPosition: null };
}

function session(id: string, patch: Partial<SessionRecord>): SessionRecord {
  return {
    id,
    endedAt: '2024-05-02T10:00:00.000Z',
    kind: 'song',
    refId: 'x',
    title: '',
    mode: 'wait',
    hands: 'right',
    activeMs: 1000,
    outcome: 'completed',
    score: null,
    accuracy: null,
    ...patch,
  };
}

const COMPLETED_AT = '2024-05-02T10:00:00.000Z';

describe('lesson progress', () => {
  it('distinguishes new, started and done lessons', () => {
    const p = progress({
      lessons: {
        started: { completedAt: null, attempts: 2, bestAccuracy: 0.5, bestScore: null, selfReported: false },
        done: { completedAt: COMPLETED_AT, attempts: 0, bestAccuracy: null, bestScore: null, selfReported: true },
      },
    });
    expect(lessonStatus(p, 'unknown')).toBe('new');
    expect(lessonStatus(p, 'started')).toBe('started');
    expect(lessonStatus(p, 'done')).toBe('done');
  });

  it('recommends the first lesson not yet completed', () => {
    expect(nextRecommendedLesson(progress())?.id).toBe(lessons[0].id);
    expect(currentLevel(progress()).number).toBe(lessons[0].level);

    const firstDone = progress({
      lessons: { [lessons[0].id]: { completedAt: COMPLETED_AT, attempts: 1, bestAccuracy: 1, bestScore: null, selfReported: false } },
    });
    expect(nextRecommendedLesson(firstDone)?.id).toBe(lessons[1].id);

    const allDone = progress({
      lessons: Object.fromEntries(
        lessons.map((l) => [l.id, { completedAt: COMPLETED_AT, attempts: 1, bestAccuracy: 1, bestScore: null, selfReported: false }]),
      ),
    });
    expect(nextRecommendedLesson(allDone)).toBeNull();
    expect(currentLevel(allDone)).toBe(levels[levels.length - 1]);
  });
});

describe('song progress', () => {
  const song = songs.find((s) => s.variants.length > 1) ?? songs[0];
  const [first, second = first] = song.variants;

  it('counts a variant as played through only after a full run in a playing mode', () => {
    expect(variantCompleted(undefined)).toBe(false);
    expect(variantCompleted(songRecord({ listen: mode(3) }))).toBe(false);
    expect(variantCompleted(songRecord({ wait: mode(0), rhythm: mode(0) }))).toBe(false);
    expect(variantCompleted(songRecord({ section: mode(1) }))).toBe(true);
  });

  it('derives the song status from all of its arrangements', () => {
    expect(songStatus(progress(), song)).toBe('new');
    expect(songStatus(progress({ songs: { [first.id]: songRecord({ listen: mode(1) }) } }), song)).toBe('practised');
    expect(songStatus(progress({ songs: { [first.id]: songRecord({}, 5000) } }), song)).toBe('practised');
    expect(songStatus(progress({ songs: { [first.id]: songRecord({ listen: mode(1) }), [second.id]: songRecord({ wait: mode(1) }) } }), song)).toBe(
      'completed',
    );
  });

  it('lists practised arrangements by their latest run', () => {
    const other = songs.find((s) => s.id !== song.id)!;
    const p = progress({
      songs: {
        [first.id]: songRecord({ wait: mode(1, '2024-05-01T09:00:00.000Z'), listen: mode(1, '2024-05-03T09:00:00.000Z') }),
        [other.variants[0].id]: songRecord({ rhythm: mode(0, '2024-05-02T09:00:00.000Z') }),
        'no.such.arrangement': songRecord({ wait: mode(1, '2024-06-01T09:00:00.000Z') }),
      },
    });
    expect(practisedArrangements(p).map((a) => [a.variant.id, a.lastAt])).toEqual([
      [first.id, '2024-05-03T09:00:00.000Z'],
      [other.variants[0].id, '2024-05-02T09:00:00.000Z'],
    ]);
  });

  it('finds the most recent song session with a known arrangement', () => {
    const p = progress({
      sessions: [
        session('a', { kind: 'song', refId: first.id, endedAt: '2024-05-01T09:00:00.000Z' }),
        session('b', { kind: 'lesson', refId: lessons[0].id }),
        session('c', { kind: 'song', refId: 'removed.arrangement' }),
      ],
    });
    expect(recentSong(p)).toMatchObject({ arrangementId: first.id, song: { id: song.id }, endedAt: '2024-05-01T09:00:00.000Z' });
    expect(recentSong(progress())).toBeNull();
  });
});

describe('practice time', () => {
  it('reports the last seven local days, oldest first', () => {
    const today = new Date(2024, 4, 2, 15, 30);
    const p = progress({ daily: { '2024-05-02': 5000, '2024-04-26': 1000, '2024-04-25': 9999 } });
    const week = weekActivity(p, today);
    expect(week.map((d) => d.key)).toEqual(['2024-04-26', '2024-04-27', '2024-04-28', '2024-04-29', '2024-04-30', '2024-05-01', '2024-05-02']);
    expect(week.map((d) => d.ms)).toEqual([1000, 0, 0, 0, 0, 0, 5000]);
    expect(week.map((d) => d.isToday)).toEqual([false, false, false, false, false, false, true]);
    expect(todayMs(p, today)).toBe(5000);
    expect(totalActiveMs(p)).toBe(15_999);
  });
});

describe('sessionResultText', () => {
  it('mentions only what was measured', () => {
    expect(sessionResultText(session('a', { outcome: 'passed', accuracy: 0.904 }))).toBe('Passed · 90% note accuracy');
    expect(sessionResultText(session('b', { outcome: 'completed', score: 85 }))).toBe('Played through · score 85');
    expect(sessionResultText(session('c', { outcome: 'not-passed' }))).toBe('Not passed yet');
    expect(sessionResultText(session('d', { outcome: 'listening', score: 50 }))).toBe('Listening session');
  });
});
