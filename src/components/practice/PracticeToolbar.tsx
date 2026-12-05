import { MODE_LABELS, type PracticeMode, type PracticeOptions } from '../../engine/session';
import { handOptions, type HandsOption } from '../../music/timeline';
import type { Arrangement } from '../../music/types';
import type { Settings } from '../../state/schema';
import { Icon, type IconName } from '../Icon';
import { SegmentedControl } from '../ui';
import { bpmFromPercent, HAND_LABELS, MAX_SPEED_PCT, MIN_SPEED_PCT, rangeLabel, speedPercent, tempoLimits } from './model';

const MODE_ICONS: Record<PracticeMode, IconName> = {
  listen: 'listen',
  wait: 'target',
  rhythm: 'metronome',
  section: 'repeat',
};

const MODE_TITLES: Record<PracticeMode, string> = {
  listen: 'Listen to the piece with scrolling notation',
  wait: 'Practice Mode – pauses until you play the right note or chord',
  rhythm: 'Performance Mode – scrolls continuously in time and scores accuracy & rhythm',
  section: 'Section Loop – repeat a selected passage with pass-by-pass scores',
};

const SHORT_HANDS: Record<HandsOption, string> = { both: 'Both', right: 'Right', left: 'Left' };

interface PracticeToolbarProps {
  arrangement: Arrangement;
  options: PracticeOptions;
  modes: readonly PracticeMode[];
  lockedHands: boolean;
  scoreView: Settings['scoreView'];
  showVisualHints: boolean;
  onMode: (mode: PracticeMode) => void;
  onChange: (patch: Partial<PracticeOptions>) => void;
  onScoreView: (view: Settings['scoreView']) => void;
  onToggleHints: () => void;
  onOpenRange: () => void;
  onOpenOptions: () => void;
}

export function PracticeToolbar({
  arrangement,
  options,
  modes,
  lockedHands,
  scoreView,
  showVisualHints,
  onMode,
  onChange,
  onScoreView,
  onToggleHints,
  onOpenRange,
  onOpenOptions,
}: PracticeToolbarProps) {
  const base = arrangement.tempo.bpm;
  const { min, max, step } = tempoLimits(arrangement);
  const bpm = options.tempoBpm;
  const percent = speedPercent(arrangement, bpm);
  const hands = handOptions(arrangement);
  const setTempo = (value: number) => onChange({ tempoBpm: Math.min(max, Math.max(min, value)) });

  return (
    <div className="ws-toolbar" role="toolbar" aria-label="Practice settings">
      {modes.length > 1 ? (
        <SegmentedControl<PracticeMode>
          label="Practice mode"
          value={options.mode}
          options={modes.map((m) => ({ value: m, label: MODE_LABELS[m], icon: MODE_ICONS[m], title: MODE_TITLES[m] }))}
          onChange={onMode}
        />
      ) : (
        <span className="badge badge-teal" title={MODE_TITLES[options.mode]}>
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

      <div className="tempo-control" role="group" aria-label="Playback speed">
        <button
          type="button"
          className="btn btn-icon btn-sm"
          aria-label="Slower"
          disabled={bpm <= min}
          onClick={() => setTempo(bpm - step)}
        >
          <Icon name="minus" />
        </button>
        <input
          type="range"
          className="range tempo-slider"
          min={MIN_SPEED_PCT}
          max={MAX_SPEED_PCT}
          step={5}
          value={percent}
          aria-label="Playback speed percentage"
          aria-valuetext={`${percent}%, ${bpm} BPM`}
          onChange={(e) => setTempo(bpmFromPercent(arrangement, Number(e.target.value)))}
        />
        <output aria-live="polite" title={`Suggested tempo: ${base} BPM`}>
          {percent}% <span className="tempo-bpm">({bpm})</span>
          <span className="visually-hidden"> of suggested tempo, {bpm} BPM</span>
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
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setTempo(base)} title="Reset to 100% tempo">
            100%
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

      <SegmentedControl<Settings['scoreView']>
        label="Sheet music layout"
        value={scoreView}
        options={[
          { value: 'scroll', label: 'Scroll', icon: 'scroll', title: 'Animated scrolling sheet music' },
          { value: 'page', label: 'Page', icon: 'score', title: 'Traditional paged sheet music' },
        ]}
        onChange={onScoreView}
      />

      {options.mode !== 'listen' ? (
        <button
          type="button"
          className={`btn btn-sm ${showVisualHints ? '' : 'btn-ghost'}`}
          aria-pressed={showVisualHints}
          title={showVisualHints ? 'Hide upcoming & key visual hints' : 'Show upcoming & key visual hints'}
          onClick={onToggleHints}
        >
          <Icon name="bulb" size={16} />
          <span className="toolbar-label">Hints</span>
        </button>
      ) : null}

      <button type="button" className="btn" onClick={onOpenRange} aria-haspopup="dialog">
        <Icon name="range" />
        <span className="visually-hidden">Measures: </span>
        {rangeLabel(arrangement, options.fromMeasure, options.toMeasure)}
      </button>

      {options.mode !== 'section' ? (
        <button
          type="button"
          className={`btn btn-sm ${options.loopSection || (options.mode === 'listen' && options.loopListen) ? 'btn-primary' : 'btn-ghost'}`}
          aria-pressed={options.loopSection || (options.mode === 'listen' && options.loopListen)}
          title={
            options.loopSection || (options.mode === 'listen' && options.loopListen)
              ? 'Looping selected section (click to play once)'
              : 'Repeat and loop the selected section'
          }
          onClick={() => {
            const next = !(options.loopSection || (options.mode === 'listen' && options.loopListen));
            onChange(options.mode === 'listen' ? { loopSection: next, loopListen: next } : { loopSection: next });
          }}
        >
          <Icon name="repeat" size={16} />
          <span className="toolbar-label">Loop</span>
        </button>
      ) : null}

      <button type="button" className="btn btn-ghost" onClick={onOpenOptions} aria-haspopup="dialog">
        <Icon name="sliders" /> Options
      </button>
    </div>
  );
}
