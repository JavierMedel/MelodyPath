/**
 * Practice Hub (/practice): focused launchpad for hands-on sessions –
 * resume your latest song, launch curated warm-up drills, check MIDI/microphone
 * readiness, or jump straight into the Free Play studio.
 */
import { Icon } from '../components/Icon';
import { Link } from '../components/Link';
import { PracticeSectionTabs } from '../components/SectionTabs';
import { PageTitle } from '../components/ui';
import { songs } from '../content';
import { useUserSongs } from '../content/userSongs';
import { midi, useMicStatus, useMidiStatus } from '../input/devices';
import { formatDuration, formatPercent } from '../lib/format';
import { dailyGoalStatus, recentSongsList, songProgressInfo } from '../lib/gamification';
import { practisedArrangements, recentSong, totalActiveMs } from '../lib/progress';
import { useDocumentTitle } from '../lib/title';
import { DIFFICULTY_LABELS } from '../music/types';
import { useAppState } from '../state/store';

export function PracticeHubPage() {
  useDocumentTitle('Practice');
  const { progress, settings } = useAppState();
  const midiStatus = useMidiStatus();
  const micStatus = useMicStatus();
  const userSongs = useUserSongs();
  const allCatalog = [...userSongs, ...songs];
  const goal = dailyGoalStatus(progress, settings);
  const recent = recentSong(progress);
  const recentSongs = recentSongsList(progress, allCatalog, 4);
  const practised = practisedArrangements(progress, userSongs);
  const starterSong = recent?.song ?? songs[0];
  const starterArrangementId = recent?.arrangementId ?? starterSong?.variants[0]?.id;
  const starterVariant = starterSong?.variants.find((v) => v.id === starterArrangementId) ?? starterSong?.variants[0];
  const totalMs = totalActiveMs(progress);

  const midiDevice = midiStatus.devices.find((d) => d.connected);
  const midiConnected = midiStatus.state === 'ready' && Boolean(midiDevice);
  const micListening = micStatus.state === 'listening';

  return (
    <div className="page">
      <PracticeSectionTabs current="sessions" />

      <header className="page-header">
        <p className="eyebrow">Practice Studio</p>
        <PageTitle>Practice</PageTitle>
        <p>Pick up your current piece, run a focused drill, or play freely with live notation and feedback.</p>
      </header>

      {/* Primary quick-launch card */}
      <section className="card card-hero" aria-label="Quick start practice">
        <div className="home-hero-meta">
          <span className={`badge ${goal.met ? 'badge-green' : 'badge-amber'}`}>
            <Icon name={goal.met ? 'check' : 'target'} />
            Today: {formatDuration(goal.todayMs)} / {settings.dailyGoalMinutes} min
          </span>
          {midiConnected ? (
            <span className="badge badge-green">
              <Icon name="midi" />
              MIDI ready{midiDevice ? `: ${midiDevice.name}` : ''}
            </span>
          ) : micListening ? (
            <span className="badge badge-teal">
              <Icon name="mic" />
              Microphone listening
            </span>
          ) : (
            <span className="badge">
              <Icon name="piano" />
              On-screen &amp; keyboard ready
            </span>
          )}
        </div>
        <p className="eyebrow">{recent ? 'Pick up where you left off' : 'Suggested first session'}</p>
        <h2 className="card-title">{starterSong ? starterSong.title : 'Open a song to practise'}</h2>
        {starterSong && starterVariant ? (
          <>
            <p className="muted">
              {starterSong.composer} · {DIFFICULTY_LABELS[starterVariant.source.difficulty]} · {starterVariant.extentLabel}
            </p>
            <div className="btn-row">
              <Link to={`/practice/${starterVariant.id}`} className="btn btn-primary btn-lg">
                <Icon name="play" />
                {recent ? 'Resume practice' : 'Start practising'}
              </Link>
              <Link to={`/practice/${starterVariant.id}?mode=rhythm`} className="btn">
                <Icon name="metronome" />
                Performance mode
              </Link>
              <Link to="/free-play" className="btn btn-ghost">
                <Icon name="piano" />
                Open Free Play
              </Link>
            </div>
          </>
        ) : (
          <div className="btn-row">
            <Link to="/songs" className="btn btn-primary btn-lg">
              Browse songs
            </Link>
          </div>
        )}
      </section>

      {/* Practice modes & drills */}
      <section className="section" aria-labelledby="practice-modes-heading">
        <h2 id="practice-modes-heading">Practice tools</h2>
        <div className="practice-hub-grid">
          <Link to="/free-play" className="card card-link">
            <div className="motivation-icon">
              <Icon name="piano" />
            </div>
            <h3 className="card-title">Free Play Studio</h3>
            <p className="small muted">
              Play any notes on touch, computer keyboard, MIDI, or acoustic mic and see them live on the grand staff.
            </p>
            <span className="text-link">
              Launch Free Play <Icon name="chevronRight" />
            </span>
          </Link>

          <Link to="/learn" className="card card-link">
            <div className="motivation-icon is-green">
              <Icon name="compass" />
            </div>
            <h3 className="card-title">Guided Lesson Drills</h3>
            <p className="small muted">
              Short structured exercises for keyboard landmarks, finger numbers, bass clef, rhythm, and hands together.
            </p>
            <span className="text-link">
              View learning path <Icon name="chevronRight" />
            </span>
          </Link>

          <Link to="/songs" className="card card-link">
            <div className="motivation-icon is-amber">
              <Icon name="songs" />
            </div>
            <h3 className="card-title">Song Repertoire &amp; Imports</h3>
            <p className="small muted">
              Practise built-in arrangements with scrolling sheet music or import your own MIDI and MusicXML files.
            </p>
            <span className="text-link">
              Open song library <Icon name="chevronRight" />
            </span>
          </Link>
        </div>
      </section>

      {/* Recently practised songs */}
      {recentSongs.length > 0 ? (
        <section className="section" aria-labelledby="recent-practice-heading">
          <div className="section-head">
            <h2 id="recent-practice-heading">Recently practised</h2>
            <Link to="/songs" className="text-link">
              All songs <Icon name="chevronRight" />
            </Link>
          </div>
          <div className="song-shelf-grid">
            {recentSongs.map((song) => {
              const info = songProgressInfo(progress, song);
              const latestVariant =
                practised.find((p) => p.song.id === song.id)?.variant ?? song.variants[0];
              return (
                <div key={song.id} className="card song-mini-card">
                  <div className="song-card-head">
                    <div>
                      <strong className="block">{song.title}</strong>
                      <span className="small muted">
                        {song.composer} · {DIFFICULTY_LABELS[latestVariant.source.difficulty]}
                      </span>
                    </div>
                    {info.bestAccuracy !== null ? (
                      <span className="badge badge-teal">{formatPercent(info.bestAccuracy)}</span>
                    ) : null}
                  </div>
                  <div className="song-progress-row">
                    <div className="song-progress-label">
                      <span>{info.percent >= 100 ? 'Completed' : `${info.percent}% progress`}</span>
                      <span>
                        {info.completedVariants}/{info.totalVariants} arrangements
                      </span>
                    </div>
                    <div className={`progress progress-sm${info.percent >= 100 ? ' progress-green' : ''}`}>
                      <span style={{ width: `${info.percent}%` }} />
                    </div>
                  </div>
                  <div className="btn-row">
                    <Link to={`/practice/${latestVariant.id}`} className="btn btn-primary btn-sm">
                      <Icon name="play" /> Practise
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

      {/* Input connection strip */}
      <section className="section" aria-labelledby="input-readiness-heading">
        <h2 id="input-readiness-heading">Instrument &amp; audio setup</h2>
        <div className="card practice-device-row">
          <div>
            <strong>
              {midiConnected
                ? `MIDI connected (${midiDevice?.name ?? 'keyboard'})`
                : micListening
                  ? 'Acoustic microphone active'
                  : 'Virtual piano & computer keyboard'}
            </strong>
            <p className="small muted" style={{ margin: '2px 0 0' }}>
              {midi.supported
                ? 'Connect a USB/Bluetooth MIDI keyboard or use your microphone for an acoustic piano.'
                : 'Use touch, mouse, computer keyboard, or microphone pitch detection for an acoustic piano.'}
              {totalMs > 0 ? ` Total logged practice: ${formatDuration(totalMs)}.` : ''}
            </p>
          </div>
          <div className="btn-row">
            {midi.supported && !midiConnected ? (
              <button type="button" className="btn btn-sm" onClick={() => void midi.connect()}>
                <Icon name="midi" /> Connect MIDI
              </button>
            ) : null}
            <Link to="/settings" className="btn btn-sm btn-ghost">
              <Icon name="sliders" /> Audio &amp; input settings
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
