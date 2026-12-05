import { useState } from 'react';
import { FavouriteButton } from '../components/FavouriteButton';
import { Icon } from '../components/Icon';
import { NotationPreview } from '../components/NotationPreview';
import { PageTitle, SegmentedControl } from '../components/ui';
import { compileCached, compileFailure, estimatedSeconds, getSong, playableMeasureCount, variantLabel } from '../content';
import { GENRE_LABELS, SKILL_LABELS, songGenre, type Song, type SongVariant } from '../content/types';
import { useUserSongs } from '../content/userSongs';
import { MODE_LABELS, type PracticeMode } from '../engine/session';
import { formatDateTime, formatDuration, formatPercent } from '../lib/format';
import { songProgressInfo } from '../lib/gamification';
import { SONG_STATUS_LABELS, songStatus } from '../lib/progress';
import { navigate, useRoute } from '../lib/router';
import { Link } from '../components/Link';
import { durationDescription, EXTENT_NOTES, handsDescription, tempoDescription, timeSignatureText } from '../lib/songInfo';
import { useDocumentTitle } from '../lib/title';
import { DIFFICULTY_LABELS } from '../music/types';
import type { SongRecord } from '../state/schema';
import { useAppState } from '../state/store';
import { NotFoundPage } from './NotFoundPage';

export function SongDetailPage({ songId }: { songId: string }) {
  useUserSongs();
  const song = getSong(songId);
  useDocumentTitle(song ? song.title : 'Song not found');
  if (!song) return <NotFoundPage what="song" />;
  return <SongDetail song={song} />;
}

function SongDetail({ song }: { song: Song }) {
  const route = useRoute();
  const { progress } = useAppState();
  const [variantId, setVariantId] = useState(() => {
    const requested = route.query.get('v');
    return song.variants.some((v) => v.id === requested) ? (requested as string) : song.variants[0].id;
  });
  const variant = song.variants.find((v) => v.id === variantId) ?? song.variants[0];
  const status = songStatus(progress, song);
  const progressInfo = songProgressInfo(progress, song);
  const genre = songGenre(song);

  const chooseVariant = (id: string) => {
    setVariantId(id);
    navigate(`/songs/${song.id}?v=${encodeURIComponent(id)}`, { replace: true });
  };

  return (
    <div className="page song-detail">
      <Link to="/songs" className="breadcrumb">
        <Icon name="chevronLeft" />
        Song library
      </Link>
      <header className="page-header song-header">
        <p className="eyebrow">
          {song.composer} ({song.composerDates})
        </p>
        <PageTitle>{song.title}</PageTitle>
        <p className="muted">
          From {song.work}, {song.year}
        </p>
        <div className="song-header-actions">
          <FavouriteButton songId={song.id} songTitle={song.title} withText />
          <span className="badge">{GENRE_LABELS[genre]}</span>
          <span className={`badge ${status === 'completed' ? 'badge-green' : status === 'practised' ? 'badge-amber' : ''}`}>
            {status === 'completed' ? <Icon name="check" /> : null}
            {SONG_STATUS_LABELS[status]}
            {progressInfo.percent > 0 && status !== 'completed' ? ` · ${progressInfo.percent}%` : ''}
          </span>
        </div>
      </header>

      {song.variants.length > 1 ? (
        <div className="variant-switch">
          <SegmentedControl
            label="Arrangement"
            value={variant.id}
            options={song.variants.map((v) => ({ value: v.id, label: `${v.label} · ${DIFFICULTY_LABELS[v.source.difficulty]}` }))}
            onChange={chooseVariant}
          />
        </div>
      ) : null}

      <VariantPanel key={variant.id} song={song} variant={variant} record={progress.songs[variant.id]} />

      <section className="section grid grid-2 song-about">
        <div className="card">
          <h2 className="card-title">About the music</h2>
          <p>{song.about}</p>
        </div>
        <div className="card">
          <h2 className="card-title">Sources and rights</h2>
          <dl className="rights-list">
            <dt>The composition</dt>
            <dd>{song.rights.composition}</dd>
            <dt>This arrangement</dt>
            <dd>{song.rights.arrangement}</dd>
          </dl>
          {song.rights.references.length > 0 ? (
            <>
              <h3 className="small-heading">Scores consulted</h3>
              <ul className="reference-list">
                {song.rights.references.map((r) => (
                  <li key={r.url}>
                    <a href={r.url} target="_blank" rel="noopener noreferrer">
                      {r.label}
                      <Icon name="external" size={14} className="inline-icon" />
                      <span className="visually-hidden"> (opens in a new tab)</span>
                    </a>
                    <span className="small muted"> – {r.note}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="small">
            <Link to="/credits">All music credits</Link>
          </p>
        </div>
      </section>
    </div>
  );
}

const PLAYING_MODES: PracticeMode[] = ['wait', 'rhythm', 'section'];

function VariantPanel({ song, variant, record }: { song: Song; variant: SongVariant; record: SongRecord | undefined }) {
  const arrangement = compileCached(variant.source);
  if (!arrangement) {
    return (
      <section className="section card">
        <h2 className="card-title">{variantLabel(variant)}</h2>
        <p className="score-error">
          This arrangement could not be loaded{compileFailure(variant.source.id) ? `: ${compileFailure(variant.source.id)}` : '.'}
        </p>
      </section>
    );
  }
  const seconds = estimatedSeconds(arrangement);
  const measures = playableMeasureCount(arrangement);
  const played = PLAYING_MODES.flatMap((m) => {
    const r = record?.modes[m];
    return r ? [{ mode: m, r }] : [];
  });
  const resume = record?.lastPosition ?? null;

  return (
    <section className="section card variant-panel" aria-labelledby="variant-title">
      <div className="variant-panel-head">
        <div>
          <h2 id="variant-title" className="card-title">
            {variantLabel(variant)}
          </h2>
          <p className="muted">{arrangement.arrangementTitle}</p>
        </div>
        <div className="btn-row">
          <Link to={`/practice/${variant.id}`} className="btn btn-primary btn-lg">
            <Icon name="play" />
            {resume ? 'Continue practising' : 'Practise'}
          </Link>
          <Link to={`/practice/${variant.id}?mode=rhythm`} className="btn btn-lg">
            <Icon name="metronome" />
            Performance
          </Link>
          <Link to={`/practice/${variant.id}?mode=listen`} className="btn btn-ghost btn-lg">
            <Icon name="listen" />
            Listen
          </Link>
        </div>
      </div>
      <p className="extent-note">
        <Icon name="info" size={18} /> {EXTENT_NOTES[variant.extent]}
      </p>
      <dl className="meta-grid">
        <div>
          <dt>Difficulty</dt>
          <dd>{DIFFICULTY_LABELS[arrangement.difficulty]}</dd>
        </div>
        <div>
          <dt>Hands</dt>
          <dd>
            {handsDescription(arrangement.hands)}
            {arrangement.hands.length > 1 ? <span className="small muted"> (each hand can be practised alone)</span> : null}
          </dd>
        </div>
        <div>
          <dt>Key</dt>
          <dd>{arrangement.key.name}</dd>
        </div>
        <div>
          <dt>Time signature</dt>
          <dd>{timeSignatureText(arrangement)}</dd>
        </div>
        <div>
          <dt>Suggested tempo</dt>
          <dd>{tempoDescription(arrangement.tempo)}</dd>
        </div>
        <div>
          <dt>Length</dt>
          <dd>
            {measures} measures{arrangement.pickupTicks > 0 ? ' plus a pick-up' : ''}, {durationDescription(seconds)} at the suggested tempo
          </dd>
        </div>
        <div className="meta-wide">
          <dt>Skills practised</dt>
          <dd className="badges">
            {variant.skills.map((s) => (
              <span key={s} className="badge">
                {SKILL_LABELS[s]}
              </span>
            ))}
          </dd>
        </div>
      </dl>
      <div className="learning-note">
        <h3 className="small-heading">
          <Icon name="bulb" size={18} /> Learning note
        </h3>
        <p>{variant.learningNote}</p>
      </div>

      {record ? (
        <div className="variant-progress">
          <h3 className="small-heading">Your progress with this arrangement</h3>
          <p className="small muted">
            Practice time: {formatDuration(record.activeMs)}
            {resume ? ` · Last stopped in measure ${arrangement.measures[resume.measure]?.number ?? resume.measure + 1} (${formatDateTime(resume.at)})` : ''}
          </p>
          {played.length > 0 ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Mode</th>
                    <th scope="col">Runs</th>
                    <th scope="col">Played through</th>
                    <th scope="col">Best</th>
                  </tr>
                </thead>
                <tbody>
                  {played.map(({ mode, r }) => {
                    const best = r.bestAccuracy !== null ? `${formatPercent(r.bestAccuracy)} note accuracy` : r.bestScore !== null ? `Score ${r.bestScore}` : '–';
                    return (
                      <tr key={mode}>
                        <th scope="row">{MODE_LABELS[mode]}</th>
                        <td>{r.attempts}</td>
                        <td>{r.completions}</td>
                        <td>{best}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="small muted">Listening so far – play along in Wait for me mode when you are ready.</p>
          )}
        </div>
      ) : null}

      <div className="section">
        <NotationPreview
          arrangement={arrangement}
          hearLabel="Hear it"
          caption={`${song.title} – ${variant.label}, ${measures} measures.`}
        />
      </div>
    </section>
  );
}
