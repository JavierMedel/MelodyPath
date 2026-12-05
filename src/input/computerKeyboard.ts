/**
 * Computer-keyboard piano. Uses physical key positions (`KeyboardEvent.code`),
 * so the layout works on QWERTY, AZERTY, QWERTZ … in the same physical places.
 *
 *   W E   T Y U   O P        ← black keys
 *  A S D F G H J K L ; '     ← white keys  (A = C in the current octave)
 *   Z / X = octave down / up
 */
import type { InputHub } from './hub';

export const WHITE_KEY_CODES = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'];
const WHITE_OFFSETS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17];
export const BLACK_KEY_CODES = ['KeyW', 'KeyE', 'KeyT', 'KeyY', 'KeyU', 'KeyO', 'KeyP'];
const BLACK_OFFSETS = [1, 3, 6, 8, 10, 13, 15];

export const KEY_CODE_OFFSETS: Record<string, number> = {};
WHITE_KEY_CODES.forEach((c, i) => (KEY_CODE_OFFSETS[c] = WHITE_OFFSETS[i]));
BLACK_KEY_CODES.forEach((c, i) => (KEY_CODE_OFFSETS[c] = BLACK_OFFSETS[i]));

const DEFAULT_LABELS: Record<string, string> = {
  KeyA: 'A', KeyS: 'S', KeyD: 'D', KeyF: 'F', KeyG: 'G', KeyH: 'H', KeyJ: 'J', KeyK: 'K', KeyL: 'L',
  Semicolon: ';', Quote: "'", KeyW: 'W', KeyE: 'E', KeyT: 'T', KeyY: 'Y', KeyU: 'U', KeyO: 'O', KeyP: 'P', KeyZ: 'Z', KeyX: 'X',
};

export const MIN_BASE = 24; // C1
export const MAX_BASE = 96; // C7

export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file'].includes(type);
  }
  return false;
}

export interface KeyboardPianoOptions {
  hub: InputHub;
  /** MIDI number of the note under the A key. */
  base?: number;
  onBaseChange?: (base: number) => void;
}

/** Attaches computer-keyboard note input to `window`. Returns a detach function. */
export class KeyboardPiano {
  private base: number;
  private enabled = true;
  private held = new Map<string, number>();
  private labels: Record<string, string> = { ...DEFAULT_LABELS };
  private readonly hub: InputHub;
  private readonly onBaseChange?: (base: number) => void;
  private attached = false;

  constructor(options: KeyboardPianoOptions) {
    this.hub = options.hub;
    this.base = options.base ?? 60;
    this.onBaseChange = options.onBaseChange;
  }

  get baseNote(): number {
    return this.base;
  }

  /** Physical-key label for a code (uses the real keyboard layout where the browser exposes it). */
  label(code: string): string {
    return this.labels[code] ?? code;
  }

  /** Map of MIDI note → key label for the current octave, for on-screen hints. */
  hints(): Map<number, string> {
    const map = new Map<number, string>();
    for (const [code, offset] of Object.entries(KEY_CODE_OFFSETS)) map.set(this.base + offset, this.label(code));
    return map;
  }

  setBase(base: number): void {
    const next = Math.max(MIN_BASE, Math.min(MAX_BASE, Math.round(base / 12) * 12));
    if (next === this.base) return;
    this.releaseAll();
    this.base = next;
    this.onBaseChange?.(next);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  attach(): () => void {
    if (this.attached) return () => this.detach();
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.onVisibility);
    void this.loadLayout();
    return () => this.detach();
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.releaseAll();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseAll);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private async loadLayout(): Promise<void> {
    const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
    if (!kb?.getLayoutMap) return;
    try {
      const layout = await kb.getLayoutMap();
      for (const code of Object.keys(DEFAULT_LABELS)) {
        const key = layout.get(code);
        if (key) this.labels[code] = key.toUpperCase();
      }
    } catch {
      /* layout not available – keep US labels */
    }
  }

  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.releaseAll();
  };

  releaseAll = (): void => {
    for (const [code, midi] of this.held) this.hub.release(midi, 'keyboard', `key:${code}`);
    this.held.clear();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target)) return;
    if (e.code === 'KeyZ' || e.code === 'KeyX') {
      if (!e.repeat) this.setBase(this.base + (e.code === 'KeyZ' ? -12 : 12));
      e.preventDefault();
      return;
    }
    const offset = KEY_CODE_OFFSETS[e.code];
    if (offset === undefined) return;
    e.preventDefault();
    if (e.repeat || this.held.has(e.code)) return;
    const midi = this.base + offset;
    this.held.set(e.code, midi);
    this.hub.press(midi, 0.7, 'keyboard', `key:${e.code}`, e.timeStamp || performance.now());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const midi = this.held.get(e.code);
    if (midi === undefined) return;
    this.held.delete(e.code);
    this.hub.release(midi, 'keyboard', `key:${e.code}`, e.timeStamp || performance.now());
  };
}
