import { describe, expect, it } from 'vitest';
import type { ScheduleTarget } from '../audio/engine';
import type { Timer } from '../audio/transport';
import { bothHands, rightHand } from '../content/curriculum/helpers';
import { compileArrangement, type ArrangementSource } from '../music/compile';
import type { Arrangement } from '../music/types';
import { PracticeSession, type PracticeOptions } from './session';

const G2 = 43;
const A2 = 45;
const C3 = 48;
const C4 = 60;
const D4 = 62;
const E4 = 64;
const F4 = 65;
const G4 = 67;
const A4 = 69;
const B4 = 71;
const C5 = 72;
const LEFT_PITCHES = [G2, A2, C3];

// At 60 BPM a quarter note lasts 1 s and a 4/4 bar 4 s. The transport starts playing 0.08 s after start().
const meta = (arrangementTitle: string) => ({ title: 'Test', arrangementTitle, tempo: 60 });
const TWO_HANDS = bothHands('test.two', meta('Two hands'), 'C4 D4 E4 r | [C4 E4 G4]/w', 'C3/h G2/q A2 | C3/w');
const FOUR_BARS = rightHand('test.four', meta('Four bars'), 'C4 D4 E4 F4 | G4 A4 B4 C5 | E4 F4 G4 A4 | C4/w');
/** The left hand doubles the right hand exactly, so the accompaniment sounds the learner's notes on time. */
const UNISON = bothHands('test.unison', meta('Unison'), 'C4 D4 E4 F4', 'C4 D4 E4 F4');
const ONE_BAR = rightHand('test.one', meta('One bar'), 'C4 D4 E4 F4');

/** Audio output with a manually advanced clock that records every note the app sounds. */
class FakeOutput implements ScheduleTarget {
  ms = 0;
  notes: { midi: number; start: number }[] = [];
  clicks = 0;
  now(): number {
    return this.ms / 1000;
  }
  scheduleNote(midi: number, _velocity: number, start: number): void {
    this.notes.push({ midi, start });
  }
  scheduleClick(): void {
    this.clicks += 1;
  }
  cancelScheduled(): void {}
}

/** The scheduler is pumped only through session.frame(). */
const manualTimer: Timer = { start: () => 0, stop: () => undefined };

function practise(source: ArrangementSource, options: Partial<PracticeOptions>, idleCapMs?: number) {
  const out = new FakeOutput();
  const arrangement = compileArrangement(source);
  const session = new PracticeSession(
    arrangement,
    { out, perfToAudio: (ms) => ms / 1000, audibleTime: () => out.now(), perfNow: () => out.ms, timer: manualTimer, idleCapMs },
    options,
  );
  /** Advance the clock to `sec`, calling frame() every 10 ms like the animation loop. */
  const runTo = (sec: number) => {
    const target = Math.round(sec * 1000);
    while (out.ms < target) {
      out.ms = Math.min(out.ms + 10, target);
      session.frame();
    }
  };
  const down = (midi: number) => session.noteOn(midi, out.ms);
  const up = (midi: number) => session.noteOff(midi);
  const tap = (...keys: number[]) => {
    for (const k of keys) down(k);
    for (const k of keys) up(k);
  };
  return { out, arrangement, session, snap: () => session.getSnapshot(), runTo, down, up, tap };
}

function noteEventAt(arr: Arrangement, tick: number, hand: 'right' | 'left' = 'right'): string {
  const event = arr.events.find((e) => e.kind === 'note' && e.tick === tick && e.hand === hand);
  if (!event) throw new Error(`no ${hand}-hand note at tick ${tick}`);
  return event.id;
}

function leftHandEventIds(arr: Arrangement): Set<string> {
  return new Set(arr.events.filter((e) => e.hand === 'left').map((e) => e.id));
}

describe('PracticeSession: Wait for me', () => {
  it('does not advance on a wrong note', () => {
    const p = practise(TWO_HANDS, { mode: 'wait', hands: 'both' });
    p.session.start();
    expect(p.snap()).toMatchObject({ status: 'waiting', stepIndex: 0, stepCount: 5, targetKeys: [C3, C4] });

    p.down(D4);
    let s = p.snap();
    expect(s.stepIndex).toBe(0);
    expect(s.targetKeys).toEqual([C3, C4]);
    expect(s.keyFeedback.get(D4)).toBe('wrong');
    expect(s.feedback?.tone).toBe('gentle');
    expect(s.live).toMatchObject({ correct: 0, wrong: 1 });
    expect(s.hitEvents.size).toBe(0);
    p.up(D4);
    p.tap(E4);
    expect(p.snap()).toMatchObject({ stepIndex: 0, targetKeys: [C3, C4], live: { wrong: 2 } });

    p.tap(C3, C4);
    s = p.snap();
    expect(s.stepIndex).toBe(1);
    expect(s.targetKeys).toEqual([D4]);
    expect(s.feedback).toBeNull();
  });

  it('advances past a chord only after all of its notes are collected', () => {
    const p = practise(TWO_HANDS, { mode: 'wait', hands: 'right' });
    p.session.start();
    p.tap(C4);
    p.tap(D4);
    p.tap(E4);
    expect(p.snap()).toMatchObject({ stepIndex: 3, targetKeys: [C4, E4, G4] });

    p.down(C4);
    expect(p.snap()).toMatchObject({ status: 'waiting', stepIndex: 3, targetKeys: [E4, G4] });
    p.down(E4);
    expect(p.snap()).toMatchObject({ status: 'waiting', stepIndex: 3, targetKeys: [G4], result: null });
    p.down(G4);
    expect(p.snap().status).toBe('finished');
    expect(p.snap().result).toMatchObject({ kind: 'wait', completed: true, stats: { stepsCompleted: 4, correctPresses: 6, wrongPresses: 0 } });
  });

  it('in right-hand mode neither asks for nor accepts left-hand notes', () => {
    const p = practise(TWO_HANDS, { mode: 'wait', hands: 'right' });
    const leftIds = leftHandEventIds(p.arrangement);
    p.session.start();
    expect(p.snap().stepCount).toBe(4);

    // C3 is the left-hand note that sounds together with the first right-hand note.
    p.tap(C3);
    expect(p.snap()).toMatchObject({ stepIndex: 0, live: { correct: 0, wrong: 1 } });

    const shownKeys: number[] = [];
    const shownEvents: string[] = [];
    for (const keys of [[C4], [D4], [E4], [C4, E4, G4]]) {
      shownKeys.push(...p.snap().targetKeys);
      shownEvents.push(...p.snap().targetEvents);
      p.tap(...keys);
    }
    expect(shownKeys.filter((k) => LEFT_PITCHES.includes(k))).toEqual([]);
    expect(shownEvents.filter((id) => leftIds.has(id))).toEqual([]);
    expect([...p.snap().hitEvents].filter((id) => leftIds.has(id))).toEqual([]);
    expect(p.snap().result).toMatchObject({ kind: 'wait', completed: true, stats: { totalSteps: 4, stepsCompleted: 4 } });
  });
});

describe('PracticeSession: rhythm practice', () => {
  it('credits an expected note only once however often its key is pressed', () => {
    const p = practise(ONE_BAR, { mode: 'rhythm', countInBars: 0 });
    p.session.start();
    p.runTo(0.1);
    p.down(C4);
    expect(p.snap().keyFeedback.get(C4)).toBe('correct');
    p.up(C4);
    p.runTo(0.2);
    p.down(C4);
    expect(p.snap().keyFeedback.get(C4)).toBe('wrong');
    p.up(C4);
    expect(p.snap().live).toMatchObject({ hits: 1, extras: 1 });
    expect([...p.snap().hitEvents]).toEqual([noteEventAt(p.arrangement, 0)]);

    p.runTo(6);
    expect(p.snap().result).toMatchObject({ kind: 'rhythm', completed: true, stats: { expected: 4, hits: 1, extras: 1, missed: 3 } });
  });

  it('in right-hand mode only right-hand notes are expected', () => {
    const both = practise(TWO_HANDS, { mode: 'rhythm', hands: 'both', countInBars: 0 });
    both.session.start();
    both.runTo(10);
    expect(both.snap().result).toMatchObject({ kind: 'rhythm', stats: { expected: 10 } });

    const right = practise(TWO_HANDS, { mode: 'rhythm', hands: 'right', countInBars: 0 });
    right.session.start();
    right.runTo(0.1);
    right.tap(C3);
    expect(right.snap().live).toMatchObject({ hits: 0, extras: 1 });
    right.runTo(10);
    expect(right.snap().result).toMatchObject({ kind: 'rhythm', stats: { expected: 6, hits: 0, wrongPitch: 1 } });
    // The left hand is played by the app instead.
    expect(right.out.notes.map((n) => n.midi)).toEqual([C3, G2, A2, C3]);
  });
});

describe('PracticeSession: demonstration never scores', () => {
  it('Listen mode plays every note but produces no score', () => {
    const p = practise(TWO_HANDS, { mode: 'listen', hands: 'both', countInBars: 0 });
    p.session.start();
    p.runTo(0.5);
    expect(p.snap().demoKeys).toEqual([C3, C4]);
    expect(p.snap().targetKeys).toEqual([]);
    p.tap(C4);
    p.runTo(10);

    const s = p.snap();
    expect(p.out.notes.map((n) => n.midi).sort((a, b) => a - b)).toEqual([G2, A2, C3, C3, C4, C4, D4, E4, E4, G4]);
    expect(s.result).toMatchObject({ kind: 'listening', completed: true });
    expect(s.result).not.toHaveProperty('stats');
    expect(s.live).toEqual({ correct: 0, wrong: 0, hits: 0, missed: 0, extras: 0 });
    expect(s.hitEvents.size).toBe(0);
  });

  it('rhythm practice gives no credit for accompaniment that sounds the learner part', () => {
    const silent = practise(UNISON, { mode: 'rhythm', hands: 'right', playOtherHand: true, countInBars: 0 });
    silent.session.start();
    silent.runTo(6);
    expect(silent.out.notes.map((n) => n.midi)).toEqual([C4, D4, E4, F4]);
    expect(silent.snap().result).toMatchObject({ kind: 'rhythm', completed: true, stats: { expected: 4, hits: 0, missed: 4, score: 0 } });

    const learner = practise(UNISON, { mode: 'rhythm', hands: 'right', playOtherHand: true, countInBars: 0 });
    learner.session.start();
    const origin = learner.out.notes[0].start;
    learner.runTo(origin + 0.02);
    learner.tap(C4);
    learner.runTo(origin + 2.02);
    learner.tap(E4);
    learner.runTo(6);
    expect(learner.snap().result).toMatchObject({ stats: { expected: 4, hits: 2, missed: 2, score: 50 } });
  });

  it('Wait for me plays the other hand without counting it as the learner', () => {
    const p = practise(TWO_HANDS, { mode: 'wait', hands: 'right', playOtherHand: true });
    const leftIds = leftHandEventIds(p.arrangement);
    p.session.start();
    for (const keys of [[C4], [D4], [E4], [C4, E4, G4]]) p.tap(...keys);
    expect(p.out.notes.map((n) => n.midi)).toEqual([C3, G2, A2, C3]);
    expect(p.snap().result).toMatchObject({ kind: 'wait', stats: { correctPresses: 6, wrongPresses: 0, stepsCompleted: 4 } });
    expect([...p.snap().hitEvents].filter((id) => leftIds.has(id))).toEqual([]);
  });
});

describe('PracticeSession: practice time', () => {
  it('excludes paused time in Wait for me mode', () => {
    const p = practise(ONE_BAR, { mode: 'wait' }, 600_000);
    p.session.start();
    p.runTo(2);
    p.tap(C4);
    p.runTo(3);
    p.session.pause();
    expect(p.snap().status).toBe('paused');
    p.runTo(63);
    expect(p.session.activeMs).toBe(3000);

    p.session.resume();
    expect(p.snap().status).toBe('waiting');
    p.runTo(64);
    p.tap(D4);
    p.session.stop();
    expect(p.snap().result).toMatchObject({ kind: 'wait', completed: false, activeMs: 4000 });
  });

  it('excludes paused time during playback', () => {
    const p = practise(FOUR_BARS, { mode: 'listen', countInBars: 0 }, 600_000);
    p.session.start();
    p.runTo(3);
    p.session.pause();
    const scheduled = p.out.notes.length;
    p.runTo(63);
    expect(p.session.activeMs).toBe(3000);
    expect(p.out.notes.length).toBe(scheduled);

    p.session.resume();
    p.runTo(64);
    p.session.stop();
    expect(p.snap().result).toMatchObject({ kind: 'listening', completed: false, activeMs: 4000 });
  });
});

describe('PracticeSession: restart', () => {
  it('clears the previous Wait for me attempt', () => {
    const p = practise(TWO_HANDS, { mode: 'wait', hands: 'both' });
    p.session.start();
    p.runTo(1);
    p.tap(C3, C4);
    p.down(E4);
    let s = p.snap();
    expect(s).toMatchObject({ stepIndex: 1, live: { correct: 2, wrong: 1 } });
    expect(s.hitEvents.size).toBe(2);
    expect(s.keyFeedback.size).toBe(1);
    expect(s.feedback).not.toBeNull();
    p.runTo(5);
    expect(p.session.activeMs).toBe(5000);

    p.session.restart();
    s = p.snap();
    expect(s).toMatchObject({ status: 'waiting', stepIndex: 0, targetKeys: [C3, C4], feedback: null, result: null });
    expect(s.live).toEqual({ correct: 0, wrong: 0, hits: 0, missed: 0, extras: 0 });
    expect(s.hitEvents.size).toBe(0);
    expect(s.keyFeedback.size).toBe(0);
    expect(p.session.activeMs).toBe(0);

    // Back at the first step: D4 (the second step) is now wrong and C3 + C4 are needed again.
    p.up(E4);
    p.tap(D4);
    expect(p.snap()).toMatchObject({ stepIndex: 0, live: { correct: 0, wrong: 1 } });
    p.tap(C3, C4);
    expect(p.snap().stepIndex).toBe(1);
  });

  it('clears hits, misses and the previous result of a rhythm run', () => {
    const p = practise(ONE_BAR, { mode: 'rhythm', countInBars: 0 });
    p.session.start();
    p.runTo(0.1);
    p.tap(C4);
    p.runTo(6);
    expect(p.snap().result).toMatchObject({ completed: true, stats: { hits: 1, missed: 3 } });
    expect(p.snap().missedEvents.size).toBe(3);

    p.session.restart();
    const s = p.snap();
    expect(s.status).toBe('playing');
    expect(s.result).toBeNull();
    expect(s.hitEvents.size).toBe(0);
    expect(s.missedEvents.size).toBe(0);
    expect(s.live).toMatchObject({ hits: 0, missed: 0, extras: 0 });

    p.runTo(12);
    expect(p.snap().result).toMatchObject({ completed: true, stats: { expected: 4, hits: 0, missed: 4 } });
  });
});

describe('PracticeSession: looping', () => {
  it('section practice repeats from the first selected measure', () => {
    const p = practise(FOUR_BARS, { mode: 'section', fromMeasure: 1, toMeasure: 2, repeats: 2, gapSec: 1, countInBars: 1 });
    const g4InSecondBar = noteEventAt(p.arrangement, 1920);
    // The first pass starts part-way through the selection, at the third bar.
    p.session.start(3840);
    p.runTo(4.1);
    expect(p.snap()).toMatchObject({ status: 'playing', pass: 0, currentMeasure: 2, targetKeys: [E4] });

    // Pass 0 ends at 8.08 s, then a 1 s gap and a one-bar count-in: pass 1 plays from 13.08 s.
    p.runTo(10);
    expect(p.snap()).toMatchObject({ status: 'count-in', countIn: { total: 4 } });
    p.runTo(13.1);
    expect(p.snap()).toMatchObject({ status: 'playing', pass: 1, currentMeasure: 1, targetKeys: [G4] });
    expect(p.session.cursorTick()).toBeCloseTo(1920 + 0.02 * 480, 3);

    p.tap(G4);
    expect([...p.snap().hitEvents]).toEqual([g4InSecondBar]);
    p.runTo(25);
    expect(p.snap().result).toMatchObject({ kind: 'rhythm', completed: true, passScores: [0, 13], stats: { expected: 12, hits: 1 } });
  });

  it('looped listening jumps back to the first selected measure', () => {
    const p = practise(FOUR_BARS, { mode: 'listen', fromMeasure: 1, toMeasure: 2, loopListen: true, countInBars: 0 });
    p.session.start();
    p.runTo(20);
    const notes = p.out.notes;
    expect(notes.slice(0, 9).map((n) => n.midi)).toEqual([G4, A4, B4, C5, E4, F4, G4, A4, G4]);
    expect(notes[8].start - notes[0].start).toBeCloseTo(8, 6);
    expect(notes[16]).toMatchObject({ midi: G4 });
    expect(notes[16].start - notes[0].start).toBeCloseTo(16, 6);
    expect(p.snap()).toMatchObject({ status: 'playing', pass: 2 });

    p.session.stop();
    expect(p.snap().result).toMatchObject({ kind: 'listening', completed: false });
  });

  it('keeps the highlight of a note played a little early for the next repetition', () => {
    const p = practise(FOUR_BARS, { mode: 'section', fromMeasure: 1, toMeasure: 2, repeats: 2, gapSec: 1, countInBars: 1 });
    const g4InSecondBar = noteEventAt(p.arrangement, 1920);
    p.session.start();
    // Pass 0 plays 4.08–12.08 s; after a 1 s gap and a one-bar count-in, pass 1 starts at 17.08 s.
    p.runTo(17);
    p.tap(G4);
    p.runTo(17.2);
    expect(p.snap()).toMatchObject({ status: 'playing', pass: 1 });
    expect([...p.snap().hitEvents]).toEqual([g4InSecondBar]);
  });
});
