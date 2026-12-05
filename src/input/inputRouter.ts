/**
 * InputRouter: the single subscriber to the InputHub.
 *
 * - Plays the learner's notes through the synth (touch and computer keyboard
 *   always; MIDI only when "MIDI sound" is on, because many digital pianos
 *   make their own sound; the microphone never).
 * - Applies the sustain pedal (CC64) to the synth by deferring note-offs.
 * - Tracks which keys are down (for the on-screen keyboard) and which input was
 *   used last (shown in the practice header).
 * - Forwards events to the most recently registered consumer (practice session,
 *   lesson exercise or free play), so only one activity is ever scored.
 */
import { useSyncExternalStore } from 'react';
import { audio } from '../audio/engine';
import { inputHub, type InputSource, type NoteInputEvent } from './hub';

type Consumer = (e: NoteInputEvent) => void;

export interface InputActivity {
  active: ReadonlySet<number>;
  lastSource: InputSource | null;
  sustain: boolean;
}

export class InputRouter {
  private consumers: Consumer[] = [];
  private sustainDown = false;
  private sustained = new Set<number>();
  private active = new Set<number>();
  private state: InputActivity = { active: new Set(), lastSource: null, sustain: false };
  private listeners = new Set<() => void>();
  midiSound = true;

  /** Connect to the hub. Returns a disconnect function. */
  start(): () => void {
    return inputHub.subscribe((e) => {
      if (e.type === 'sustain') this.onSustain(e.down);
      else this.onNote(e);
    });
  }

  private onSustain(down: boolean): void {
    this.sustainDown = down;
    if (!down) {
      for (const midi of this.sustained) if (!inputHub.isDown(midi)) audio.noteOff(midi, 'input');
      this.sustained.clear();
    }
    this.publish({ sustain: down });
  }

  private onNote(e: NoteInputEvent): void {
    const sound = e.source !== 'mic' && (e.source !== 'midi' || this.midiSound);
    if (e.type === 'on') {
      if (e.source === 'touch' || e.source === 'keyboard') audio.unlockFromGesture();
      if (sound) audio.noteOn(e.midi, e.velocity, 'input');
      this.sustained.delete(e.midi);
      this.active.add(e.midi);
    } else {
      if (sound) {
        if (this.sustainDown) this.sustained.add(e.midi);
        else audio.noteOff(e.midi, 'input');
      }
      this.active.delete(e.midi);
    }
    this.publish({ active: new Set(this.active), lastSource: e.source });
    this.consumers.at(-1)?.(e);
  }

  /** Receive note events while registered. The latest registration wins. */
  register(consumer: Consumer): () => void {
    this.consumers.push(consumer);
    return () => {
      const i = this.consumers.lastIndexOf(consumer);
      if (i >= 0) this.consumers.splice(i, 1);
    };
  }

  /** Release everything (window blur, page hidden, leaving a screen). */
  panic(): void {
    inputHub.releaseAll();
    this.sustainDown = false;
    this.sustained.clear();
    audio.liveNotesOff('input');
    this.active.clear();
    this.publish({ active: new Set(), sustain: false });
  }

  private publish(patch: Partial<InputActivity>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): InputActivity => this.state;
}

export const inputRouter = new InputRouter();

export function useInputActivity(): InputActivity {
  return useSyncExternalStore(inputRouter.subscribe, inputRouter.getState);
}

export const SOURCE_LABELS: Record<InputSource, string> = {
  touch: 'On-screen keyboard',
  keyboard: 'Computer keyboard',
  midi: 'MIDI keyboard',
  mic: 'Microphone',
};
