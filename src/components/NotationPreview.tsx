import { useEffect, useState, type ReactNode } from 'react';
import { playOnce, stopPlayback } from '../audio/preview';
import { useReducedMotion } from '../lib/motion';
import type { Arrangement } from '../music/types';
import { useSettings } from '../state/store';
import { Icon } from './Icon';
import { ScoreView } from './ScoreView';

/** Read-only sheet music with a "Hear it" button. Playback is a demonstration and is never scored. */
export function NotationPreview({ arrangement, caption, hearLabel = 'Hear it' }: { arrangement: Arrangement; caption?: ReactNode; hearLabel?: string }) {
  const settings = useSettings();
  const reduceMotion = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  const [noSound, setNoSound] = useState(false);

  useEffect(() => () => stopPlayback(), []);

  const toggle = async () => {
    if (playing) {
      stopPlayback();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    const ok = await playOnce(arrangement, () => setPlaying(false));
    if (!ok) {
      setPlaying(false);
      setNoSound(true);
    }
  };

  return (
    <figure className="illustration">
      <ScoreView
        arrangement={arrangement}
        scale={settings.notationScale}
        showFingering={settings.showFingering}
        showNoteNames={settings.showNoteNames}
        reduceMotion={reduceMotion}
      />
      <div className="illustration-bar">
        <button type="button" className="btn btn-sm" onClick={() => void toggle()} aria-pressed={playing}>
          <Icon name={playing ? 'stop' : 'listen'} />
          {playing ? 'Stop' : hearLabel}
        </button>
        {noSound ? <span className="small muted">Sound could not be started in this browser.</span> : null}
      </div>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}
