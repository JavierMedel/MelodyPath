/**
 * Canonical musical data model for MelodyPath.
 *
 * Every feature – notation, playback, practice targets and scoring – reads the
 * same compiled `Arrangement`. Musical time is stored as integer ticks so that
 * nothing accumulates floating-point drift.
 *
 * Resolution: PPQ = 480 ticks per quarter note.
 *   whole = 1920, half = 960, quarter = 480, eighth = 240, sixteenth = 120,
 *   triplet eighth = 160, triplet quarter = 320.
 */
export const PPQ = 480;

export type Hand = 'right' | 'left';
export type Clef = 'treble' | 'bass';
export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type Alter = -2 | -1 | 0 | 1 | 2;

/** A pitch with its notated spelling (C#4 and Db4 share MIDI 61 but are written differently). */
export interface SpelledPitch {
  step: Step;
  alter: Alter;
  octave: number;
  /** MIDI note number, middle C (C4) = 60. */
  midi: number;
}

export type NoteValue = 'w' | 'h' | 'q' | '8' | '16';

export interface NotatedDuration {
  value: NoteValue;
  dots: 0 | 1;
  /** Part of a 3-in-the-time-of-2 triplet group. */
  triplet: boolean;
}

export type Dynamic = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff';
export type Articulation = 'staccato' | 'accent' | 'tenuto';
export type PedalMark = 'down' | 'up' | 'change';

export interface MusicEvent {
  /** Stable, unique within the arrangement: `<arrangementId>.s<staff>v<voice>.m<measure>.<index>` */
  id: string;
  kind: 'note' | 'rest';
  /** 0-based measure index (the pickup, if any, is measure 0). */
  measure: number;
  /** Absolute onset in ticks from the start of the arrangement. */
  tick: number;
  /** Notated duration in ticks. */
  duration: number;
  notated: NotatedDuration;
  hand: Hand;
  /** Index into `Arrangement.staves` (0 = upper staff). */
  staff: number;
  /** 1-based voice number within the staff. */
  voice: number;
  /** Empty for rests. More than one pitch = a chord (simultaneous notes). */
  pitches: SpelledPitch[];
  /** Pitches of this event continue (tie) into the next event of the same voice. */
  tieToNext: boolean;
  /** MIDI numbers that are a tied continuation from the previous event (not re-struck). */
  tiedFromPrevious: number[];
  /** Optional fingering per pitch (same order as `pitches`), 1 = thumb … 5 = little finger. */
  fingering?: (number | null)[];
  dynamic?: Dynamic;
  articulations?: Articulation[];
  slur?: 'start' | 'end';
  pedal?: PedalMark;
  /** A whole-measure rest. */
  measureRest?: boolean;
  /** Index of the triplet group this event belongs to within its voice (for notation brackets). */
  tupletGroup?: number;
}

export interface StaffDef {
  clef: Clef;
  hand: Hand;
  /** Stem direction for a staff with one voice; automatic when absent. Two voices are always up / down. */
  stems?: 'up' | 'down';
}

export interface TimeSignature {
  beats: number;
  beatValue: 2 | 4 | 8;
}

export interface KeySignature {
  /** Conventional key name used by the notation renderer, e.g. 'C', 'G', 'D', 'F', 'Bb', 'Am', 'Em'. */
  name: string;
  /** Number of sharps (positive) or flats (negative). */
  fifths: number;
  mode: 'major' | 'minor';
}

export interface MeasureInfo {
  index: number;
  /** Displayed measure number. A pickup is numbered 0; the first full bar is 1. */
  number: number;
  startTick: number;
  lengthTicks: number;
  isPickup: boolean;
}

export type Difficulty = 1 | 2 | 3 | 4 | 5;

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  1: 'First steps',
  2: 'Beginner',
  3: 'Late beginner',
  4: 'Early intermediate',
  5: 'Intermediate',
};

export interface Tempo {
  /** Beats per minute of `beatUnit`. */
  bpm: number;
  beatUnit: 'q' | 'h' | 'q.' | '8';
}

/** Compiled, validated arrangement – the single source of truth for one playable piece of music. */
export interface Arrangement {
  id: string;
  title: string;
  arrangementTitle: string;
  difficulty: Difficulty;
  key: KeySignature;
  time: TimeSignature;
  tempo: Tempo;
  pickupTicks: number;
  staves: StaffDef[];
  measures: MeasureInfo[];
  /** Sorted by tick, then staff, then voice. */
  events: MusicEvent[];
  /** Hands that actually contain notes. */
  hands: Hand[];
  totalTicks: number;
}

export function ticksPerMeasure(time: TimeSignature): number {
  return (time.beats * PPQ * 4) / time.beatValue;
}

/**
 * Ticks per metronome beat: the time-signature denominator, except compound
 * metres (6/8, 9/8, 12/8) which are counted in dotted quarters.
 */
export function ticksPerBeat(time: TimeSignature): number {
  if (time.beatValue === 8 && time.beats % 3 === 0 && time.beats > 3) return PPQ * 1.5;
  return (PPQ * 4) / time.beatValue;
}

export function tempoBeatTicks(tempo: Tempo): number {
  switch (tempo.beatUnit) {
    case 'h':
      return PPQ * 2;
    case 'q.':
      return PPQ * 1.5;
    case '8':
      return PPQ / 2;
    default:
      return PPQ;
  }
}

/** Seconds per tick at the given tempo. */
export function secondsPerTick(tempo: Tempo): number {
  return 60 / tempo.bpm / tempoBeatTicks(tempo);
}
