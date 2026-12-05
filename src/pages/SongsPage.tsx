import { useEffect, useMemo, useState } from 'react';
import { FavouriteButton } from '../components/FavouriteButton';
import { Icon } from '../components/Icon';
import { PageTitle } from '../components/ui';
import { compileCached, estimatedSeconds, playableMeasureCount, songs, variantLabel } from '../content';
import { SKILL_LABELS, SKILL_ORDER, type SongVariant } from '../content/types';
import { SONG_STATUS_LABELS, songStatus, type SongStatus } from '../lib/progress';
import { navigate, useRoute } from '../lib/router';
import { Link } from '../components/Link';
import {
  DEFAULT_SONG_FILTERS,
  filterLibrary,
  isFiltered,
  parseSongFilters,
  songFiltersToQuery,
  type HandsFilter,
  type LibraryEntry,
  type SongFilters,
  type SongSort,
} from '../lib/songFilters';
import { durationDescription, handsDescription } from '../lib/songInfo';
import { useDocumentTitle } from '../lib/title';
import { DIFFICULTY_LABELS, type Difficulty } from '../music/types';
import { useAppState } from '../state/store';

function handCount(variant: SongVariant): number {
  const arr = compileCached(variant.source);
  return arr ? arr.hands.length : new Set(variant.source.staves.map((s) => s.hand)).size;
}

const DIFFICULTIES = [...new Set(songs.flatMap((s) => s.variants.map((v) => v.source.difficulty)))].sort((a, b) => a - b);
const SKILLS = SKILL_ORDER.filter((skill) => songs.some((s) => s.variants.some((v) => v.skills.includes(skill))));
const STATUS_BADGE: Record<SongStatus, string> = { new: '', practised: 'badge-amber', completed: 'badge-green' };

export function SongsPage() {
  useDocumentTitle('Song library');
  const route = useRoute();
  const { progress } = useAppState();
  const [filters, setFilters] = useState<SongFilters>(() => parseSongFilters(route.query));

  // Keep the filters in the address so "Back" from a song returns to the same list.
  useEffect(() => {
    const qs = songFiltersToQuery(filters);
    navigate(qs ? `/songs?${qs}` : '/songs', { replace: true });
  }, [filters]);

  const update = (patch: Partial<SongFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const entries = useMemo(
    () =>
      filterLibrary(songs, filters, {
        status: (song) => songStatus(progress, song),
        isFavourite: (id) => progress.favourites.includes(id),
        handCount,
      }),
    [filters, progress],
  );
  const filtered = isFiltered(filters);
  const countText = entries.length === songs.length ? `${songs.length} songs` : `Showing ${entries.length} of ${songs.length} songs`;

  return (
    <div className="page songs-page">
      <header className="page-header">
        <p className="eyebrow">Classical pieces, arranged for learning</p>
        <PageTitle>Song library</PageTitle>
        <p className="lead">
          Each piece says exactly what it is. Most are excerpts or simplified arrangements – not the complete original work.
        </p>
      </header>

      <section className="card song-filters" aria-label="Search and filters">
        <div className="song-search">
          <label htmlFor="song-search" className="visually-hidden">
            Search by title or composer
          </label>
          <input
            id="song-search"
            type="search"
            className="input input-search"
            placeholder="Search by title or composer"
            autoComplete="off"
            spellCheck={false}
            value={filters.q}
            onChange={(e) => update({ q: e.target.value })}
          />
        </div>
        <div className="filter-grid">
          <label className="field">
            <span className="field-label">Difficulty</span>
            <select
              className="select"
              value={filters.difficulty ?? ''}
              onChange={(e) => update({ difficulty: e.target.value ? (Number(e.target.value) as Difficulty) : null })}
            >
              <option value="">Any difficulty</option>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Skill</span>
            <select
              className="select"
              value={filters.skill ?? ''}
              onChange={(e) => update({ skill: SKILLS.find((s) => s === e.target.value) ?? null })}
            >
              <option value="">Any skill</option>
              {SKILLS.map((s) => (
                <option key={s} value={s}>
                  {SKILL_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Hands</span>
            <select className="select" value={filters.hands} onChange={(e) => update({ hands: e.target.value as HandsFilter })}>
              <option value="all">One or both hands</option>
              <option value="one">One hand</option>
              <option value="both">Both hands</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Status</span>
            <select
              className="select"
              value={filters.status ?? ''}
              onChange={(e) => update({ status: (e.target.value || null) as SongStatus | null })}
            >
              <option value="">Any status</option>
              {(Object.keys(SONG_STATUS_LABELS) as SongStatus[]).map((s) => (
                <option key={s} value={s}>
                  {SONG_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Sort by</span>
            <select className="select" value={filters.sort} onChange={(e) => update({ sort: e.target.value as SongSort })}>
              <option value="title">Title</option>
              <option value="difficulty">Difficulty (easiest first)</option>
            </select>
          </label>
        </div>
        <div className="filter-foot">
          <button type="button" className="chip" aria-pressed={filters.favourites} onClick={() => update({ favourites: !filters.favourites })}>
            <Icon name={filters.favourites ? 'starFilled' : 'star'} />
            Favourites only
          </button>
          <p className="small muted grow" role="status">
            {countText}
          </p>
          {filtered ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilters({ ...DEFAULT_SONG_FILTERS, sort: filters.sort })}>
              <Icon name="close" />
              Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {entries.length === 0 ? (
        <div className="card empty-state">
          <p>
            {filters.favourites && progress.favourites.length === 0
              ? 'You have no favourites yet. Tap the star on any song to add it.'
              : 'No songs match these filters.'}
          </p>
          <button type="button" className="btn" onClick={() => setFilters({ ...DEFAULT_SONG_FILTERS, sort: filters.sort })}>
            Show all songs
          </button>
        </div>
      ) : (
        <ul className="song-grid list-plain">
          {entries.map((entry) => (
            <SongCard key={entry.song.id} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SongCard({ entry }: { entry: LibraryEntry }) {
  const { song, variants, hiddenVariants, status } = entry;
  return (
    <li className="card song-card">
      <div className="song-card-head">
        <div className="song-card-titles">
          <h2 className="song-card-title">
            <Link to={`/songs/${song.id}`}>{song.title}</Link>
          </h2>
          <p className="song-card-composer">
            {song.composer} <span className="muted">({song.composerDates})</span>
          </p>
        </div>
        <FavouriteButton songId={song.id} songTitle={song.title} />
      </div>
      <ul className="variant-list list-plain">
        {variants.map((v) => (
          <VariantRow key={v.id} variant={v} />
        ))}
      </ul>
      <div className="song-card-foot">
        <span className={`badge ${STATUS_BADGE[status]}`}>
          {status === 'completed' ? <Icon name="check" /> : null}
          {SONG_STATUS_LABELS[status]}
        </span>
        {hiddenVariants > 0 ? (
          <span className="small muted">
            {hiddenVariants === 1 ? 'One more arrangement' : `${hiddenVariants} more arrangements`} on the song page
          </span>
        ) : null}
      </div>
    </li>
  );
}

function VariantRow({ variant }: { variant: SongVariant }) {
  const arr = compileCached(variant.source);
  if (!arr) {
    return (
      <li className="variant-row">
        <div className="variant-text">
          <span className="variant-name">{variantLabel(variant)}</span>
          <span className="small score-error">This arrangement could not be loaded.</span>
        </div>
      </li>
    );
  }
  return (
    <li className="variant-row">
      <div className="variant-text">
        <span className="variant-name">{variantLabel(variant)}</span>
        <span className="variant-meta">
          {handsDescription(arr.hands)} · {playableMeasureCount(arr)} measures · {durationDescription(estimatedSeconds(arr))}
        </span>
      </div>
      <Link to={`/practice/${variant.id}`} className="btn btn-sm" aria-label={`Practise ${variant.source.title}: ${variant.label}`}>
        <Icon name="play" />
        Practise
      </Link>
    </li>
  );
}
