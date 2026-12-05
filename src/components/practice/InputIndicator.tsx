import { useMicStatus, useMidiStatus } from '../../input/devices';
import type { InputSource } from '../../input/hub';
import { SOURCE_LABELS, useInputActivity } from '../../input/inputRouter';
import { Icon, type IconName } from '../Icon';

const SOURCE_ICONS: Record<InputSource, IconName> = {
  touch: 'touch',
  keyboard: 'keyboard',
  midi: 'midi',
  mic: 'mic',
};

/** Which input the learner is using, with a dot that lights while keys are held. */
export function InputIndicator() {
  const { active, lastSource } = useInputActivity();
  const midiStatus = useMidiStatus();
  const micStatus = useMicStatus();
  const midiReady = midiStatus.state === 'ready' && midiStatus.devices.some((d) => d.connected);
  const micReady = micStatus.state === 'listening';
  const source: InputSource | null = lastSource ?? (micReady ? 'mic' : midiReady ? 'midi' : null);
  const label = source ? SOURCE_LABELS[source] : 'Touch, keys, MIDI or mic';
  return (
    <span className={`input-indicator${active.size > 0 || (micReady && micStatus.level > 0.12) ? ' is-active' : ''}`}>
      <span className="dot" aria-hidden="true" />
      {source ? <Icon name={SOURCE_ICONS[source]} size={16} /> : null}
      <span>
        <span className="visually-hidden">Input: </span>
        {label}
      </span>
    </span>
  );
}
