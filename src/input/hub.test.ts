import { describe, expect, it } from 'vitest';
import { InputHub, type NoteInputEvent, type SustainEvent } from './hub';

function recordingHub() {
  const hub = new InputHub(() => 1000);
  const events: (NoteInputEvent | SustainEvent)[] = [];
  hub.subscribe((e) => events.push(e));
  const log = () => events.map((e) => (e.type === 'sustain' ? `sustain ${e.down}` : `${e.type} ${e.midi}`));
  return { hub, events, log };
}

describe('InputHub', () => {
  it('re-strikes a key pressed from a second source but releases it only when both let go', () => {
    const { hub, log } = recordingHub();
    hub.press(60, 0.5, 'touch', 'touch:1');
    hub.press(60, 0.8, 'midi', 'midi:p1:0');
    hub.release(60, 'touch', 'touch:1');
    expect(hub.isDown(60)).toBe(true);
    hub.release(60, 'midi', 'midi:p1:0');
    expect(log()).toEqual(['on 60', 'on 60', 'off 60']);
    expect(hub.isDown(60)).toBe(false);
  });

  it('ignores releases from sources that are not holding the key', () => {
    const { hub, log } = recordingHub();
    hub.release(60, 'touch', 'touch:1');
    hub.press(60, 0.5, 'touch', 'touch:1');
    hub.release(60, 'keyboard', 'key:KeyA');
    hub.release(60, 'touch', 'touch:2');
    expect(log()).toEqual(['on 60']);
    expect(hub.isHeldBy(60, 'touch:1')).toBe(true);
  });

  it('releases everything one device holds without touching other sources', () => {
    const { hub, events, log } = recordingHub();
    hub.press(60, 0.5, 'midi', 'midi:p1:0');
    hub.press(60, 0.5, 'midi', 'midi:p1:0'); // repeated note-on without a note-off
    hub.press(62, 0.5, 'midi', 'midi:p1:1');
    hub.press(62, 0.5, 'keyboard', 'key:KeyD');
    hub.press(64, 0.5, 'midi', 'midi:p2:0');
    events.length = 0;
    hub.releaseWhere('midi:p1:', 'midi');
    expect(log()).toEqual(['off 60']);
    expect(hub.activeNotes()).toEqual([62, 64]);
    expect(hub.isHeldBy(62, 'midi:p1:1')).toBe(false);

    hub.releaseAll();
    expect(log()).toEqual(['off 60', 'off 62', 'off 64']);
    expect(hub.activeNotes()).toEqual([]);
  });

  it('rejects impossible note numbers and keeps velocity audible', () => {
    const { hub, events } = recordingHub();
    for (const midi of [-1, 128, 60.5, Number.NaN]) hub.press(midi, 0.5, 'touch', 'touch:1');
    expect(events).toEqual([]);
    expect(hub.activeNotes()).toEqual([]);
    hub.press(60, 0, 'touch', 'touch:1');
    hub.press(62, 3, 'touch', 'touch:2');
    expect(events.map((e) => (e.type === 'sustain' ? null : e.velocity))).toEqual([0.05, 1]);
  });
});
