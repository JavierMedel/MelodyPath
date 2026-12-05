import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { audio } from '../audio/engine';
import { Icon } from '../components/Icon';
import { ProfileSectionTabs } from '../components/SectionTabs';
import { ConfirmDialog, Notice, PageTitle, SegmentedControl, SettingRow, Switch, type NoticeTone } from '../components/ui';
import { MODE_LABELS } from '../engine/session';
import { TOLERANCE_PRESETS, type ToleranceLevel } from '../engine/rhythm';
import { keyboardPiano, microphone, midi, useComputerKeyboardBase, useMicStatus, useMidiStatus } from '../input/devices';
import { formatDateTime, localDateKey, plural } from '../lib/format';
import { useSystemReducedMotion } from '../lib/motion';
import { completedLessonCount } from '../lib/progress';
import { usePwaStatus } from '../lib/pwa';
import { Link } from '../components/Link';
import { useDocumentTitle } from '../lib/title';
import { midiName } from '../music/pitch';
import { parseBackup, type AppState, type Settings } from '../state/schema';
import { store, useAppState, useStoreMeta } from '../state/store';

const GOAL_CHOICES = [5, 10, 15, 20, 30, 45, 60];

const TOLERANCE_HINTS: Record<ToleranceLevel, string> = {
  relaxed: 'Relaxed accepts notes a little early or late – best while you are learning.',
  standard: 'Standard expects steadier timing.',
  strict: 'Strict asks for precise timing.',
};

function update(patch: Partial<Settings>): void {
  store.updateSettings(patch);
}

function Section({ id, title, intro, children }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="card settings-section" aria-labelledby={id}>
      <h2 id={id} className="card-title">
        {title}
      </h2>
      {intro ? <p className="small muted">{intro}</p> : null}
      <div className="settings-rows">{children}</div>
    </section>
  );
}

function VolumeSlider({ value, onChange, labelId, hintId }: { value: number; onChange: (v: number) => void; labelId: string; hintId?: string }) {
  const percent = Math.round(value * 100);
  return (
    <div className="range-field">
      <input
        type="range"
        className="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        aria-valuetext={`${percent}%`}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      />
      <span className="range-value" aria-hidden="true">
        {percent}%
      </span>
    </div>
  );
}

export function SettingsPage() {
  useDocumentTitle('Settings');
  const { settings } = useAppState();
  const systemReducedMotion = useSystemReducedMotion();
  const [soundMessage, setSoundMessage] = useState<string | null>(null);

  const goalChoices = [...new Set([...GOAL_CHOICES, settings.dailyGoalMinutes])].sort((a, b) => a - b);

  const testInstrument = async () => {
    const ok = await audio.unlock();
    if (!ok) {
      setSoundMessage('Sound could not start. Check that the device volume is up and try again.');
      return;
    }
    setSoundMessage(settings.muted ? 'Sound is muted – turn “Mute all sound” off to hear it.' : null);
    const t = audio.now() + 0.05;
    [60, 64, 67, 72].forEach((m, i) => audio.scheduleNote(m, 0.6, t + i * 0.25, t + i * 0.25 + 0.5));
  };

  const testMetronome = async () => {
    const ok = await audio.unlock();
    if (!ok) {
      setSoundMessage('Sound could not start. Check that the device volume is up and try again.');
      return;
    }
    setSoundMessage(settings.muted ? 'Sound is muted – turn “Mute all sound” off to hear it.' : null);
    const t = audio.now() + 0.05;
    for (let i = 0; i < 4; i++) audio.scheduleClick(t + i * 0.5, i === 0, false);
  };

  return (
    <div className="page settings-page">
      <ProfileSectionTabs current="settings" />
      <header className="page-header">
        <PageTitle>Settings</PageTitle>
        <p className="lead">Changes are saved straight away on this device.</p>
      </header>

      <Section id="settings-practice" title="Practice">
        <SettingRow title="Daily practice goal" hint="Shown on Home and Progress. It is a gentle target, not a streak you can lose.">
          {({ labelId, hintId }) => (
            <select
              className="select"
              aria-labelledby={labelId}
              aria-describedby={hintId}
              value={settings.dailyGoalMinutes}
              onChange={(e) => update({ dailyGoalMinutes: Number(e.target.value) })}
            >
              {goalChoices.map((m) => (
                <option key={m} value={m}>
                  {m} minutes a day
                </option>
              ))}
            </select>
          )}
        </SettingRow>
        <SettingRow title="Start songs in" hint="The mode a song opens in. You can switch at any time while practising.">
          {() => (
            <SegmentedControl
              label="Start songs in"
              value={settings.defaultMode}
              options={(['listen', 'wait', 'rhythm'] as const).map((m) => ({ value: m, label: MODE_LABELS[m] }))}
              onChange={(defaultMode) => update({ defaultMode })}
            />
          )}
        </SettingRow>
        <SettingRow title="Count-in" hint="Metronome clicks before the music starts in Listen, Rhythm and Section modes. Wait for me needs none.">
          {() => (
            <SegmentedControl
              label="Count-in"
              value={String(settings.countInBars) as '0' | '1' | '2'}
              options={[
                { value: '0', label: 'Off' },
                { value: '1', label: '1 bar' },
                { value: '2', label: '2 bars' },
              ]}
              onChange={(v) => update({ countInBars: Number(v) as 0 | 1 | 2 })}
            />
          )}
        </SettingRow>
        <SettingRow title="Timing tolerance" hint={`How early or late a note may be in Rhythm and Section modes. ${TOLERANCE_HINTS[settings.tolerance]}`}>
          {() => (
            <SegmentedControl
              label="Timing tolerance"
              value={settings.tolerance}
              options={(Object.keys(TOLERANCE_PRESETS) as ToleranceLevel[]).map((t) => ({ value: t, label: TOLERANCE_PRESETS[t].label }))}
              onChange={(tolerance) => update({ tolerance })}
            />
          )}
        </SettingRow>
        <SettingRow title="Play the other hand for me" hint="When you practise one hand of a two-hand piece, you hear the other part. It is never scored.">
          {({ labelId, hintId }) => (
            <Switch checked={settings.playOtherHand} labelledBy={labelId} describedBy={hintId} onChange={(playOtherHand) => update({ playOtherHand })} />
          )}
        </SettingRow>
      </Section>

      <Section id="settings-sound" title="Sound">
        <SettingRow title="Piano volume">
          {({ labelId }) => <VolumeSlider value={settings.instrumentVolume} labelId={labelId} onChange={(instrumentVolume) => update({ instrumentVolume })} />}
        </SettingRow>
        <SettingRow title="Metronome volume">
          {({ labelId }) => <VolumeSlider value={settings.metronomeVolume} labelId={labelId} onChange={(metronomeVolume) => update({ metronomeVolume })} />}
        </SettingRow>
        <SettingRow title="Mute all sound" hint="Notes are still checked while muted.">
          {({ labelId, hintId }) => <Switch checked={settings.muted} labelledBy={labelId} describedBy={hintId} onChange={(muted) => update({ muted })} />}
        </SettingRow>
        <div className="settings-actions">
          <button type="button" className="btn" onClick={() => void testInstrument()}>
            <Icon name="volume" />
            Test piano sound
          </button>
          <button type="button" className="btn" onClick={() => void testMetronome()}>
            <Icon name="metronome" />
            Test metronome
          </button>
        </div>
        <p className="small muted" role="status">
          {soundMessage ?? 'No sound on iPad? Check the volume buttons, and on older iPadOS versions also the silent mode switch.'}
        </p>
      </Section>

      <Section id="settings-display" title="Display">
        <SettingRow
          title="Theme"
          hint="Switch between light paper, evening dark mode, or follow your device appearance."
        >
          {() => (
            <SegmentedControl
              label="Theme"
              value={settings.theme}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              onChange={(theme) => update({ theme })}
            />
          )}
        </SettingRow>
        <SettingRow
          title="Sheet music layout"
          hint="Scrolling moves the music smoothly across a fixed playhead; Paged shows multiple lines at once."
        >
          {() => (
            <SegmentedControl
              label="Sheet music layout"
              value={settings.scoreView}
              options={[
                { value: 'scroll', label: 'Scrolling' },
                { value: 'page', label: 'Paged' },
              ]}
              onChange={(scoreView) => update({ scoreView })}
            />
          )}
        </SettingRow>
        <SettingRow
          title="Visual hints"
          hint="Highlights upcoming notes in blue and guides which keys to press on the on-screen piano."
        >
          {({ labelId, hintId }) => (
            <Switch checked={settings.showVisualHints} labelledBy={labelId} describedBy={hintId} onChange={(showVisualHints) => update({ showVisualHints })} />
          )}
        </SettingRow>
        <SettingRow title="Labels on the keyboard" hint="Letters on the on-screen piano keys. Computer keys shows which key on your keyboard plays each note.">
          {() => (
            <SegmentedControl
              label="Labels on the keyboard"
              value={settings.keyLabels}
              options={[
                { value: 'none', label: 'None' },
                { value: 'notes', label: 'Note names' },
                { value: 'computer', label: 'Computer keys' },
              ]}
              onChange={(keyLabels) => update({ keyLabels })}
            />
          )}
        </SettingRow>
        <SettingRow title="Note names in the music" hint="Writes the letter name under each note. Helpful at first – try turning it off as you get faster.">
          {({ labelId, hintId }) => (
            <Switch checked={settings.showNoteNames} labelledBy={labelId} describedBy={hintId} onChange={(showNoteNames) => update({ showNoteNames })} />
          )}
        </SettingRow>
        <SettingRow title="Finger numbers" hint="Suggested fingering above or below the notes (1 = thumb … 5 = little finger).">
          {({ labelId, hintId }) => (
            <Switch checked={settings.showFingering} labelledBy={labelId} describedBy={hintId} onChange={(showFingering) => update({ showFingering })} />
          )}
        </SettingRow>
        <SettingRow title="Music size">
          {() => (
            <SegmentedControl
              label="Music size"
              value={settings.notationScale}
              options={[
                { value: 'small', label: 'Small' },
                { value: 'medium', label: 'Medium' },
                { value: 'large', label: 'Large' },
              ]}
              onChange={(notationScale) => update({ notationScale })}
            />
          )}
        </SettingRow>
        <SettingRow
          title="Reduce motion"
          hint={
            systemReducedMotion
              ? 'Your device already asks for reduced motion, so animations are kept to a minimum either way.'
              : 'Keeps animations and smooth scrolling to a minimum.'
          }
        >
          {({ labelId, hintId }) => (
            <Switch
              checked={settings.motion === 'reduce' || systemReducedMotion}
              disabled={systemReducedMotion}
              labelledBy={labelId}
              describedBy={hintId}
              onChange={(on) => update({ motion: on ? 'reduce' : 'system' })}
            />
          )}
        </SettingRow>
        <SettingRow title="High contrast" hint="Stronger colours and borders.">
          {({ labelId, hintId }) => (
            <Switch checked={settings.highContrast} labelledBy={labelId} describedBy={hintId} onChange={(highContrast) => update({ highContrast })} />
          )}
        </SettingRow>
      </Section>

      <InputSection settings={settings} />
      <DataSection />
      <OfflineSection />

      <section className="card settings-section" aria-labelledby="settings-about">
        <h2 id="settings-about" className="card-title">
          About
        </h2>
        <ul className="list-plain settings-links">
          <li>
            <Link to="/welcome">Run the welcome tour again</Link>
          </li>
          <li>
            <Link to="/credits">Credits, sources and licences</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ input

function InputSection({ settings }: { settings: Settings }) {
  const midiStatus = useMidiStatus();
  const micStatus = useMicStatus();
  const base = useComputerKeyboardBase();
  const connected = midiStatus.devices.filter((d) => d.connected);
  const canConnect = midiStatus.state === 'idle' || midiStatus.state === 'denied' || midiStatus.state === 'error';
  const canConnectMic = micStatus.state === 'idle' || micStatus.state === 'denied' || micStatus.state === 'error';
  const hints = [...keyboardPiano.hints()].sort((a, b) => a[0] - b[0]);

  return (
    <Section
      id="settings-input"
      title="Input"
      intro="You can always tap or click the on-screen keys. A computer keyboard, a MIDI keyboard, or a microphone listening to an acoustic piano work too."
    >
      <SettingRow
        title="Play with the computer keyboard"
        hint="Keys are matched by position, so this works with any keyboard layout. It pauses while you type in a text box."
      >
        {({ labelId, hintId }) => (
          <Switch checked={settings.computerKeyboard} labelledBy={labelId} describedBy={hintId} onChange={(computerKeyboard) => update({ computerKeyboard })} />
        )}
      </SettingRow>
      {settings.computerKeyboard ? (
        <details className="key-map">
          <summary>Show which key plays which note</summary>
          <p className="small muted">
            The middle row plays the white keys and the row above plays the black keys. Z and X move everything down or up an octave. Right now A
            plays {midiName(base)}.
          </p>
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Computer key</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {hints.map(([note, key]) => (
                  <tr key={note}>
                    <td>
                      <kbd>{key}</kbd>
                    </td>
                    <td>{midiName(note)}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <kbd>{keyboardPiano.label('KeyZ')}</kbd> / <kbd>{keyboardPiano.label('KeyX')}</kbd>
                  </td>
                  <td>Octave down / up</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      ) : null}

      <div className="setting-row setting-row-block">
        <div className="setting-text">
          <h3 className="field-label">MIDI keyboard</h3>
          <p className="field-hint" role="status">
            {midiStatus.message}
          </p>
        </div>
        <div className="midi-controls">
          {canConnect ? (
            <button type="button" className="btn" onClick={() => void midi.connect()}>
              <Icon name="midi" />
              {midiStatus.state === 'idle' ? 'Connect MIDI keyboard' : 'Try connecting again'}
            </button>
          ) : null}
          {midiStatus.state === 'requesting' ? (
            <button type="button" className="btn" disabled>
              Waiting for permission…
            </button>
          ) : null}
          {midiStatus.state === 'ready' ? (
            <>
              {connected.length > 1 ? (
                <label className="field">
                  <span className="field-label">Listen to</span>
                  <select className="select" value={midiStatus.selectedId ?? 'all'} onChange={(e) => midi.select(e.target.value)}>
                    <option value="all">All connected keyboards</option>
                    {connected.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button type="button" className="btn btn-ghost" onClick={() => midi.disconnect()}>
                Stop using MIDI
              </button>
            </>
          ) : null}
        </div>
      </div>
      <SettingRow title="Piano sound for MIDI notes" hint="Turn off if your keyboard makes its own sound, so you don’t hear every note twice.">
        {({ labelId, hintId }) => <Switch checked={settings.midiSound} labelledBy={labelId} describedBy={hintId} onChange={(midiSound) => update({ midiSound })} />}
      </SettingRow>

      <div className="setting-row setting-row-block">
        <div className="setting-text">
          <h3 className="field-label">Acoustic piano microphone</h3>
          <p className="field-hint" role="status">
            {micStatus.message}
          </p>
        </div>
        <div className="midi-controls">
          {canConnectMic ? (
            <button type="button" className="btn" onClick={() => void microphone.connect()}>
              <Icon name="mic" />
              {micStatus.state === 'idle' ? 'Enable microphone' : 'Try microphone again'}
            </button>
          ) : null}
          {micStatus.state === 'requesting' ? (
            <button type="button" className="btn" disabled>
              Waiting for permission…
            </button>
          ) : null}
          {micStatus.state === 'listening' ? (
            <>
              <div className="mic-meter" aria-label="Microphone input level">
                <div className="mic-meter-fill" style={{ width: `${Math.round(micStatus.level * 100)}%` }} />
              </div>
              {micStatus.detectedNotes.length > 0 ? (
                <span className="pill pill-accent">
                  Hearing: {micStatus.detectedNotes.map((m) => midiName(m)).join(' + ')}
                </span>
              ) : null}
              <button type="button" className="btn btn-ghost" onClick={() => microphone.disconnect()}>
                <Icon name="micOff" />
                Stop microphone
              </button>
            </>
          ) : null}
        </div>
      </div>
      <SettingRow
        title="Microphone sensitivity"
        hint="Lower this in noisy rooms; raise it if quiet acoustic notes are missed."
      >
        {({ labelId, hintId }) => (
          <div className="range-field">
            <input
              type="range"
              className="range"
              min={10}
              max={100}
              step={5}
              value={Math.round(settings.micSensitivity * 100)}
              aria-labelledby={labelId}
              aria-describedby={hintId}
              aria-valuetext={`${Math.round(settings.micSensitivity * 100)}%`}
              onChange={(e) => update({ micSensitivity: Number(e.target.value) / 100 })}
            />
            <span className="range-value" aria-hidden="true">
              {Math.round(settings.micSensitivity * 100)}%
            </span>
          </div>
        )}
      </SettingRow>
      <p className="small muted">
        MIDI works in Chrome and Edge on computers. Acoustic microphone detection runs completely locally on your device — no audio is ever recorded or
        sent anywhere.
      </p>
    </Section>
  );
}

// ------------------------------------------------------------------- data

interface Message {
  tone: NoticeTone;
  text: string;
}

interface PendingImport {
  state: AppState;
  exportedAt: string;
  fileName: string;
}

function backupFileName(now = new Date()): string {
  return `melodypath-progress-${localDateKey(now)}.json`;
}

function DataSection() {
  const { saveError } = useStoreMeta();
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const exportProgress = () => {
    try {
      const blob = new Blob([store.exportJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = backupFileName();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMessage({ tone: 'success', text: `Saved a copy of your progress as “${a.download}”. Keep it somewhere safe.` });
    } catch {
      setMessage({ tone: 'error', text: 'The export file could not be created in this browser.' });
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let text: string;
    try {
      text = await file.text();
    } catch {
      setMessage({ tone: 'error', text: 'The file could not be read, so nothing was imported.' });
      return;
    }
    const result = parseBackup(text);
    if (!result.ok) {
      setMessage({ tone: 'error', text: result.error });
      return;
    }
    setMessage(null);
    setPending({ state: result.state, exportedAt: result.exportedAt, fileName: file.name });
  };

  const confirmImport = () => {
    if (!pending) return;
    store.replaceState(pending.state);
    setPending(null);
    setMessage({ tone: 'success', text: 'Progress imported. Everything from the file is now on this device.' });
  };

  const reset = () => {
    store.resetProgress();
    setConfirmReset(false);
    setMessage({ tone: 'success', text: 'All progress was erased. Your settings were kept.' });
  };

  return (
    <section className="card settings-section" aria-labelledby="settings-data">
      <h2 id="settings-data" className="card-title">
        Your data
      </h2>
      <p>
        Your progress and settings are stored only in this browser on this device. There is no account, and nothing is sent anywhere. Clearing
        the browser’s website data also clears your progress.
      </p>
      <p className="small muted">
        On iPad, Safari may remove data for websites you haven’t opened for a few weeks. Adding MelodyPath to your Home Screen and exporting a
        copy now and then keeps it safe.
      </p>
      {saveError ? <Notice tone="error">{saveError}</Notice> : null}

      <div className="data-actions">
        <div className="data-action">
          <h3 className="field-label">Export progress</h3>
          <p className="field-hint">Download a file with your progress and settings, to keep as a backup or move to another device.</p>
          <button type="button" className="btn" onClick={exportProgress}>
            <Icon name="download" />
            Export progress
          </button>
        </div>
        <div className="data-action">
          <h3 className="field-label">Import progress</h3>
          <p className="field-hint">Load a file exported from MelodyPath. You’ll be asked before anything is replaced.</p>
          <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" />
            Import progress…
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => void onFile(e)}
          />
        </div>
        <div className="data-action">
          <h3 className="field-label">Reset progress</h3>
          <p className="field-hint">Erase lessons, song progress, practice history and favourites. Settings are kept.</p>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
            <Icon name="trash" />
            Reset progress…
          </button>
        </div>
      </div>

      <div aria-live="polite">{message ? <Notice tone={message.tone} onDismiss={() => setMessage(null)}>{message.text}</Notice> : null}</div>

      <ConfirmDialog
        open={pending !== null}
        title="Replace your progress?"
        confirmLabel="Replace my progress"
        danger
        onConfirm={confirmImport}
        onCancel={() => setPending(null)}
      >
        {pending ? (
          <>
            <p>
              “{pending.fileName}” was exported on {formatDateTime(pending.exportedAt)}. It contains{' '}
              {plural(completedLessonCount(pending.state.progress), 'completed lesson')},{' '}
              {plural(Object.keys(pending.state.progress.songs).length, 'practised arrangement')} and{' '}
              {plural(pending.state.progress.sessions.length, 'practice session')}.
            </p>
            <p>Importing replaces everything stored in this browser – progress, history, favourites and settings. This cannot be undone.</p>
          </>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmReset}
        title="Erase all progress?"
        confirmLabel="Erase progress"
        danger
        onConfirm={reset}
        onCancel={() => setConfirmReset(false)}
      >
        <p>
          This removes completed lessons, song progress, practice history and favourites from this device. Your settings are kept. It cannot be
          undone – export a copy first if you might want it back.
        </p>
      </ConfirmDialog>
    </section>
  );
}

// ---------------------------------------------------------------- offline

function OfflineSection() {
  const pwa = usePwaStatus();
  const status = pwa.offlineCapable
    ? 'Ready: MelodyPath works on this device without an internet connection.'
    : (pwa.unavailableReason ?? 'Preparing offline use. This finishes in the background after the first visit.');
  return (
    <section className="card settings-section" aria-labelledby="settings-offline">
      <h2 id="settings-offline" className="card-title">
        Offline and installing
      </h2>
      <p className="offline-status" role="status">
        <Icon name={pwa.offlineCapable ? 'success' : 'offline'} />
        <span>{status}</span>
      </p>
      <dl className="install-steps">
        <dt>iPad (Safari)</dt>
        <dd>Tap the Share button, then “Add to Home Screen”. MelodyPath then opens full screen like an app.</dd>
        <dt>Computer (Chrome or Edge)</dt>
        <dd>Use the install button at the right of the address bar, or the browser menu’s “Install MelodyPath”.</dd>
      </dl>
    </section>
  );
}
