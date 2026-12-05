import { describe, expect, it } from 'vitest';
import type { FindKeyPrompt } from '../content/types';
import { acceptsKey, findKeysAccuracy, findKeysInitial, findKeysPassed, findKeysReducer, type FindKeysAction, type FindKeysState } from './findKeys';

const C4 = 60;
const CS4 = 61;
const D4 = 62;

const PROMPTS: FindKeyPrompt[] = [
  { text: 'Find middle C', accept: [C4] },
  { text: 'Find any D', accept: [D4], anyOctave: true },
];

function run(actions: FindKeysAction[], from: FindKeysState = findKeysInitial()): FindKeysState {
  return actions.reduce(findKeysReducer, from);
}

const press = (midi: number): FindKeysAction => ({ type: 'press', midi, prompts: PROMPTS });
const advance: FindKeysAction = { type: 'advance', total: PROMPTS.length };

describe('acceptsKey', () => {
  it('accepts other octaves only when the prompt allows any octave', () => {
    expect(acceptsKey(PROMPTS[0], C4)).toBe(true);
    expect(acceptsKey(PROMPTS[0], C4 + 12)).toBe(false);
    expect(acceptsKey(PROMPTS[1], D4 - 12)).toBe(true);
    expect(acceptsKey(PROMPTS[1], D4 + 24)).toBe(true);
    expect(acceptsKey(PROMPTS[1], D4 + 1)).toBe(false);
  });
});

describe('findKeysReducer', () => {
  it('stays on a prompt after a wrong key and moves on only after the right one', () => {
    let state = run([press(CS4)]);
    expect(state).toMatchObject({ index: 0, wrong: 1, wrongHere: 1, phase: 'active', last: { midi: CS4, kind: 'wrong' } });

    state = run([press(C4)], state);
    expect(state).toMatchObject({ index: 0, correct: 1, phase: 'advancing', last: { midi: C4, kind: 'correct' } });
    // Presses while the answer is shown are ignored.
    expect(findKeysReducer(state, press(CS4))).toBe(state);

    state = run([advance], state);
    expect(state).toMatchObject({ index: 1, wrongHere: 0, wrong: 1, phase: 'active' });
    state = run([press(D4 + 12), advance], state);
    expect(state).toMatchObject({ phase: 'finished', correct: 2, wrong: 1 });
    expect(findKeysAccuracy(state)).toBeCloseTo(2 / 3);
    expect(findKeysPassed(state, 1)).toBe(true);
    expect(findKeysPassed(state, 0)).toBe(false);
  });

  it('does not pass before every prompt is answered', () => {
    const state = run([press(C4), advance]);
    expect(state.phase).toBe('active');
    expect(findKeysPassed(state, 99)).toBe(false);
  });

  it('ends the flash only for the answer that started it', () => {
    const first = run([press(CS4)]);
    const second = run([press(D4)], first);
    expect(second.flash).toBe(true);
    expect(findKeysReducer(second, { type: 'end-flash', seq: first.last!.seq })).toBe(second);
    expect(findKeysReducer(second, { type: 'end-flash', seq: second.last!.seq }).flash).toBe(false);
  });

  it('restart starts a new attempt with a clean slate', () => {
    const played = run([press(CS4), press(C4), advance]);
    const restarted = findKeysReducer(played, { type: 'restart' });
    expect(restarted).toEqual({ ...findKeysInitial(), attempt: played.attempt + 1 });
    expect(findKeysAccuracy(restarted)).toBeNull();
  });
});
