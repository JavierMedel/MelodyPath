import { Icon } from '../components/Icon';
import { Link } from '../components/Link';
import { ProfileSectionTabs } from '../components/SectionTabs';
import { PageTitle } from '../components/ui';
import { songs, variantLabel } from '../content';
import { LICENCE_LINKS, ORIGINAL_WORK, SOFTWARE_CREDITS } from '../content/credits';
import { useDocumentTitle } from '../lib/title';

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <Icon name="external" size={14} className="inline-icon" />
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

export function CreditsPage() {
  useDocumentTitle('Credits and sources');
  return (
    <div className="page credits-page">
      <ProfileSectionTabs current="credits" />
      <header className="page-header">
        <PageTitle>Credits and sources</PageTitle>
        <p className="lead">Where the music, sounds and software in MelodyPath come from, and the licences they are used under.</p>
      </header>

      <section className="section" aria-labelledby="credits-original">
        <h2 id="credits-original">Made for MelodyPath</h2>
        <dl className="credit-list">
          {ORIGINAL_WORK.map((item) => (
            <div key={item.title} className="credit-item">
              <dt>{item.title}</dt>
              <dd>{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="section" aria-labelledby="credits-music">
        <h2 id="credits-music">Music</h2>
        <p className="muted">
          A composition, a printed edition, a digital transcription and a recording each have their own rights. The notes below say which of
          these applies to each piece.
        </p>
        {songs.length === 0 ? (
          <p className="muted">No songs are installed.</p>
        ) : (
          <ul className="list-plain credit-songs">
            {songs.map((song) => (
              <li key={song.id} className="card credit-song">
                <h3 className="credit-song-title">
                  <Link to={`/songs/${song.id}`}>{song.title}</Link>
                </h3>
                <p className="small muted">
                  {song.composer} ({song.composerDates}) · {song.work}, {song.year}
                </p>
                <dl className="rights-list">
                  <dt>Composition</dt>
                  <dd>{song.rights.composition}</dd>
                  <dt>In this app</dt>
                  <dd>
                    {song.rights.arrangement}
                    <ul className="list-plain small">
                      {song.variants.map((v) => (
                        <li key={v.id}>{variantLabel(v)}</li>
                      ))}
                    </ul>
                  </dd>
                  {song.rights.references.length > 0 ? (
                    <>
                      <dt>Checked against</dt>
                      <dd>
                        <ul className="reference-list">
                          {song.rights.references.map((r) => (
                            <li key={r.url}>
                              <ExternalLink href={r.url}>{r.label}</ExternalLink>
                              <span className="small muted block">{r.note}</span>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </>
                  ) : null}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section" aria-labelledby="credits-software">
        <h2 id="credits-software">Software and fonts</h2>
        <ul className="list-plain credit-software">
          {SOFTWARE_CREDITS.map((c) => (
            <li key={c.name} className="card">
              <h3 className="credit-song-title">{c.name}</h3>
              <p>{c.use}</p>
              <p className="small muted">{c.copyright}</p>
              <p className="small credit-links">
                {LICENCE_LINKS[c.licence] ? <ExternalLink href={LICENCE_LINKS[c.licence]}>{c.licence}</ExternalLink> : c.licence}
                <span aria-hidden="true"> · </span>
                <ExternalLink href={c.url}>Project page</ExternalLink>
              </p>
            </li>
          ))}
        </ul>
        <p className="small">
          The full licence texts ship with the app:{' '}
          <a href="./third-party-licenses.txt" target="_blank" rel="noopener">
            third-party licences (plain text)
          </a>
          .
        </p>
      </section>
    </div>
  );
}
