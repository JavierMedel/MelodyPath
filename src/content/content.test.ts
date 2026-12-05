import { describe, expect, it } from 'vitest';
import { compileArrangement, type ArrangementSource } from '../music/compile';
import type { Arrangement } from '../music/types';
import { LEVELS } from './curriculum';
import { getVariant, lessonArrangement, lessons } from './index';
import { SONGS } from './songs';

const variants = SONGS.flatMap((song) => song.variants.map((variant) => ({ song, variant })));

/** Inline lesson music (exercises and notation illustrations). */
const inlineLessonSources: ArrangementSource[] = lessons.flatMap((lesson) => {
  const out: ArrangementSource[] = [];
  if (lesson.exercise.kind === 'play' && !('arrangement' in lesson.exercise.music)) out.push(lesson.exercise.music);
  if (lesson.illustration?.kind === 'notation') out.push(lesson.illustration.music);
  return out;
});

/** A piano key cannot be struck again while another voice is still holding it. */
function keyCollisions(arr: Arrangement): string[] {
  const notes = arr.events.filter((e) => e.kind === 'note');
  const problems: string[] = [];
  notes.forEach((a, i) => {
    for (const b of notes.slice(i + 1)) {
      if (b.tick >= a.tick + a.duration) break;
      if (a.staff === b.staff && a.voice === b.voice) continue;
      const struck = b.pitches.filter((p) => !b.tiedFromPrevious.includes(p.midi));
      if (struck.some((p) => a.pitches.some((q) => q.midi === p.midi))) problems.push(`${b.id} strikes a key held by ${a.id}`);
    }
  });
  return problems;
}

describe('song library', () => {
  it('has at least ten songs, three of them with two or more arrangements', () => {
    expect(SONGS.length).toBeGreaterThanOrEqual(10);
    expect(SONGS.filter((s) => s.variants.length >= 2).length).toBeGreaterThanOrEqual(3);
  });

  it('uses unique song and arrangement ids', () => {
    expect(new Set(SONGS.map((s) => s.id)).size).toBe(SONGS.length);
    expect(new Set(variants.map((v) => v.variant.id)).size).toBe(variants.length);
  });

  it.each(SONGS.map((s) => [s.id, s] as const))('%s has complete metadata and rights information', (_id, song) => {
    for (const text of [song.title, song.composer, song.composerDates, song.work, song.year, song.about]) {
      expect(text.trim()).not.toBe('');
    }
    expect(song.rights.composition).toMatch(/^Public domain/);
    expect(song.rights.arrangement.trim()).not.toBe('');
    expect(song.rights.references.length).toBeGreaterThan(0);
    for (const ref of song.rights.references) {
      expect(ref.label.trim()).not.toBe('');
      expect(ref.note.trim()).not.toBe('');
      expect(new URL(ref.url).protocol).toBe('https:');
    }
    expect(song.variants.length).toBeGreaterThan(0);
  });

  it.each(variants.map((v) => [v.variant.id, v] as const))('%s compiles and is consistent with its song', (_id, { song, variant }) => {
    expect(variant.id.startsWith(`${song.id}.`)).toBe(true);
    expect(variant.source.id).toBe(variant.id);
    expect(variant.source.title).toBe(song.title);
    expect(variant.label.trim()).not.toBe('');
    expect(variant.extentLabel.trim()).not.toBe('');
    expect(variant.learningNote.trim()).not.toBe('');
    expect(variant.skills.length).toBeGreaterThan(0);
    const arr = compileArrangement(variant.source);
    expect(arr.measures.length).toBeGreaterThan(0);
    expect(keyCollisions(arr)).toEqual([]);
  });
});

describe('curriculum', () => {
  it('has six levels with unique lesson ids, each lesson filed under its own level', () => {
    expect(LEVELS.map((l) => l.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(lessons.map((l) => l.id)).size).toBe(lessons.length);
    for (const level of LEVELS) {
      expect(level.lessons.length).toBeGreaterThan(0);
      for (const lesson of level.lessons) expect(lesson.level).toBe(level.number);
    }
  });

  it('gives every piece of music its own id (compiled music is cached by id)', () => {
    const ids = [...variants.map((v) => v.variant.source.id), ...inlineLessonSources.map((s) => s.id)];
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it.each(inlineLessonSources.map((s) => [s.id, s] as const))('inline music %s compiles', (_id, source) => {
    const arr = compileArrangement(source);
    expect(keyCollisions(arr)).toEqual([]);
  });

  it.each(lessons.map((l) => [l.id, l] as const))('lesson %s resolves its exercise and links', (_id, lesson) => {
    if (lesson.exercise.kind === 'play') {
      const music = lesson.exercise.music;
      if ('arrangement' in music) expect(getVariant(music.arrangement), `unknown arrangement ${music.arrangement}`).not.toBeNull();
      expect(lessonArrangement(lesson)).not.toBeNull();
    } else {
      for (const prompt of lesson.exercise.prompts) {
        expect(prompt.accept.length).toBeGreaterThan(0);
        for (const midi of prompt.accept) {
          if (!prompt.anyOctave) {
            expect(midi).toBeGreaterThanOrEqual(lesson.exercise.low);
            expect(midi).toBeLessThanOrEqual(lesson.exercise.high);
          }
        }
      }
    }
    const songLink = lesson.related?.to.match(/^\/songs\/([^/?#]+)/);
    if (songLink) expect(SONGS.some((s) => s.id === songLink[1]), `unknown song ${songLink[1]}`).toBe(true);
  });
});
