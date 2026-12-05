import type { Alter, KeySignature, SpelledPitch, Step } from './types';

const STEP_SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const STEPS: Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

const PITCH_RE = /^([A-G])(##|#|bb|b|n)?(-?\d)$/;

export function midiFromSpelling(step: Step, alter: number, octave: number): number {
  return (octave + 1) * 12 + STEP_SEMITONES[step] + alter;
}

/** Parse scientific pitch notation such as `C4`, `F#5`, `Bb3`, `En4` (explicit natural). */
export function parsePitch(text: string): SpelledPitch | null {
  const m = PITCH_RE.exec(text);
  if (!m) return null;
  const step = m[1] as Step;
  const acc = m[2] ?? '';
  const alter = (acc === '##' ? 2 : acc === '#' ? 1 : acc === 'bb' ? -2 : acc === 'b' ? -1 : 0) as Alter;
  const octave = Number(m[3]);
  return { step, alter, octave, midi: midiFromSpelling(step, alter, octave) };
}

const ACCIDENTAL_SYMBOL: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };

/** Display name such as "F♯4". */
export function pitchLabel(p: SpelledPitch, withOctave = true): string {
  return `${p.step}${ACCIDENTAL_SYMBOL[p.alter] ?? ''}${withOctave ? p.octave : ''}`;
}

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

export function octaveOf(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

export function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

/** Name for a MIDI number without key context, e.g. 61 → "C♯4". */
export function midiName(midi: number, preferFlats = false): string {
  const names = preferFlats ? FLAT_NAMES : SHARP_NAMES;
  return `${names[pitchClass(midi)]}${octaveOf(midi)}`;
}

/** Both spellings for black keys, e.g. 61 → "C♯4 / D♭4"; white keys return a single name. */
export function midiNameBoth(midi: number): string {
  const sharp = midiName(midi);
  const flat = midiName(midi, true);
  return sharp === flat ? sharp : `${sharp} / ${flat}`;
}

export function letterName(midi: number): string {
  return SHARP_NAMES[pitchClass(midi)];
}

const BLACK = new Set([1, 3, 6, 8, 10]);
export function isBlackKey(midi: number): boolean {
  return BLACK.has(pitchClass(midi));
}

export const MIDDLE_C = 60;

const SPOKEN_ACCIDENTAL: Record<string, string> = { '♯': ' sharp', '♭': ' flat' };

/** Screen-reader name for a key, e.g. 61 → "C sharp 4", 60 → "C 4, middle C". */
export function spokenNoteName(midi: number): string {
  const name = midiName(midi);
  const acc = name[1] === '♯' || name[1] === '♭' ? SPOKEN_ACCIDENTAL[name[1]] : '';
  const base = `${name[0]}${acc} ${octaveOf(midi)}`;
  return midi === MIDDLE_C ? `${base}, middle C` : base;
}

/** Spell a MIDI number for staff display in a given key (used by Free play). */
export function spellMidi(midi: number, key?: KeySignature): SpelledPitch {
  const preferFlats = key ? key.fifths < 0 : false;
  const name = (preferFlats ? FLAT_NAMES : SHARP_NAMES)[pitchClass(midi)];
  const step = name[0] as Step;
  const alter = (name.length > 1 ? (name[1] === '♯' ? 1 : -1) : 0) as Alter;
  // B♯/C♭ never occur from these tables, so octave follows the MIDI octave.
  return { step, alter, octave: octaveOf(midi), midi };
}

const SHARP_ORDER: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

/** Alteration of every step implied by a key signature. */
export function keyAlterations(fifths: number): Record<Step, Alter> {
  const result: Record<Step, Alter> = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  if (fifths > 0) SHARP_ORDER.slice(0, fifths).forEach((s) => (result[s] = 1));
  if (fifths < 0) FLAT_ORDER.slice(0, -fifths).forEach((s) => (result[s] = -1));
  return result;
}

export const KEY_SIGNATURES: Record<string, KeySignature> = {
  C: { name: 'C', fifths: 0, mode: 'major' },
  G: { name: 'G', fifths: 1, mode: 'major' },
  D: { name: 'D', fifths: 2, mode: 'major' },
  A: { name: 'A', fifths: 3, mode: 'major' },
  E: { name: 'E', fifths: 4, mode: 'major' },
  B: { name: 'B', fifths: 5, mode: 'major' },
  'F#': { name: 'F#', fifths: 6, mode: 'major' },
  F: { name: 'F', fifths: -1, mode: 'major' },
  Bb: { name: 'Bb', fifths: -2, mode: 'major' },
  Eb: { name: 'Eb', fifths: -3, mode: 'major' },
  Ab: { name: 'Ab', fifths: -4, mode: 'major' },
  Db: { name: 'Db', fifths: -5, mode: 'major' },
  Gb: { name: 'Gb', fifths: -6, mode: 'major' },
  Am: { name: 'Am', fifths: 0, mode: 'minor' },
  Em: { name: 'Em', fifths: 1, mode: 'minor' },
  Bm: { name: 'Bm', fifths: 2, mode: 'minor' },
  'F#m': { name: 'F#m', fifths: 3, mode: 'minor' },
  'C#m': { name: 'C#m', fifths: 4, mode: 'minor' },
  'G#m': { name: 'G#m', fifths: 5, mode: 'minor' },
  Dm: { name: 'Dm', fifths: -1, mode: 'minor' },
  Gm: { name: 'Gm', fifths: -2, mode: 'minor' },
  Cm: { name: 'Cm', fifths: -3, mode: 'minor' },
  Fm: { name: 'Fm', fifths: -4, mode: 'minor' },
  Bbm: { name: 'Bbm', fifths: -5, mode: 'minor' },
};

export function keyDisplayName(key: KeySignature): string {
  const tonic = key.name.replace('m', '').replace('#', '♯').replace(/b$/, '♭');
  return `${tonic} ${key.mode}`;
}
