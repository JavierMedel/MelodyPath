/**
 * Keyboard dock: sizes the on-screen keyboard to the available width (keys stay
 * comfortably tappable), centres it on the music's range, follows the notes
 * that need to be played, and offers octave-shift buttons.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { keyboardPiano, useComputerKeyboardBase } from '../input/devices';
import { useInputActivity } from '../input/inputRouter';
import { isBlackKey } from '../music/pitch';
import { Icon } from './Icon';
import { PianoKeyboard, type KeyLabelMode } from './PianoKeyboard';

const LOWEST = 21; // A0
const HIGHEST = 108; // C8
const MIN_WHITE_PX = 38;
const MAX_WHITE_PX = 64;

/** Move `n` white keys up (or down when negative) from a white key. */
function addWhites(midi: number, n: number): number {
  let m = midi;
  let left = Math.abs(n);
  const dir = Math.sign(n);
  while (left > 0) {
    m += dir;
    if (!isBlackKey(m)) left--;
  }
  return m;
}

function whitesBetween(low: number, high: number): number {
  let count = 0;
  for (let m = low; m <= high; m++) if (!isBlackKey(m)) count++;
  return count;
}

function toWhite(midi: number, dir: -1 | 1): number {
  return isBlackKey(midi) ? midi + dir : midi;
}

/** Choose a window of `count` white keys that contains [lo, hi], centred on it and clamped to the piano. */
function windowFor(lo: number, hi: number, count: number): number {
  const span = whitesBetween(toWhite(lo, -1), toWhite(hi, 1));
  const extra = Math.max(0, count - span);
  let start = addWhites(toWhite(lo, -1), -Math.floor(extra / 2));
  // Prefer to start on a C or F when that still fits the notes – it reads more naturally.
  for (let i = 0; i < 3; i++) {
    const pc = start % 12;
    if (pc === 0 || pc === 5) break;
    const candidate = addWhites(start, -1);
    if (addWhites(candidate, count - 1) >= hi) start = candidate;
    else break;
  }
  return clampStart(start, count);
}

function clampStart(start: number, count: number): number {
  let s = Math.max(LOWEST, start);
  if (isBlackKey(s)) s -= 1;
  while (addWhites(s, count - 1) > HIGHEST && s > LOWEST) s = addWhites(s, -1);
  return s;
}

/** Keep the window unless the notes in `followKey` ("lowest:highest") fall outside it. */
function follow(start: number, followKey: string, count: number): number {
  if (!followKey) return start;
  const [a, b] = followKey.split(':').map(Number);
  return a >= start && b <= addWhites(start, count - 1) ? start : windowFor(a, b, count);
}

export interface KeyboardPanelProps {
  /** The pitch span the music uses – the keyboard starts centred on it. */
  range: readonly [number, number];
  targets?: ReadonlySet<number>;
  upcoming?: ReadonlySet<number>;
  demo?: ReadonlySet<number>;
  feedback?: ReadonlyMap<number, 'correct' | 'wrong'>;
  marks?: ReadonlyMap<number, string>;
  labels: KeyLabelMode;
  dimOutside?: readonly [number, number];
  interactive?: boolean;
  /** Accessible name of the keyboard group. */
  label?: string;
}

export function KeyboardPanel({ range, targets, upcoming, demo, feedback, marks, labels, dimOutside, interactive = true, label }: KeyboardPanelProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const activity = useInputActivity();

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? el.clientWidth);
      setWidth((prev) => (Math.abs(prev - w) >= 2 ? w : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [lo, hi] = range;
  const needWhites = whitesBetween(toWhite(lo, -1), toWhite(hi, 1));
  const count = useMemo(() => {
    if (width <= 0) return Math.max(15, needWhites);
    const fit = Math.floor(width / MIN_WHITE_PX);
    const comfortable = Math.ceil(width / MAX_WHITE_PX);
    // Show the music's whole range when it fits; never make keys narrower than MIN_WHITE_PX.
    return Math.max(7, Math.min(52, fit, Math.max(comfortable, needWhites + 2)));
  }, [width, needWhites]);

  // Notes that must be played (or are being demonstrated), as "lowest:highest".
  const followKey = useMemo(() => {
    const activeNotes = [...(targets ?? []), ...(demo ?? [])];
    const notes = activeNotes.length > 0 ? activeNotes : [...(upcoming ?? [])];
    return notes.length ? `${Math.min(...notes)}:${Math.max(...notes)}` : '';
  }, [targets, demo, upcoming]);

  const layoutKey = `${lo}:${hi}:${count}`;
  const [start, setStart] = useState(() => follow(windowFor(lo, hi, count), followKey, count));
  const [placedFor, setPlacedFor] = useState({ layoutKey, followKey });

  // Re-centre when the range or the number of visible keys changes, and move to
  // a new set of notes that falls outside the window. Manual octave shifts are
  // kept otherwise.
  if (placedFor.layoutKey !== layoutKey || placedFor.followKey !== followKey) {
    const base = placedFor.layoutKey !== layoutKey ? windowFor(lo, hi, count) : start;
    setPlacedFor({ layoutKey, followKey });
    setStart(follow(base, followKey, count));
  }

  const end = addWhites(start, count - 1);

  const shift = (dir: -1 | 1) => {
    setStart((s) => clampStart(addWhites(s, dir * 7), count));
  };

  useComputerKeyboardBase(); // re-render when Z / X moves the computer-keyboard octave
  const hints = labels === 'computer' ? keyboardPiano.hints() : undefined;

  const whitePx = width > 0 ? width / count : 48;

  return (
    <div className="keyboard-panel">
      <button
        type="button"
        className="btn btn-icon btn-sm shift"
        onClick={() => shift(-1)}
        disabled={start <= LOWEST}
        aria-label="Show lower notes"
        title="Show lower notes"
      >
        <Icon name="chevronLeft" />
      </button>
      <div className="piano-host" ref={hostRef}>
        <PianoKeyboard
          low={start}
          high={end}
          active={activity.active}
          targets={targets}
          upcoming={upcoming}
          demo={demo}
          feedback={feedback}
          marks={marks}
          labels={labels}
          computerHints={hints}
          interactive={interactive}
          dimOutside={dimOutside}
          whiteKeyPx={whitePx}
          label={label}
        />
      </div>
      <button
        type="button"
        className="btn btn-icon btn-sm shift"
        onClick={() => shift(1)}
        disabled={end >= HIGHEST}
        aria-label="Show higher notes"
        title="Show higher notes"
      >
        <Icon name="chevronRight" />
      </button>
    </div>
  );
}
