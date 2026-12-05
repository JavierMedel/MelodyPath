import { useMidiStatus } from '../../input/devices';
import type { InputSource } from '../../input/hub';
import { SOURCE_LABELS, useInputActivity } from '../../input/inputRouter';
import { Icon, type IconName } from '../Icon';

const SOURCE_ICONS: Record<InputSource, IconName> = {
  touch: 'touch',
  keyboard: 'keyboard',
  midi: 'midi',
  mic: 'listen',
};

/** Which input the learner is using, with a dot that lights while keys are held. */
export function InputIndicator() {
  const { active, lastSource } = useInputActivity();
  const midiStatus = useMidiStatus();
  const midiReady = midiStatus.state === 'ready' && midiStatus.devices.some((d) => d.connected);
  const source: InputSource | null = lastSource ?? (midiReady ? 'midi' : null);
  const label = source ? SOURCE_LABELS[source] : 'Touch, keys or MIDI';
  return (
    <span className={`input-indicator${active.size > 0 ? ' is-active' : ''}`}>
      <span className="dot" aria-hidden="true" />
      {source ? <Icon name={SOURCE_ICONS[source]} size={16} /> : null}
      <span>
        <span className="visually-hidden">Input: </span>
        {label}
      </span>
    </span>
  );
}
