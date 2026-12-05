import { MODE_LABELS, type PracticeMode, type PracticeOptions } from '../../engine/session';
import { handOptions, type HandsOption } from '../../music/timeline';
import type { Arrangement } from '../../music/types';
import { Icon, type IconName } from '../Icon';
import { SegmentedControl } from '../ui';
import { HAND_LABELS, rangeLabel, tempoLimits } from './model';

const MODE_ICONS: Record<PracticeMode, IconName> = {
  listen: 'listen',
  wait: 'target',
  rhythm: 'metronome',
  section: 'repeat',
};

const SHORT_HANDS: Record<HandsOption, string> = { both: 'Both', right: 'Right', left: 'Left' };

interface PracticeToolbarProps {
  arrangement: Arrangement;
  options: PracticeOptions;
  modes: readonly PracticeMode[];
  lockedHands: boolean;
  onMode: (mode: PracticeMode) => void;
  onChange: (patch: Partial<PracticeOptions>) => void;
  onOpenRange: () => void;
  onOpenOptions: () => void;
}

export function PracticeToolbar({ arrangement, options, modes, lockedHands, onMode, onChange, onOpenRange, onOpenOptions }: PracticeToolbarProps) {
  const base = arrangement.tempo.bpm;
  const { min, max, step } = tempoLimits(arrangement);
  const bpm = options.tempoBpm;
  const percent = Math.round((bpm / base) * 100);
  const hands = handOptions(arrangement);
  const setTempo = (value: number) => onChange({ tempoBpm: Math.min(max, Math.max(min, value)) });

  return (
    <div className="ws-toolbar" role="toolbar" aria-label="Practice settings">
      {modes.length > 1 ? (
        <SegmentedControl<PracticeMode>
          label="Practice mode"
          value={options.mode}
          options={modes.map((m) => ({ value: m, label: MODE_LABELS[m], icon: MODE_ICONS[m] }))}
          onChange={onMode}
        />
      ) : (
        <span className="badge badge-teal">
          <Icon name={MODE_ICONS[options.mode]} /> {MODE_LABELS[options.mode]}
        </span>
      )}

      {hands.length > 1 && !lockedHands ? (
        <SegmentedControl<HandsOption>
          label="Hands"
          value={options.hands}
          options={hands.map((h) => ({ value: h, label: SHORT_HANDS[h], title: HAND_LABELS[h] }))}
          onChange={(h) => onChange({ hands: h })}
        />
      ) : (
        <span className="badge">
          <Icon name="hands" /> {HAND_LABELS[options.hands]}
        </span>
      )}

      <div className="tempo-control" role="group" aria-label="Tempo">
        <button
          type="button"
          className="btn btn-icon btn-sm"
          aria-label="Slower"
          disabled={bpm <= min}
          onClick={() => setTempo(bpm - step)}
        >
          <Icon name="minus" />
        </button>
        <output aria-live="polite" title={`Suggested tempo: ${base} BPM`}>
          {bpm} BPM
          <span className="visually-hidden">, {percent}% of the suggested tempo</span>
        </output>
        <button
          type="button"
          className="btn btn-icon btn-sm"
          aria-label="Faster"
          disabled={bpm >= max}
          onClick={() => setTempo(bpm + step)}
        >
          <Icon name="plus" />
        </button>
        {bpm !== base ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setTempo(base)} title="Back to the suggested tempo">
            {percent}%
          </button>
        ) : null}
      </div>

      {options.mode !== 'wait' ? (
        <button
          type="button"
          className="btn btn-icon"
          aria-pressed={options.metronome}
          aria-label="Metronome"
          title="Metronome"
          onClick={() => onChange({ metronome: !options.metronome })}
        >
          <Icon name="metronome" />
        </button>
      ) : null}

      <button type="button" className="btn" onClick={onOpenRange} aria-haspopup="dialog">
        <Icon name="range" />
        <span className="visually-hidden">Measures: </span>
        {rangeLabel(arrangement, options.fromMeasure, options.toMeasure)}
      </button>

      <button type="button" className="btn btn-ghost" onClick={onOpenOptions} aria-haspopup="dialog">
        <Icon name="sliders" /> Options
      </button>
    </div>
  );
}
