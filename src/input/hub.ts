/**
 * InputHub merges every note source (touch, computer keyboard, MIDI,
 * microphone) into one stream of note-on/note-off events.
 *
 * Each key keeps a count per "holder" (a pointer, a keyboard key, a MIDI
 * channel …). Every press emits a note-on (so a re-strike from another source
 * is a real new attack), but note-off is only emitted when the last holder lets
 * go – no stuck or prematurely released notes when sources overlap.
 */
export type InputSource = 'touch' | 'keyboard' | 'midi' | 'mic';

export interface NoteInputEvent {
  type: 'on' | 'off';
  midi: number;
  /** 0–1 */
  velocity: number;
  source: InputSource;
  /** performance.now() timestamp in milliseconds. */
  time: number;
}

export type SustainEvent = { type: 'sustain'; down: boolean; source: InputSource; time: number };

type Listener = (e: NoteInputEvent | SustainEvent) => void;

export class InputHub {
  private holders = new Map<number, Map<string, number>>();
  private listeners = new Set<Listener>();
  private readonly now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: NoteInputEvent | SustainEvent): void {
    for (const l of [...this.listeners]) l(e);
  }

  /**
   * @param holder unique id of what is holding the key, e.g. `touch:3`, `key:KeyA`, `midi:<device>:<channel>`.
   */
  press(midi: number, velocity: number, source: InputSource, holder: string, time = this.now()): void {
    if (!Number.isInteger(midi) || midi < 0 || midi > 127) return;
    let map = this.holders.get(midi);
    if (!map) {
      map = new Map();
      this.holders.set(midi, map);
    }
    map.set(holder, (map.get(holder) ?? 0) + 1);
    this.emit({ type: 'on', midi, velocity: Math.max(0.05, Math.min(1, velocity)), source, time });
  }

  release(midi: number, source: InputSource, holder: string, time = this.now()): void {
    const map = this.holders.get(midi);
    if (!map || !map.has(holder)) return;
    const count = (map.get(holder) ?? 1) - 1;
    if (count > 0) map.set(holder, count);
    else map.delete(holder);
    if (map.size === 0) {
      this.holders.delete(midi);
      this.emit({ type: 'off', midi, velocity: 0, source, time });
    }
  }

  /** Release everything held by holders starting with `prefix` (e.g. `key:` on window blur, `midi:abc` on disconnect). */
  releaseWhere(prefix: string, source: InputSource): void {
    for (const [midi, map] of [...this.holders]) {
      for (const holder of [...map.keys()]) {
        if (holder.startsWith(prefix)) {
          map.set(holder, 1);
          this.release(midi, source, holder);
        }
      }
    }
  }

  releaseAll(): void {
    for (const [midi, map] of [...this.holders]) {
      this.holders.delete(midi);
      if (map.size > 0) this.emit({ type: 'off', midi, velocity: 0, source: 'touch', time: this.now() });
    }
  }

  sustain(down: boolean, source: InputSource): void {
    this.emit({ type: 'sustain', down, source, time: this.now() });
  }

  isDown(midi: number): boolean {
    return this.holders.has(midi);
  }

  isHeldBy(midi: number, holder: string): boolean {
    return this.holders.get(midi)?.has(holder) ?? false;
  }

  activeNotes(): number[] {
    return [...this.holders.keys()].sort((a, b) => a - b);
  }
}

export const inputHub = new InputHub();
