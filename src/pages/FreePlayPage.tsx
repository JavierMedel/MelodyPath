import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { KeyboardPanel } from '../components/KeyboardPanel';
import { PracticeSectionTabs } from '../components/SectionTabs';
import { InputIndicator } from '../components/practice/InputIndicator';
import { Switch } from '../components/ui';
import { ActiveTimeTracker } from '../engine/activeTime';
import { microphone, useComputerKeyboardBase, useMicStatus } from '../input/devices';
import { inputRouter, useInputActivity } from '../input/inputRouter';
import { useDocumentTitle } from '../lib/title';
import { isBlackKey, midiName, midiNameBoth, MIDDLE_C, spellMidi } from '../music/pitch';
import { renderChordStaff } from '../notation/chordStaff';
import { store, useSettings } from '../state/store';

const STAFF_SCALE = { small: 0.9, medium: 1, large: 1.2 } as const;

function noteHint(midi: number): string {
  const where = midi === MIDDLE_C ? 'Middle C' : midi > MIDDLE_C ? 'Usually written in the treble clef' : 'Usually written in the bass clef';
  return isBlackKey(midi) ? `${where} · a black key has two names` : where;
}

export function FreePlayPage() {
  useDocumentTitle('Free play');
  const settings = useSettings();
  const { active } = useInputActivity();
  const keyboardBase = useComputerKeyboardBase();
  const micStatus = useMicStatus();
  const [shown, setShown] = useState<number[]>([]);
  const [prevActive, setPrevActive] = useState(active);
  const [showStaff, setShowStaff] = useState(true);
  const [tracker] = useState(() => new ActiveTimeTracker());
  const staffRef = useRef<HTMLDivElement>(null);

  // Update on each new key press only, so a chord stays on screen while its keys are released
  // one by one, and the last note or chord stays after everything is let go.
  if (active !== prevActive) {
    setPrevActive(active);
    if ([...active].some((m) => !prevActive.has(m))) setShown([...active].sort((a, b) => a - b));
  }

  // Playing counts as practice time (idle gaps are capped); it is never scored.
  useEffect(() => {
    const off = inputRouter.register((e) => {
      if (e.type !== 'on') return;
      tracker.start();
      tracker.mark();
    });
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') tracker.pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVisibility);
      tracker.pause();
      store.recordFreePlay(tracker.totalMs);
      tracker.reset();
    };
  }, [tracker]);

  useLayoutEffect(() => {
    const el = staffRef.current;
    if (!el) return;
    renderChordStaff(
      el,
      shown.map((m) => spellMidi(m)),
      STAFF_SCALE[settings.notationScale],
    );
  }, [shown, showStaff, settings.notationScale]);

  const single = shown.length === 1;
  const name = shown.length === 0 ? '–' : single ? midiNameBoth(shown[0]) : shown.map((m) => midiName(m)).join(' · ');
  const hint = shown.length === 0 ? 'Play any key to see its name' : single ? noteHint(shown[0]) : `${shown.length} notes together`;

  return (
    <div className="freeplay">
      <div className="freeplay-nav-strip">
        <PracticeSectionTabs current="free-play" />
      </div>
      <div className="freeplay-top">
        <div>
          <h1 tabIndex={-1} data-page-title>
            Free play
          </h1>
          <p className="small muted">Play anything you like. Nothing is scored or assessed.</p>
        </div>
        <div className="freeplay-controls">
          <Switch checked={showStaff} onChange={setShowStaff} label="Show on the staff" />
          <InputIndicator />
          {microphone.supported ? (
            <button
              type="button"
              className={`btn btn-sm ${micStatus.state === 'listening' ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={micStatus.state === 'listening'}
              onClick={() => (micStatus.state === 'listening' ? microphone.disconnect() : void microphone.connect())}
              title={micStatus.message}
            >
              <Icon name={micStatus.state === 'listening' ? 'mic' : 'micOff'} size={16} />
              <span>{micStatus.state === 'listening' ? 'Mic on' : 'Mic'}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            aria-pressed={settings.muted}
            aria-label="Mute sound"
            title={settings.muted ? 'Sound is muted' : 'Mute sound'}
            onClick={() => store.updateSettings({ muted: !settings.muted })}
          >
            <Icon name={settings.muted ? 'mute' : 'volume'} />
          </button>
        </div>
      </div>

      <div className="freeplay-display">
        <div className={`freeplay-note${shown.length > 1 ? ' is-chord' : ''}${active.size === 0 && shown.length > 0 ? ' is-released' : ''}`}>
          <div className="name" role="status" aria-label={shown.length === 0 ? 'No note played yet' : `Last played: ${name}`}>
            {name}
          </div>
          <div className="sub">{hint}</div>
        </div>
        {showStaff ? <div className="freeplay-staff" ref={staffRef} aria-hidden="true" /> : null}
        {settings.computerKeyboard ? (
          <p className="freeplay-keys small muted">
            Computer keyboard: <kbd className="kbd">A</kbd> to <kbd className="kbd">'</kbd> play white keys from {midiName(keyboardBase)},{' '}
            <kbd className="kbd">W</kbd> <kbd className="kbd">E</kbd> <kbd className="kbd">T</kbd> <kbd className="kbd">Y</kbd>{' '}
            <kbd className="kbd">U</kbd> <kbd className="kbd">O</kbd> <kbd className="kbd">P</kbd> play black keys, <kbd className="kbd">Z</kbd> /{' '}
            <kbd className="kbd">X</kbd> move an octave.
          </p>
        ) : null}
      </div>

      <div className="freeplay-kb">
        <KeyboardPanel range={[48, 72]} labels={settings.keyLabels} label="Piano keyboard" />
      </div>
    </div>
  );
}
