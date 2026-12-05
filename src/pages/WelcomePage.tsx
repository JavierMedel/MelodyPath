/**
 * First-run onboarding: welcome, experience, input, daily goal and an optional
 * sound check. Every step can be skipped, and it can be revisited from Settings.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { audio } from '../audio/engine';
import { Icon, type IconName } from '../components/Icon';
import { KeyboardPanel } from '../components/KeyboardPanel';
import { Notice } from '../components/ui';
import { lessons } from '../content';
import { midi, useMidiStatus } from '../input/devices';
import { nextRecommendedLesson } from '../lib/progress';
import { navigate } from '../lib/router';
import { useDocumentTitle } from '../lib/title';
import type { ExperienceLevel, InputPreference, Settings } from '../state/schema';
import { store, useAppState } from '../state/store';

const STEPS = ['Welcome', 'Your experience', 'How you will play', 'Daily goal', 'Sound check'] as const;

function likelyTouchDevice(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

interface Choice<T extends string | number> {
  value: T;
  title: string;
  text: ReactNode;
  icon?: IconName;
  disabled?: boolean;
}

function ChoiceCards<T extends string | number>({ name, legend, value, choices, onChange }: { name: string; legend: string; value: T; choices: Choice<T>[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="choice-set">
      <legend className="visually-hidden">{legend}</legend>
      <div className="radio-cards radio-cards-stack">
        {choices.map((c) => (
          <label key={String(c.value)} className="radio-card">
            <input type="radio" name={name} value={String(c.value)} checked={value === c.value} disabled={c.disabled} onChange={() => onChange(c.value)} />
            {c.icon ? <Icon name={c.icon} className="radio-card-icon" /> : null}
            <div>
              <strong>{c.title}</strong>
              <span>{c.text}</span>
            </div>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function WelcomePage() {
  useDocumentTitle('Welcome');
  const state = useAppState();
  const existing = state.onboarding;
  const midiStatus = useMidiStatus();
  const [step, setStep] = useState(0);
  const [experience, setExperience] = useState<ExperienceLevel>(existing?.experience ?? 'new');
  const [input, setInput] = useState<InputPreference>(existing?.inputPreference ?? (likelyTouchDevice() ? 'touch' : 'keyboard'));
  const [goal, setGoal] = useState<number>(existing ? state.settings.dailyGoalMinutes : 10);
  const [sound, setSound] = useState<'idle' | 'played' | 'failed'>('idle');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstStepRender = useRef(true);

  useEffect(() => {
    if (firstStepRender.current) {
      firstStepRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const save = () => {
    store.completeOnboarding({ experience, inputPreference: input }, goal);
    const patch: Partial<Settings> = {};
    if (input === 'keyboard') {
      patch.keyLabels = 'computer';
      patch.computerKeyboard = true;
    } else if (state.settings.keyLabels === 'computer') {
      patch.keyLabels = 'notes';
    }
    store.updateSettings(patch);
  };

  const finish = () => {
    save();
    if (existing) {
      navigate('/settings');
      return;
    }
    const target = nextRecommendedLesson(store.getState().progress) ?? lessons[0];
    navigate(`/learn/${target.id}`);
  };

  const skip = () => {
    if (existing) {
      navigate('/settings');
      return;
    }
    save();
    navigate('/');
  };

  const playTestSound = async () => {
    if (state.settings.muted) store.updateSettings({ muted: false });
    const ok = await audio.unlock();
    if (!ok) {
      setSound('failed');
      return;
    }
    audio.setMuted(false);
    const t = audio.now() + 0.06;
    [60, 64, 67, 72].forEach((m, i) => audio.scheduleNote(m, 0.6, t + i * 0.3, t + i * 0.3 + 0.55));
    [60, 64, 67, 72].forEach((m) => audio.scheduleNote(m, 0.5, t + 1.35, t + 2.6));
    setSound('played');
  };

  const midiAvailable = midi.supported;
  const last = step === STEPS.length - 1;

  let body: ReactNode;
  switch (step) {
    case 0:
      body = (
        <>
          <p className="lead">Learn to play the piano with short lessons and real classical music – at your own pace.</p>
          <ul className="welcome-points">
            <li>
              <Icon name="learn" />
              <span>Six levels of short lessons, from your first notes to playing with both hands.</span>
            </li>
            <li>
              <Icon name="songs" />
              <span>Pieces by Beethoven, Bach, Satie and others, arranged for learners and clearly labelled as arrangements.</span>
            </li>
            <li>
              <Icon name="target" />
              <span>Feedback on the notes and rhythm you actually play – nothing invented.</span>
            </li>
            <li>
              <Icon name="offline" />
              <span>No account. Your progress stays on this device.</span>
            </li>
          </ul>
          <p className="muted small">Setting up takes about a minute.</p>
        </>
      );
      break;
    case 1:
      body = (
        <>
          <p className="lead">This helps us suggest where to start. You can change it later.</p>
          <ChoiceCards
            name="experience"
            legend="Your piano experience"
            value={experience}
            onChange={setExperience}
            choices={[
              { value: 'new', title: 'Complete beginner', text: 'I have never played, or only a tiny bit.' },
              { value: 'some', title: 'I know a few notes', text: 'I can find some notes and maybe read a little music.' },
              { value: 'returning', title: 'Returning learner', text: 'I played before and want to get back into it.' },
            ]}
          />
          {experience !== 'new' ? (
            <p className="muted small">Lessons are never locked. The first ones are short, and you can jump to any level from Learn.</p>
          ) : null}
        </>
      );
      break;
    case 2:
      body = (
        <>
          <p className="lead">Choose what you will usually play on. Every option works in every lesson, and you can switch at any time.</p>
          <ChoiceCards
            name="input"
            legend="Preferred input"
            value={input}
            onChange={setInput}
            choices={[
              { value: 'touch', icon: 'touch', title: 'Touchscreen piano', text: 'Tap the keys on screen. Several fingers at once work too.' },
              { value: 'keyboard', icon: 'keyboard', title: 'Computer keyboard', text: 'Letter keys A S D F … play the white keys, W E T Y U the black keys.' },
              {
                value: 'midi',
                icon: 'midi',
                title: 'MIDI keyboard or digital piano',
                text: midiAvailable ? 'Connect by USB or Bluetooth MIDI. Works in Chrome, Edge and Firefox.' : midiStatus.message,
                disabled: !midiAvailable,
              },
            ]}
          />
          {input === 'midi' && midiAvailable ? (
            <div className="midi-connect">
              <button type="button" className="btn" onClick={() => void midi.connect()} disabled={midiStatus.state === 'requesting'}>
                <Icon name="midi" />
                {midiStatus.state === 'ready' ? 'Check again' : 'Connect MIDI keyboard'}
              </button>
              <p className="small muted" role="status">
                {midiStatus.message}
              </p>
            </div>
          ) : null}
          <Notice tone="info">
            <p>
              The on-screen and computer keyboards are good for learning notes, reading and rhythm. Hand position, finger strength and touch need a real
              piano or keyboard.
            </p>
          </Notice>
        </>
      );
      break;
    case 3:
      body = (
        <>
          <p className="lead">A little practice most days works better than a long session once a week. Only time spent actually practising counts.</p>
          <ChoiceCards
            name="goal"
            legend="Daily practice goal"
            value={goal}
            onChange={setGoal}
            choices={[
              { value: 5, title: '5 minutes a day', text: 'A gentle start – about one lesson.' },
              { value: 10, title: '10 minutes a day', text: 'Steady progress – a lesson and a song.' },
              { value: 20, title: '20 minutes a day', text: 'For faster progress.' },
            ]}
          />
        </>
      );
      break;
    default:
      body = (
        <>
          <p className="lead">Check that you can hear the piano. This step is optional.</p>
          <div className="btn-row">
            <button type="button" className="btn btn-navy" onClick={() => void playTestSound()}>
              <Icon name="volume" />
              Play a test sound
            </button>
          </div>
          <div role="status" className="sound-result">
            {sound === 'played' ? (
              <p>
                <Icon name="success" /> You should hear four rising notes and a chord. Nothing? Turn the volume up – on an iPad or iPhone, also check
                that silent mode is off.
              </p>
            ) : sound === 'failed' ? (
              <p>
                <Icon name="warning" /> Sound could not be started in this browser. Lessons still work, but you will not hear the music.
              </p>
            ) : null}
          </div>
          {input !== 'midi' ? (
            <div className="welcome-keys">
              <p className="small muted">{input === 'keyboard' ? 'Try a few keys: press A, S, D, F …' : 'Try a few keys:'}</p>
              <div className="welcome-keys-host">
                <KeyboardPanel range={[60, 72]} labels={input === 'keyboard' ? 'computer' : 'notes'} label="Practice keyboard" />
              </div>
            </div>
          ) : null}
          <p className="muted small">
            {existing ? 'Save to keep your choices.' : `Next comes your first lesson, “${lessons[0].title}”. It takes about ${lessons[0].minutes} minutes.`}
          </p>
        </>
      );
  }

  return (
    <div className="page page-narrow onboarding">
      <div className="onboarding-top">
        <p className="eyebrow">
          Step {step + 1} of {STEPS.length}
        </p>
        <button type="button" className="btn btn-ghost" onClick={skip}>
          {existing ? 'Close' : 'Skip for now'}
        </button>
      </div>
      <ol className="onboarding-dots" aria-hidden="true">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'is-current' : i < step ? 'is-done' : ''} />
        ))}
      </ol>
      <section className="onboarding-step" aria-labelledby="onboarding-heading">
        {step === 0 ? <Icon name="logo" className="onboarding-logo" /> : null}
        <h1 id="onboarding-heading" ref={headingRef} tabIndex={-1} data-page-title>
          {step === 0 ? 'Welcome to MelodyPath' : STEPS[step]}
        </h1>
        {body}
      </section>
      <div className="onboarding-actions">
        {step > 0 ? (
          <button type="button" className="btn" onClick={() => setStep(step - 1)}>
            <Icon name="chevronLeft" />
            Back
          </button>
        ) : (
          <span />
        )}
        {last ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={finish}>
            {existing ? 'Save' : 'Start the first lesson'}
            <Icon name="arrowRight" />
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => setStep(step + 1)}>
            {step === 0 ? 'Get started' : 'Continue'}
            <Icon name="arrowRight" />
          </button>
        )}
      </div>
    </div>
  );
}
