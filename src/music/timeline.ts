/**
 * Derived, playback- and practice-oriented views of a compiled arrangement.
 * Everything here is pure and computed from the same `MusicEvent` data the
 * notation renderer reads, so highlights, sound and scoring always agree.
 */
import type { Arrangement, Dynamic, Hand } from './types';

export interface PerfNote {
  /** `<eventId>:<midi>` of the event where the note is struck. */
  id: string;
  /** Event where the key is struck. */
  eventId: string;
  /** The struck event plus any tied continuations. */
  eventIds: string[];
  midi: number;
  hand: Hand;
  staff: number;
  measure: number;
  startTick: number;
  /** Notated end, including ties. */
  endTick: number;
  /** End used for sound (articulation and sustain pedal applied). */
  soundEndTick: number;
  /** 0–1 */
  velocity: number;
}

export interface Onset {
  tick: number;
  measure: number;
  notes: PerfNote[];
}

export type HandsOption = 'both' | 'right' | 'left';

const DYNAMIC_VELOCITY: Record<Dynamic, number> = { pp: 0.35, p: 0.45, mp: 0.55, mf: 0.65, f: 0.78, ff: 0.9 };

interface PedalSpan {
  start: number;
  end: number;
}

function pedalSpans(arr: Arrangement): PedalSpan[] {
  const spans: PedalSpan[] = [];
  let downAt: number | null = null;
  for (const e of arr.events) {
    if (!e.pedal) continue;
    if (e.pedal === 'down') {
      if (downAt === null) downAt = e.tick;
    } else if (e.pedal === 'up') {
      if (downAt !== null) spans.push({ start: downAt, end: e.tick });
      downAt = null;
    } else if (e.pedal === 'change') {
      if (downAt !== null) spans.push({ start: downAt, end: e.tick });
      downAt = e.tick;
    }
  }
  if (downAt !== null) spans.push({ start: downAt, end: arr.totalTicks });
  return spans;
}

const cache = new WeakMap<Arrangement, PerfNote[]>();

/** All notes as the performer strikes them: ties merged, chords split into single pitches. */
export function performanceNotes(arr: Arrangement): PerfNote[] {
  const cached = cache.get(arr);
  if (cached) return cached;

  const notes: PerfNote[] = [];
  // Open (tied) notes per voice: voiceKey -> midi -> note
  const open = new Map<string, Map<number, PerfNote>>();
  // A dynamic marking applies to its own staff until the next marking there.
  const dynamics = new Map<number, Dynamic>();

  for (const e of arr.events) {
    if (e.dynamic) dynamics.set(e.staff, e.dynamic);
    const dynamic = dynamics.get(e.staff) ?? 'mf';
    const voiceKey = `${e.staff}:${e.voice}`;
    const voiceOpen = open.get(voiceKey) ?? new Map<number, PerfNote>();
    const nextOpen = new Map<number, PerfNote>();
    if (e.kind === 'note') {
      const staccato = e.articulations?.includes('staccato') ?? false;
      const accent = e.articulations?.includes('accent') ?? false;
      for (const p of e.pitches) {
        const continued = e.tiedFromPrevious.includes(p.midi) ? voiceOpen.get(p.midi) : undefined;
        let note: PerfNote;
        if (continued) {
          continued.endTick = e.tick + e.duration;
          continued.eventIds.push(e.id);
          note = continued;
        } else {
          note = {
            id: `${e.id}:${p.midi}`,
            eventId: e.id,
            eventIds: [e.id],
            midi: p.midi,
            hand: e.hand,
            staff: e.staff,
            measure: e.measure,
            startTick: e.tick,
            endTick: e.tick + e.duration,
            soundEndTick: 0,
            velocity: Math.min(1, DYNAMIC_VELOCITY[dynamic] + (accent ? 0.12 : 0)),
          };
          notes.push(note);
        }
        const length = note.endTick - note.startTick;
        note.soundEndTick = staccato ? note.startTick + Math.max(60, Math.round(e.duration * 0.45)) : note.endTick - Math.min(48, Math.round(length * 0.06));
        if (e.tieToNext) nextOpen.set(p.midi, note);
      }
    }
    open.set(voiceKey, nextOpen);
  }

  const spans = pedalSpans(arr);
  if (spans.length > 0) {
    for (const n of notes) {
      const span = spans.find((s) => n.soundEndTick > s.start && n.soundEndTick <= s.end && n.startTick < s.end);
      if (span) n.soundEndTick = Math.max(n.soundEndTick, span.end);
    }
  }

  notes.sort((a, b) => a.startTick - b.startTick || a.midi - b.midi);
  cache.set(arr, notes);
  return notes;
}

export function targetHands(arr: Arrangement, option: HandsOption): Hand[] {
  if (option === 'both') return arr.hands;
  return arr.hands.includes(option) ? [option] : arr.hands;
}

/** Hands the arrangement lets the learner choose between. */
export function handOptions(arr: Arrangement): HandsOption[] {
  if (arr.hands.length < 2) return [arr.hands[0] ?? 'right'];
  return ['both', 'right', 'left'];
}

export interface TickRange {
  start: number;
  end: number;
}

/** Tick range covering measures `from`..`to` (inclusive, 0-based indices). */
export function measureRange(arr: Arrangement, from: number, to: number): TickRange {
  const first = arr.measures[Math.max(0, Math.min(from, arr.measures.length - 1))];
  const last = arr.measures[Math.max(0, Math.min(to, arr.measures.length - 1))];
  return { start: first.startTick, end: last.startTick + last.lengthTicks };
}

export function measureAtTick(arr: Arrangement, tick: number): number {
  for (let i = arr.measures.length - 1; i >= 0; i--) {
    if (tick >= arr.measures[i].startTick) return i;
  }
  return 0;
}

/** Notes struck inside a tick range. */
export function notesInRange(arr: Arrangement, range: TickRange, hands?: Hand[]): PerfNote[] {
  return performanceNotes(arr).filter(
    (n) => n.startTick >= range.start && n.startTick < range.end && (!hands || hands.includes(n.hand)),
  );
}

export function groupOnsets(notes: PerfNote[]): Onset[] {
  const byTick = new Map<number, Onset>();
  for (const n of notes) {
    let onset = byTick.get(n.startTick);
    if (!onset) {
      onset = { tick: n.startTick, measure: n.measure, notes: [] };
      byTick.set(n.startTick, onset);
    }
    onset.notes.push(n);
  }
  return [...byTick.values()].sort((a, b) => a.tick - b.tick);
}

export interface PracticeStep {
  index: number;
  tick: number;
  measure: number;
  /** Unique MIDI numbers the learner must play (both hands' notes merged when both are targeted). */
  required: number[];
  /** Target notes at this onset (for highlighting). */
  notes: PerfNote[];
  /** Event ids to highlight in the score. */
  eventIds: string[];
}

/** Steps for Wait-for-me mode: every onset that contains at least one target-hand note. */
export function practiceSteps(arr: Arrangement, hands: Hand[], range?: TickRange): PracticeStep[] {
  const r = range ?? { start: 0, end: arr.totalTicks };
  return groupOnsets(notesInRange(arr, r, hands)).map((onset, index) => ({
    index,
    tick: onset.tick,
    measure: onset.measure,
    required: [...new Set(onset.notes.map((n) => n.midi))].sort((a, b) => a - b),
    notes: onset.notes,
    eventIds: [...new Set(onset.notes.map((n) => n.eventId))],
  }));
}

/** Lowest and highest MIDI numbers used, optionally by a subset of hands. */
export function pitchSpan(arr: Arrangement, hands?: Hand[]): { low: number; high: number } | null {
  const notes = performanceNotes(arr).filter((n) => !hands || hands.includes(n.hand));
  if (notes.length === 0) return null;
  let low = 127;
  let high = 0;
  for (const n of notes) {
    low = Math.min(low, n.midi);
    high = Math.max(high, n.midi);
  }
  return { low, high };
}
