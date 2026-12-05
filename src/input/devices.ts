/**
 * App-wide input devices: the computer-keyboard piano and the MIDI manager.
 * Both feed the shared InputHub; the InputRouter decides who receives notes.
 */
import { useSyncExternalStore } from 'react';
import { KeyboardPiano } from './computerKeyboard';
import { inputHub } from './hub';
import { MicrophoneManager, type MicStatus } from './microphone';
import { MidiManager, type MidiStatus } from './midi';

const baseListeners = new Set<() => void>();

export const keyboardPiano = new KeyboardPiano({
  hub: inputHub,
  base: 60,
  onBaseChange: () => {
    for (const l of [...baseListeners]) l();
  },
});

export const midi = new MidiManager(inputHub);
export const microphone = new MicrophoneManager(inputHub);

function subscribeBase(listener: () => void): () => void {
  baseListeners.add(listener);
  return () => baseListeners.delete(listener);
}

/** MIDI note under the computer keyboard's A key (changes with Z / X). */
export function useComputerKeyboardBase(): number {
  return useSyncExternalStore(subscribeBase, () => keyboardPiano.baseNote);
}

export function useMidiStatus(): MidiStatus {
  return useSyncExternalStore(midi.subscribe, midi.getStatus);
}

export function useMicStatus(): MicStatus {
  return useSyncExternalStore(microphone.subscribe, microphone.getStatus);
}
