/**
 * Continuous horizontal sheet-music renderer for the scrolling score view.
 *
 * Reuses the VexFlow engraving primitives from `renderer.ts` (clefs, key/time
 * signatures, accidentals, chords, rests, beams, tuplets, ties, slurs,
 * fingerings, note names, dynamics) to draw:
 *   1. A sticky left header SVG (brace, clefs, key & time signature)
 *   2. A single continuous horizontal strip SVG containing every measure
 *
 * Also builds a monotonic tick -> x anchor table so `ScrollingScoreView` can
 * translate the strip smoothly at 60 FPS under a fixed vertical playhead
 * synchronized directly with the Web Audio transport clock.
 */
import { BarlineType, Curve, Renderer, Stave, StaveConnector, StaveTie } from 'vexflow/bravura';
import type { Arrangement } from '../music/types';
import {
  beginModifierWidth,
  buildMeasure,
  describeScore,
  lookups,
  makeFormatter,
  nextRenderSequence,
  STAFF_HEIGHT,
  STAVE_TOP_TO_FIRST_LINE,
  type CursorAnchor,
  type DrawnNote,
} from './renderer';

export interface ScrollNotationOptions {
  /** Zoom factor (1 = VexFlow default size). */
  scale: number;
  showFingering: boolean;
  showNoteNames: boolean;
  /** Target unscaled horizontal pixels per quarter-note beat (480 ticks). */
  pxPerBeat?: number;
}

export interface ScrollMeasureBox {
  measure: number;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  startTick: number;
  endTick: number;
}

export interface RenderedScrollScore {
  headerSvg: SVGSVGElement;
  stripSvg: SVGSVGElement;
  headerWidth: number;
  stripWidth: number;
  height: number;
  staffTop: number;
  staffBottom: number;
  /** Y coordinates (in CSS px) of every staff line across all staves for full-width guide lines. */
  staffLinesY: number[];
  /** Monotonic tick -> CSS px x-coordinate anchors along the strip. */
  anchors: CursorAnchor[];
  /** Scaled pixels per tick used to extrapolate smoothly during count-in and outro. */
  pxPerTick: number;
  measures: ScrollMeasureBox[];
  /** MusicEvent id -> SVG group of the drawn note or rest. */
  elements: Map<string, SVGElement>;
}

const HEADER_LEFT_MARGIN = 18;
const HEADER_RIGHT_PAD = 14;
const STRIP_LEFT_PAD = 14;
const STRIP_RIGHT_PAD = 28;
const DEFAULT_PX_PER_BEAT = 96;
const TICKS_PER_BEAT = 480;

/**
 * Compute uniform-feel measure widths for the scrolling strip.
 * Keeps width proportional to measure duration wherever possible so scrolling
 * velocity stays visually steady, while guaranteeing enough room for dense bars.
 */
export function planScrollMeasureWidths(
  measureLengths: readonly number[],
  minWidths: readonly number[],
  basePxPerBeat = DEFAULT_PX_PER_BEAT,
): { widths: number[]; pxPerTick: number } {
  const basePxPerTick = basePxPerBeat / TICKS_PER_BEAT;
  const densities: number[] = [];
  for (let i = 0; i < measureLengths.length; i++) {
    const len = Math.max(1, measureLengths[i]);
    densities.push(minWidths[i] / len);
  }
  // Pick a global pxPerTick near the 75th percentile of required density so
  // dense pieces open up cleanly without letting one extreme bar stretch everything.
  const sorted = [...densities].sort((a, b) => a - b);
  const p75 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))] ?? basePxPerTick;
  const pxPerTick = Math.max(basePxPerTick, Math.min(basePxPerTick * 1.85, p75));

  const widths = measureLengths.map((len, i) => {
    const proportional = Math.round(len * pxPerTick);
    const minimum = Math.round(minWidths[i]);
    return Math.max(proportional, minimum, 92);
  });
  return { widths, pxPerTick };
}

/**
 * Pure interpolation from musical tick to strip x-coordinate (CSS px).
 * Supports negative ticks (count-in lead-in) and ticks beyond the last anchor
 * via linear extrapolation using `pxPerTick`.
 */
export function xAtScrollTick(anchors: readonly CursorAnchor[], pxPerTick: number, tick: number): number {
  if (anchors.length === 0) return 0;
  const first = anchors[0];
  if (tick <= first.tick) return first.x + (tick - first.tick) * pxPerTick;
  const last = anchors[anchors.length - 1];
  if (tick >= last.tick) return last.x + (tick - last.tick) * pxPerTick;

  // Binary search for largest index lo with anchors[lo].tick <= tick.
  let lo = 0;
  let hi = anchors.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (anchors[mid].tick <= tick) lo = mid;
    else hi = mid;
  }
  const cur = anchors[lo];
  const next = anchors[hi];
  if (next.tick <= cur.tick) return cur.x;
  const ratio = (tick - cur.tick) / (next.tick - cur.tick);
  return cur.x + ratio * (next.x - cur.x);
}

/** Strip translateX needed to align `noteX` right on the fixed vertical `playheadX`. */
export function scrollOffsetForX(playheadX: number, noteX: number): number {
  return playheadX - noteX;
}

/** Measure index at a strip-local x coordinate, or null if outside all measures. */
export function measureAtScrollX(measures: readonly ScrollMeasureBox[], stripX: number): number | null {
  for (let i = 0; i < measures.length; i++) {
    const b = measures[i];
    const inBox = i === measures.length - 1 ? stripX >= b.x0 && stripX <= b.x1 : stripX >= b.x0 && stripX < b.x1;
    if (inBox) return b.measure;
  }
  return null;
}

export function renderScrollingScore(
  headerContainer: HTMLElement,
  stripContainer: HTMLElement,
  arr: Arrangement,
  opts: ScrollNotationOptions,
): RenderedScrollScore {
  nextRenderSequence();
  const look = lookups(arr);
  const scale = opts.scale;
  const staffGap = opts.showNoteNames ? 92 : 76;
  const topMargin = opts.showFingering ? 50 : 42;
  const bottomMargin = 42 + (opts.showNoteNames ? 26 : 0);

  const firstLine = 6 + topMargin;
  const lines = arr.staves.map((_, i) => firstLine + i * (STAFF_HEIGHT + staffGap));
  const lastLine = lines[lines.length - 1] + STAFF_HEIGHT;
  const totalHeight = lastLine + bottomMargin + 6;

  // Collect exact CSS pixel Y coordinates for all 5 staff lines on each staff.
  const staffLinesY: number[] = [];
  for (const topLine of lines) {
    for (let k = 0; k < 5; k++) staffLinesY.push((topLine + k * 10) * scale);
  }

  // 1. Sticky left header SVG (brace, clefs, key signature, time signature).
  const modWidth = beginModifierWidth(arr, true);
  const headerUnscaled = HEADER_LEFT_MARGIN + modWidth + HEADER_RIGHT_PAD;
  const timeSpec = `${arr.time.beats}/${arr.time.beatValue}`;

  headerContainer.replaceChildren();
  const headerRenderer = new Renderer(headerContainer as HTMLDivElement, Renderer.Backends.SVG);
  headerRenderer.resize(Math.round(headerUnscaled * scale), Math.round(totalHeight * scale));
  const headerCtx = headerRenderer.getContext();
  headerCtx.scale(scale, scale);
  const headerSvg = headerContainer.querySelector('svg') as SVGSVGElement;

  const headerStaves = arr.staves.map((staffDef, i) => {
    const stave = new Stave(HEADER_LEFT_MARGIN, lines[i] - STAVE_TOP_TO_FIRST_LINE, headerUnscaled - HEADER_LEFT_MARGIN);
    stave.addClef(staffDef.clef).addKeySignature(arr.key.name).addTimeSignature(timeSpec);
    stave.setBegBarType(BarlineType.SINGLE);
    stave.setEndBarType(BarlineType.NONE);
    return stave;
  });
  if (headerStaves.length > 1) Stave.formatBegModifiers(headerStaves);
  for (const s of headerStaves) s.setContext(headerCtx).draw();
  if (headerStaves.length > 1) {
    const top = headerStaves[0];
    const bottom = headerStaves[headerStaves.length - 1];
    new StaveConnector(top, bottom).setType('brace').setContext(headerCtx).draw();
    new StaveConnector(top, bottom).setType('singleLeft').setContext(headerCtx).draw();
  }
  headerSvg.classList.add('score-svg', 'scroll-header-svg');
  headerSvg.setAttribute('aria-hidden', 'true');

  // 2. Plan measure widths for the continuous horizontal strip.
  const tempStaves = arr.staves.map((_, i) => new Stave(0, i * 120, 1200));
  const minWidths = arr.measures.map((m) => {
    const built = buildMeasure(arr, m.index, tempStaves, opts, look);
    const { formatter, all } = makeFormatter(built);
    const min = all.length ? formatter.preCalculateMinTotalWidth(all) : 44;
    return Math.max(min * 1.42 + 38, 96);
  });
  const { widths, pxPerTick } = planScrollMeasureWidths(
    arr.measures.map((m) => m.lengthTicks),
    minWidths,
    opts.pxPerBeat ?? DEFAULT_PX_PER_BEAT,
  );
  const stripUnscaled = STRIP_LEFT_PAD + widths.reduce((sum, w) => sum + w, 0) + STRIP_RIGHT_PAD;

  // 3. Render continuous strip SVG.
  stripContainer.replaceChildren();
  const stripRenderer = new Renderer(stripContainer as HTMLDivElement, Renderer.Backends.SVG);
  stripRenderer.resize(Math.round(stripUnscaled * scale), Math.round(totalHeight * scale));
  const ctx = stripRenderer.getContext();
  ctx.scale(scale, scale);
  const stripSvg = stripContainer.querySelector('svg') as SVGSVGElement;

  const drawn = new Map<string, DrawnNote>();
  const allNotes: DrawnNote[] = [];
  const onsetXByTick = new Map<number, number>();
  const measureBoxes: ScrollMeasureBox[] = [];
  const lastMeasure = arr.measures.length - 1;

  let x = STRIP_LEFT_PAD;
  arr.measures.forEach((info, m) => {
    const width = widths[m];
    const staves = arr.staves.map((_, i) => {
      const stave = new Stave(x, lines[i] - STAVE_TOP_TO_FIRST_LINE, width);
      stave.setBegBarType(BarlineType.NONE);
      stave.setEndBarType(m === lastMeasure ? BarlineType.END : BarlineType.SINGLE);
      if (i === 0 && !info.isPickup) stave.setMeasure(info.number);
      return stave;
    });
    for (const s of staves) s.setContext(ctx).draw();
    if (staves.length > 1) {
      const top = staves[0];
      const bottom = staves[staves.length - 1];
      new StaveConnector(top, bottom).setType(m === lastMeasure ? 'boldDoubleRight' : 'singleRight').setContext(ctx).draw();
    }

    const built = buildMeasure(arr, m, staves, opts, look);
    const { formatter, all } = makeFormatter(built);
    const noteStart = Math.max(...staves.map((s) => s.getNoteStartX())) + 4;
    for (const s of staves) s.setNoteStartX(noteStart);
    const justify = Math.max(24, staves[0].getNoteEndX() - noteStart - 16);
    if (all.length) {
      formatter.format(all, justify);
      built.voicesByStaff.forEach((voices, i) => voices.forEach((v) => v.draw(ctx, staves[i])));
      for (const b of built.beams) b.setContext(ctx).draw();
      for (const t of built.tuplets) t.setContext(ctx).draw();
    }

    let hasMeasureStartAnchor = false;
    for (const item of built.notes) {
      drawn.set(item.event.id, item);
      allNotes.push(item);
      if (item.event.measureRest) continue;
      const cx = (item.note.getNoteHeadBeginX() + item.note.getNoteHeadEndX()) / 2;
      if (item.event.tick === info.startTick) hasMeasureStartAnchor = true;
      const prev = onsetXByTick.get(item.event.tick);
      if (prev === undefined || cx < prev) onsetXByTick.set(item.event.tick, cx);
    }
    if (!hasMeasureStartAnchor && !onsetXByTick.has(info.startTick)) {
      onsetXByTick.set(info.startTick, noteStart + 8);
    }

    const endX = x + width;
    if (m === lastMeasure) {
      onsetXByTick.set(info.startTick + info.lengthTicks, endX - 6);
    }

    measureBoxes.push({
      measure: m,
      x0: x * scale,
      x1: endX * scale,
      top: (lines[0] - 14) * scale,
      bottom: (lastLine + 14) * scale,
      startTick: info.startTick,
      endTick: info.startTick + info.lengthTicks,
    });
    x = endX;
  });

  // Draw continuous ties and slurs across the entire strip.
  const slurOpen = new Map<string, DrawnNote>();
  for (const item of allNotes) {
    const e = item.event;
    if (e.tieToNext) {
      const next = look.nextInVoice.get(e.id);
      const target = next ? drawn.get(next.id) : undefined;
      if (next && target) {
        const firstIdx: number[] = [];
        const lastIdx: number[] = [];
        next.tiedFromPrevious.forEach((midi) => {
          const a = item.keyMidis.indexOf(midi);
          const b = target.keyMidis.indexOf(midi);
          if (a >= 0 && b >= 0) {
            firstIdx.push(a);
            lastIdx.push(b);
          }
        });
        if (firstIdx.length) {
          new StaveTie({ firstNote: item.note, lastNote: target.note, firstIndexes: firstIdx, lastIndexes: lastIdx })
            .setContext(ctx)
            .draw();
        }
      }
    }
    const vk = `${e.staff}:${e.voice}`;
    if (e.slur === 'start') slurOpen.set(vk, item);
    if (e.slur === 'end') {
      const from = slurOpen.get(vk);
      slurOpen.delete(vk);
      if (from) {
        new Curve(from.note, item.note, { cps: [{ x: 0, y: 10 }, { x: 0, y: 10 }] }).setContext(ctx).draw();
      }
    }
  }

  // Build monotonic scaled anchors sorted by tick.
  const rawAnchors = [...onsetXByTick.entries()].sort((a, b) => a[0] - b[0]);
  const anchors: CursorAnchor[] = [];
  let maxX = -Infinity;
  for (const [tick, ax] of rawAnchors) {
    const scaledX = ax * scale;
    const clampedX = Math.max(maxX, scaledX);
    maxX = clampedX;
    anchors.push({ tick, x: clampedX });
  }

  // Map every MusicEvent id to its SVG group and annotate its hand.
  const elements = new Map<string, SVGElement>();
  for (const [eventId, item] of drawn) {
    const id = item.note.getAttribute('id') as string | undefined;
    const el = id ? (stripSvg.querySelector(`#vf-${CSS.escape(id)}`) as SVGElement | null) : null;
    if (el) {
      el.dataset.event = eventId;
      el.dataset.hand = arr.staves[item.event.staff]?.hand ?? 'right';
      elements.set(eventId, el);
    }
  }

  stripSvg.setAttribute('role', 'img');
  stripSvg.setAttribute('aria-label', describeScore(arr));
  stripSvg.classList.add('score-svg', 'scroll-strip-svg');

  return {
    headerSvg,
    stripSvg,
    headerWidth: Math.round(headerUnscaled * scale),
    stripWidth: Math.round(stripUnscaled * scale),
    height: Math.round(totalHeight * scale),
    staffTop: lines[0] * scale,
    staffBottom: lastLine * scale,
    staffLinesY,
    anchors,
    pxPerTick: pxPerTick * scale,
    measures: measureBoxes,
    elements,
  };
}
