/**
 * Shared quantization & voice-building pipeline for imported MIDI and MusicXML
 * scores. Converts raw timed note events on MelodyPath's PPQ = 480 tick grid
 * into a clean, validated `ArrangementSource` that compiles through the exact
 * same pipeline as built-in songs.
 */
import { compileArrangement, type ArrangementSource, type StaffSource } from './compile';
import { KEY_SIGNATURES, octaveOf, parsePitch, pitchClass } from './pitch';
import { PPQ, ticksPerMeasure, type Arrangement, type Difficulty, type Hand, type KeySignature, type TimeSignature } from './types';

export const QUANTIZE_GRID = PPQ / 4; // 120 ticks = 16th note
export const MAX_IMPORT_MEASURES = 160;
const MIN_PIANO_MIDI = 21;
const MAX_PIANO_MIDI = 108;
const MAX_CHORD_NOTES = 5;

export interface RawImportNote {
  /** Start position in PPQ = 480 ticks (may be fractional before quantization). */
  startTick: number;
  /** Duration in PPQ = 480 ticks. */
  durationTick: number;
  /** MIDI note number (21–108). */
  midi: number;
  /** Optional explicit ASCII spelling (e.g. "F#4", "Bb3") from MusicXML. */
  spelling?: string;
  /** Optional explicit hand from staff/track assignment. */
  hand?: Hand;
}

export interface QuantizeInput {
  id: string;
  title: string;
  composer: string;
  keyName: string;
  time: TimeSignature;
  tempoBpm: number;
  notes: RawImportNote[];
  sourceFormat: 'midi' | 'musicxml';
  /** Optional opening pickup (anacrusis) length in PPQ = 480 ticks. */
  pickupTicks?: number;
}

export interface ImportedScoreResult {
  source: ArrangementSource;
  arrangement: Arrangement;
  composer: string;
  sourceFormat: 'midi' | 'musicxml';
  warnings: string[];
}

const DUR_ATOMS: { ticks: number; suffix: string }[] = [
  { ticks: 1920, suffix: '/w' },
  { ticks: 1440, suffix: '/h.' },
  { ticks: 960, suffix: '/h' },
  { ticks: 720, suffix: '/q.' },
  { ticks: 480, suffix: '/q' },
  { ticks: 360, suffix: '/8.' },
  { ticks: 240, suffix: '/8' },
  { ticks: 180, suffix: '/16.' }, // unused by compileArrangement, skipped below
  { ticks: 120, suffix: '/16' },
].filter((a) => a.ticks !== 180);

const SHARP_ASCII = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_ASCII = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Map (fifths, mode) to a supported MelodyPath key name, falling back cleanly. */
export function keyNameFromFifths(fifths: number, mode: 'major' | 'minor' = 'major'): string {
  const clamped = Math.max(-6, Math.min(6, Math.round(fifths)));
  for (const [name, ks] of Object.entries(KEY_SIGNATURES)) {
    if (ks.fifths === clamped && ks.mode === mode) return name;
  }
  return mode === 'minor' ? 'Am' : 'C';
}

/** Decompose any positive multiple of 120 ticks into valid MelodyPath duration atoms. */
export function decomposeTicks(ticks: number): { ticks: number; suffix: string }[] {
  const out: { ticks: number; suffix: string }[] = [];
  let rem = Math.round(ticks / QUANTIZE_GRID) * QUANTIZE_GRID;
  while (rem >= QUANTIZE_GRID) {
    let picked = DUR_ATOMS[DUR_ATOMS.length - 1];
    for (const atom of DUR_ATOMS) {
      if (atom.ticks <= rem) {
        picked = atom;
        break;
      }
    }
    out.push(picked);
    rem -= picked.ticks;
  }
  return out;
}

/** Spell a MIDI pitch in ASCII authoring syntax (e.g. "F#4", "Bb3"). */
export function spellMidiAscii(midi: number, key: KeySignature, explicit?: string): string {
  if (explicit) {
    const parsed = parsePitch(explicit);
    if (parsed && parsed.midi === midi) return explicit;
  }
  const preferFlats = key.fifths < 0;
  const table = preferFlats ? FLAT_ASCII : SHARP_ASCII;
  return `${table[pitchClass(midi)]}${octaveOf(midi)}`;
}

interface QuantizedChord {
  start: number;
  end: number;
  pitches: { midi: number; token: string }[];
}

function clampMidi(midi: number): number {
  let m = Math.round(midi);
  while (m < MIN_PIANO_MIDI) m += 12;
  while (m > MAX_PIANO_MIDI) m -= 12;
  return m;
}

/** Group raw notes for a single hand into non-overlapping quantized chord slices. */
function buildHandChords(notes: RawImportNote[], key: KeySignature, maxTick: number): QuantizedChord[] {
  const byStart = new Map<number, { duration: number; pitches: Map<number, string> }>();

  for (const n of notes) {
    const start = Math.max(0, Math.round(n.startTick / QUANTIZE_GRID) * QUANTIZE_GRID);
    if (start >= maxTick) continue;
    const dur = Math.max(QUANTIZE_GRID, Math.round(n.durationTick / QUANTIZE_GRID) * QUANTIZE_GRID);
    const midi = clampMidi(n.midi);
    const token = spellMidiAscii(midi, key, n.spelling);

    let bucket = byStart.get(start);
    if (!bucket) {
      bucket = { duration: dur, pitches: new Map() };
      byStart.set(start, bucket);
    } else {
      bucket.duration = Math.max(bucket.duration, dur);
    }
    if (!bucket.pitches.has(midi)) bucket.pitches.set(midi, token);
  }

  const starts = [...byStart.keys()].sort((a, b) => a - b);
  const chords: QuantizedChord[] = [];

  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const bucket = byStart.get(start)!;
    const nextStart = i + 1 < starts.length ? starts[i + 1] : maxTick;
    const rawEnd = Math.min(start + bucket.duration, nextStart, maxTick);
    const end = Math.max(start + QUANTIZE_GRID, Math.min(rawEnd, nextStart, maxTick));
    if (end <= start) continue;

    const sorted = [...bucket.pitches.entries()]
      .sort((a, b) => a[0] - b[0])
      .slice(0, MAX_CHORD_NOTES)
      .map(([midi, token]) => ({ midi, token }));
    if (sorted.length > 0) chords.push({ start, end, pitches: sorted });
  }
  return chords;
}

function formatPitchToken(pitches: { midi: number; token: string }[]): string {
  if (pitches.length === 1) return pitches[0].token;
  return `[${pitches.map((p) => p.token).join(' ')}]`;
}

/** Emit a MelodyPath authoring voice string (`m0 | m1 | ...`) across `measureCount` measures. */
function emitVoiceString(chords: QuantizedChord[], measureTicks: number, measureCount: number, pickupTicks = 0): string {
  const measureStrings: string[] = [];
  const totalTicks = pickupTicks > 0 ? pickupTicks + Math.max(0, measureCount - 1) * measureTicks : measureTicks * measureCount;

  for (let m = 0; m < measureCount; m++) {
    const mStart = pickupTicks > 0 ? (m === 0 ? 0 : pickupTicks + (m - 1) * measureTicks) : m * measureTicks;
    const mEnd = pickupTicks > 0 && m === 0 ? pickupTicks : mStart + measureTicks;
    const overlapping = chords.filter((c) => c.end > mStart && c.start < mEnd);
    if (overlapping.length === 0) {
      measureStrings.push('R');
      continue;
    }

    const tokens: string[] = [];
    let cursor = mStart;
    for (const c of overlapping) {
      const segStart = Math.max(cursor, c.start);
      if (segStart > cursor) {
        for (const atom of decomposeTicks(segStart - cursor)) {
          tokens.push(`r${atom.suffix}`);
        }
        cursor = segStart;
      }
      const segEnd = Math.min(mEnd, c.end);
      if (segEnd <= cursor) continue;

      const atoms = decomposeTicks(segEnd - cursor);
      const pitchTok = formatPitchToken(c.pitches);
      const continuesAfterMeasure = c.end > mEnd && mEnd < totalTicks;

      atoms.forEach((atom, idx) => {
        const tie = idx < atoms.length - 1 || continuesAfterMeasure ? '~' : '';
        tokens.push(`${pitchTok}${atom.suffix}${tie}`);
      });
      cursor = segEnd;
    }

    if (cursor < mEnd) {
      for (const atom of decomposeTicks(mEnd - cursor)) {
        tokens.push(`r${atom.suffix}`);
      }
    }
    measureStrings.push(tokens.join(' '));
  }

  return measureStrings.join(' | ');
}

function estimateDifficulty(hasBothHands: boolean, notes: RawImportNote[], measureCount: number): Difficulty {
  const density = notes.length / Math.max(1, measureCount);
  if (!hasBothHands && density <= 5) return 1;
  if (!hasBothHands) return 2;
  if (density <= 7) return 3;
  return 4;
}

/** Convert raw imported notes and metadata into a fully compiled & validated MelodyPath arrangement. */
export function buildImportedArrangement(input: QuantizeInput): ImportedScoreResult {
  const warnings: string[] = [];
  if (input.notes.length === 0) {
    throw new Error('No playable piano notes were found in this file.');
  }

  const keyName = KEY_SIGNATURES[input.keyName] ? input.keyName : 'C';
  const key = KEY_SIGNATURES[keyName];
  const validBeatValues = new Set([2, 4, 8]);
  const time: TimeSignature =
    input.time.beats >= 1 && input.time.beats <= 12 && validBeatValues.has(input.time.beatValue)
      ? input.time
      : { beats: 4, beatValue: 4 };
  if (time !== input.time) warnings.push('Exotic time signature normalized to 4/4.');

  const measureTicks = ticksPerMeasure(time);
  const tempoBpm = Math.max(40, Math.min(220, Math.round(input.tempoBpm || 100)));

  const rawPickup = input.pickupTicks ? Math.round(input.pickupTicks / QUANTIZE_GRID) * QUANTIZE_GRID : 0;
  const pickupTicks = rawPickup > 0 && rawPickup < measureTicks ? rawPickup : 0;
  const pickupStr = pickupTicks > 0 ? decomposeTicks(pickupTicks).map((a) => a.suffix.slice(1)).join(' ') : undefined;

  // Normalize leading silence if all notes start after measure 1+ (skip when a pickup is declared).
  const minStart = Math.min(...input.notes.map((n) => Math.max(0, n.startTick)));
  const trimMeasures = pickupTicks > 0 ? 0 : Math.floor(minStart / measureTicks);
  const offset = trimMeasures * measureTicks;
  const shifted = offset > 0 ? input.notes.map((n) => ({ ...n, startTick: Math.max(0, n.startTick - offset) })) : input.notes;

  // Determine total measures (capped for smooth real-time rendering).
  let maxEnd = 0;
  for (const n of shifted) {
    const end = Math.max(0, Math.round(n.startTick / QUANTIZE_GRID) * QUANTIZE_GRID) + Math.max(QUANTIZE_GRID, Math.round(n.durationTick / QUANTIZE_GRID) * QUANTIZE_GRID);
    if (end > maxEnd) maxEnd = end;
  }
  let measureCount =
    pickupTicks > 0
      ? 1 + Math.max(0, Math.ceil(Math.max(0, maxEnd - pickupTicks) / measureTicks))
      : Math.max(1, Math.ceil(maxEnd / measureTicks));
  if (measureCount > MAX_IMPORT_MEASURES) {
    warnings.push(`Piece trimmed to the first ${MAX_IMPORT_MEASURES} measures for smooth practice.`);
    measureCount = MAX_IMPORT_MEASURES;
  }
  const maxTick = pickupTicks > 0 ? pickupTicks + Math.max(0, measureCount - 1) * measureTicks : measureCount * measureTicks;

  // Split into right (treble) and left (bass) hands.
  const rightNotes: RawImportNote[] = [];
  const leftNotes: RawImportNote[] = [];
  for (const n of shifted) {
    if (n.hand === 'right') rightNotes.push(n);
    else if (n.hand === 'left') leftNotes.push(n);
    else if (n.midi >= 60) rightNotes.push(n);
    else leftNotes.push(n);
  }

  const rightChords = buildHandChords(rightNotes, key, maxTick);
  const leftChords = buildHandChords(leftNotes, key, maxTick);

  const staves: StaffSource[] = [];
  if (rightChords.length > 0) {
    staves.push({
      clef: 'treble',
      hand: 'right',
      voices: [emitVoiceString(rightChords, measureTicks, measureCount, pickupTicks)],
    });
  }
  if (leftChords.length > 0) {
    staves.push({
      clef: 'bass',
      hand: 'left',
      voices: [emitVoiceString(leftChords, measureTicks, measureCount, pickupTicks)],
    });
  }
  if (staves.length === 0) {
    throw new Error('No playable notes remained after quantization.');
  }

  const hasBothHands = rightChords.length > 0 && leftChords.length > 0;
  const source: ArrangementSource = {
    id: input.id,
    title: input.title.trim() || 'Imported piece',
    arrangementTitle: input.sourceFormat === 'midi' ? 'Imported from MIDI' : 'Imported from MusicXML',
    difficulty: estimateDifficulty(hasBothHands, shifted, measureCount),
    key: keyName,
    time: `${time.beats}/${time.beatValue}`,
    tempo: tempoBpm,
    ...(pickupStr ? { pickup: pickupStr } : {}),
    staves,
  };

  const arrangement = compileArrangement(source);
  return {
    source,
    arrangement,
    composer: input.composer.trim() || 'Imported score',
    sourceFormat: input.sourceFormat,
    warnings,
  };
}
