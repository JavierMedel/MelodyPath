import { describe, expect, it } from 'vitest';
import { lessons, songs } from '../content';
import { defaultState, type ProgressState, type SessionRecord, type Settings } from '../state/schema';
import {
  achievements,
  continueLearningTarget,
  dailyGoalStatus,
  experienceSummary,
  lessonNodeState,
  personalizedFeedback,
  practiceStreak,
  recentSongsList,
  recommendedSongs,
  sessionXpEarned,
  songProgressInfo,
  weeklySummary,
} from './gamification';

function makeProgress(overrides: Partial<ProgressState> = {}): ProgressState {
  return { ...defaultState().progress, ...overrides };
}

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return { ...defaultState().settings, ...overrides };
}

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 's1',
    endedAt: '2025-05-10T10:00:00.000Z',
    kind: 'song',
    refId: songs[0].variants[0].id,
    title: songs[0].title,
    mode: 'wait',
    hands: 'right',
    activeMs: 120_000,
    outcome: 'completed',
    score: null,
    accuracy: 0.92,
    ...overrides,
  };
}

describe('dailyGoalStatus', () => {
  const now = new Date(2025, 4, 10, 12, 0, 0);

  it('tracks remaining time and caps progress at 100% once the goal is met', () => {
    const partial = dailyGoalStatus(makeProgress({ daily: { '2025-05-10': 300_000 } }), makeSettings({ dailyGoalMinutes: 10 }), now);
    expect(partial.percent).toBe(50);
    expect(partial.remainingMs).toBe(300_000);
    expect(partial.met).toBe(false);

    const met = dailyGoalStatus(makeProgress({ daily: { '2025-05-10': 900_000 } }), makeSettings({ dailyGoalMinutes: 10 }), now);
    expect(met.percent).toBe(100);
    expect(met.remainingMs).toBe(0);
    expect(met.met).toBe(true);
  });
});

describe('practiceStreak', () => {
  const now = new Date(2025, 4, 10, 12, 0, 0);

  it('keeps an active streak alive through today even before today is logged', () => {
    const progress = makeProgress({
      daily: {
        '2025-05-01': 60_000,
        '2025-05-02': 60_000,
        '2025-05-03': 60_000,
        '2025-05-04': 60_000,
        '2025-05-08': 60_000,
        '2025-05-09': 60_000,
      },
    });
    const streak = practiceStreak(progress, now);
    expect(streak.current).toBe(2);
    expect(streak.longest).toBe(4);
    expect(streak.activeToday).toBe(false);
  });

  it('ignores sessions shorter than 10 seconds and breaks when yesterday was missed', () => {
    const progress = makeProgress({
      daily: {
        '2025-05-08': 60_000,
        '2025-05-10': 5_000,
      },
    });
    const streak = practiceStreak(progress, now);
    expect(streak.current).toBe(0);
    expect(streak.longest).toBe(1);
    expect(streak.activeToday).toBe(false);
  });
});

describe('experienceSummary and sessionXpEarned', () => {
  it('computes XP from lessons, completed variants, minutes, and high-accuracy runs', () => {
    const progress = makeProgress({
      lessons: {
        [lessons[0].id]: { completedAt: '2025-05-09T10:00:00Z', attempts: 1, bestAccuracy: 0.96, bestScore: null, selfReported: false },
        [lessons[1].id]: { completedAt: '2025-05-10T10:00:00Z', attempts: 1, bestAccuracy: 0.85, bestScore: null, selfReported: false },
      },
      songs: {
        [songs[0].variants[0].id]: {
          modes: { wait: { attempts: 1, completions: 1, bestScore: null, bestAccuracy: 0.96, lastAt: '2025-05-10T10:00:00Z' } },
          activeMs: 180_000,
          lastPosition: null,
        },
      },
      daily: { '2025-05-10': 180_000 },
      sessions: [makeSession({ accuracy: 0.96, activeMs: 180_000 })],
    });

    // 2 lessons (100) + 1 variant (40) + 3 minutes (15) + 96% bonus (20) = 175 XP -> Key Explorer (120..320)
    const exp = experienceSummary(progress);
    expect(exp.xp).toBe(175);
    expect(exp.rankTitle).toBe('Key Explorer');
    expect(exp.nextRankTitle).toBe('Rhythm Builder');
    expect(exp.xpForNextRank).toBe(145);
  });

  it('calculates per-session XP safely including rhythm runs with null score', () => {
    const xp = sessionXpEarned({
      kind: 'rhythm',
      mode: 'rhythm',
      hands: 'right',
      fromMeasure: 0,
      toMeasure: 3,
      tempoBpm: 90,
      completed: true,
      stoppedAtMeasure: null,
      activeMs: 60_000,
      passScores: [],
      toleranceMs: 120,
      stats: {
        expected: 0,
        hits: 0,
        onTime: 0,
        early: 0,
        late: 0,
        missed: 0,
        pending: 0,
        extras: 0,
        wrongPitch: 0,
        creditSum: 0,
        meanAbsErrorMs: null,
        score: null,
        missedByMeasure: {},
        problemsByMeasure: {},
      },
      overallAccuracy: null,
      bestStreak: 0,
      completionPct: 100,
    });
    // 1 minute (5) + completion (15)
    expect(xp).toBe(20);
  });
});

describe('continueLearningTarget and lessonNodeState', () => {
  it('resumes an unfinished song with a saved bar when it was the latest session', () => {
    const arrangement = songs[0].variants[0];
    const progress = makeProgress({
      songs: {
        [arrangement.id]: {
          modes: { wait: { attempts: 1, completions: 0, bestScore: null, bestAccuracy: 0.7, lastAt: '2025-05-10T10:00:00Z' } },
          activeMs: 45_000,
          lastPosition: { measure: 4, mode: 'wait', hands: 'right', at: '2025-05-10T10:00:00Z' },
        },
      },
      sessions: [makeSession({ refId: arrangement.id, outcome: 'stopped' })],
    });
    const target = continueLearningTarget(progress, songs);
    expect(target.kind).toBe('song');
    expect(target.primaryTo).toBe(`/practice/${arrangement.id}`);
    expect(target.subtitle).toContain('Bar 5');
  });

  it('classifies completed, available, and locked lessons along the learning path', () => {
    const first = lessons[0];
    const second = lessons[1];
    const last = lessons[lessons.length - 1];
    const progress = makeProgress({
      lessons: {
        [first.id]: { completedAt: '2025-05-10T10:00:00Z', attempts: 1, bestAccuracy: 1, bestScore: null, selfReported: false },
      },
    });
    expect(lessonNodeState(progress, first, second)).toBe('completed');
    expect(lessonNodeState(progress, second, second)).toBe('available');
    expect(lessonNodeState(progress, last, second)).toBe('locked');
  });
});

describe('songs progress, shelves, achievements, and coaching', () => {
  const now = new Date(2025, 4, 10, 12, 0, 0);

  it('computes songProgressInfo, recentSongsList, and personalized recommendations', () => {
    const targetSong = songs[0];
    const progress = makeProgress({
      songs: {
        [targetSong.variants[0].id]: {
          modes: { wait: { attempts: 2, completions: 1, bestScore: null, bestAccuracy: 0.9, lastAt: '2025-05-10T10:00:00Z' } },
          activeMs: 90_000,
          lastPosition: null,
        },
      },
    });
    const info = songProgressInfo(progress, targetSong);
    expect(info.completedVariants).toBe(1);
    expect(info.percent).toBeGreaterThan(0);
    expect(info.bestAccuracy).toBe(0.9);
    expect(recentSongsList(progress, songs, 3).map((s) => s.id)).toEqual([targetSong.id]);
    expect(recommendedSongs(progress, songs, 3)).toHaveLength(3);
  });

  it('produces weeklySummary, personalizedFeedback, and milestone achievements without crashing on empty or active progress', () => {
    const empty = makeProgress();
    const settings = makeSettings();
    expect(achievements(empty, songs, now).every((a) => !a.unlocked)).toBe(true);
    expect(weeklySummary(empty, settings, now).sessionsCount).toBe(0);
    expect(personalizedFeedback(empty, settings, now).actionTo).toBe(`/learn/${lessons[0].id}`);

    const active = makeProgress({
      lessons: {
        [lessons[0].id]: { completedAt: '2025-05-10T09:00:00Z', attempts: 1, bestAccuracy: 0.96, bestScore: null, selfReported: false },
      },
      daily: { '2025-05-10': 600_000 },
      sessions: [makeSession({ endedAt: '2025-05-10T09:00:00.000Z', accuracy: 0.96 })],
    });
    const unlockedIds = achievements(active, songs, now)
      .filter((a) => a.unlocked)
      .map((a) => a.id);
    expect(unlockedIds).toContain('first-lesson');
    expect(unlockedIds).toContain('sharp-accuracy');
    expect(weeklySummary(active, settings, now).goalDaysMet).toBe(1);
  });
});
