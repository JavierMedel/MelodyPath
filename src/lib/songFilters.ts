/** Song library search, filters and sorting (pure; kept in the URL so "Back" restores them). */
import { GENRE_ORDER, SKILL_ORDER, songGenre, type Skill, type Song, type SongGenre, type SongVariant } from '../content/types';
import type { Difficulty } from '../music/types';
import type { SongStatus } from './progress';

export type HandsFilter = 'all' | 'one' | 'both';
export type SongSort = 'title' | 'difficulty';

export interface SongFilters {
  q: string;
  genre: SongGenre | null;
  difficulty: Difficulty | null;
  skill: Skill | null;
  hands: HandsFilter;
  status: SongStatus | null;
  favourites: boolean;
  sort: SongSort;
}

export const DEFAULT_SONG_FILTERS: SongFilters = {
  q: '',
  genre: null,
  difficulty: null,
  skill: null,
  hands: 'all',
  status: null,
  favourites: false,
  sort: 'title',
};

const STATUSES: readonly SongStatus[] = ['new', 'practised', 'completed'];

export function parseSongFilters(query: URLSearchParams): SongFilters {
  const difficulty = Number(query.get('difficulty'));
  const genre = query.get('genre') as SongGenre | null;
  const skill = query.get('skill') as Skill | null;
  const hands = query.get('hands');
  const status = query.get('status') as SongStatus | null;
  return {
    q: (query.get('q') ?? '').slice(0, 100),
    genre: genre && GENRE_ORDER.includes(genre) ? genre : null,
    difficulty: Number.isInteger(difficulty) && difficulty >= 1 && difficulty <= 5 ? (difficulty as Difficulty) : null,
    skill: skill && SKILL_ORDER.includes(skill) ? skill : null,
    hands: hands === 'one' || hands === 'both' ? hands : 'all',
    status: status && STATUSES.includes(status) ? status : null,
    favourites: query.get('favourites') === '1',
    sort: query.get('sort') === 'difficulty' ? 'difficulty' : 'title',
  };
}

export function songFiltersToQuery(f: SongFilters): string {
  const q = new URLSearchParams();
  if (f.q.trim()) q.set('q', f.q);
  if (f.genre) q.set('genre', f.genre);
  if (f.difficulty !== null) q.set('difficulty', String(f.difficulty));
  if (f.skill) q.set('skill', f.skill);
  if (f.hands !== 'all') q.set('hands', f.hands);
  if (f.status) q.set('status', f.status);
  if (f.favourites) q.set('favourites', '1');
  if (f.sort !== 'title') q.set('sort', f.sort);
  return q.toString();
}

/** True when anything other than the sort order narrows the list. */
export function isFiltered(f: SongFilters): boolean {
  return (
    Boolean(f.q.trim()) ||
    f.genre !== null ||
    f.difficulty !== null ||
    f.skill !== null ||
    f.hands !== 'all' ||
    f.status !== null ||
    f.favourites
  );
}

/** Lower-case, accent- and apostrophe-free text, so "fur elise" finds "Für Elise". */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, '')
    .toLowerCase();
}

export function variantMatches(variant: SongVariant, handCount: number, f: SongFilters): boolean {
  if (f.difficulty !== null && variant.source.difficulty !== f.difficulty) return false;
  if (f.skill !== null && !variant.skills.includes(f.skill)) return false;
  if (f.hands === 'one' && handCount !== 1) return false;
  if (f.hands === 'both' && handCount < 2) return false;
  return true;
}

export interface LibraryEntry {
  song: Song;
  /** The song's arrangements that match the filters (at least one). */
  variants: SongVariant[];
  /** Arrangements of this song hidden by the filters. */
  hiddenVariants: number;
  status: SongStatus;
  favourite: boolean;
}

export interface LibraryContext {
  status: (song: Song) => SongStatus;
  isFavourite: (songId: string) => boolean;
  /** Number of hands that actually have notes in the arrangement. */
  handCount: (variant: SongVariant) => number;
}

export function filterLibrary(songs: readonly Song[], f: SongFilters, ctx: LibraryContext): LibraryEntry[] {
  const terms = searchKey(f.q).split(/\s+/).filter(Boolean);
  const entries: LibraryEntry[] = [];
  for (const song of songs) {
    if (terms.length > 0) {
      const haystack = searchKey(`${song.title} ${song.composer} ${song.work}`);
      if (!terms.every((t) => haystack.includes(t))) continue;
    }
    if (f.genre !== null && songGenre(song) !== f.genre) continue;
    const favourite = ctx.isFavourite(song.id);
    if (f.favourites && !favourite) continue;
    const status = ctx.status(song);
    if (f.status !== null && status !== f.status) continue;
    const variants = song.variants.filter((v) => variantMatches(v, ctx.handCount(v), f));
    if (variants.length === 0) continue;
    entries.push({ song, variants, hiddenVariants: song.variants.length - variants.length, status, favourite });
  }
  const collator = new Intl.Collator('en', { sensitivity: 'base' });
  const easiest = (e: LibraryEntry) => Math.min(...e.variants.map((v) => v.source.difficulty));
  entries.sort((a, b) =>
    f.sort === 'difficulty'
      ? easiest(a) - easiest(b) || collator.compare(a.song.title, b.song.title)
      : collator.compare(a.song.title, b.song.title),
  );
  return entries;
}
