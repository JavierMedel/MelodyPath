/**
 * Find-the-keys exercise logic (pure): one prompt at a time, wrong keys are
 * counted, and the exercise passes when every prompt is answered with no more
 * wrong keys than the lesson allows.
 */
import type { FindKeyPrompt } from '../content/types';
import { pitchClass } from '../music/pitch';

/** Wrong keys on one prompt before the answer is highlighted. */
export const REVEAL_AFTER = 2;

export function acceptsKey(prompt: FindKeyPrompt, midi: number): boolean {
  if (prompt.accept.includes(midi)) return true;
  return prompt.anyOctave === true && prompt.accept.some((a) => pitchClass(a) === pitchClass(midi));
}

export interface FindKeysState {
  /** Increases on every restart so each attempt is recorded once. */
  attempt: number;
  index: number;
  correct: number;
  wrong: number;
  /** Wrong keys on the current prompt. */
  wrongHere: number;
  phase: 'active' | 'advancing' | 'finished';
  /** The latest answer (kept for the feedback message). */
  last: { midi: number; kind: 'correct' | 'wrong'; seq: number } | null;
  /** Whether the latest answer is still flashing on the keyboard. */
  flash: boolean;
}

export type FindKeysAction =
  | { type: 'press'; midi: number; prompts: readonly FindKeyPrompt[] }
  | { type: 'advance'; total: number }
  | { type: 'end-flash'; seq: number }
  | { type: 'restart' };

export function findKeysInitial(attempt = 0): FindKeysState {
  return { attempt, index: 0, correct: 0, wrong: 0, wrongHere: 0, phase: 'active', last: null, flash: false };
}

export function findKeysReducer(state: FindKeysState, action: FindKeysAction): FindKeysState {
  switch (action.type) {
    case 'press': {
      if (state.phase !== 'active') return state;
      const prompt = action.prompts[state.index];
      if (!prompt) return state;
      const seq = state.correct + state.wrong + 1;
      if (acceptsKey(prompt, action.midi)) {
        return { ...state, correct: state.correct + 1, phase: 'advancing', last: { midi: action.midi, kind: 'correct', seq }, flash: true };
      }
      return { ...state, wrong: state.wrong + 1, wrongHere: state.wrongHere + 1, last: { midi: action.midi, kind: 'wrong', seq }, flash: true };
    }
    case 'advance':
      if (state.phase !== 'advancing') return state;
      if (state.index + 1 >= action.total) return { ...state, phase: 'finished', flash: false };
      return { ...state, index: state.index + 1, wrongHere: 0, phase: 'active', flash: false };
    case 'end-flash':
      return state.flash && state.last?.seq === action.seq ? { ...state, flash: false } : state;
    case 'restart':
      return findKeysInitial(state.attempt + 1);
  }
}

export function findKeysPassed(state: FindKeysState, maxWrong: number): boolean {
  return state.phase === 'finished' && state.wrong <= maxWrong;
}

/** Share of key presses that were right (null before any press). */
export function findKeysAccuracy(state: FindKeysState): number | null {
  const presses = state.correct + state.wrong;
  return presses === 0 ? null : state.correct / presses;
}
