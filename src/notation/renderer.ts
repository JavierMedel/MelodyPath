/**
 * Notation renderer built on VexFlow (SVG backend, bundled Bravura font so it
 * works offline).
 *
 * The score is drawn from the same compiled `Arrangement` that drives audio and
 * scoring. Every note/rest group in the SVG is mapped back to its MusicEvent id
 * so the practice workspace can highlight targets, demo notes, hits and misses,
 * and the cursor position is interpolated from per-system x anchors.
 */
import {
  Accidental,
  Annotation,
  Articulation,
  BarlineType,
  Beam,
  Curve,
  Dot,
  Formatter,
  FretHandFinger,
  Modifier,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  StaveTie,
  Stem,
  Tuplet,
  Voice,
} from 'vexflow/bravura';
import { pitchLabel } from '../music/pitch';
import type { Arrangement, MusicEvent, SpelledPitch } from '../music/types';
import { restKeyForLine, restLine } from './restPosition';

export interface NotationOptions {
  /** Available width in CSS pixels. */
  width: number;
  /** Zoom factor (1 = VexFlow default size). */
  scale: number;
  showFingering: boolean;
  showNoteNames: boolean;
  maxMeasuresPerSystem: number;
}

export interface CursorAnchor {
  tick: number;
  x: number;
}

export interface SystemLayout {
  index: number;
  firstMeasure: number;
  lastMeasure: number;
  startTick: number;
  endTick: number;
  /** Vertical extent of the whole system (CSS px). */
  top: number;
  bottom: number;
  /** Vertical extent from the top staff line to the bottom staff line (CSS px). */
  staffTop: number;
  staffBottom: number;
  anchors: CursorAnchor[];
}

export interface MeasureBox {
  measure: number;
  system: number;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
}

export interface RenderedScore {
  svg: SVGSVGElement;
  width: number;
  height: number;
  systems: SystemLayout[];
  measures: MeasureBox[];
  /** MusicEvent id -> SVG group of the drawn note or rest. */
  elements: Map<string, SVGElement>;
}

export interface CursorPosition {
  x: number;
  top: number;
  bottom: number;
  system: number;
}

const ACCIDENTAL_TEXT: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };
const LEFT_MARGIN = 18; // room for the grand-staff brace
const RIGHT_MARGIN = 6;
export const STAFF_HEIGHT = 40; // 5 lines, 10 px apart
export const STAVE_TOP_TO_FIRST_LINE = 40; // VexFlow default space above the top line
const SYSTEM_GAP = 8;

let renderSequence = 0;

export function nextRenderSequence(): number {
  renderSequence += 1;
  return renderSequence;
}

/** Wait until the bundled music fonts are ready (they are embedded, so this is quick and offline-safe). */
export async function ensureNotationFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  await Promise.allSettled([
    document.fonts.load('30px Bravura'),
    document.fonts.load('12px Academico'),
    document.fonts.load('bold italic 12px Academico'),
  ]);
}

function keyString(p: SpelledPitch): string {
  return `${p.step.toLowerCase()}${ACCIDENTAL_TEXT[p.alter] ?? ''}/${p.octave}`;
}

export interface Lookups {
  /** `${measure}:${staff}:${voice}` -> events in order. */
  cells: Map<string, MusicEvent[]>;
  voiceCount: number[];
  nextInVoice: Map<string, MusicEvent>;
  prevInVoice: Map<string, MusicEvent>;
}

const lookupCache = new WeakMap<Arrangement, Lookups>();

export function lookups(arr: Arrangement): Lookups {
  const cached = lookupCache.get(arr);
  if (cached) return cached;
  const cells = new Map<string, MusicEvent[]>();
  const voiceCount = arr.staves.map(() => 1);
  const lastInVoice = new Map<string, MusicEvent>();
  const nextInVoice = new Map<string, MusicEvent>();
  const prevInVoice = new Map<string, MusicEvent>();
  for (const e of arr.events) {
    const key = `${e.measure}:${e.staff}:${e.voice}`;
    const list = cells.get(key);
    if (list) list.push(e);
    else cells.set(key, [e]);
    voiceCount[e.staff] = Math.max(voiceCount[e.staff] ?? 1, e.voice);
    const vk = `${e.staff}:${e.voice}`;
    const prev = lastInVoice.get(vk);
    if (prev) {
      nextInVoice.set(prev.id, e);
      prevInVoice.set(e.id, prev);
    }
    lastInVoice.set(vk, e);
  }
  const result = { cells, voiceCount, nextInVoice, prevInVoice };
  lookupCache.set(arr, result);
  return result;
}

export interface DrawnNote {
  event: MusicEvent;
  note: StaveNote;
  /** MIDI numbers in the key order used by VexFlow (ascending). */
  keyMidis: number[];
}

export interface BuiltMeasure {
  voicesByStaff: Voice[][];
  beams: Beam[];
  tuplets: Tuplet[];
  notes: DrawnNote[];
}

export function buildMeasure(arr: Arrangement, measureIndex: number, staves: Stave[], opts: Pick<NotationOptions, 'showFingering' | 'showNoteNames'>, look: Lookups): BuiltMeasure {
  const info = arr.measures[measureIndex];
  const voiceTime = { numBeats: Math.max(1, Math.round(info.lengthTicks / 120)), beatValue: 16 };
  const beamGroups = Beam.getDefaultBeamGroups(`${arr.time.beats}/${arr.time.beatValue}`);
  const voicesByStaff: Voice[][] = [];
  const beams: Beam[] = [];
  const tuplets: Tuplet[] = [];
  const notes: DrawnNote[] = [];

  arr.staves.forEach((staffDef, staffIndex) => {
    const stave = staves[staffIndex];
    const count = look.voiceCount[staffIndex] ?? 1;
    const staffEvents: MusicEvent[] = [];
    for (let v = 1; v <= count; v++) staffEvents.push(...(look.cells.get(`${measureIndex}:${staffIndex}:${v}`) ?? []));
    const voices: Voice[] = [];
    for (let v = 1; v <= count; v++) {
      const events = look.cells.get(`${measureIndex}:${staffIndex}:${v}`) ?? [];
      if (events.length === 0) continue;
      const stemDirection =
        count > 1 ? (v === 1 ? Stem.UP : Stem.DOWN) : staffDef.stems === 'up' ? Stem.UP : staffDef.stems === 'down' ? Stem.DOWN : undefined;
      const voiceNotes: StaveNote[] = [];
      const tupletNotes = new Map<number, StaveNote[]>();
      const pendingArticulations: { note: StaveNote; kinds: NonNullable<MusicEvent['articulations']> }[] = [];

      for (const event of events) {
        let note: StaveNote;
        let keyMidis: number[] = [];
        if (event.kind === 'rest') {
          note = new StaveNote({
            keys: [restKeyForLine(restLine(event, staffDef.clef, count, staffEvents), staffDef.clef)],
            duration: event.measureRest ? 'w' : event.notated.value,
            dots: event.measureRest ? 0 : event.notated.dots,
            type: 'r',
            clef: staffDef.clef,
            alignCenter: event.measureRest === true,
          });
        } else {
          const sorted = event.pitches.map((p, i) => ({ p, i })).sort((a, b) => a.p.midi - b.p.midi);
          keyMidis = sorted.map((s) => s.p.midi);
          note = new StaveNote({
            keys: sorted.map((s) => keyString(s.p)),
            duration: event.notated.value,
            dots: event.notated.dots,
            clef: staffDef.clef,
            ...(stemDirection !== undefined ? { stemDirection } : { autoStem: true }),
          });
          const below = staffDef.hand === 'left';
          if (opts.showFingering && event.fingering) {
            sorted.forEach((s, keyIndex) => {
              const finger = event.fingering?.[s.i];
              if (finger !== null && finger !== undefined) {
                note.addModifier(
                  new FretHandFinger(String(finger)).setPosition(below ? Modifier.Position.BELOW : Modifier.Position.ABOVE),
                  keyIndex,
                );
              }
            });
          }
          if (opts.showNoteNames) {
            const fresh = sorted.filter((s) => !event.tiedFromPrevious.includes(s.p.midi));
            for (const s of [...fresh].reverse()) {
              note.addModifier(
                new Annotation(pitchLabel(s.p, false))
                  .setFont({ family: 'Academico', size: 11, weight: 'bold' })
                  .setVerticalJustification(Annotation.VerticalJustify.BOTTOM),
                0,
              );
            }
          }
          if (event.articulations) pendingArticulations.push({ note, kinds: event.articulations });
        }
        if (event.dynamic) {
          note.addModifier(
            new Annotation(event.dynamic)
              .setFont({ family: 'Academico', size: 14, weight: 'bold', style: 'italic' })
              .setVerticalJustification(Annotation.VerticalJustify.BOTTOM),
            0,
          );
        }
        if (event.pedal) {
          const text = event.pedal === 'down' ? 'Ped.' : event.pedal === 'up' ? '*' : '* Ped.';
          note.addModifier(
            new Annotation(text)
              .setFont({ family: 'Academico', size: 12, style: 'italic' })
              .setVerticalJustification(Annotation.VerticalJustify.BOTTOM),
            0,
          );
        }
        if (!event.measureRest && event.notated.dots > 0) Dot.buildAndAttach([note], { all: true });
        note.setStave(stave);
        note.setAttribute('id', `n${renderSequence}m${measureIndex}x${notes.length}`);
        voiceNotes.push(note);
        notes.push({ event, note, keyMidis });
        if (event.tupletGroup !== undefined) {
          const list = tupletNotes.get(event.tupletGroup);
          if (list) list.push(note);
          else tupletNotes.set(event.tupletGroup, [note]);
        }
      }

      // Tuplets must exist before the notes join a voice (they scale the notes' ticks).
      const voiceTuplets = [...tupletNotes.values()].map((group) => ({
        tuplet: new Tuplet(group, { numNotes: 3, notesOccupied: 2, bracketed: false, ratioed: false }),
        first: group[0],
      }));
      const voiceBeams = Beam.generateBeams(voiceNotes, {
        groups: beamGroups,
        ...(stemDirection !== undefined ? { stemDirection } : {}),
      });
      for (const { tuplet, first } of voiceTuplets) {
        if (first.getStemDirection() === Stem.DOWN) tuplet.setTupletLocation(Tuplet.LOCATION_BOTTOM);
      }
      // Articulations sit on the notehead side, so place them after beaming has fixed the stems.
      for (const { note, kinds } of pendingArticulations) {
        const up = note.getStemDirection() === Stem.UP;
        for (const a of kinds) {
          const code = a === 'staccato' ? 'a.' : a === 'accent' ? 'a>' : 'a-';
          note.addModifier(new Articulation(code).setPosition(up ? Modifier.Position.BELOW : Modifier.Position.ABOVE), 0);
        }
      }
      beams.push(...voiceBeams);
      tuplets.push(...voiceTuplets.map((t) => t.tuplet));
      const voice = new Voice(voiceTime).setMode(Voice.Mode.SOFT);
      voice.addTickables(voiceNotes);
      voice.setStave(stave);
      voices.push(voice);
    }
    if (voices.length > 0) Accidental.applyAccidentals(voices, arr.key.name);
    voicesByStaff.push(voices);
  });
  return { voicesByStaff, beams, tuplets, notes };
}

export function makeFormatter(built: BuiltMeasure): { formatter: Formatter; all: Voice[] } {
  const formatter = new Formatter();
  const all: Voice[] = [];
  for (const voices of built.voicesByStaff) {
    if (voices.length === 0) continue;
    formatter.joinVoices(voices);
    all.push(...voices);
  }
  return { formatter, all };
}

export function beginModifierWidth(arr: Arrangement, withTime: boolean): number {
  let width = 0;
  for (const staff of arr.staves) {
    const plain = new Stave(0, 0, 400);
    const full = new Stave(0, 0, 400).addClef(staff.clef).addKeySignature(arr.key.name);
    if (withTime) full.addTimeSignature(`${arr.time.beats}/${arr.time.beatValue}`);
    width = Math.max(width, full.getNoteStartX() - plain.getNoteStartX());
  }
  return width;
}

/** Split measures into systems (lines) and compute each measure's drawn width. */
function planSystems(natural: number[], innerWidth: number, extraFirst: number, extraOthers: number, maxPer: number): number[][] {
  const systems: number[][] = [];
  let current: number[] = [];
  let used = 0;
  natural.forEach((w, m) => {
    const extra = current.length === 0 ? (systems.length === 0 ? extraFirst : extraOthers) : 0;
    if (current.length > 0 && (used + w > innerWidth || current.length >= maxPer)) {
      systems.push(current);
      current = [];
      used = extraOthers;
    } else {
      used += extra;
    }
    current.push(m);
    used += w;
  });
  if (current.length) systems.push(current);
  return systems;
}

export function renderScore(container: HTMLElement, arr: Arrangement, opts: NotationOptions): RenderedScore {
  renderSequence += 1;
  const look = lookups(arr);
  const scale = opts.scale;
  const innerWidth = Math.max(260, Math.floor(opts.width / scale)) - LEFT_MARGIN - RIGHT_MARGIN;
  const staffGap = opts.showNoteNames ? 92 : 72;
  const topMargin = opts.showFingering ? 46 : 38;
  const bottomMargin = 40 + (opts.showNoteNames ? 26 : 0);

  // Phase 1: natural width of every measure.
  const tempStaves = arr.staves.map((_, i) => new Stave(0, i * 120, 1000));
  const natural = arr.measures.map((m) => {
    const built = buildMeasure(arr, m.index, tempStaves, opts, look);
    const { formatter, all } = makeFormatter(built);
    const min = all.length ? formatter.preCalculateMinTotalWidth(all) : 40;
    return Math.max(min * 1.45 + 34, 96);
  });
  const extraFirst = beginModifierWidth(arr, true);
  const extraOthers = beginModifierWidth(arr, false);
  const plan = planSystems(natural, innerWidth, extraFirst, extraOthers, Math.max(1, opts.maxMeasuresPerSystem));

  // Vertical layout (unscaled units).
  const staffTopLines: number[] = [];
  let systemTop = 4;
  const systemsGeom = plan.map(() => {
    const firstLine = systemTop + topMargin;
    const lines = arr.staves.map((_, i) => firstLine + i * (STAFF_HEIGHT + staffGap));
    const lastLine = lines[lines.length - 1] + STAFF_HEIGHT;
    const geom = { top: systemTop, lines, bottom: lastLine + bottomMargin };
    staffTopLines.push(firstLine);
    systemTop = geom.bottom + SYSTEM_GAP;
    return geom;
  });
  const totalHeight = systemTop + 4;
  const totalWidth = innerWidth + LEFT_MARGIN + RIGHT_MARGIN;

  container.replaceChildren();
  const renderer = new Renderer(container as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(Math.round(totalWidth * scale), Math.round(totalHeight * scale));
  const ctx = renderer.getContext();
  ctx.scale(scale, scale);
  const svg = container.querySelector('svg') as SVGSVGElement;

  const drawn = new Map<string, { item: DrawnNote; system: number }>();
  const systems: SystemLayout[] = [];
  const measureBoxes: MeasureBox[] = [];
  const timeSpec = `${arr.time.beats}/${arr.time.beatValue}`;
  const lastMeasure = arr.measures.length - 1;

  plan.forEach((measureIndexes, sysIndex) => {
    const geom = systemsGeom[sysIndex];
    const extra = sysIndex === 0 ? extraFirst : extraOthers;
    const naturalSum = measureIndexes.reduce((s, m) => s + natural[m], 0);
    let factor = (innerWidth - extra) / naturalSum;
    const isLast = sysIndex === plan.length - 1;
    if (isLast && plan.length > 1 && naturalSum + extra < innerWidth * 0.6) factor = Math.min(factor, 1.15);
    let x = LEFT_MARGIN;
    const anchors: CursorAnchor[] = [];
    const sysNotes: DrawnNote[] = [];

    measureIndexes.forEach((m, posInSystem) => {
      const info = arr.measures[m];
      const first = posInSystem === 0;
      const width = natural[m] * factor + (first ? extra : 0);
      const staves = arr.staves.map((staffDef, i) => {
        const stave = new Stave(x, geom.lines[i] - STAVE_TOP_TO_FIRST_LINE, width);
        if (first) {
          stave.addClef(staffDef.clef).addKeySignature(arr.key.name);
          if (sysIndex === 0) stave.addTimeSignature(timeSpec);
          if (i === 0 && !info.isPickup) stave.setMeasure(info.number);
        }
        if (m === lastMeasure) stave.setEndBarType(BarlineType.END);
        return stave;
      });
      if (first && staves.length > 1) Stave.formatBegModifiers(staves);
      for (const s of staves) s.setContext(ctx).draw();
      if (staves.length > 1) {
        const top = staves[0];
        const bottom = staves[staves.length - 1];
        if (first) {
          new StaveConnector(top, bottom).setType('brace').setContext(ctx).draw();
          new StaveConnector(top, bottom).setType('singleLeft').setContext(ctx).draw();
        }
        new StaveConnector(top, bottom).setType(m === lastMeasure ? 'boldDoubleRight' : 'singleRight').setContext(ctx).draw();
      }

      const built = buildMeasure(arr, m, staves, opts, look);
      const { formatter, all } = makeFormatter(built);
      const noteStart = Math.max(...staves.map((s) => s.getNoteStartX()));
      for (const s of staves) s.setNoteStartX(noteStart);
      const justify = Math.max(20, staves[0].getNoteEndX() - noteStart - 14);
      if (all.length) {
        formatter.format(all, justify);
        built.voicesByStaff.forEach((voices, i) => voices.forEach((v) => v.draw(ctx, staves[i])));
        for (const b of built.beams) b.setContext(ctx).draw();
        for (const t of built.tuplets) t.setContext(ctx).draw();
      }

      // Cursor anchors: one per onset tick, plus the barline at the end.
      const onsetX = new Map<number, number>();
      for (const item of built.notes) {
        drawn.set(item.event.id, { item, system: sysIndex });
        sysNotes.push(item);
        if (item.event.measureRest) continue;
        const cx = (item.note.getNoteHeadBeginX() + item.note.getNoteHeadEndX()) / 2;
        const prev = onsetX.get(item.event.tick);
        if (prev === undefined || cx < prev) onsetX.set(item.event.tick, cx);
      }
      if (!onsetX.has(info.startTick)) onsetX.set(info.startTick, noteStart + 6);
      [...onsetX.entries()].sort((a, b) => a[0] - b[0]).forEach(([tick, ax]) => anchors.push({ tick, x: ax }));
      const endX = staves[0].getX() + staves[0].getWidth();
      anchors.push({ tick: info.startTick + info.lengthTicks, x: endX - 4 });

      measureBoxes.push({
        measure: m,
        system: sysIndex,
        x0: (first ? noteStart - 8 : staves[0].getX()) * scale,
        x1: endX * scale,
        top: (geom.lines[0] - 14) * scale,
        bottom: (geom.lines[geom.lines.length - 1] + STAFF_HEIGHT + 14) * scale,
      });
      x += width;
    });

    // Ties and slurs (may continue across systems as partial curves).
    const slurOpen = new Map<string, DrawnNote>();
    for (const item of sysNotes) {
      const e = item.event;
      if (e.tieToNext) {
        const next = look.nextInVoice.get(e.id);
        const target = next ? drawn.get(next.id) : undefined;
        if (next) {
          const firstIdx: number[] = [];
          const lastIdx: number[] = [];
          next.tiedFromPrevious.forEach((midi) => {
            const a = item.keyMidis.indexOf(midi);
            if (a >= 0) {
              firstIdx.push(a);
              lastIdx.push(target ? target.item.keyMidis.indexOf(midi) : a);
            }
          });
          if (firstIdx.length) {
            if (target && target.system === sysIndex) {
              new StaveTie({ firstNote: item.note, lastNote: target.item.note, firstIndexes: firstIdx, lastIndexes: lastIdx }).setContext(ctx).draw();
            } else {
              new StaveTie({ firstNote: item.note, lastNote: null, firstIndexes: firstIdx, lastIndexes: firstIdx }).setContext(ctx).draw();
            }
          }
        }
      }
      if (e.tiedFromPrevious.length && sysIndex > 0) {
        // Tie arriving from the previous system: draw the incoming half.
        const prevEvent = look.prevInVoice.get(e.id);
        const prevDrawn = prevEvent ? drawn.get(prevEvent.id) : undefined;
        if (prevDrawn && prevDrawn.system !== sysIndex) {
          const idx = e.tiedFromPrevious.map((midi) => item.keyMidis.indexOf(midi)).filter((i) => i >= 0);
          if (idx.length) new StaveTie({ firstNote: null, lastNote: item.note, firstIndexes: idx, lastIndexes: idx }).setContext(ctx).draw();
        }
      }
      const vk = `${e.staff}:${e.voice}`;
      if (e.slur === 'start') slurOpen.set(vk, item);
      if (e.slur === 'end') {
        const from = slurOpen.get(vk);
        slurOpen.delete(vk);
        if (from) new Curve(from.note, item.note, { cps: [{ x: 0, y: 10 }, { x: 0, y: 10 }] }).setContext(ctx).draw();
        else if (sysIndex > 0) new Curve(undefined, item.note, { cps: [{ x: 0, y: 10 }, { x: 0, y: 10 }] }).setContext(ctx).draw();
      }
    }
    for (const from of slurOpen.values()) {
      new Curve(from.note, undefined, { cps: [{ x: 0, y: 10 }, { x: 0, y: 10 }] }).setContext(ctx).draw();
    }

    const firstM = arr.measures[measureIndexes[0]];
    const lastM = arr.measures[measureIndexes[measureIndexes.length - 1]];
    systems.push({
      index: sysIndex,
      firstMeasure: firstM.index,
      lastMeasure: lastM.index,
      startTick: firstM.startTick,
      endTick: lastM.startTick + lastM.lengthTicks,
      top: geom.top * scale,
      bottom: geom.bottom * scale,
      staffTop: geom.lines[0] * scale,
      staffBottom: (geom.lines[geom.lines.length - 1] + STAFF_HEIGHT) * scale,
      anchors: anchors.map((a) => ({ tick: a.tick, x: a.x * scale })),
    });
  });

  const elements = new Map<string, SVGElement>();
  for (const [eventId, { item }] of drawn) {
    const id = item.note.getAttribute('id') as string | undefined;
    const el = id ? (svg.querySelector(`#vf-${CSS.escape(id)}`) as SVGElement | null) : null;
    if (el) {
      el.dataset.event = eventId;
      el.dataset.hand = arr.staves[item.event.staff]?.hand ?? 'right';
      elements.set(eventId, el);
    }
  }

  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', describeScore(arr));
  svg.classList.add('score-svg');
  return { svg, width: totalWidth * scale, height: totalHeight * scale, systems, measures: measureBoxes, elements };
}

/** Find where the playback cursor should be for a tick (null when outside the score). */
export function cursorAt(score: RenderedScore, tick: number): CursorPosition | null {
  const sys = score.systems.find((s) => tick >= s.startTick && tick < s.endTick) ?? (tick === score.systems.at(-1)?.endTick ? score.systems.at(-1) : undefined);
  if (!sys) return null;
  const a = sys.anchors;
  let i = 0;
  while (i + 1 < a.length && a[i + 1].tick <= tick) i++;
  const cur = a[i];
  const next = a[i + 1];
  let x = cur.x;
  if (next && next.tick > cur.tick) x = cur.x + ((tick - cur.tick) / (next.tick - cur.tick)) * (next.x - cur.x);
  return { x, top: sys.staffTop - 12, bottom: sys.staffBottom + 12, system: sys.index };
}

/** Measure index under a point in score coordinates, or null. */
export function measureAtPoint(score: RenderedScore, x: number, y: number): number | null {
  const box = score.measures.find((b) => x >= b.x0 && x <= b.x1 && y >= b.top - 20 && y <= b.bottom + 20);
  return box ? box.measure : null;
}

export function describeScore(arr: Arrangement): string {
  const hands = arr.staves.length > 1 ? 'grand staff for both hands' : `${arr.staves[0]?.clef ?? 'treble'} clef`;
  const full = arr.measures.filter((m) => !m.isPickup).length;
  const pickup = arr.pickupTicks > 0 ? ', starting with a pickup' : '';
  return `Sheet music: ${arr.title}, ${arr.arrangementTitle}. ${full} measures in ${arr.time.beats}/${arr.time.beatValue} time, ${hands}${pickup}.`;
}
