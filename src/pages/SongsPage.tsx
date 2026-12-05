import { useEffect, useMemo, useState } from 'react';
import { FavouriteButton } from '../components/FavouriteButton';
import { Icon } from '../components/Icon';
import { ImportSongDialog } from '../components/ImportSongDialog';
import { Link } from '../components/Link';
import { PageTitle } from '../components/ui';
import { compileCached, estimatedSeconds, playableMeasureCount, songs, variantLabel } from '../content';
import { GENRE_LABELS, GENRE_ORDER, SKILL_LABELS, SKILL_ORDER, songGenre, type SongGenre, type SongVariant } from '../content/types';
import { isUserSong, removeUserSong, useUserSongs } from '../content/userSongs';
import { recentSongsList, recommendedSongs, songProgressInfo } from '../lib/gamification';
import { SONG_STATUS_LABELS, songStatus, type SongStatus } from '../lib/progress';
import { navigate, useRoute } from '../lib/router';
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

function DifficultyBars({ level }: { level: Difficulty }) {
  return (
    <span className="difficulty-bars" title={DIFFICULTY_LABELS[level]} aria-label={`Difficulty: ${DIFFICULTY_LABELS[level]}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={`difficulty-bar${n <= level ? ' is-filled' : ''}`} />
      ))}
    </span>
  );
}

export function SongsPage() {
  useDocumentTitle('Song library');
  const route = useRoute();
  const { progress } = useAppState();
  const userSongs = useUserSongs();
  const [importOpen, setImportOpen] = useState(false);
  const [filters, setFilters] = useState<SongFilters>(() => parseSongFilters(route.query));
  const [showMoreFilters, setShowMoreFilters] = useState(
    () =>
      filters.difficulty !== null ||
      filters.skill !== null ||
      filters.hands !== 'all' ||
      filters.status !== null ||
      filters.sort !== 'title',
  );

  const allSongs = useMemo(() => [...userSongs, ...songs], [userSongs]);
  const availableGenres = useMemo(
    () => GENRE_ORDER.filter((g) => allSongs.some((s) => songGenre(s) === g)),
    [allSongs],
  );

  // Keep the filters in the address so "Back" from a song returns to the same list.
  useEffect(() => {
    const qs = songFiltersToQuery(filters);
    navigate(qs ? `/songs?${qs}` : '/songs', { replace: true });
  }, [filters]);

  const update = (patch: Partial<SongFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const entries = useMemo(
    () =>
      filterLibrary(allSongs, filters, {
        status: (song) => songStatus(progress, song),
        isFavourite: (id) => progress.favourites.includes(id),
        handCount,
      }),
    [allSongs, filters, progress],
  );
  const recent = useMemo(() => recentSongsList(progress, allSongs, 3), [progress, allSongs]);
  const recs = useMemo(() => recommendedSongs(progress, allSongs, 3), [progress, allSongs]);
  const filtered = isFiltered(filters);
  const advancedFilterCount =
    (filters.difficulty !== null ? 1 : 0) +
    (filters.skill !== null ? 1 : 0) +
    (filters.hands !== 'all' ? 1 : 0) +
    (filters.status !== null ? 1 : 0) +
    (filters.sort !== 'title' ? 1 : 0);

  const countText =
    entries.length === allSongs.length ? `${allSongs.length} songs` : `Showing ${entries.length} of ${allSongs.length} songs`;

  return (
    <div className="page songs-page">
      <header className="page-header row-between">
        <div>
          <p className="eyebrow">Repertoire &amp; custom scores</p>
          <PageTitle>Song library</PageTitle>
          <p className="lead">
            Discover pieces by style and difficulty, track your progress on every arrangement, or import MIDI and MusicXML scores.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setImportOpen(true)}>
          <Icon name="upload" />
          Import MIDI / MusicXML
        </button>
      </header>

      <ImportSongDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(arrangementId, openNow) => {
          setImportOpen(false);
          if (openNow) navigate(`/practice/${arrangementId}`);
        }}
      />

      <div className="genre-pills" role="group" aria-label="Filter by style or era">
        <button
          type="button"
          className="chip"
          aria-pressed={filters.genre === null}
          onClick={() => update({ genre: null })}
        >
          All styles
        </button>
        {availableGenres.map((genre) => (
          <button
            key={genre}
            type="button"
            className="chip"
            aria-pressed={filters.genre === genre}
            onClick={() => update({ genre: filters.genre === genre ? null : genre })}
          >
            {GENRE_LABELS[genre]}
          </button>
        ))}
      </div>

      <section className="card song-filters" aria-label="Search and filters">
        <div className="song-search-bar">
          <div className="song-search grow">
            <label htmlFor="song-search" className="visually-hidden">
              Search by title or composer
            </label>
            <input
              id="song-search"
              type="search"
              className="input input-search"
              placeholder="Search by title, composer, or work…"
              autoComplete="off"
              spellCheck={false}
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}
            />
          </div>
          <button
            type="button"
            className="chip"
            aria-pressed={filters.favourites}
            onClick={() => update({ favourites: !filters.favourites })}
          >
            <Icon name={filters.favourites ? 'starFilled' : 'star'} />
            Favourites
          </button>
          <button
            type="button"
            className="chip"
            aria-expanded={showMoreFilters}
            aria-controls="song-advanced-filters"
            onClick={() => setShowMoreFilters((v) => !v)}
          >
            <Icon name="sliders" size={16} />
            Filters{advancedFilterCount > 0 ? ` (${advancedFilterCount})` : ''}
          </button>
        </div>

        {showMoreFilters ? (
          <div id="song-advanced-filters" className="filter-grid">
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
        ) : null}

        <div className="filter-foot">
          <p className="small muted grow" role="status">
            {countText}
          </p>
          {filtered ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setFilters({ ...DEFAULT_SONG_FILTERS, sort: filters.sort })}
            >
              <Icon name="close" />
              Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {!filtered && recent.length > 0 ? (
        <section className="section" aria-labelledby="recent-songs-heading">
          <h2 id="recent-songs-heading" className="section-title">
            Recently played
          </h2>
          <div className="song-shelf-grid">
            {recent.map((song) => {
              const info = songProgressInfo(progress, song);
              const variant =
                song.variants.find((v) => progress.songs[v.id]?.lastPosition) ??
                song.variants.find((v) => progress.songs[v.id]) ??
                song.variants[0];
              return (
                <div key={song.id} className="card song-shelf-card">
                  <div className="row-between">
                    <span className="badge badge-teal">{GENRE_LABELS[songGenre(song)]}</span>
                    <span className="small muted">{info.percent}%</span>
                  </div>
                  <h3 className="card-title">
                    <Link to={`/songs/${song.id}`}>{song.title}</Link>
                  </h3>
                  <p className="small muted">
                    {song.composer} · {variant.label}
                  </p>
                  <div className="progress progress-sm">
                    <span style={{ width: `${info.percent}%` }} />
                  </div>
                  <div className="btn-row">
                    <Link to={`/practice/${variant.id}`} className="btn btn-primary btn-sm">
                      <Icon name="play" size={16} />
                      Resume
                    </Link>
                    <Link to={`/practice/${variant.id}?mode=rhythm`} className="btn btn-ghost btn-sm">
                      Perform
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {!filtered && recs.length > 0 ? (
        <section className="section" aria-labelledby="rec-songs-heading">
          <h2 id="rec-songs-heading" className="section-title">
            Recommended for you
          </h2>
          <div className="song-shelf-grid">
            {recs.map(({ song, variantId, reason }) => {
              const variant = song.variants.find((v) => v.id === variantId) ?? song.variants[0];
              return (
                <div key={variant.id} className="card song-shelf-card">
                  <div className="row-between">
                    <span className="badge">{GENRE_LABELS[songGenre(song)]}</span>
                    <DifficultyBars level={variant.source.difficulty} />
                  </div>
                  <h3 className="card-title">
                    <Link to={`/songs/${song.id}`}>{song.title}</Link>
                  </h3>
                  <p className="small muted">
                    {song.composer} · {reason}
                  </p>
                  <div className="btn-row">
                    <Link to={`/practice/${variant.id}`} className="btn btn-sm">
                      <Icon name="play" size={16} />
                      Practise
                    </Link>
                    <Link to={`/songs/${song.id}`} className="btn btn-ghost btn-sm">
                      Details
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="section" aria-labelledby="all-songs-heading">
        <h2 id="all-songs-heading" className="section-title">
          {filtered ? 'Matching songs' : 'All songs'}
        </h2>
        {entries.length === 0 ? (
          <div className="card empty-state">
            <p>
              {filters.favourites && progress.favourites.length === 0
                ? 'You have no favourites yet. Tap the star on any song to add it.'
                : 'No songs match these filters.'}
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => setFilters({ ...DEFAULT_SONG_FILTERS, sort: filters.sort })}
            >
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
      </section>
    </div>
  );
}

function SongCard({ entry }: { entry: LibraryEntry }) {
  const { progress } = useAppState();
  const { song, variants, hiddenVariants, status } = entry;
  const custom = isUserSong(song.id);
  const genre: SongGenre = songGenre(song);
  const info = songProgressInfo(progress, song);
  const minDiff = Math.min(...variants.map((v) => v.source.difficulty)) as Difficulty;

  return (
    <li className="card song-card">
      <div className={`song-card-accent is-${genre}`} aria-hidden="true" />
      <div className="song-card-head">
        <div className="song-card-titles">
          <div className="song-card-eyebrow-row">
            <span className="badge">{GENRE_LABELS[genre]}</span>
            <DifficultyBars level={minDiff} />
          </div>
          <h3 className="song-card-title">
            <Link to={`/songs/${song.id}`}>{song.title}</Link>
          </h3>
          <p className="song-card-composer">
            {song.composer} <span className="muted">({song.composerDates})</span>
          </p>
        </div>
        <FavouriteButton songId={song.id} songTitle={song.title} />
      </div>

      {info.percent > 0 ? (
        <div className="song-progress-row">
          <div className={`progress progress-sm${status === 'completed' ? ' progress-green' : ''}`}>
            <span style={{ width: `${info.percent}%` }} />
          </div>
          <span className="small muted">
            {info.percent}%{info.bestAccuracy !== null ? ` · Best ${Math.round(info.bestAccuracy * 100)}%` : ''}
          </span>
        </div>
      ) : null}

      <ul className="variant-list list-plain">
        {variants.map((v) => (
          <VariantRow key={v.id} variant={v} />
        ))}
      </ul>

      <div className="song-card-foot">
        <div className="badges">
          {custom ? <span className="badge badge-teal">Imported</span> : null}
          <span className={`badge ${STATUS_BADGE[status]}`}>
            {status === 'completed' ? <Icon name="check" /> : null}
            {SONG_STATUS_LABELS[status]}
          </span>
        </div>
        {custom ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label={`Remove ${song.title}`}
            onClick={() => removeUserSong(song.id)}
          >
            <Icon name="trash" size={16} />
            Remove
          </button>
        ) : hiddenVariants > 0 ? (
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
