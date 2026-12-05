/**
 * On-screen piano keyboard.
 *
 * - Multi-touch with glissando: the container captures each pointer and the key
 *   under the finger is found with elementFromPoint, so sliding plays new keys.
 * - Keyboard accessible: one tab stop, arrow keys move between keys, Enter or
 *   Space plays the focused key.
 * - Every coloured state also has a glyph (● next, ♪ demo, ✓ correct, ✗ wrong),
 *   so nothing relies on colour alone.
 * Notes go into the shared InputHub (source "touch"), like every other input.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { inputHub } from '../input/hub';
import { isBlackKey, letterName, MIDDLE_C, octaveOf, pitchClass, spokenNoteName } from '../music/pitch';

export type KeyLabelMode = 'none' | 'notes' | 'computer';

export interface PianoKeyboardProps {
  low: number;
  high: number;
  active?: ReadonlySet<number>;
  targets?: ReadonlySet<number>;
  /** Upcoming keys (shown in blue as an early visual cue). */
  upcoming?: ReadonlySet<number>;
  demo?: ReadonlySet<number>;
  feedback?: ReadonlyMap<number, 'correct' | 'wrong'>;
  /** Illustration marks (e.g. finger numbers) drawn in amber. */
  marks?: ReadonlyMap<number, string>;
  labels?: KeyLabelMode;
  computerHints?: ReadonlyMap<number, string>;
  interactive?: boolean;
  /** Keys outside this range are drawn dimmed (e.g. a lesson's allowed range). */
  dimOutside?: readonly [number, number];
  /** Approximate width of one white key in px (used to decide which labels fit). */
  whiteKeyPx?: number;
  label?: string;
}

/** Small realistic offsets of black keys from the gap between white keys (fraction of a white key). */
const BLACK_OFFSET: Record<number, number> = { 1: -0.09, 3: 0.09, 6: -0.11, 8: 0, 10: 0.11 };
const BLACK_WIDTH = 0.6;

export function PianoKeyboard({
  low: lowIn,
  high: highIn,
  active,
  targets,
  upcoming,
  demo,
  feedback,
  marks,
  labels = 'notes',
  computerHints,
  interactive = true,
  dimOutside,
  whiteKeyPx = 48,
  label = 'Piano keyboard',
}: PianoKeyboardProps) {
  const low = isBlackKey(lowIn) ? lowIn - 1 : lowIn;
  const high = isBlackKey(highIn) ? highIn + 1 : highIn;
  const containerRef = useRef<HTMLDivElement>(null);
  const keyRefs = useRef(new Map<number, HTMLButtonElement>());
  const pointers = useRef(new Map<number, number>());
  const focusHeld = useRef<number | null>(null);
  const [focusMidi, setFocusMidi] = useState<number>(() => (MIDDLE_C >= low && MIDDLE_C <= high ? MIDDLE_C : low));
  const focusKey = Math.min(Math.max(focusMidi, low), high);

  const layout = useMemo(() => {
    const whites: number[] = [];
    for (let m = low; m <= high; m++) if (!isBlackKey(m)) whites.push(m);
    const whitePct = 100 / Math.max(1, whites.length);
    const blacks: { midi: number; left: number; width: number }[] = [];
    whites.forEach((w, i) => {
      const b = w + 1;
      if (b <= high && isBlackKey(b)) {
        const centre = (i + 1) * whitePct + (BLACK_OFFSET[pitchClass(b)] ?? 0) * whitePct;
        blacks.push({ midi: b, left: centre - (BLACK_WIDTH * whitePct) / 2, width: BLACK_WIDTH * whitePct });
      }
    });
    return { whites, blacks };
  }, [low, high]);

  // Release anything still held by this keyboard when it unmounts.
  useEffect(() => {
    const held = pointers.current;
    return () => {
      for (const [pointerId, midi] of held) inputHub.release(midi, 'touch', `touch:${pointerId}`);
      held.clear();
      if (focusHeld.current !== null) inputHub.release(focusHeld.current, 'touch', 'touch:focus');
      focusHeld.current = null;
    };
  }, []);

  const midiAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y);
    const keyEl = el instanceof Element ? el.closest<HTMLElement>('[data-midi]') : null;
    if (!keyEl || !containerRef.current?.contains(keyEl)) return null;
    const midi = Number(keyEl.dataset.midi);
    return Number.isFinite(midi) ? midi : null;
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-midi]') : null;
    const midi = target ? Number(target.dataset.midi) : midiAt(e.clientX, e.clientY);
    if (midi === null || !Number.isFinite(midi)) return;
    e.preventDefault();
    try {
      containerRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* capture is an optimisation only */
    }
    const previous = pointers.current.get(e.pointerId);
    if (previous !== undefined) inputHub.release(previous, 'touch', `touch:${e.pointerId}`, e.timeStamp);
    pointers.current.set(e.pointerId, midi);
    inputHub.press(midi, 0.72, 'touch', `touch:${e.pointerId}`, e.timeStamp);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const current = pointers.current.get(e.pointerId);
    if (current === undefined) return;
    const midi = midiAt(e.clientX, e.clientY);
    if (midi === null || midi === current) return;
    const holder = `touch:${e.pointerId}`;
    inputHub.release(current, 'touch', holder, e.timeStamp);
    pointers.current.set(e.pointerId, midi);
    inputHub.press(midi, 0.62, 'touch', holder, e.timeStamp);
  };

  const endPointer = (e: PointerEvent<HTMLDivElement>) => {
    const current = pointers.current.get(e.pointerId);
    if (current === undefined) return;
    pointers.current.delete(e.pointerId);
    inputHub.release(current, 'touch', `touch:${e.pointerId}`, e.timeStamp);
  };

  const moveFocus = (midi: number) => {
    const next = Math.min(Math.max(midi, low), high);
    setFocusMidi(next);
    keyRefs.current.get(next)?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, midi: number) => {
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        e.preventDefault();
        moveFocus(midi + 1);
        return;
      case 'ArrowLeft':
      case 'ArrowDown':
        e.preventDefault();
        moveFocus(midi - 1);
        return;
      case 'Home':
        e.preventDefault();
        moveFocus(low);
        return;
      case 'End':
        e.preventDefault();
        moveFocus(high);
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        e.stopPropagation();
        if (!interactive || e.repeat || focusHeld.current !== null) return;
        focusHeld.current = midi;
        inputHub.press(midi, 0.72, 'touch', 'touch:focus', e.timeStamp);
        return;
    }
  };

  const onKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if ((e.key === 'Enter' || e.key === ' ') && focusHeld.current !== null) {
      e.preventDefault();
      inputHub.release(focusHeld.current, 'touch', 'touch:focus', e.timeStamp);
      focusHeld.current = null;
    }
  };

  const onBlurKey = () => {
    if (focusHeld.current !== null) {
      inputHub.release(focusHeld.current, 'touch', 'touch:focus');
      focusHeld.current = null;
    }
  };

  const renderKey = (midi: number, black: boolean, style?: { left: string; width: string }) => {
    const fb = feedback?.get(midi);
    const isTarget = targets?.has(midi) ?? false;
    const isUpcoming = !isTarget && (upcoming?.has(midi) ?? false);
    const isDemo = demo?.has(midi) ?? false;
    const mark = marks?.get(midi);
    const outside = dimOutside ? midi < dimOutside[0] || midi > dimOutside[1] : false;
    const glyph = fb === 'wrong' ? '✗' : fb === 'correct' ? '✓' : isTarget ? '●' : isDemo ? '♪' : isUpcoming ? '◦' : (mark ?? null);
    const stateClass =
      fb === 'wrong'
        ? ' is-wrong'
        : fb === 'correct'
          ? ' is-correct'
          : isTarget
            ? ' is-target'
            : isDemo
              ? ' is-demo'
              : isUpcoming
                ? ' is-upcoming'
                : mark !== undefined
                  ? ' is-mark'
                  : '';
    let text: string | null = null;
    if (labels === 'notes') {
      if (!black) text = pitchClass(midi) === 0 && whiteKeyPx >= 30 ? `C${octaveOf(midi)}` : letterName(midi);
      else if (whiteKeyPx >= 44) text = letterName(midi);
    } else if (labels === 'computer') {
      text = computerHints?.get(midi) ?? null;
    }
    const className = `piano-key ${black ? 'black' : 'white'}${active?.has(midi) ? ' is-active' : ''}${stateClass}${outside ? ' is-outside' : ''}${interactive ? '' : ' is-disabled'}`;
    return (
      <button
        key={midi}
        ref={(el) => {
          if (el) keyRefs.current.set(midi, el);
          else keyRefs.current.delete(midi);
        }}
        type="button"
        className={className}
        style={style}
        data-midi={midi}
        tabIndex={midi === focusKey ? 0 : -1}
        aria-label={spokenNoteName(midi)}
        aria-disabled={interactive ? undefined : true}
        onKeyDown={(e) => onKeyDown(e, midi)}
        onKeyUp={onKeyUp}
        onBlur={onBlurKey}
        onFocus={() => setFocusMidi(midi)}
      >
        {midi === MIDDLE_C && !black ? <span className="key-mc" aria-hidden="true" /> : null}
        {glyph ? (
          <span className="key-glyph" aria-hidden="true">
            {glyph}
          </span>
        ) : null}
        {text ? (
          <span className="key-label" aria-hidden="true">
            {text}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div
      ref={containerRef}
      className="piano"
      role="group"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onLostPointerCapture={endPointer}
      onContextMenu={(e) => e.preventDefault()}
    >
      {layout.whites.map((m) => renderKey(m, false))}
      {layout.blacks.map((b) => renderKey(b.midi, true, { left: `${b.left}%`, width: `${b.width}%` }))}
    </div>
  );
}
