/**
 * Pure motivational & coaching calculations derived strictly from persisted
 * progress and settings (no extra storage migrations required).
 */
import { getLevel, lessons, levels, songs } from '../content';
import type { Lesson, Skill, Song } from '../content/types';
import { getUserSongs } from '../content/userSongs';
import type { SessionResult } from '../engine/session';
import type { ProgressState, Settings } from '../state/schema';
import { formatDuration, formatPercent, localDateKey } from './format';
import {
  completedLessonCount,
  currentLevel,
  levelProgress,
  nextRecommendedLesson,
  performanceAnalytics,
  practisedArrangements,
  recentSong,
  songStatus,
  todayMs,
  totalActiveMs,
  variantCompleted,
  weekActivity,
} from './progress';
import type { IconName } from '../components/Icon';

// --------------------------------------------------------------- daily goal

export interface DailyGoalStatus {
  todayMs: number;
  goalMs: number;
  percent: number;
  remainingMs: number;
  met: boolean;
}

export function dailyGoalStatus(p: ProgressState, settings: Settings, now = new Date()): DailyGoalStatus {
  const goalMs = Math.max(1, settings.dailyGoalMinutes) * 60_000;
  const done = todayMs(p, now);
  return {
    todayMs: done,
    goalMs,
    percent: Math.min(100, Math.round((done / goalMs) * 100)),
    remainingMs: Math.max(0, goalMs - done),
    met: done >= goalMs,
  };
}

// ------------------------------------------------------------------ streaks

export interface PracticeStreak {
  /** Consecutive days with active practice ending today or yesterday. */
  current: number;
  /** Best consecutive practice-day streak on record. */
  longest: number;
  /** Whether the user has active practice recorded today. */
  activeToday: boolean;
  /** How many of the last 7 days had active practice. */
  activeDaysThisWeek: number;
}

function addDays(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
}

export function practiceStreak(p: ProgressState, now = new Date()): PracticeStreak {
  const activeDates = Object.entries(p.daily)
    .filter(([, ms]) => ms >= 10_000)
    .map(([key]) => key)
    .sort();
  const activeSet = new Set(activeDates);

  const todayKey = localDateKey(now);
  const yesterdayKey = localDateKey(addDays(now, -1));
  const activeToday = activeSet.has(todayKey);

  // Current streak stays alive through today even before today's session finishes.
  let current = 0;
  let cursor = activeToday ? now : activeSet.has(yesterdayKey) ? addDays(now, -1) : null;
  while (cursor && activeSet.has(localDateKey(cursor))) {
    current++;
    cursor = addDays(cursor, -1);
  }

  let longest = current;
  let run = 0;
  let prevTime: number | null = null;
  for (const key of activeDates) {
    const [y, m, d] = key.split('-').map(Number);
    const utcDay = Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
    if (prevTime !== null && utcDay === prevTime + 1) run++;
    else run = 1;
    if (run > longest) longest = run;
    prevTime = utcDay;
  }

  const week = weekActivity(p, now);
  const activeDaysThisWeek = week.filter((d) => d.ms >= 10_000).length;

  return { current, longest, activeToday, activeDaysThisWeek };
}

// ----------------------------------------------------------------------- XP

export interface RankTier {
  title: string;
  minXp: number;
}

export const RANK_TIERS: readonly RankTier[] = [
  { title: 'First Notes', minXp: 0 },
  { title: 'Key Explorer', minXp: 120 },
  { title: 'Rhythm Builder', minXp: 320 },
  { title: 'Sight Reader', minXp: 650 },
  { title: 'Two-Hand Pianist', minXp: 1100 },
  { title: 'Expressive Player', minXp: 1750 },
  { title: 'Studio Musician', minXp: 2600 },
];

export interface ExperienceSummary {
  xp: number;
  rankIndex: number;
  rankTitle: string;
  nextRankTitle: string | null;
  xpIntoRank: number;
  xpForNextRank: number | null;
  progressPct: number;
}

export function experienceSummary(p: ProgressState): ExperienceSummary {
  const lessonXp = completedLessonCount(p) * 50;
  const completedVariants = Object.values(p.songs).filter(variantCompleted).length;
  const songXp = completedVariants * 40;
  const minuteXp = Math.floor(totalActiveMs(p) / 60_000) * 5;
  let accuracyBonusXp = 0;
  for (const s of p.sessions) {
    if (s.outcome === 'listening' || s.outcome === 'free-play') continue;
    const acc = s.accuracy !== null ? s.accuracy : s.score !== null ? s.score / 100 : null;
    if (acc === null) continue;
    if (acc >= 0.95) accuracyBonusXp += 20;
    else if (acc >= 0.8) accuracyBonusXp += 10;
  }
  const xp = lessonXp + songXp + minuteXp + accuracyBonusXp;

  let rankIndex = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (xp >= RANK_TIERS[i].minXp) rankIndex = i;
  }
  const current = RANK_TIERS[rankIndex];
  const next = RANK_TIERS[rankIndex + 1] ?? null;
  const xpIntoRank = xp - current.minXp;
  const span = next ? next.minXp - current.minXp : null;
  const progressPct = span ? Math.min(100, Math.round((xpIntoRank / span) * 100)) : 100;

  return {
    xp,
    rankIndex,
    rankTitle: current.title,
    nextRankTitle: next?.title ?? null,
    xpIntoRank,
    xpForNextRank: next ? next.minXp - xp : null,
    progressPct,
  };
}

/** Estimate the XP earned from a single finished run (matches experienceSummary formula). */
export function sessionXpEarned(result: SessionResult, passedNewLesson = false): number {
  let xp = Math.floor(result.activeMs / 60_000) * 5;
  if (result.kind !== 'listening') {
    const fallbackAcc = result.kind === 'wait' ? result.stats.accuracy : result.stats.score !== null ? result.stats.score / 100 : null;
    const acc = result.overallAccuracy ?? fallbackAcc;
    if (acc !== null) {
      if (acc >= 0.95) xp += 20;
      else if (acc >= 0.8) xp += 10;
    }
    if (result.completed && !passedNewLesson) xp += 15;
  }
  if (passedNewLesson) xp += 50;
  return Math.max(xp, result.activeMs >= 15_000 ? 5 : 0);
}

// ------------------------------------------------------------- achievements

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  unlocked: boolean;
  progress: number;
  target: number;
}

export function achievements(p: ProgressState, allSongs: readonly Song[] = [...getUserSongs(), ...songs], now = new Date()): Achievement[] {
  const completedLessons = completedLessonCount(p);
  const lvls = levelProgress(p);
  const completedLevels = lvls.filter((l) => l.total > 0 && l.completed === l.total).length;
  const streak = practiceStreak(p, now);
  const analytics = performanceAnalytics(p);
  const completedSongs = allSongs.filter((s) => songStatus(p, s) === 'completed').length;
  const practisedSongs = allSongs.filter((s) => songStatus(p, s) !== 'new').length;
  const totalMinutes = Math.floor(totalActiveMs(p) / 60_000);
  const hasHighAccuracy = p.sessions.some((s) => {
    if (s.outcome === 'listening' || s.outcome === 'free-play') return false;
    const acc = s.accuracy !== null ? s.accuracy : s.score !== null ? s.score / 100 : null;
    return acc !== null && acc >= 0.9;
  });

  return [
    {
      id: 'first-lesson',
      title: 'First Step',
      description: 'Complete your first curriculum lesson.',
      icon: 'learn',
      unlocked: completedLessons >= 1,
      progress: Math.min(1, completedLessons),
      target: 1,
    },
    {
      id: 'chapter-one',
      title: 'Chapter Milestone',
      description: 'Finish every lesson in a full curriculum level.',
      icon: 'trophy',
      unlocked: completedLevels >= 1,
      progress: Math.min(1, completedLevels),
      target: 1,
    },
    {
      id: 'song-debut',
      title: 'Song Debut',
      description: 'Play all the way through any song arrangement.',
      icon: 'songs',
      unlocked: completedSongs >= 1,
      progress: Math.min(1, completedSongs),
      target: 1,
    },
    {
      id: 'streak-3',
      title: '3-Day Rhythm',
      description: 'Practise on 3 consecutive days.',
      icon: 'flame',
      unlocked: streak.longest >= 3,
      progress: Math.min(3, streak.longest),
      target: 3,
    },
    {
      id: 'sharp-accuracy',
      title: 'Clean Playing',
      description: 'Reach 90% accuracy or higher in a scored session.',
      icon: 'target',
      unlocked: hasHighAccuracy,
      progress: hasHighAccuracy ? 1 : 0,
      target: 1,
    },
    {
      id: 'note-streak-20',
      title: 'Steady Flow',
      description: 'Play 20 correct notes in a row.',
      icon: 'sparkle',
      unlocked: analytics.longestStreak >= 20,
      progress: Math.min(20, analytics.longestStreak),
      target: 20,
    },
    {
      id: 'repertoire-3',
      title: 'Repertoire Builder',
      description: 'Practise 3 different pieces from the song library.',
      icon: 'piano',
      unlocked: practisedSongs >= 3,
      progress: Math.min(3, practisedSongs),
      target: 3,
    },
    {
      id: 'studio-hour',
      title: 'Dedicated Hour',
      description: 'Accumulate 60 minutes of active practice.',
      icon: 'clock',
      unlocked: totalMinutes >= 60,
      progress: Math.min(60, totalMinutes),
      target: 60,
    },
    {
      id: 'streak-7',
      title: 'Full Week',
      description: 'Build a 7-day practice streak.',
      icon: 'calendar',
      unlocked: streak.longest >= 7,
      progress: Math.min(7, streak.longest),
      target: 7,
    },
    {
      id: 'curriculum-complete',
      title: 'Path Complete',
      description: `Complete all ${lessons.length} lessons across all 6 levels.`,
      icon: 'flag',
      unlocked: completedLessons >= lessons.length,
      progress: completedLessons,
      target: lessons.length,
    },
  ];
}

// ----------------------------------------------------------- weekly summary

export interface WeeklySummary {
  thisWeekMs: number;
  prevWeekMs: number;
  deltaMs: number;
  sessionsCount: number;
  daysPractised: number;
  goalDaysMet: number;
  avgAccuracy: number | null;
  highlight: string;
}

export function weeklySummary(p: ProgressState, settings: Settings, now = new Date()): WeeklySummary {
  const goalMs = Math.max(1, settings.dailyGoalMinutes) * 60_000;
  const thisWeek = weekActivity(p, now);
  const thisWeekMs = thisWeek.reduce((s, d) => s + d.ms, 0);
  const daysPractised = thisWeek.filter((d) => d.ms >= 10_000).length;
  const goalDaysMet = thisWeek.filter((d) => d.ms >= goalMs).length;

  let prevWeekMs = 0;
  for (let i = 7; i <= 13; i++) {
    prevWeekMs += p.daily[localDateKey(addDays(now, -i))] ?? 0;
  }

  const weekStart = addDays(now, -6);
  weekStart.setHours(0, 0, 0, 0);
  const cutoff = weekStart.getTime();
  const weekSessions = p.sessions.filter((s) => Date.parse(s.endedAt) >= cutoff);
  const accs: number[] = [];
  for (const s of weekSessions) {
    if (s.outcome === 'listening' || s.outcome === 'free-play') continue;
    const acc = s.accuracy !== null ? s.accuracy : s.score !== null ? s.score / 100 : null;
    if (acc !== null) accs.push(acc);
  }
  const avgAccuracy = accs.length > 0 ? accs.reduce((a, b) => a + b, 0) / accs.length : null;
  const deltaMs = thisWeekMs - prevWeekMs;

  let highlight: string;
  if (thisWeekMs === 0) {
    highlight = 'No practice logged yet this week. Even five focused minutes gets momentum going.';
  } else if (goalDaysMet >= 5) {
    highlight = `Strong consistency: you met your daily goal on ${goalDaysMet} of the last 7 days (${formatDuration(thisWeekMs)} total).`;
  } else if (deltaMs > 60_000 && prevWeekMs > 0) {
    highlight = `Up ${formatDuration(deltaMs)} compared to last week, across ${daysPractised} active ${daysPractised === 1 ? 'day' : 'days'}.`;
  } else if (avgAccuracy !== null && avgAccuracy >= 0.9) {
    highlight = `Clean playing this week — ${formatPercent(avgAccuracy)} average accuracy across ${weekSessions.length} sessions.`;
  } else {
    highlight = `${formatDuration(thisWeekMs)} practised across ${daysPractised} ${daysPractised === 1 ? 'day' : 'days'} this week.`;
  }

  return {
    thisWeekMs,
    prevWeekMs,
    deltaMs,
    sessionsCount: weekSessions.length,
    daysPractised,
    goalDaysMet,
    avgAccuracy,
    highlight,
  };
}

// --------------------------------------------------- personalized feedback

export interface PersonalizedFeedback {
  headline: string;
  message: string;
  actionLabel: string;
  actionTo: string;
}

export function personalizedFeedback(p: ProgressState, settings: Settings, now = new Date()): PersonalizedFeedback {
  const next = nextRecommendedLesson(p);
  const analytics = performanceAnalytics(p);
  const goal = dailyGoalStatus(p, settings, now);

  if (p.sessions.length === 0) {
    return {
      headline: 'Ready for your first session',
      message: next
        ? `Start with “${next.title}” — it takes about ${next.minutes} minutes and works with touch, computer keyboard, MIDI, or microphone.`
        : 'Pick any piece from the Song Library and try Practice Mode first.',
      actionLabel: next ? 'Start Lesson 1' : 'Browse Songs',
      actionTo: next ? `/learn/${next.id}` : '/songs',
    };
  }

  if (analytics.avgAccuracy !== null && analytics.avgAccuracy < 0.78) {
    return {
      headline: 'Slow down for cleaner accuracy',
      message: `Your recent note accuracy averages ${formatPercent(analytics.avgAccuracy)}. Try practising tricky passages at 75% tempo or looping a 4-bar section in Practice Mode.`,
      actionLabel: 'Open Practice Hub',
      actionTo: '/practice',
    };
  }

  if (analytics.avgTiming !== null && analytics.avgTiming < 0.75 && (analytics.avgAccuracy ?? 1) >= 0.85) {
    return {
      headline: 'Great notes — now lock in the beat',
      message: `You are hitting the right keys (${formatPercent(analytics.avgAccuracy ?? 0)}), while timing averages ${formatPercent(analytics.avgTiming)}. Turn on the metronome in Performance Mode at 80% speed.`,
      actionLabel: 'Practise in Rhythm',
      actionTo: '/practice',
    };
  }

  if (!goal.met && goal.todayMs > 0) {
    return {
      headline: `${formatDuration(goal.remainingMs)} left for today’s goal`,
      message: 'You are partway to your daily goal. One quick song run or lesson exercise will finish it off.',
      actionLabel: next ? `Continue: ${next.title}` : 'Open Practice Hub',
      actionTo: next ? `/learn/${next.id}` : '/practice',
    };
  }

  if (next) {
    return {
      headline: `Steady progress in Level ${next.level}`,
      message: `Your accuracy is solid${analytics.avgAccuracy !== null ? ` (${formatPercent(analytics.avgAccuracy)})` : ''}. Next up: “${next.title}” (${next.objective})`,
      actionLabel: 'Continue Learning',
      actionTo: `/learn/${next.id}`,
    };
  }

  return {
    headline: 'Keep sharpening your repertoire',
    message: 'You have completed the full learning path. Challenge yourself with hands-together arrangements or import your own MIDI / MusicXML scores.',
    actionLabel: 'Explore Songs',
    actionTo: '/songs',
  };
}

// ------------------------------------------------------- song progress & recs

export interface SongProgressInfo {
  percent: number;
  completedVariants: number;
  totalVariants: number;
  bestAccuracy: number | null;
  activeMs: number;
}

export function songProgressInfo(p: ProgressState, song: Song): SongProgressInfo {
  const totalVariants = song.variants.length;
  let completedVariants = 0;
  let startedVariants = 0;
  let bestAccuracy: number | null = null;
  let activeMs = 0;

  for (const v of song.variants) {
    const rec = p.songs[v.id];
    if (!rec) continue;
    activeMs += rec.activeMs;
    if (variantCompleted(rec)) completedVariants++;
    else if (rec.activeMs > 0 || Object.keys(rec.modes).length > 0) startedVariants++;
    for (const m of Object.values(rec.modes)) {
      if (!m) continue;
      const candidate = m.bestAccuracy ?? (m.bestScore !== null ? m.bestScore / 100 : null);
      if (candidate !== null && (bestAccuracy === null || candidate > bestAccuracy)) bestAccuracy = candidate;
    }
  }

  // Each completed variant counts 100%, a started variant counts 35%.
  const raw = totalVariants > 0 ? ((completedVariants + startedVariants * 0.35) / totalVariants) * 100 : 0;
  return {
    percent: Math.min(100, Math.round(raw)),
    completedVariants,
    totalVariants,
    bestAccuracy,
    activeMs,
  };
}

export interface RecommendedSong {
  song: Song;
  variantId: string;
  reason: string;
}

/** Suggest songs tailored to the learner's current curriculum level and active skills. */
export function recommendedSongs(p: ProgressState, allSongs: readonly Song[] = songs, limit = 3): RecommendedSong[] {
  const lvl = currentLevel(p);
  const next = nextRecommendedLesson(p);
  const targetDiff = Math.min(5, Math.max(1, lvl.number <= 2 ? lvl.number : lvl.number - 1));
  const focusSkills = new Set<Skill>(next?.skills ?? lvl.lessons.flatMap((l) => l.skills));

  const scored = allSongs.map((song) => {
    const status = songStatus(p, song);
    // Pick the variant closest to the learner's target difficulty.
    const bestVariant = [...song.variants].sort(
      (a, b) => Math.abs(a.source.difficulty - targetDiff) - Math.abs(b.source.difficulty - targetDiff),
    )[0];
    const diffGap = Math.abs(bestVariant.source.difficulty - targetDiff);
    const matchingSkills = bestVariant.skills.filter((s) => focusSkills.has(s));
    let score = 100 - diffGap * 22 + matchingSkills.length * 14;
    if (status === 'practised') score += 12; // Encourage finishing pieces in progress
    if (status === 'completed') score -= 35; // Prefer fresh repertoire

    let reason: string;
    if (status === 'practised') reason = 'In progress — pick up where you left off';
    else if (matchingSkills.length > 0) reason = `Matches Level ${lvl.number} focus`;
    else if (diffGap === 0) reason = `Right at your Level ${lvl.number} range`;
    else reason = `Good next challenge`;

    return { song, variantId: bestVariant.id, reason, score };
  });

  scored.sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title));
  return scored.slice(0, limit).map(({ song, variantId, reason }) => ({ song, variantId, reason }));
}

// ---------------------------------------------------------- continue learning

export interface ContinueTarget {
  kind: 'lesson' | 'song' | 'library';
  eyebrow: string;
  title: string;
  subtitle: string;
  description: string;
  primaryLabel: string;
  primaryTo: string;
  secondaryLabel: string;
  secondaryTo: string;
}

/**
 * Determines the single most helpful "Continue Learning" action for the Home hero:
 * resumes an actively paused song if it is newer than the last lesson attempt,
 * otherwise advances directly to the next recommended lesson.
 */
export function continueLearningTarget(p: ProgressState, allSongs: readonly Song[] = [...getUserSongs(), ...songs]): ContinueTarget {
  const next = nextRecommendedLesson(p);
  const completed = completedLessonCount(p);
  const isNew = completed === 0 && p.sessions.length === 0;
  const recent = recentSong(p);

  // Check if the learner's very latest session was an unfinished song with a saved resume position.
  const latestSession = p.sessions[p.sessions.length - 1];
  if (latestSession && latestSession.kind === 'song' && recent && latestSession.refId === recent.arrangementId) {
    const rec = p.songs[recent.arrangementId];
    if (rec?.lastPosition && latestSession.outcome === 'stopped') {
      return {
        kind: 'song',
        eyebrow: 'Resume your last session',
        title: recent.song.title,
        subtitle: `${recent.song.composer} · ${recent.variantLabel} · Bar ${rec.lastPosition.measure + 1}`,
        description: 'Jump right back into the scrolling score where you paused.',
        primaryLabel: 'Resume playing',
        primaryTo: `/practice/${recent.arrangementId}`,
        secondaryLabel: next ? `Next lesson: ${next.title}` : 'Song library',
        secondaryTo: next ? `/learn/${next.id}` : '/songs',
      };
    }
  }

  if (next) {
    const lvl = getLevel(next.level);
    return {
      kind: 'lesson',
      eyebrow: isNew ? 'Start your journey' : `Level ${next.level} · ${lvl?.title ?? ''}`,
      title: next.title,
      subtitle: `About ${next.minutes} min · Lesson ${lvl ? lvl.lessons.findIndex((l) => l.id === next.id) + 1 : 1} of ${lvl?.lessons.length ?? ''}`,
      description: next.objective,
      primaryLabel: isNew ? 'Start first lesson' : 'Continue learning',
      primaryTo: `/learn/${next.id}`,
      secondaryLabel: 'View learning path',
      secondaryTo: '/learn',
    };
  }

  const topRec = recommendedSongs(p, allSongs, 1)[0];
  return {
    kind: 'library',
    eyebrow: 'Path complete',
    title: topRec ? `Try ${topRec.song.title}` : 'Explore the Song Library',
    subtitle: `All ${lessons.length} lessons completed`,
    description: topRec
      ? `${topRec.song.composer} — keep building fluency with full arrangements and Performance Mode.`
      : 'Keep your reading and playing fresh with classical pieces and custom MIDI/MusicXML imports.',
    primaryLabel: topRec ? 'Practise piece' : 'Browse songs',
    primaryTo: topRec ? `/practice/${topRec.variantId}` : '/songs',
    secondaryLabel: 'Review learning path',
    secondaryTo: '/learn',
  };
}

/** Recent unique songs (up to limit), ordered newest first, across built-in and imported songs. */
export function recentSongsList(p: ProgressState, allSongs: readonly Song[] = [...getUserSongs(), ...songs], limit = 4): Song[] {
  const byVariant = practisedArrangements(p, allSongs.filter((s) => !songs.includes(s)));
  const out: Song[] = [];
  const seen = new Set<string>();
  for (const item of byVariant) {
    if (seen.has(item.song.id)) continue;
    seen.add(item.song.id);
    out.push(item.song);
    if (out.length >= limit) break;
  }
  return out;
}

/** Level chapter unlock status for visual guidance (all lessons remain accessible if skipped ahead). */
export type NodeState = 'completed' | 'available' | 'locked';

export function lessonNodeState(p: ProgressState, lesson: Lesson, next: Lesson | null): NodeState {
  if (p.lessons[lesson.id]?.completedAt) return 'completed';
  if (p.lessons[lesson.id]?.attempts) return 'available';
  if (next && lesson.id === next.id) return 'available';
  // Unlock all lessons in the user's current level or earlier levels so beginners can browse their active chapter.
  const currentLvl = next ? next.level : levels[levels.length - 1].number;
  if (lesson.level <= currentLvl) {
    const lvl = getLevel(lesson.level);
    const idx = lvl ? lvl.lessons.findIndex((l) => l.id === lesson.id) : 0;
    const nextIdx = lvl && next && next.level === lesson.level ? lvl.lessons.findIndex((l) => l.id === next.id) : -1;
    if (nextIdx === -1 || idx <= nextIdx) return 'available';
  }
  return 'locked';
}
