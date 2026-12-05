import { TOLERANCE_PRESETS, toleranceMs, type ToleranceLevel } from '../../engine/rhythm';
import type { PracticeOptions } from '../../engine/session';
import { microphone, midi, useMicStatus, useMidiStatus } from '../../input/devices';
import type { Arrangement } from '../../music/types';
import type { Settings } from '../../state/schema';
import { store, useSettings } from '../../state/store';
import { Icon } from '../Icon';
import { Dialog, SegmentedControl, SettingRow, Switch } from '../ui';
import { bpmFromPercent, MAX_SPEED_PCT, MIN_SPEED_PCT, speedPercent } from './model';

interface OptionsDialogProps {
  open: boolean;
  onClose: () => void;
  arrangement: Arrangement;
  options: PracticeOptions;
  onChange: (patch: Partial<PracticeOptions>) => void;
}

type RepeatChoice = '2' | '3' | '4' | '5' | 'loop';
type GapChoice = '0' | '1.5' | '3';

/** Mode-specific practice options plus the most-used display settings. */
export function OptionsDialog({ open, onClose, arrangement, options, onChange }: OptionsDialogProps) {
  const settings = useSettings();
  const micStatus = useMicStatus();
  const midiStatus = useMidiStatus();
  const mode = options.mode;
  const timed = mode === 'rhythm' || mode === 'section';
  const twoHands = arrangement.hands.length > 1;
  const msPerBeat = 60000 / options.tempoBpm;
  const speedPct = speedPercent(arrangement, options.tempoBpm);
  const display = (patch: Partial<Settings>) => store.updateSettings(patch);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Practice options"
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div className="option-grid">
        <SettingRow title="Playback speed" hint={`Adjust between ${MIN_SPEED_PCT}% and ${MAX_SPEED_PCT}% of the suggested ${arrangement.tempo.bpm} BPM.`}>
          {({ labelId, hintId }) => (
            <div className="range-field">
              <input
                type="range"
                className="range"
                min={MIN_SPEED_PCT}
                max={MAX_SPEED_PCT}
                step={5}
                value={speedPct}
                aria-labelledby={labelId}
                aria-describedby={hintId}
                aria-valuetext={`${speedPct}%, ${options.tempoBpm} BPM`}
                onChange={(e) => onChange({ tempoBpm: bpmFromPercent(arrangement, Number(e.target.value)) })}
              />
              <span className="range-value" aria-hidden="true">
                {speedPct}%
              </span>
            </div>
          )}
        </SettingRow>
        {mode !== 'wait' ? (
          <SettingRow title="Count-in" hint="Metronome clicks before the music starts.">
            {() => (
              <SegmentedControl
                label="Count-in"
                value={String(options.countInBars) as '0' | '1' | '2'}
                options={[
                  { value: '0', label: 'Off' },
                  { value: '1', label: '1 bar' },
                  { value: '2', label: '2 bars' },
                ]}
                onChange={(v) => onChange({ countInBars: Number(v) as 0 | 1 | 2 })}
              />
            )}
          </SettingRow>
        ) : null}
        {mode !== 'wait' ? (
          <SettingRow title="Metronome" hint="A click on every beat while the music plays.">
            {({ labelId, hintId }) => (
              <Switch checked={options.metronome} onChange={(metronome) => onChange({ metronome })} labelledBy={labelId} describedBy={hintId} />
            )}
          </SettingRow>
        ) : null}
        {timed ? (
          <SettingRow
            title="Timing window"
            hint={`A note counts if it is within ±${toleranceMs(options.tolerance, msPerBeat)} ms of the beat at this tempo. Relaxed suits beginners.`}
          >
            {() => (
              <SegmentedControl<ToleranceLevel>
                label="Timing window"
                value={options.tolerance}
                options={(Object.keys(TOLERANCE_PRESETS) as ToleranceLevel[]).map((level) => ({
                  value: level,
                  label: TOLERANCE_PRESETS[level].label,
                  title: `±${toleranceMs(level, msPerBeat)} ms`,
                }))}
                onChange={(tolerance) => onChange({ tolerance })}
              />
            )}
          </SettingRow>
        ) : null}
        {twoHands && options.hands !== 'both' && mode !== 'listen' ? (
          <SettingRow title="Play the other hand for me" hint="You hear the part you are not practising. It is never scored.">
            {({ labelId, hintId }) => (
              <Switch
                checked={options.playOtherHand}
                onChange={(playOtherHand) => onChange({ playOtherHand })}
                labelledBy={labelId}
                describedBy={hintId}
              />
            )}
          </SettingRow>
        ) : null}
        {mode === 'section' ? (
          <>
            <SettingRow title="Repetitions" hint="How many times the section plays before the result is shown.">
              {() => (
                <SegmentedControl<RepeatChoice>
                  label="Repetitions"
                  value={options.repeats === null ? 'loop' : (String(Math.min(5, Math.max(2, options.repeats))) as RepeatChoice)}
                  options={[
                    { value: '2', label: '2' },
                    { value: '3', label: '3' },
                    { value: '4', label: '4' },
                    { value: '5', label: '5' },
                    { value: 'loop', label: 'Until I stop' },
                  ]}
                  onChange={(v) => onChange({ repeats: v === 'loop' ? null : Number(v) })}
                />
              )}
            </SettingRow>
            <SettingRow title="Pause between repetitions" hint="Time to reset your hands before the next count-in.">
              {() => (
                <SegmentedControl<GapChoice>
                  label="Pause between repetitions"
                  value={options.gapSec === 0 ? '0' : options.gapSec >= 3 ? '3' : '1.5'}
                  options={[
                    { value: '0', label: 'None' },
                    { value: '1.5', label: '1.5 s' },
                    { value: '3', label: '3 s' },
                  ]}
                  onChange={(v) => onChange({ gapSec: Number(v) })}
                />
              )}
            </SettingRow>
          </>
        ) : null}
        {mode !== 'section' ? (
          <SettingRow title="Loop selected section" hint="Keep repeating the chosen measures until you press Stop.">
            {({ labelId, hintId }) => {
              const checked = options.loopSection || (mode === 'listen' && options.loopListen);
              return (
                <Switch
                  checked={checked}
                  onChange={(loop) => onChange(mode === 'listen' ? { loopSection: loop, loopListen: loop } : { loopSection: loop })}
                  labelledBy={labelId}
                  describedBy={hintId}
                />
              );
            }}
          </SettingRow>
        ) : null}

        <h3 className="small muted" style={{ margin: '14px 0 2px' }}>
          Display &amp; Input
        </h3>
        <SettingRow title="Sheet music layout" hint="Scrolling glides notes across a fixed playhead; Paged shows multiple lines.">
          {() => (
            <SegmentedControl<Settings['scoreView']>
              label="Sheet music layout"
              value={settings.scoreView}
              options={[
                { value: 'scroll', label: 'Scrolling' },
                { value: 'page', label: 'Paged' },
              ]}
              onChange={(scoreView) => display({ scoreView })}
            />
          )}
        </SettingRow>
        <SettingRow title="Visual hints" hint="Blue upcoming notes and target highlights on the keyboard.">
          {({ labelId, hintId }) => (
            <Switch
              checked={settings.showVisualHints}
              onChange={(showVisualHints) => display({ showVisualHints })}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>
        <SettingRow title="Note names on the music" hint="Small letter names under each note.">
          {({ labelId, hintId }) => (
            <Switch
              checked={settings.showNoteNames}
              onChange={(showNoteNames) => display({ showNoteNames })}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>
        <SettingRow title="Finger numbers" hint="Where the arrangement suggests them.">
          {({ labelId, hintId }) => (
            <Switch
              checked={settings.showFingering}
              onChange={(showFingering) => display({ showFingering })}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>
        <SettingRow title="Music size">
          {() => (
            <SegmentedControl<Settings['notationScale']>
              label="Music size"
              value={settings.notationScale}
              options={[
                { value: 'small', label: 'Small' },
                { value: 'medium', label: 'Medium' },
                { value: 'large', label: 'Large' },
              ]}
              onChange={(notationScale) => display({ notationScale })}
            />
          )}
        </SettingRow>
        <SettingRow title="Key labels">
          {() => (
            <SegmentedControl<Settings['keyLabels']>
              label="Key labels"
              value={settings.keyLabels}
              options={[
                { value: 'none', label: 'None' },
                { value: 'notes', label: 'Note names' },
                { value: 'computer', label: 'Computer keys' },
              ]}
              onChange={(keyLabels) => display({ keyLabels })}
            />
          )}
        </SettingRow>
        <SettingRow title="MIDI keyboard" hint={midiStatus.message}>
          {() =>
            midi.supported ? (
              <button
                type="button"
                className={`btn btn-sm ${midiStatus.state === 'ready' ? 'btn-primary' : ''}`}
                disabled={midiStatus.state === 'requesting'}
                onClick={() => (midiStatus.state === 'ready' ? midi.disconnect() : void midi.connect())}
              >
                <Icon name="midi" size={16} />
                {midiStatus.state === 'ready' ? 'Disconnect MIDI' : 'Connect MIDI'}
              </button>
            ) : (
              <span className="small muted">Unavailable</span>
            )
          }
        </SettingRow>
        <SettingRow title="Acoustic piano microphone" hint={micStatus.message}>
          {() =>
            microphone.supported ? (
              <button
                type="button"
                className={`btn btn-sm ${micStatus.state === 'listening' ? 'btn-primary' : ''}`}
                disabled={micStatus.state === 'requesting'}
                onClick={() => (micStatus.state === 'listening' ? microphone.disconnect() : void microphone.connect())}
              >
                <Icon name={micStatus.state === 'listening' ? 'micOff' : 'mic'} size={16} />
                {micStatus.state === 'listening' ? 'Stop microphone' : 'Enable microphone'}
              </button>
            ) : (
              <span className="small muted">Unavailable</span>
            )
          }
        </SettingRow>
      </div>
    </Dialog>
  );
}
