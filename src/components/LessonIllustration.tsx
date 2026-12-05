import { useMemo } from 'react';
import { compileCached } from '../content';
import type { Illustration } from '../content/types';
import { useInputActivity } from '../input/inputRouter';
import type { ArrangementSource } from '../music/compile';
import { FingersIllustration } from './FingersIllustration';
import { NotationPreview } from './NotationPreview';
import { PianoKeyboard } from './PianoKeyboard';

/** A lesson's illustration: a marked keyboard, a short piece of notation or the finger numbers. */
export function LessonIllustration({ illustration }: { illustration: Illustration }) {
  switch (illustration.kind) {
    case 'keyboard':
      return (
        <KeyboardFigure low={illustration.low} high={illustration.high} marks={illustration.marks} showLabels={illustration.showLabels} caption={illustration.caption} />
      );
    case 'notation':
      return <NotationFigure music={illustration.music} caption={illustration.caption} />;
    case 'fingers':
      return (
        <figure className="illustration">
          <FingersIllustration />
          <figcaption>{illustration.caption}</figcaption>
        </figure>
      );
  }
}

function KeyboardFigure({
  low,
  high,
  marks,
  showLabels,
  caption,
}: {
  low: number;
  high: number;
  marks: { midi: number; label?: string }[];
  showLabels?: boolean;
  caption: string;
}) {
  const { active } = useInputActivity();
  const markMap = useMemo(() => new Map(marks.map((m) => [m.midi, m.label ?? 'â—'])), [marks]);
  return (
    <figure className="illustration">
      <div className="illustration-keys">
        <PianoKeyboard
          low={low}
          high={high}
          active={active}
          marks={markMap}
          labels={showLabels ? 'notes' : 'none'}
          whiteKeyPx={32}
          label="Illustration keyboard â€“ you can play it"
        />
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function NotationFigure({ music, caption }: { music: ArrangementSource; caption: string }) {
  const arrangement = useMemo(() => compileCached(music), [music]);
  if (!arrangement) {
    return (
      <figure className="illustration">
        <p className="score-error">This example could not be displayed.</p>
        <figcaption>{caption}</figcaption>
      </figure>
    );
  }
  return <NotationPreview arrangement={arrangement} caption={caption} />;
}