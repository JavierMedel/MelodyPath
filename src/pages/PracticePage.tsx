import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { PracticeWorkspace } from '../components/practice/PracticeWorkspace';
import { compileFailure, getArrangementEntry, getVariant, variantLabel, type ArrangementEntry } from '../content';
import { useUserSongs } from '../content/userSongs';
import type { PracticeOptions, SessionResult } from '../engine/session';
import { isSpecificRequest, practiceOptionsFromQuery } from '../lib/practiceQuery';
import { Link } from '../components/Link';
import { useDocumentTitle } from '../lib/title';
import { store, useAppState } from '../state/store';
import { NotFoundPage } from './NotFoundPage';

export function PracticePage({ arrangementId, query }: { arrangementId: string; query: URLSearchParams }) {
  useUserSongs();
  const found = getVariant(arrangementId);
  const entry = useMemo(() => (found ? getArrangementEntry(arrangementId) : null), [arrangementId, found]);
  useDocumentTitle(found ? `Practise: ${found.song.title}` : 'Song not found');
  if (!found) return <NotFoundPage what="song" />;
  if (!entry) {
    const reason = compileFailure(found.variant.source.id);
    return (
      <div className="page page-narrow">
        <Link to={`/songs/${found.song.id}`} className="breadcrumb">
          <Icon name="chevronLeft" />
          {found.song.title}
        </Link>
        <h1 tabIndex={-1} data-page-title>
          This arrangement could not be loaded
        </h1>
        <p>The music data for this arrangement is invalid{reason ? ` (${reason})` : ''}. The other songs still work.</p>
      </div>
    );
  }
  return <SongPractice entry={entry} query={query} />;
}

function SongPractice({ entry, query }: { entry: ArrangementEntry; query: URLSearchParams }) {
  const { song, variant, arrangement } = entry;
  const { settings, progress } = useAppState();
  // Read once: the workspace owns the options after it starts.
  const [initialOptions] = useState<Partial<PracticeOptions>>(() => ({
    mode: settings.defaultMode,
    countInBars: settings.countInBars,
    tolerance: settings.tolerance,
    playOtherHand: settings.playOtherHand,
    ...practiceOptionsFromQuery(arrangement, query),
  }));
  const [resume] = useState(() => (isSpecificRequest(query) ? null : (progress.songs[arrangement.id]?.lastPosition ?? null)));
  const sessionTitle = `${song.title} – ${variant.label}`;

  const onRecord = (result: SessionResult) => {
    store.recordPractice({ kind: 'song', refId: arrangement.id, title: sessionTitle, arrangementId: arrangement.id, result });
  };

  return (
    <PracticeWorkspace
      arrangement={arrangement}
      title={song.title}
      subtitle={`${song.composer} · ${variantLabel(variant)}`}
      backTo={`/songs/${song.id}?v=${encodeURIComponent(variant.id)}`}
      backLabel={song.title}
      initialOptions={initialOptions}
      resume={resume}
      onDismissResume={() => store.clearLastPosition(arrangement.id)}
      onRecord={onRecord}
    />
  );
}
