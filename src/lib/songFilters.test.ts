import { describe, expect, it } from 'vitest';
import { rightHand } from '../content/curriculum/helpers';
import type { Skill, Song, SongVariant } from '../content/types';
import type { Difficulty } from '../music/types';
import type { SongStatus } from './progress';
import {
  DEFAULT_SONG_FILTERS,
  filterLibrary,
  isFiltered,
  parseSongFilters,
  searchKey,
  songFiltersToQuery,
  type LibraryContext,
  type SongFilters,
} from './songFilters';

describe('song filters in the URL', () => {
  it('falls back to the defaults for anything it does not recognise', () => {
    const query = new URLSearchParams('genre=heavy-metal&difficulty=9&skill=cooking&hands=three&status=done&favourites=yes&sort=random');
    expect(parseSongFilters(query)).toEqual(DEFAULT_SONG_FILTERS);
    expect(parseSongFilters(new URLSearchParams('difficulty=2.5')).difficulty).toBeNull();
    expect(parseSongFilters(new URLSearchParams(`q=${'a'.repeat(500)}`)).q).toHaveLength(100);
  });

  it('round-trips through the query string', () => {
    const filters: SongFilters = { q: 'für elise', genre: 'classical', difficulty: 2, skill: 'chords', hands: 'both', status: 'practised', favourites: true, sort: 'difficulty' };
    expect(parseSongFilters(new URLSearchParams(songFiltersToQuery(filters)))).toEqual(filters);
    expect(songFiltersToQuery(DEFAULT_SONG_FILTERS)).toBe('');
    expect(songFiltersToQuery({ ...DEFAULT_SONG_FILTERS, q: '   ' })).toBe('');
  });

  it('isFiltered ignores the sort order and blank searches', () => {
    expect(isFiltered({ ...DEFAULT_SONG_FILTERS, sort: 'difficulty', q: '  ' })).toBe(false);
    expect(isFiltered({ ...DEFAULT_SONG_FILTERS, genre: 'baroque' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_SONG_FILTERS, favourites: true })).toBe(true);
    expect(isFiltered({ ...DEFAULT_SONG_FILTERS, hands: 'one' })).toBe(true);
  });
});

describe('searchKey', () => {
  it('ignores case, accents and apostrophes', () => {
    expect(searchKey('Für Élise')).toBe('fur elise');
    expect(searchKey('Brahms’ Lullaby')).toBe('brahms lullaby');
    expect(searchKey("Ah! vous dirai-je, maman")).toBe('ah! vous dirai-je, maman');
  });
});

function variant(id: string, difficulty: Difficulty, skills: Skill[]): SongVariant {
  return {
    id,
    label: id,
    extent: 'theme',
    extentLabel: 'main theme',
    skills,
    learningNote: '',
    source: rightHand(id, { title: id, arrangementTitle: id, tempo: 80, difficulty }, 'C4/w'),
  };
}

function song(id: string, title: string, composer: string, work: string, variants: SongVariant[], genre?: Song['genre']): Song {
  return {
    id,
    title,
    composer,
    composerDates: '',
    work,
    year: '',
    genre,
    about: '',
    rights: { composition: '', arrangement: '', references: [] },
    variants,
  };
}

const SONGS: Song[] = [
  song('twinkle', 'Twinkle, Twinkle', 'Traditional', 'Ah! vous dirai-je, maman', [variant('twinkle.melody', 2, ['treble-clef'])], 'baroque'),
  song('ode', 'Ode to Joy', 'Ludwig van Beethoven', 'Symphony No. 9', [
    variant('ode.melody', 1, ['treble-clef']),
    variant('ode.both', 2, ['hands-together']),
  ], 'classical'),
  song('elise', 'Für Elise', 'Ludwig van Beethoven', 'Bagatelle No. 25', [
    variant('elise.melody', 3, ['treble-clef']),
    variant('elise.both', 4, ['hands-together', 'chords']),
  ], 'classical'),
];

const HAND_COUNTS: Record<string, number> = { 'twinkle.melody': 1, 'ode.melody': 1, 'ode.both': 2, 'elise.melody': 1, 'elise.both': 2 };

function context(statuses: Record<string, SongStatus> = {}, favourites: string[] = []): LibraryContext {
  return {
    status: (s) => statuses[s.id] ?? 'new',
    isFavourite: (id) => favourites.includes(id),
    handCount: (v) => HAND_COUNTS[v.id],
  };
}

const titles = (filters: Partial<SongFilters>, ctx = context()) =>
  filterLibrary(SONGS, { ...DEFAULT_SONG_FILTERS, ...filters }, ctx).map((e) => e.song.title);

describe('filterLibrary', () => {
  it('searches title, composer and work, requiring every word', () => {
    expect(titles({})).toEqual(['Für Elise', 'Ode to Joy', 'Twinkle, Twinkle']);
    expect(titles({ q: 'fur ELISE' })).toEqual(['Für Elise']);
    expect(titles({ q: 'beethoven' })).toEqual(['Für Elise', 'Ode to Joy']);
    expect(titles({ q: 'beethoven  joy' })).toEqual(['Ode to Joy']);
    expect(titles({ q: 'symphony' })).toEqual(['Ode to Joy']);
    expect(titles({ q: 'mozart' })).toEqual([]);
  });

  it('keeps only matching arrangements and reports how many are hidden', () => {
    const entries = filterLibrary(SONGS, { ...DEFAULT_SONG_FILTERS, hands: 'both' }, context());
    expect(entries.map((e) => [e.song.id, e.variants.map((v) => v.id), e.hiddenVariants])).toEqual([
      ['elise', ['elise.both'], 1],
      ['ode', ['ode.both'], 1],
    ]);
    expect(titles({ hands: 'one', skill: 'treble-clef', difficulty: 3 })).toEqual(['Für Elise']);
    expect(titles({ skill: 'chords' })).toEqual(['Für Elise']);
  });

  it('filters by favourites, genre, and progress status', () => {
    const ctx = context({ ode: 'completed', elise: 'practised' }, ['twinkle', 'elise']);
    expect(titles({ favourites: true }, ctx)).toEqual(['Für Elise', 'Twinkle, Twinkle']);
    expect(titles({ genre: 'classical' }, ctx)).toEqual(['Für Elise', 'Ode to Joy']);
    expect(titles({ genre: 'baroque' }, ctx)).toEqual(['Twinkle, Twinkle']);
    expect(titles({ genre: 'romantic' }, ctx)).toEqual([]);
    expect(titles({ status: 'new' }, ctx)).toEqual(['Twinkle, Twinkle']);
    expect(titles({ status: 'completed', favourites: true }, ctx)).toEqual([]);
  });

  it('sorts by the easiest matching arrangement', () => {
    expect(titles({ sort: 'difficulty' })).toEqual(['Ode to Joy', 'Twinkle, Twinkle', 'Für Elise']);
    // Among two-hand arrangements Ode to Joy (2) is still easier than Für Elise (4).
    expect(titles({ sort: 'difficulty', hands: 'both' })).toEqual(['Ode to Joy', 'Für Elise']);
  });
});
