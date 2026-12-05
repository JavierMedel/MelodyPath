/**
 * Content registry: songs, arrangement variants and lessons, compiled lazily
 * into the canonical Arrangement model and cached.
 *
 * A malformed arrangement is reported (and caught by `npm run validate:content`)
 * instead of crashing the whole app.
 */
import { compileArrangement, ContentError, type ArrangementSource } from '../music/compile';
import { DIFFICULTY_LABELS, secondsPerTick, type Arrangement } from '../music/types';
import { LEVELS } from './curriculum';
import { SONGS } from './songs';
import type { Lesson, Level, Song, SongVariant } from './types';
import { getUserSongs } from './userSongs';

export interface ArrangementEntry {
  song: Song;
  variant: SongVariant;
  arrangement: Arrangement;
}

const compiled = new Map<string, Arrangement>();
const failures = new Map<string, string>();

export function compileCached(src: ArrangementSource): Arrangement | null {
  const hit = compiled.get(src.id);
  if (hit) return hit;
  if (failures.has(src.id)) return null;
  try {
    const arr = compileArrangement(src);
    compiled.set(src.id, arr);
    return arr;
  } catch (err) {
    const message = err instanceof ContentError ? err.issues.join('; ') : err instanceof Error ? err.message : String(err);
    failures.set(src.id, message);
    console.error(`MelodyPath: arrangement "${src.id}" could not be compiled: ${message}`);
    return null;
  }
}

export function compileFailure(id: string): string | null {
  return failures.get(id) ?? null;
}

// ------------------------------------------------------------------ songs

export const songs: readonly Song[] = SONGS;
const songById = new Map(SONGS.map((s) => [s.id, s]));
const variantById = new Map<string, { song: Song; variant: SongVariant }>();
for (const song of SONGS) for (const variant of song.variants) variantById.set(variant.id, { song, variant });

export function getSong(id: string): Song | null {
  return songById.get(id) ?? getUserSongs().find((s) => s.id === id) ?? null;
}

export function getVariant(arrangementId: string): { song: Song; variant: SongVariant } | null {
  const builtin = variantById.get(arrangementId);
  if (builtin) return builtin;
  for (const song of getUserSongs()) {
    const variant = song.variants.find((v) => v.id === arrangementId);
    if (variant) return { song, variant };
  }
  return null;
}

export function getArrangementEntry(arrangementId: string): ArrangementEntry | null {
  const found = getVariant(arrangementId);
  if (!found) return null;
  const arrangement = compileCached(found.variant.source);
  return arrangement ? { ...found, arrangement } : null;
}

/** "Beginner arrangement · opening excerpt" */
export function variantLabel(variant: SongVariant): string {
  return `${DIFFICULTY_LABELS[variant.source.difficulty]} arrangement · ${variant.extentLabel}`;
}

/** Playing time of one run-through at the suggested tempo, in seconds. */
export function estimatedSeconds(arr: Arrangement, bpm = arr.tempo.bpm): number {
  return arr.totalTicks * secondsPerTick({ ...arr.tempo, bpm });
}

export function playableMeasureCount(arr: Arrangement): number {
  return arr.measures.filter((m) => !m.isPickup).length;
}

// ------------------------------------------------------------- curriculum

export const levels: readonly Level[] = LEVELS;
export const lessons: readonly Lesson[] = LEVELS.flatMap((l) => l.lessons);
const lessonById = new Map(lessons.map((l) => [l.id, l]));

export function getLesson(id: string): Lesson | null {
  return lessonById.get(id) ?? null;
}

export function getLevel(n: number): Level | null {
  return LEVELS.find((l) => l.number === n) ?? null;
}

export function nextLesson(id: string): Lesson | null {
  const i = lessons.findIndex((l) => l.id === id);
  return i >= 0 && i + 1 < lessons.length ? lessons[i + 1] : null;
}

/** The arrangement a play exercise uses (inline music or a library song). */
export function lessonArrangement(lesson: Lesson): Arrangement | null {
  if (lesson.exercise.kind !== 'play') return null;
  const music = lesson.exercise.music;
  if ('arrangement' in music) return getArrangementEntry(music.arrangement)?.arrangement ?? null;
  return compileCached(music);
}

/** The first lesson not yet completed, in the recommended order. */
export function recommendedLesson(completed: (id: string) => boolean): Lesson | null {
  return lessons.find((l) => !completed(l.id)) ?? null;
}
