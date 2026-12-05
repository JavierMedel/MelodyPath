import { describe, expect, it } from 'vitest';
import { getArrangementEntry } from '../content';
import { compileArrangement } from '../music/compile';
import type { CursorAnchor } from './renderer';
import {
  measureAtScrollX,
  planScrollMeasureWidths,
  scrollOffsetForX,
  xAtScrollTick,
  type ScrollMeasureBox,
} from './scrollRenderer';

const sample = compileArrangement({
  id: 'scroll-test',
  title: 'Scroll Test',
  arrangementTitle: 'Test',
  difficulty: 1,
  key: 'C',
  time: '4/4',
  tempo: 120,
  pickup: 'q',
  staves: [
    {
      clef: 'treble',
      hand: 'right',
      voices: ['G4/q | C4/q D4 E4 F4 | G4/8 A4 B4 C5 D5/h | C5/w'],
    },
  ],
});

describe('scrollRenderer layout & synchronization math', () => {
  it('plans proportional measure widths with smaller pickup and denser measures wider', () => {
    const lengths = sample.measures.map((m) => m.lengthTicks);
    const minWidths = [80, 220, 420, 120];
    const plan = planScrollMeasureWidths(lengths, minWidths, 96);
    expect(plan.widths).toHaveLength(sample.measures.length);
    // Pickup (1 beat) is narrower than full 4/4 measures.
    expect(plan.widths[0]).toBeLessThan(plan.widths[1]);
    // Measure 2 (dense minimum width 420) is at least as wide as its minimum and wider than whole-note bar.
    expect(plan.widths[2]).toBeGreaterThanOrEqual(420);
    expect(plan.widths[2]).toBeGreaterThanOrEqual(plan.widths[3]);
    expect(plan.pxPerTick).toBeGreaterThan(0);
  });

  it('maps ticks monotonically to x coordinates and extrapolates smoothly for negative count-in ticks', () => {
    const anchors: CursorAnchor[] = [
      { tick: 0, x: 40 },
      { tick: 480, x: 100 },
      { tick: 960, x: 160 },
      { tick: 1920, x: 280 },
    ];
    const pxPerTick = 0.125;

    // Exact anchor hits
    expect(xAtScrollTick(anchors, pxPerTick, 0)).toBe(40);
    expect(xAtScrollTick(anchors, pxPerTick, 480)).toBe(100);
    expect(xAtScrollTick(anchors, pxPerTick, 1920)).toBe(280);

    // Mid-beat interpolation
    expect(xAtScrollTick(anchors, pxPerTick, 240)).toBeCloseTo(70, 5);
    expect(xAtScrollTick(anchors, pxPerTick, 1440)).toBeCloseTo(220, 5);

    // Count-in negative ticks extrapolate linearly to the left of tick 0 so measure 1 glides in from the right
    const xCountInStart = xAtScrollTick(anchors, pxPerTick, -1920);
    const xCountInHalf = xAtScrollTick(anchors, pxPerTick, -960);
    expect(xCountInStart).toBeCloseTo(40 - 1920 * pxPerTick, 5);
    expect(xCountInHalf).toBeCloseTo(40 - 960 * pxPerTick, 5);
    expect(xCountInStart).toBeLessThan(xCountInHalf);
    expect(xCountInHalf).toBeLessThan(40);

    // Post-end extrapolation
    expect(xAtScrollTick(anchors, pxPerTick, 2400)).toBeCloseTo(280 + 480 * pxPerTick, 5);
  });

  it('positions the note under the fixed playhead via scrollOffsetForX', () => {
    const playheadX = 140;
    const noteX = 320;
    const offset = scrollOffsetForX(playheadX, noteX);
    // Applying translate3d(offset, 0, 0) puts strip coordinate noteX exactly at playheadX.
    expect(noteX + offset).toBe(playheadX);
  });

  it('resolves measure clicks across horizontal measure boxes', () => {
    const boxes: ScrollMeasureBox[] = [
      { measure: 0, x0: 0, x1: 120, top: 20, bottom: 200, startTick: 0, endTick: 480 },
      { measure: 1, x0: 120, x1: 360, top: 20, bottom: 200, startTick: 480, endTick: 2400 },
      { measure: 2, x0: 360, x1: 600, top: 20, bottom: 200, startTick: 2400, endTick: 4320 },
    ];
    expect(measureAtScrollX(boxes, 50)).toBe(0);
    expect(measureAtScrollX(boxes, 120)).toBe(1);
    expect(measureAtScrollX(boxes, 359.9)).toBe(1);
    expect(measureAtScrollX(boxes, 450)).toBe(2);
    expect(measureAtScrollX(boxes, -10)).toBeNull();
    expect(measureAtScrollX(boxes, 650)).toBeNull();
  });

  it('plans layouts cleanly for multi-staff repertoire songs like Chopin Prelude in E minor', () => {
    const chopin = getArrangementEntry('prelude-in-e-minor.hands');
    expect(chopin).not.toBeNull();
    const arr = chopin!.arrangement;
    const lengths = arr.measures.map((m) => m.lengthTicks);
    const minWidths = arr.measures.map(() => 240);
    const plan = planScrollMeasureWidths(lengths, minWidths, 96);
    expect(plan.widths).toHaveLength(arr.measures.length);
    for (const w of plan.widths) expect(w).toBeGreaterThanOrEqual(92);
  });
});
