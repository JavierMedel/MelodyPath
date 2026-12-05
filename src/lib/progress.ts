/** Derived progress figures for Home, Learn, Songs and Progress (pure functions of stored state). */
import { getVariant, lessons, levels, recommendedLesson, songs } from '../content';
import { getUserSongs } from '../content/userSongs';
import { SKILL_LABELS, SKILL_ORDER, UNMEASURED_SKILLS, type Level, type Lesson, type Skill, type Song, type SongVariant } from '../content/types';
import { MODE_LABELS } from '../engine/session';
import type { ProgressState, SessionRecord, SongRecord } from '../state/schema';
import { formatPercent, localDateKey } from './format';

export function isLessonComplete(p: ProgressState, id: string): boolean {
  return Boolean(p.lessons[id]?.completedAt);
}

export type LessonStatus = 'done' | 'started' | 'new';

export function lessonStatus(p: ProgressState, id: string): LessonStatus {
  const rec = p.lessons[id];
  if (rec?.completedAt) return 'done';
  return rec && rec.attempts > 0 ? 'started' : 'new';
}

export function completedLessonCount(p: ProgressState): number {
  return lessons.filter((l) => isLessonComplete(p, l.id)).length;
}

export interface LevelProgress {
  level: Level;
  completed: number;
  total: number;
}

export function levelProgress(p: ProgressState): LevelProgress[] {
  return levels.map((level) => ({
    level,
    completed: level.lessons.filter((l) => isLessonComplete(p, l.id)).length,
    total: level.lessons.length,
  }));
}

/** The recommended next lesson: the first one not completed, in order. */
export function nextRecommendedLesson(p: ProgressState): Lesson | null {
  return recommendedLesson((id) => isLessonComplete(p, id));
}

/** The level the learner is working on: the level of the next lesson (or the last level when all are done). */
export function currentLevel(p: ProgressState): Level {
  const next = nextRecommendedLesson(p);
  return levels.find((l) => l.number === next?.level) ?? levels[levels.length - 1];
}

// ---------------------------------------------------------------- activity

export interface DayActivity {
  key: string;
  date: Date;
  ms: number;
  isToday: boolean;
}

/** The last seven local days, oldest first, ending today. */
export function weekActivity(p: ProgressState, today = new Date()): DayActivity[] {
  const days: DayActivity[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = localDateKey(date);
    days.push({ key, date, ms: p.daily[key] ?? 0, isToday: i === 0 });
  }
  return days;
}

export function todayMs(p: ProgressState, today = new Date()): number {
  return p.daily[localDateKey(today)] ?? 0;
}

export function totalActiveMs(p: ProgressState): number {
  return Object.values(p.daily).reduce((sum, ms) => sum + ms, 0);
}

// ------------------------------------------------------------------- songs

export type SongStatus = 'new' | 'practised' | 'completed';

/** A variant counts as completed after one full run in a playing mode (not just listening). */
export function variantCompleted(rec: SongRecord | undefined): boolean {
  if (!rec) return false;
  return (['wait', 'rhythm', 'section'] as const).some((m) => (rec.modes[m]?.completions ?? 0) > 0);
}

export function songStatus(p: ProgressState, song: Song): SongStatus {
  const recs = song.variants.map((v) => p.songs[v.id]);
  if (recs.some(variantCompleted)) return 'completed';
  return recs.some((r) => r && (r.activeMs > 0 || Object.keys(r.modes).length > 0)) ? 'practised' : 'new';
}

export const SONG_STATUS_LABELS: Record<SongStatus, string> = {
  new: 'Not started',
  practised: 'Practised',
  completed: 'Played through',
};

export interface RecentSong {
  arrangementId: string;
  song: Song;
  variantLabel: string;
  endedAt: string;
}

export interface PractisedArrangement {
  song: Song;
  variant: SongVariant;
  record: SongRecord;
  /** ISO time of the latest run in any mode. */
  lastAt: string;
}

/** Every arrangement with stored progress (built-in and user-imported), most recently practised first. */
export function practisedArrangements(p: ProgressState, extraSongs: readonly Song[] = getUserSongs()): PractisedArrangement[] {
  const out: PractisedArrangement[] = [];
  const seen = new Set<string>();
  for (const song of [...extraSongs, ...songs]) {
    for (const variant of song.variants) {
      if (seen.has(variant.id)) continue;
      seen.add(variant.id);
      const record = p.songs[variant.id];
      if (!record) continue;
      const times = Object.values(record.modes).map((m) => m?.lastAt ?? '');
      out.push({ song, variant, record, lastAt: times.sort().at(-1) ?? '' });
    }
  }
  return out.sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0));
}

// ---------------------------------------------------------------- sessions

export function sessionModeLabel(s: SessionRecord): string {
  if (s.mode === 'free-play') return 'Free play';
  if (s.mode === 'exercise') return 'Lesson exercise';
  return MODE_LABELS[s.mode];
}

/** Plain-language result of a stored session – only what was actually measured. */
export function sessionResultText(s: SessionRecord): string {
  const parts: string[] = [];
  if (s.accuracy !== null) parts.push(`${formatPercent(s.accuracy)} note accuracy`);
  else if (s.score !== null) parts.push(`score ${s.score}`);
  if (s.timingAccuracy !== undefined && s.timingAccuracy !== null) parts.push(`${formatPercent(s.timingAccuracy)} timing`);
  if (s.bestStreak !== undefined && s.bestStreak > 0) parts.push(`${s.bestStreak} streak`);
  const measured = parts.length > 0 ? parts.join(' · ') : null;
  switch (s.outcome) {
    case 'listening':
      return 'Listening session';
    case 'free-play':
      return 'Not scored';
    case 'passed':
      return measured ? `Passed · ${measured}` : 'Passed';
    case 'not-passed':
      return measured ? `Not passed yet · ${measured}` : 'Not passed yet';
    case 'completed':
      return measured ? `Played through · ${measured}` : 'Played through';
    case 'stopped': {
      const pct = s.completionPct !== undefined ? ` (${Math.round(s.completionPct)}%)` : '';
      return `Stopped before the end${pct}`;
    }
  }
}

export interface HistoricalAnalytics {
  avgAccuracy: number | null;
  avgTiming: number | null;
  longestStreak: number;
  avgCompletion: number | null;
  /** Up to 12 most recent scored sessions (oldest first) for trend display. */
  recentTrend: { id: string; title: string; endedAt: string; accuracy: number; timing: number | null; streak: number }[];
}

/** Aggregate performance analytics across stored practice history. */
export function performanceAnalytics(p: ProgressState): HistoricalAnalytics {
  const accVals: number[] = [];
  const timingVals: number[] = [];
  const completionVals: number[] = [];
  let longestStreak = 0;
  const trend: HistoricalAnalytics['recentTrend'] = [];

  for (const s of p.sessions) {
    if (s.outcome === 'listening' || s.outcome === 'free-play') continue;
    const acc = s.accuracy !== null ? s.accuracy : s.score !== null ? s.score / 100 : null;
    if (acc !== null) {
      accVals.push(acc);
      trend.push({
        id: s.id,
        title: s.title,
        endedAt: s.endedAt,
        accuracy: acc,
        timing: s.timingAccuracy ?? null,
        streak: s.bestStreak ?? 0,
      });
    }
    if (s.timingAccuracy !== undefined && s.timingAccuracy !== null) timingVals.push(s.timingAccuracy);
    if (s.completionPct !== undefined) completionVals.push(s.completionPct / 100);
    else if (s.outcome === 'completed' || s.outcome === 'passed') completionVals.push(1);
    if (s.bestStreak !== undefined && s.bestStreak > longestStreak) longestStreak = s.bestStreak;
  }

  const avg = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    avgAccuracy: avg(accVals),
    avgTiming: avg(timingVals),
    longestStreak,
    avgCompletion: avg(completionVals),
    recentTrend: trend.slice(-12),
  };
}

/** The most recently practised song arrangement, from session history. */
export function recentSong(p: ProgressState): RecentSong | null {
  for (let i = p.sessions.length - 1; i >= 0; i--) {
    const s = p.sessions[i];
    if (s.kind !== 'song') continue;
    const found = getVariant(s.refId);
    if (found) return { arrangementId: s.refId, song: found.song, variantLabel: found.variant.label, endedAt: s.endedAt };
  }
  return null;
}

// ------------------------------------------------------------------ skills

export interface SkillProgress {
  skill: Skill;
  label: string;
  completed: number;
  total: number;
  /** False for skills the app teaches but cannot score from key presses. */
  measured: boolean;
}

/** Lessons completed per skill category (only skills that appear in the curriculum). */
export function skillProgress(p: ProgressState): SkillProgress[] {
  return SKILL_ORDER.map((skill) => {
    const withSkill = lessons.filter((l) => l.skills.includes(skill));
    return {
      skill,
      label: SKILL_LABELS[skill],
      completed: withSkill.filter((l) => isLessonComplete(p, l.id)).length,
      total: withSkill.length,
      measured: !UNMEASURED_SKILLS.has(skill),
    };
  }).filter((s) => s.total > 0);
}
