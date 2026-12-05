/**
 * Compiles MelodyPath' compact authoring notation into the canonical
 * `Arrangement` model. Content authors write one string per voice; see
 * docs/CONTENT_GUIDE.md for the full reference.
 *
 *   Measures are separated by `|`. Tokens are separated by spaces.
 *   Note:        C4  F#4  Bb3          (scientific pitch, C4 = middle C)
 *   Chord:       [C4 E4 G4]
 *   Rest:        r          Whole-measure rest: R
 *   Duration:    /w /h /q /8 /16, dotted `/q.`, triplet `/8t`.
 *                Durations are "sticky": a token without a duration reuses the previous one.
 *   Suffixes:    ~ tie to next   * staccato   > accent   _ tenuto
 *                ( slur start    ) slur end   '3 fingering (chords: '135, low → high)
 *   Markings:    !pp !p !mp !mf !f !ff (dynamic for the next note)
 *                !ped  !pedup  !pedchange   (sustain pedal at the next event)
 */
import { KEY_SIGNATURES, parsePitch } from './pitch';
import {
  PPQ,
  ticksPerMeasure,
  type Arrangement,
  type Articulation,
  type Clef,
  type Difficulty,
  type Dynamic,
  type Hand,
  type MeasureInfo,
  type MusicEvent,
  type NotatedDuration,
  type NoteValue,
  type PedalMark,
  type SpelledPitch,
  type StaffDef,
  type Tempo,
  type TimeSignature,
} from './types';

export interface StaffSource {
  clef: Clef;
  hand: Hand;
  /** Stem direction for a staff with one voice; automatic when absent. Two voices are always up / down. */
  stems?: 'up' | 'down';
  /** One authoring string per voice (most staves have a single voice). */
  voices: string[];
}

export interface ArrangementSource {
  id: string;
  title: string;
  arrangementTitle: string;
  difficulty: Difficulty;
  /** Key name, e.g. 'C', 'G', 'D', 'Am'. */
  key: string;
  /** e.g. '4/4', '3/4', '3/8'. */
  time: string;
  /** Suggested tempo in beats per minute of `tempoBeat` (default quarter note). */
  tempo: number;
  tempoBeat?: Tempo['beatUnit'];
  /** Length of an opening pickup (anacrusis) as durations, e.g. '8', 'q', '16 16'. */
  pickup?: string;
  staves: StaffSource[];
}

export class ContentError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`Invalid musical content:\n - ${issues.join('\n - ')}`);
    this.name = 'ContentError';
    this.issues = issues;
  }
}

const BASE_TICKS: Record<NoteValue, number> = { w: PPQ * 4, h: PPQ * 2, q: PPQ, '8': PPQ / 2, '16': PPQ / 4 };
const DYNAMICS: Dynamic[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
const DUR_RE = /^\/(w|h|q|8|16)(\.)?(t)?/;
const HEAD_PITCH_RE = /^[A-G](?:##|#|bb|b|n)?-?\d/;
const TOKEN_RE = /\[[^\]]*\][^\s|]*|\||[^\s|]+/g;

export function durationTicks(d: NotatedDuration): number {
  let t = BASE_TICKS[d.value];
  if (d.dots === 1) t = t * 1.5;
  if (d.triplet) t = (t * 2) / 3;
  return t;
}

export function parseTimeSignature(text: string): TimeSignature | null {
  const m = /^(\d{1,2})\/(2|4|8)$/.exec(text.trim());
  if (!m) return null;
  return { beats: Number(m[1]), beatValue: Number(m[2]) as 2 | 4 | 8 };
}

function parseDurationList(text: string): number | null {
  let total = 0;
  for (const part of text.trim().split(/[\s+]+/)) {
    const m = DUR_RE.exec(`/${part}`);
    if (!m || m[0].length !== part.length + 1) return null;
    total += durationTicks({ value: m[1] as NoteValue, dots: m[2] ? 1 : 0, triplet: Boolean(m[3]) });
  }
  return total;
}

interface ParsedToken {
  kind: 'note' | 'rest';
  pitches: SpelledPitch[];
  notated: NotatedDuration;
  ticks: number;
  measureRest: boolean;
  tie: boolean;
  articulations: Articulation[];
  slur?: 'start' | 'end';
  fingering?: (number | null)[];
}

function parseToken(token: string, previous: NotatedDuration, where: string, issues: string[]): ParsedToken | null {
  let rest = token;
  let pitches: SpelledPitch[] = [];
  let kind: 'note' | 'rest' = 'note';
  let measureRest = false;

  if (rest === 'R') {
    return {
      kind: 'rest',
      pitches: [],
      notated: { value: 'w', dots: 0, triplet: false },
      ticks: -1,
      measureRest: true,
      tie: false,
      articulations: [],
    };
  }
  if (rest.startsWith('[')) {
    const close = rest.indexOf(']');
    const inner = rest.slice(1, close).trim().split(/\s+/).filter(Boolean);
    if (inner.length < 2) issues.push(`${where}: chord "${token}" needs at least two pitches`);
    for (const p of inner) {
      const parsed = parsePitch(p);
      if (!parsed) issues.push(`${where}: invalid pitch "${p}" in chord "${token}"`);
      else pitches.push(parsed);
    }
    rest = rest.slice(close + 1);
  } else if (rest.startsWith('r')) {
    kind = 'rest';
    rest = rest.slice(1);
  } else {
    const head = HEAD_PITCH_RE.exec(rest);
    if (!head) {
      issues.push(`${where}: cannot read token "${token}"`);
      return null;
    }
    const parsed = parsePitch(head[0]);
    if (!parsed) {
      issues.push(`${where}: invalid pitch "${head[0]}"`);
      return null;
    }
    pitches = [parsed];
    rest = rest.slice(head[0].length);
  }

  let notated = previous;
  const dm = DUR_RE.exec(rest);
  if (dm) {
    notated = { value: dm[1] as NoteValue, dots: dm[2] ? 1 : 0, triplet: Boolean(dm[3]) };
    rest = rest.slice(dm[0].length);
  }

  let tie = false;
  const articulations: Articulation[] = [];
  let slur: 'start' | 'end' | undefined;
  let fingering: (number | null)[] | undefined;
  while (rest.length > 0) {
    const c = rest[0];
    if (c === '~') tie = true;
    else if (c === '*') articulations.push('staccato');
    else if (c === '>') articulations.push('accent');
    else if (c === '_') articulations.push('tenuto');
    else if (c === '(') slur = 'start';
    else if (c === ')') slur = 'end';
    else if (c === "'") {
      const fm = /^'(\d+)/.exec(rest);
      if (!fm) {
        issues.push(`${where}: fingering in "${token}" must be digits`);
        break;
      }
      const digits = fm[1].split('').map(Number);
      if (digits.some((d) => d < 1 || d > 5)) issues.push(`${where}: fingering must use fingers 1–5 in "${token}"`);
      if (digits.length !== pitches.length) issues.push(`${where}: "${token}" has ${digits.length} finger numbers for ${pitches.length} pitches`);
      fingering = digits;
      rest = rest.slice(fm[0].length);
      continue;
    } else {
      issues.push(`${where}: unknown marking "${c}" in "${token}"`);
      break;
    }
    rest = rest.slice(1);
  }
  if (kind === 'rest' && (tie || fingering)) issues.push(`${where}: a rest cannot carry ties or fingering ("${token}")`);
  return { kind, pitches, notated, ticks: durationTicks(notated), measureRest, tie, articulations, slur, fingering };
}

function tokenize(text: string): string[][] {
  const measures: string[][] = [[]];
  for (const tok of text.match(TOKEN_RE) ?? []) {
    if (tok === '|') measures.push([]);
    else measures[measures.length - 1].push(tok);
  }
  if (measures.length > 1 && measures[measures.length - 1].length === 0) measures.pop();
  return measures;
}

/** Compile and validate an authored arrangement. Throws `ContentError` listing every problem found. */
export function compileArrangement(src: ArrangementSource): Arrangement {
  const issues: string[] = [];
  const key = KEY_SIGNATURES[src.key];
  if (!key) issues.push(`${src.id}: unknown key "${src.key}"`);
  const time = parseTimeSignature(src.time);
  if (!time) issues.push(`${src.id}: invalid time signature "${src.time}"`);
  if (!(src.tempo > 0)) issues.push(`${src.id}: tempo must be positive`);
  if (src.staves.length === 0 || src.staves.length > 2) issues.push(`${src.id}: an arrangement needs one or two staves`);
  if (!key || !time || issues.length > 0) throw new ContentError(issues);

  const fullMeasure = ticksPerMeasure(time);
  let pickupTicks = 0;
  if (src.pickup) {
    const p = parseDurationList(src.pickup);
    if (p === null || p <= 0 || p >= fullMeasure) issues.push(`${src.id}: invalid pickup "${src.pickup}"`);
    else pickupTicks = p;
  }

  const staves: StaffDef[] = src.staves.map((s) => ({ clef: s.clef, hand: s.hand, ...(s.stems ? { stems: s.stems } : {}) }));
  const events: MusicEvent[] = [];
  let measureCount = -1;

  src.staves.forEach((staff, staffIndex) => {
    if (staff.voices.length === 0) issues.push(`${src.id}: staff ${staffIndex + 1} has no voices`);
    staff.voices.forEach((voiceText, voiceIdx) => {
      const voice = voiceIdx + 1;
      const measures = tokenize(voiceText);
      if (measureCount === -1) measureCount = measures.length;
      else if (measures.length !== measureCount)
        issues.push(`${src.id}: staff ${staffIndex + 1} voice ${voice} has ${measures.length} measures, expected ${measureCount}`);

      let tick = 0;
      let previous: NotatedDuration = { value: 'q', dots: 0, triplet: false };
      let pendingDynamic: Dynamic | undefined;
      let pendingPedal: PedalMark | undefined;
      let tripletGroup = -1;
      let tripletAccum = 0;
      let tripletSpan = 0;
      let prevEvent: MusicEvent | null = null;

      measures.forEach((tokens, m) => {
        const measureLength = m === 0 && pickupTicks > 0 ? pickupTicks : fullMeasure;
        const measureStart = tick;
        let indexInMeasure = 0;
        const where = `${src.id} staff ${staffIndex + 1} voice ${voice} measure ${pickupTicks > 0 ? m : m + 1}`;
        if (tokens.length === 0) issues.push(`${where}: empty measure`);

        for (const tok of tokens) {
          if (tok.startsWith('!')) {
            const mark = tok.slice(1);
            if ((DYNAMICS as string[]).includes(mark)) pendingDynamic = mark as Dynamic;
            else if (mark === 'ped') pendingPedal = 'down';
            else if (mark === 'pedup') pendingPedal = 'up';
            else if (mark === 'pedchange') pendingPedal = 'change';
            else issues.push(`${where}: unknown marking "${tok}"`);
            continue;
          }
          const parsed = parseToken(tok, previous, where, issues);
          if (!parsed) continue;
          if (!parsed.measureRest) previous = parsed.notated;
          let ticks = parsed.ticks;
          if (parsed.measureRest) {
            if (tokens.filter((t) => !t.startsWith('!')).length !== 1) issues.push(`${where}: "R" must be the only rest/note in its measure`);
            ticks = measureLength;
          }
          if (!Number.isInteger(ticks) || ticks <= 0) issues.push(`${where}: unsupported duration in "${tok}"`);

          // Triplet bookkeeping: groups of three notes in the time of two.
          let tupletGroupIndex: number | undefined;
          if (parsed.notated.triplet && !parsed.measureRest) {
            if (tripletAccum === 0) {
              tripletGroup += 1;
              tripletSpan = ticks * 3;
            }
            tupletGroupIndex = tripletGroup;
            tripletAccum += ticks;
            if (tripletAccum === tripletSpan) tripletAccum = 0;
            else if (tripletAccum > tripletSpan) {
              issues.push(`${where}: triplet group does not add up near "${tok}"`);
              tripletAccum = 0;
            }
          } else if (tripletAccum !== 0) {
            issues.push(`${where}: incomplete triplet group before "${tok}"`);
            tripletAccum = 0;
          }

          const event: MusicEvent = {
            id: `${src.id}.s${staffIndex}v${voice}.m${m}.${indexInMeasure}`,
            kind: parsed.kind,
            measure: m,
            tick,
            duration: ticks,
            notated: parsed.measureRest ? { value: 'w', dots: 0, triplet: false } : parsed.notated,
            hand: staff.hand,
            staff: staffIndex,
            voice,
            pitches: parsed.pitches,
            tieToNext: parsed.tie,
            tiedFromPrevious: [],
          };
          if (parsed.fingering) event.fingering = parsed.fingering;
          if (parsed.articulations.length) event.articulations = parsed.articulations;
          if (parsed.slur) event.slur = parsed.slur;
          if (parsed.measureRest) event.measureRest = true;
          if (tupletGroupIndex !== undefined) event.tupletGroup = tupletGroupIndex;
          if (pendingDynamic && parsed.kind === 'note') {
            event.dynamic = pendingDynamic;
            pendingDynamic = undefined;
          }
          if (pendingPedal) {
            event.pedal = pendingPedal;
            pendingPedal = undefined;
          }
          if (prevEvent?.tieToNext) {
            const from = new Set(prevEvent.pitches.map((p) => p.midi));
            event.tiedFromPrevious = event.pitches.filter((p) => from.has(p.midi)).map((p) => p.midi);
            if (event.tiedFromPrevious.length === 0) issues.push(`${where}: tie from previous note does not reach a matching pitch at "${tok}"`);
          }
          events.push(event);
          prevEvent = event;
          tick += ticks;
          indexInMeasure += 1;
        }
        const used = tick - measureStart;
        if (used !== measureLength)
          issues.push(`${where}: rhythms add up to ${used} ticks but the measure needs ${measureLength}`);
        tick = measureStart + measureLength;
      });
      if (tripletAccum !== 0) issues.push(`${src.id} staff ${staffIndex + 1} voice ${voice}: unfinished triplet group at the end`);
      const lastEvent = prevEvent as MusicEvent | null; // assigned inside the callback above
      if (lastEvent?.tieToNext) issues.push(`${src.id} staff ${staffIndex + 1} voice ${voice}: final note is tied to nothing`);
      if (pendingDynamic || pendingPedal) issues.push(`${src.id} staff ${staffIndex + 1} voice ${voice}: marking at the end is not attached to a note`);
    });
  });

  if (issues.length > 0) throw new ContentError(issues);

  const measures: MeasureInfo[] = [];
  let start = 0;
  for (let m = 0; m < measureCount; m++) {
    const isPickup = m === 0 && pickupTicks > 0;
    const lengthTicks = isPickup ? pickupTicks : fullMeasure;
    measures.push({ index: m, number: pickupTicks > 0 ? m : m + 1, startTick: start, lengthTicks, isPickup });
    start += lengthTicks;
  }

  events.sort((a, b) => a.tick - b.tick || a.staff - b.staff || a.voice - b.voice);
  const hands = (['right', 'left'] as Hand[]).filter((h) => events.some((e) => e.hand === h && e.kind === 'note'));

  const arrangement: Arrangement = {
    id: src.id,
    title: src.title,
    arrangementTitle: src.arrangementTitle,
    difficulty: src.difficulty,
    key,
    time,
    tempo: { bpm: src.tempo, beatUnit: src.tempoBeat ?? 'q' },
    pickupTicks,
    staves,
    measures,
    events,
    hands,
    totalTicks: start,
  };
  const problems = validateArrangement(arrangement);
  if (problems.length > 0) throw new ContentError(problems);
  return arrangement;
}

const VALID_TICKS = new Set([1920, 1440, 960, 720, 480, 360, 240, 180, 120, 640, 320, 160, 80]);

/** Structural validation of a compiled arrangement. Returns a list of human-readable problems. */
export function validateArrangement(arr: Arrangement): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();
  if (!(arr.tempo.bpm > 0 && arr.tempo.bpm <= 300)) issues.push(`${arr.id}: tempo ${arr.tempo.bpm} is out of range`);
  if (arr.measures.length === 0) issues.push(`${arr.id}: no measures`);
  if (arr.hands.length === 0) issues.push(`${arr.id}: no notes`);

  const lastEndByVoice = new Map<string, number>();
  let prevTick = -1;
  for (const e of arr.events) {
    if (ids.has(e.id)) issues.push(`${arr.id}: duplicate event id ${e.id}`);
    ids.add(e.id);
    if (e.tick < prevTick) issues.push(`${arr.id}: events are not sorted at ${e.id}`);
    prevTick = e.tick;
    const measure = arr.measures[e.measure];
    if (!measure) {
      issues.push(`${arr.id}: event ${e.id} refers to missing measure ${e.measure}`);
      continue;
    }
    if (e.tick < measure.startTick || e.tick + e.duration > measure.startTick + measure.lengthTicks)
      issues.push(`${arr.id}: event ${e.id} crosses a bar line`);
    if (!e.measureRest && !VALID_TICKS.has(e.duration)) issues.push(`${arr.id}: event ${e.id} has unsupported duration ${e.duration}`);
    if (e.kind === 'note' && e.pitches.length === 0) issues.push(`${arr.id}: note ${e.id} has no pitch`);
    if (e.kind === 'rest' && e.pitches.length > 0) issues.push(`${arr.id}: rest ${e.id} has pitches`);
    for (const p of e.pitches) {
      if (!Number.isInteger(p.midi) || p.midi < 21 || p.midi > 108) issues.push(`${arr.id}: ${e.id} pitch ${p.midi} is outside the piano range`);
    }
    if (new Set(e.pitches.map((p) => p.midi)).size !== e.pitches.length) issues.push(`${arr.id}: chord ${e.id} repeats a pitch`);
    const staff = arr.staves[e.staff];
    if (!staff) issues.push(`${arr.id}: ${e.id} refers to missing staff ${e.staff}`);
    else if (staff.hand !== e.hand) issues.push(`${arr.id}: ${e.id} hand does not match its staff`);
    const voiceKey = `${e.staff}:${e.voice}`;
    const expectedStart = lastEndByVoice.get(voiceKey) ?? 0;
    if (e.tick !== expectedStart) issues.push(`${arr.id}: ${e.id} leaves a gap or overlap in its voice`);
    lastEndByVoice.set(voiceKey, e.tick + e.duration);
  }
  for (const [voiceKey, end] of lastEndByVoice) {
    if (end !== arr.totalTicks) issues.push(`${arr.id}: voice ${voiceKey} ends at ${end}, expected ${arr.totalTicks}`);
  }
  return issues;
}
