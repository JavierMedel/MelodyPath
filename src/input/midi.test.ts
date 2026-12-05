import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputHub, type NoteInputEvent, type SustainEvent } from './hub';
import { MidiManager, type MidiState } from './midi';

interface FakeInput {
  id: string;
  name: string;
  manufacturer: string;
  state: 'connected' | 'disconnected';
  onmidimessage: ((e: { data: Uint8Array | null; timeStamp: number }) => void) | null;
}

function fakeInput(id: string, name: string): FakeInput {
  return { id, name, manufacturer: 'Test', state: 'connected', onmidimessage: null };
}

function fakeAccess(...inputs: FakeInput[]) {
  return { inputs: new Map(inputs.map((i) => [i.id, i])), onstatechange: null as (() => void) | null };
}

/** A manager whose browser grants access to the given keyboards. */
function connectable(...inputs: FakeInput[]) {
  const hub = new InputHub(() => 1000);
  const events: (NoteInputEvent | SustainEvent)[] = [];
  hub.subscribe((e) => events.push(e));
  const access = fakeAccess(...inputs);
  const manager = new MidiManager(hub, { isSecureContext: true, requestMIDIAccess: async () => access as unknown as MIDIAccess });
  return { hub, events, access, manager };
}

function send(input: FakeInput, ...bytes: number[]): void {
  input.onmidimessage?.({ data: new Uint8Array(bytes), timeStamp: 5 });
}

describe('MidiManager when MIDI is unavailable', () => {
  it('keeps the on-screen keyboard when the browser has no Web MIDI', async () => {
    const manager = new MidiManager(new InputHub(), { isSecureContext: true });
    expect(manager.getStatus()).toMatchObject({ state: 'unsupported', devices: [], selectedId: null });
    expect(manager.getStatus().message).toMatch(/on-screen keyboard/);
    await expect(manager.connect()).resolves.toBeUndefined();
    expect(manager.getStatus().state).toBe('unsupported');
  });

  it('does not ask for access on an insecure page', async () => {
    const requestMIDIAccess = vi.fn(async (): Promise<MIDIAccess> => {
      throw new Error('must not be called');
    });
    const manager = new MidiManager(new InputHub(), { isSecureContext: false, requestMIDIAccess });
    await manager.connect();
    expect(requestMIDIAccess).not.toHaveBeenCalled();
    expect(manager.getStatus().state).toBe('insecure');
  });

  const failures: [string, () => Promise<MIDIAccess>, MidiState][] = [
    ['permission is refused', () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')), 'denied'],
    ['a policy blocks MIDI', () => Promise.reject(new DOMException('Blocked', 'SecurityError')), 'denied'],
    ['the browser fails to start MIDI', () => Promise.reject(new TypeError('No MIDI service')), 'error'],
    [
      'requestMIDIAccess throws synchronously',
      () => {
        throw new Error('boom');
      },
      'error',
    ],
  ];

  it.each(failures)('reports a clear state instead of throwing when %s', async (_label, requestMIDIAccess, state) => {
    const manager = new MidiManager(new InputHub(), { isSecureContext: true, requestMIDIAccess });
    await expect(manager.connect()).resolves.toBeUndefined();
    expect(manager.getStatus()).toMatchObject({ state, devices: [], selectedId: null });
  });

  it('can connect on a later attempt and asks only once while the prompt is open', async () => {
    const piano = fakeInput('p1', 'Stage Piano');
    let grant!: (access: MIDIAccess) => void;
    const requestMIDIAccess = vi
      .fn<() => Promise<MIDIAccess>>()
      .mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'))
      .mockImplementationOnce(() => new Promise((resolve) => (grant = resolve)));
    const manager = new MidiManager(new InputHub(), { isSecureContext: true, requestMIDIAccess });

    await manager.connect();
    expect(manager.getStatus().state).toBe('denied');

    const pending = manager.connect();
    await manager.connect();
    expect(manager.getStatus().state).toBe('requesting');
    expect(requestMIDIAccess).toHaveBeenCalledTimes(2);

    grant(fakeAccess(piano) as unknown as MIDIAccess);
    await pending;
    expect(manager.getStatus()).toMatchObject({ state: 'ready', selectedId: 'all', message: 'Listening to Stage Piano.' });
  });
});

describe('the app-wide MIDI connection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function loadDevices(navigatorStub: object) {
    vi.stubGlobal('navigator', navigatorStub);
    vi.stubGlobal('window', { isSecureContext: true });
    vi.resetModules();
    return import('./devices');
  }

  it('loads on a browser without Web MIDI and reports it as unsupported', async () => {
    const { midi } = await loadDevices({ userAgent: 'Safari' });
    expect(midi.getStatus().state).toBe('unsupported');
    await expect(midi.connect()).resolves.toBeUndefined();
    expect(midi.getStatus().state).toBe('unsupported');
  });

  it('survives requestMIDIAccess rejecting', async () => {
    const requestMIDIAccess = vi.fn(() => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')));
    const { midi } = await loadDevices({ requestMIDIAccess });
    expect(midi.getStatus().state).toBe('idle');
    await expect(midi.connect()).resolves.toBeUndefined();
    expect(requestMIDIAccess).toHaveBeenCalledWith({ sysex: false });
    expect(midi.getStatus().state).toBe('denied');
  });
});

describe('MidiManager with a keyboard connected', () => {
  it('lists devices and turns their messages into note events', async () => {
    const piano = fakeInput('p1', 'Stage Piano');
    const { manager, events } = connectable(piano);
    await manager.connect();
    expect(manager.getStatus()).toMatchObject({
      state: 'ready',
      selectedId: 'all',
      devices: [{ id: 'p1', name: 'Stage Piano', manufacturer: 'Test', connected: true }],
    });

    send(piano, 0x90, 60, 127);
    send(piano, 0x91, 64, 64);
    send(piano, 0x90, 60, 0); // note-on with velocity 0 means note-off
    send(piano, 0x81, 64, 40);
    expect(events).toEqual([
      { type: 'on', midi: 60, velocity: 1, source: 'midi', time: 5 },
      { type: 'on', midi: 64, velocity: 64 / 127, source: 'midi', time: 5 },
      { type: 'off', midi: 60, velocity: 0, source: 'midi', time: 5 },
      { type: 'off', midi: 64, velocity: 0, source: 'midi', time: 5 },
    ]);
  });

  it('ignores malformed and unrelated messages', async () => {
    const piano = fakeInput('p1', 'Stage Piano');
    const { manager, events, hub } = connectable(piano);
    await manager.connect();
    piano.onmidimessage!({ data: null, timeStamp: 1 });
    send(piano);
    send(piano, 0x90);
    send(piano, 0x90, 60); // note-on without a velocity byte
    send(piano, 0x80, 61, 0); // note-off for a key that is not down
    send(piano, 0x90, 200, 100); // note number out of range
    send(piano, 0xf0, 0x7e, 0x7f, 0xf7); // system exclusive
    send(piano, 0xe0, 0x00, 0x40); // pitch bend
    send(piano, 0xfe); // active sensing
    expect(events).toEqual([]);
    expect(hub.activeNotes()).toEqual([]);
  });

  it('passes on the sustain pedal and honours all-notes-off per channel', async () => {
    const piano = fakeInput('p1', 'Stage Piano');
    const { manager, events, hub } = connectable(piano);
    await manager.connect();
    send(piano, 0xb0, 64, 127);
    send(piano, 0xb0, 64, 0);
    expect(events).toEqual([
      { type: 'sustain', down: true, source: 'midi', time: 1000 },
      { type: 'sustain', down: false, source: 'midi', time: 1000 },
    ]);
    send(piano, 0x90, 60, 100);
    send(piano, 0x91, 64, 100);
    send(piano, 0xb0, 123, 0);
    expect(hub.activeNotes()).toEqual([64]);
  });

  it('releases the notes of a keyboard that is unplugged and resumes when it returns', async () => {
    const piano = fakeInput('p1', 'Stage Piano');
    const pads = fakeInput('p2', 'Pads');
    const { manager, events, hub, access } = connectable(piano, pads);
    await manager.connect();
    expect(manager.getStatus().message).toBe('Listening to Stage Piano, Pads.');
    send(piano, 0x90, 60, 100);
    send(pads, 0x90, 48, 100);
    events.length = 0;

    piano.state = 'disconnected';
    access.onstatechange!();
    expect(events).toEqual([{ type: 'off', midi: 60, velocity: 0, source: 'midi', time: 1000 }]);
    expect(hub.activeNotes()).toEqual([48]);
    expect(piano.onmidimessage).toBeNull();
    expect(manager.getStatus().devices.map((d) => [d.id, d.connected])).toEqual([
      ['p1', false],
      ['p2', true],
    ]);
    expect(manager.getStatus().message).toBe('Listening to Pads.');

    piano.state = 'connected';
    access.onstatechange!();
    send(piano, 0x90, 62, 100);
    expect(hub.activeNotes()).toEqual([48, 62]);
  });

  it('listens only to the chosen keyboard and falls back to all keyboards when it disappears', async () => {
    const piano = fakeInput('p1', 'Stage Piano');
    const pads = fakeInput('p2', 'Pads');
    const { manager, hub, access } = connectable(piano, pads);
    await manager.connect();
    send(pads, 0x90, 48, 100);

    manager.select('p1');
    expect(hub.activeNotes()).toEqual([]);
    send(pads, 0x90, 50, 100);
    send(piano, 0x90, 60, 100);
    expect(hub.activeNotes()).toEqual([60]);

    piano.state = 'disconnected';
    access.onstatechange!();
    expect(manager.getStatus().selectedId).toBe('all');
    expect(hub.activeNotes()).toEqual([]);
    send(pads, 0x90, 50, 100);
    expect(hub.activeNotes()).toEqual([50]);

    manager.disconnect();
    expect(manager.getStatus()).toMatchObject({ state: 'idle', devices: [], selectedId: null });
    expect(hub.activeNotes()).toEqual([]);
    expect(pads.onmidimessage).toBeNull();
  });
});
