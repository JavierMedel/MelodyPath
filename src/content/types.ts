/**
 * Content types: songs (with arrangement variants) and the curriculum.
 *
 * All musical material is written in the arrangement DSL (see
 * src/music/compile.ts and docs/CONTENT_GUIDE.md) and compiled into the single
 * canonical `Arrangement` model that drives notation, playback and scoring.
 */
import type { ArrangementSource } from '../music/compile';
import type { HandsOption } from '../music/timeline';

export type Skill =
  | 'note-finding'
  | 'treble-clef'
  | 'bass-clef'
  | 'rhythm'
  | 'left-hand'
  | 'hands-together'
  | 'chords'
  | 'broken-chords'
  | 'accidentals'
  | 'expression'
  | 'independence';

export const SKILL_LABELS: Record<Skill, string> = {
  'note-finding': 'Finding notes',
  'treble-clef': 'Treble clef reading',
  'bass-clef': 'Bass clef reading',
  rhythm: 'Rhythm and counting',
  'left-hand': 'Left hand',
  'hands-together': 'Hands together',
  chords: 'Intervals and chords',
  'broken-chords': 'Broken chords',
  accidentals: 'Sharps and flats',
  expression: 'Expression and phrasing',
  independence: 'Hand independence',
};

/** Skills the app teaches but cannot measure from key presses. */
export const UNMEASURED_SKILLS: ReadonlySet<Skill> = new Set(['expression']);

export const SKILL_ORDER = Object.keys(SKILL_LABELS) as Skill[];

// ------------------------------------------------------------------ songs

export interface Reference {
  label: string;
  url: string;
  /** How the reference was used and its licence, in plain words. */
  note: string;
}

export interface SongRights {
  /** Copyright status of the original composition. */
  composition: string;
  /** What MelodyPath ships for this song. */
  arrangement: string;
  /** Scores consulted to check the melody. Nothing was copied from them. */
  references: Reference[];
}

export type Extent = 'excerpt' | 'theme' | 'complete';

export type SongGenre = 'baroque' | 'classical' | 'romantic' | 'impressionist' | 'waltz' | 'custom';

export const GENRE_LABELS: Record<SongGenre, string> = {
  baroque: 'Baroque',
  classical: 'Classical',
  romantic: 'Romantic',
  impressionist: 'Impressionist',
  waltz: 'Waltz',
  custom: 'Imported',
};

export const GENRE_ORDER: readonly SongGenre[] = ['baroque', 'classical', 'romantic', 'impressionist', 'waltz', 'custom'];

export interface SongVariant {
  /** Stable arrangement id – also used for progress. Never rename a published id. */
  id: string;
  /** Short name shown on variant tabs, e.g. "Melody" or "Hands together". */
  label: string;
  extent: Extent;
  /** e.g. "opening excerpt", "main theme", "first 16 measures". */
  extentLabel: string;
  skills: Skill[];
  learningNote: string;
  source: ArrangementSource;
}

export interface Song {
  /** Stable id of the composition (favourites are stored per song). */
  id: string;
  title: string;
  composer: string;
  composerDates: string;
  /** Full title of the original work. */
  work: string;
  /** Year or period of composition/publication. */
  year: string;
  /** Musical era or genre category used for discovery and filtering. */
  genre?: SongGenre;
  about: string;
  rights: SongRights;
  variants: SongVariant[];
}

export function songGenre(song: Song): SongGenre {
  return song.genre ?? 'classical';
}

// ------------------------------------------------------------- curriculum

export type LevelNumber = 1 | 2 | 3 | 4 | 5 | 6;

export interface KeyMark {
  midi: number;
  label?: string;
  tone?: 'teal' | 'amber' | 'indigo';
}

export type Illustration =
  | { kind: 'keyboard'; low: number; high: number; marks: KeyMark[]; caption: string; showLabels?: boolean }
  | { kind: 'notation'; music: ArrangementSource; caption: string }
  | { kind: 'fingers'; caption: string };

export interface FindKeyPrompt {
  text: string;
  /** Accepted MIDI notes. */
  accept: number[];
  /** Accept the same pitch class in any octave of the visible keyboard. */
  anyOctave?: boolean;
}

export interface FindKeysExercise {
  kind: 'find-keys';
  instructions: string;
  /** Visible keyboard range, inclusive MIDI numbers. */
  low: number;
  high: number;
  prompts: FindKeyPrompt[];
  /** Show note names on the keys (off when the exercise is about finding them). */
  labels: boolean;
  /** Passing: finish every prompt with at most this many wrong keys. */
  maxWrong: number;
}

export interface PlayExercise {
  kind: 'play';
  instructions: string;
  /** Inline exercise music, or a song arrangement from the library. */
  music: ArrangementSource | { arrangement: string };
  mode: 'wait' | 'rhythm' | 'section';
  /** Section exercises: repetitions of the whole exercise (default 4). */
  repeats?: number;
  hands?: HandsOption;
  tempoBpm?: number;
  /** Rhythm-tapping: any key counts, only timing is checked. */
  anyPitch?: boolean;
  /** 'after-mistake' hides the target keys until a wrong note (reading practice). */
  hints?: 'show' | 'after-mistake';
  metronome?: boolean;
  /**
   * Pass criteria for a completed run. Wait mode uses note accuracy; rhythm
   * mode the rhythm score; section mode the best repetition's score.
   */
  pass: { minAccuracy?: number; minScore?: number };
}

export type LessonExercise = FindKeysExercise | PlayExercise;

export interface Lesson {
  id: string;
  level: LevelNumber;
  title: string;
  objective: string;
  /** Short paragraphs. */
  explanation: string[];
  illustration?: Illustration;
  /** What the demonstration shows (it is never scored). */
  demonstration: string;
  exercise: LessonExercise;
  /** Human-readable success criteria. */
  successCriteria: string;
  /** What the app actually checks. */
  measured: string;
  /** Concepts taught in this lesson that the app does not score. */
  notMeasured?: string;
  /** Encouraging message shown after passing (always alongside the real numbers). */
  completion: string;
  skills: Skill[];
  minutes: number;
  /** Optional pointer to related material, e.g. the full song in the library. */
  related?: { text: string; to: string };
}

export interface Level {
  number: LevelNumber;
  title: string;
  summary: string;
  lessons: Lesson[];
}
