import { afterEach, describe, expect, it } from 'vitest';
import { inputHub } from './hub';
import { InputRouter } from './inputRouter';

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  inputHub.releaseAll();
});

function startRouter(): InputRouter {
  const router = new InputRouter();
  cleanups.push(router.start());
  return router;
}

describe('InputRouter', () => {
  it('delivers notes only to the most recently opened activity', () => {
    const router = startRouter();
    const received: string[] = [];
    const closeLesson = router.register((e) => received.push(`lesson ${e.type} ${e.midi}`));
    const closeOverlay = router.register((e) => received.push(`overlay ${e.type} ${e.midi}`));

    inputHub.press(60, 0.7, 'touch', 'touch:1');
    inputHub.release(60, 'touch', 'touch:1');
    closeOverlay();
    inputHub.press(62, 0.7, 'keyboard', 'key:KeyD');
    closeLesson();
    inputHub.release(62, 'keyboard', 'key:KeyD');

    expect(received).toEqual(['overlay on 60', 'overlay off 60', 'lesson on 62']);
  });

  it('tracks held keys and the last input, and panic releases everything', () => {
    const router = startRouter();
    inputHub.press(60, 0.7, 'midi', 'midi:p1:0');
    inputHub.press(64, 0.7, 'touch', 'touch:1');
    inputHub.sustain(true, 'midi');
    expect([...router.getState().active]).toEqual([60, 64]);
    expect(router.getState()).toMatchObject({ lastSource: 'touch', sustain: true });

    inputHub.release(60, 'midi', 'midi:p1:0');
    expect([...router.getState().active]).toEqual([64]);
    expect(router.getState().lastSource).toBe('midi');

    router.panic();
    expect(router.getState().active.size).toBe(0);
    expect(router.getState().sustain).toBe(false);
    expect(inputHub.activeNotes()).toEqual([]);
  });
});
