/**
 * Web MIDI input with runtime feature detection.
 *
 * Web MIDI is available in Chromium-based browsers and Firefox on desktop, but
 * not in Safari on macOS, iPadOS or iOS. Support is always detected at runtime;
 * when it is missing the app explains why and keeps the touchscreen keyboard.
 */
import type { InputHub } from './hub';

export type MidiState = 'unsupported' | 'insecure' | 'idle' | 'requesting' | 'ready' | 'denied' | 'error';

export interface MidiDevice {
  id: string;
  name: string;
  manufacturer: string;
  connected: boolean;
}

export interface MidiStatus {
  state: MidiState;
  message: string;
  devices: MidiDevice[];
  /** A device id, 'all', or null when nothing is selected. */
  selectedId: string | null;
  lastNoteAt: number | null;
}

interface MidiEnvironment {
  requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<MIDIAccess>;
  isSecureContext: boolean;
}

export function detectMidi(env: MidiEnvironment): { state: MidiState; message: string } {
  if (typeof env.requestMIDIAccess !== 'function') {
    return {
      state: 'unsupported',
      message:
        'This browser does not support Web MIDI (Safari on iPad, iPhone and Mac does not). You can practise with the on-screen keyboard, or use Chrome or Edge on a computer for a MIDI keyboard.',
    };
  }
  if (!env.isSecureContext) {
    return { state: 'insecure', message: 'MIDI keyboards need a secure (https or localhost) page.' };
  }
  return { state: 'idle', message: 'Connect a MIDI keyboard, then choose “Connect MIDI”.' };
}

function browserEnvironment(): MidiEnvironment {
  if (typeof navigator === 'undefined') return { isSecureContext: false };
  const nav = navigator as Navigator & { requestMIDIAccess?: MidiEnvironment['requestMIDIAccess'] };
  return {
    requestMIDIAccess: typeof nav.requestMIDIAccess === 'function' ? nav.requestMIDIAccess.bind(nav) : undefined,
    isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
  };
}

export class MidiManager {
  private status: MidiStatus;
  private access: MIDIAccess | null = null;
  private listeners = new Set<() => void>();
  private boundInputs = new Map<string, MIDIInput>();
  private readonly hub: InputHub;
  private readonly env: MidiEnvironment;

  constructor(hub: InputHub, env: MidiEnvironment = browserEnvironment()) {
    this.hub = hub;
    this.env = env;
    const detected = detectMidi(env);
    this.status = { ...detected, devices: [], selectedId: null, lastNoteAt: null };
  }

  get supported(): boolean {
    return this.status.state !== 'unsupported' && this.status.state !== 'insecure';
  }

  getStatus = (): MidiStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(patch: Partial<MidiStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const l of [...this.listeners]) l();
  }

  /** Ask for MIDI access. Must be called from a user action. Never throws. */
  async connect(): Promise<void> {
    if (!this.supported || !this.env.requestMIDIAccess) return;
    if (this.status.state === 'requesting') return;
    this.update({ state: 'requesting', message: 'Waiting for permission to use MIDI devices…' });
    try {
      const access = await this.env.requestMIDIAccess({ sysex: false });
      this.access = access;
      access.onstatechange = () => this.refreshDevices();
      this.refreshDevices();
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
      const denied = name === 'SecurityError' || name === 'NotAllowedError' || name === 'PermissionDeniedError';
      this.update({
        state: denied ? 'denied' : 'error',
        message: denied
          ? 'MIDI permission was not granted. You can allow it in the browser’s site settings and try again.'
          : 'MIDI could not be started in this browser.',
      });
    }
  }

  private refreshDevices(): void {
    const access = this.access;
    if (!access) return;
    const devices: MidiDevice[] = [];
    access.inputs.forEach((input) => {
      devices.push({
        id: input.id,
        name: input.name || 'MIDI device',
        manufacturer: input.manufacturer || '',
        connected: input.state === 'connected',
      });
    });
    let selectedId = this.status.selectedId;
    if (selectedId && selectedId !== 'all' && !devices.some((d) => d.id === selectedId && d.connected)) {
      // The selected device went away: release its notes and fall back to all inputs.
      this.hub.releaseWhere(`midi:${selectedId}:`, 'midi');
      selectedId = 'all';
    }
    if (selectedId === null) selectedId = 'all';
    const connected = devices.filter((d) => d.connected);
    this.update({
      state: 'ready',
      devices,
      selectedId,
      message:
        connected.length === 0
          ? 'MIDI is on, but no keyboard is connected. Plug one in – it will appear here.'
          : `Listening to ${selectedId === 'all' ? connected.map((d) => d.name).join(', ') : connected.find((d) => d.id === selectedId)?.name ?? 'MIDI'}.`,
    });
    this.bindInputs();
  }

  private bindInputs(): void {
    const access = this.access;
    if (!access) return;
    const wanted = new Map<string, MIDIInput>();
    access.inputs.forEach((input) => {
      if (input.state === 'connected' && (this.status.selectedId === 'all' || this.status.selectedId === input.id)) wanted.set(input.id, input);
    });
    for (const [id, input] of this.boundInputs) {
      if (!wanted.has(id)) {
        input.onmidimessage = null;
        this.hub.releaseWhere(`midi:${id}:`, 'midi');
        this.boundInputs.delete(id);
      }
    }
    for (const [id, input] of wanted) {
      if (this.boundInputs.has(id)) continue;
      input.onmidimessage = (e: MIDIMessageEvent) => this.onMessage(id, e);
      this.boundInputs.set(id, input);
    }
  }

  select(id: string): void {
    if (this.status.state !== 'ready') return;
    this.hub.releaseWhere('midi:', 'midi');
    for (const input of this.boundInputs.values()) input.onmidimessage = null;
    this.boundInputs.clear();
    this.update({ selectedId: id });
    this.refreshDevices();
  }

  disconnect(): void {
    for (const input of this.boundInputs.values()) input.onmidimessage = null;
    this.boundInputs.clear();
    this.hub.releaseWhere('midi:', 'midi');
    if (this.access) this.access.onstatechange = null;
    this.access = null;
    const detected = detectMidi(this.env);
    this.update({ ...detected, devices: [], selectedId: null });
  }

  /** Parse one MIDI message. Public for tests. */
  onMessage(deviceId: string, e: { data: Uint8Array | null; timeStamp: number }): void {
    const data = e.data;
    if (!data || data.length < 2) return;
    const status = data[0] & 0xf0;
    const channel = data[0] & 0x0f;
    const holder = `midi:${deviceId}:${channel}`;
    const time = e.timeStamp || performance.now();
    if (status === 0x90 && data.length >= 3) {
      const velocity = data[2];
      if (velocity === 0) this.hub.release(data[1], 'midi', holder, time);
      else {
        this.hub.press(data[1], velocity / 127, 'midi', holder, time);
        const now = Date.now();
        if (!this.status.lastNoteAt || now - this.status.lastNoteAt > 1000) this.update({ lastNoteAt: now });
      }
    } else if (status === 0x80) {
      this.hub.release(data[1], 'midi', holder, time);
    } else if (status === 0xb0 && data.length >= 3) {
      if (data[1] === 64) this.hub.sustain(data[2] >= 64, 'midi');
      else if (data[1] === 120 || data[1] === 123) this.hub.releaseWhere(holder, 'midi'); // all sound/notes off
    }
  }
}
