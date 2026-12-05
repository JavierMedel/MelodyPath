/**
 * PracticeSession – the framework-independent core of the practice workspace.
 *
 * It owns the transport, the evaluator for the current mode and the active-time
 * tracker, receives learner input, and publishes immutable snapshots for the UI
 * (React subscribes with useSyncExternalStore). Highlights for the score and the
 * on-screen keyboard are derived from the same musical events.
 *
 * Demonstration/accompaniment notes are only ever sent to the audio output and
 * the "demo" highlight sets – they never reach an evaluator.
 */
import type { ScheduleTarget } from '../audio/engine';
import { Transport, type ScheduledNote, type Timer, type TransportConfig } from '../audio/transport';
import {
  measureAtTick,
  measureRange,
  notesInRange,
  practiceSteps,
  targetHands,
  type HandsOption,
  type PerfNote,
  type PracticeStep,
  type TickRange,
} from '../music/timeline';
import { tempoBeatTicks, ticksPerBeat, ticksPerMeasure, type Arrangement, type Hand, type MusicEvent } from '../music/types';
import { ActiveTimeTracker } from './activeTime';
import { RhythmEvaluator, toleranceMs, type RhythmStats, type RhythmTarget, type ToleranceLevel } from './rhythm';
import { WaitEvaluator, type WaitStats } from './wait';

export type PracticeMode = 'listen' | 'wait' | 'rhythm' | 'section';
export type SessionStatus = 'ready' | 'count-in' | 'playing' | 'waiting' | 'paused' | 'finished';

export const MODE_LABELS: Record<PracticeMode, string> = {
  listen: 'Listen',
  wait: 'Wait for me',
  rhythm: 'Rhythm practice',
  section: 'Section practice',
};

export interface PracticeOptions {
  mode: PracticeMode;
  hands: HandsOption;
  /** In the arrangement's tempo beat unit. */
  tempoBpm: number;
  /** 0-based inclusive measure indices. */
  fromMeasure: number;
  toMeasure: number;
  metronome: boolean;
  countInBars: 0 | 1 | 2;
  tolerance: ToleranceLevel;
  /** Let the app play the hand(s) the learner is not practising. */
  playOtherHand: boolean;
  /** Section practice: number of repetitions, null = until stopped. */
  repeats: number | null;
  /** Section practice: pause between repetitions in seconds. */
  gapSec: number;
  /** Rhythm-tap exercises: any key counts, only timing matters. */
  anyPitch: boolean;
  /** Listen mode: repeat the selected measures. */
  loopListen: boolean;
}

export function defaultOptions(arr: Arrangement, overrides: Partial<PracticeOptions> = {}): PracticeOptions {
  return {
    mode: 'wait',
    hands: arr.hands.length > 1 ? 'both' : arr.hands[0] ?? 'right',
    tempoBpm: arr.tempo.bpm,
    fromMeasure: 0,
    toMeasure: arr.measures.length - 1,
    metronome: false,
    countInBars: 1,
    tolerance: 'relaxed',
    playOtherHand: true,
    repeats: 3,
    gapSec: 1.5,
    anyPitch: false,
    loopListen: false,
    ...overrides,
  };
}

interface ResultBase {
  mode: PracticeMode;
  hands: HandsOption;
  fromMeasure: number;
  toMeasure: number;
  tempoBpm: number;
  activeMs: number;
  /** True when the run reached the end (rather than being stopped). */
  completed: boolean;
  /** Measure index where the run stopped (only when not completed). */
  stoppedAtMeasure: number | null;
}

export type SessionResult =
  | (ResultBase & { kind: 'listening' })
  | (ResultBase & { kind: 'wait'; stats: WaitStats })
  | (ResultBase & { kind: 'rhythm'; stats: RhythmStats; passScores: (number | null)[]; toleranceMs: number });

export interface LiveFeedback {
  tone: 'positive' | 'gentle' | 'info';
  text: string;
  /** Increments so the same message can be re-announced. */
  seq: number;
}

export interface SessionSnapshot {
  status: SessionStatus;
  options: PracticeOptions;
  /** Repetition index (section practice). */
  pass: number;
  passScores: (number | null)[];
  countIn: { beat: number; total: number } | null;
  stepIndex: number;
  stepCount: number;
  currentMeasure: number;
  targetEvents: ReadonlySet<string>;
  demoEvents: ReadonlySet<string>;
  hitEvents: ReadonlySet<string>;
  missedEvents: ReadonlySet<string>;
  targetKeys: readonly number[];
  demoKeys: readonly number[];
  /** Per-key feedback for keys the learner is pressing. */
  keyFeedback: ReadonlyMap<number, 'correct' | 'wrong'>;
  feedback: LiveFeedback | null;
  toleranceMs: number;
  live: { correct: number; wrong: number; hits: number; missed: number; extras: number };
  result: SessionResult | null;
}

export interface SessionDeps {
  out: ScheduleTarget;
  /** Map an input event timestamp (performance.now() ms) to the audio clock as heard. */
  perfToAudio(perfMs: number): number;
  /** Audio-clock time currently being heard (for visuals and miss detection). */
  audibleTime(): number;
  perfNow(): number;
  timer?: Timer;
  idleCapMs?: number;
}

const EMPTY = new Set<string>();

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

function sameList(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export class PracticeSession {
  readonly arrangement: Arrangement;
  private readonly deps: SessionDeps;
  private opts: PracticeOptions;
  private readonly transport: Transport;
  private readonly tracker: ActiveTimeTracker;
  private readonly eventsById = new Map<string, MusicEvent>();
  private listeners = new Set<() => void>();
  private unsubscribeTransport: () => void;

  private range: TickRange = { start: 0, end: 0 };
  private hands: Hand[] = [];
  private steps: PracticeStep[] = [];
  private wait: WaitEvaluator | null = null;
  private rhythm: RhythmEvaluator | null = null;
  private rhythmTargets = new Map<number, RhythmTarget[]>();
  private firstPassStart = 0;

  private status: SessionStatus = 'ready';
  private hit = new Set<string>();
  private missed = new Set<string>();
  /** Section practice: hits credited to a repetition that has not started yet (played a little early). */
  private earlyHits = new Map<number, Set<string>>();
  private target: ReadonlySet<string> = EMPTY;
  private demo: ReadonlySet<string> = EMPTY;
  private targetKeys: number[] = [];
  private demoKeys: number[] = [];
  private keyFeedback = new Map<number, 'correct' | 'wrong'>();
  private feedback: LiveFeedback | null = null;
  private feedbackSeq = 0;
  private result: SessionResult | null = null;
  private accompaniment: ScheduledNote[] = [];
  private passScores: (number | null)[] = [];
  private reportedPasses = new Set<number>();
  private pass = 0;
  private countIn: { beat: number; total: number } | null = null;
  private cursor: number | null = null;
  private hadActivity = false;
  private snapshot: SessionSnapshot;

  constructor(arrangement: Arrangement, deps: SessionDeps, options?: Partial<PracticeOptions>) {
    this.arrangement = arrangement;
    this.deps = deps;
    this.opts = defaultOptions(arrangement, options);
    this.transport = new Transport(deps.out, { timer: deps.timer });
    this.tracker = new ActiveTimeTracker(deps.perfNow, deps.idleCapMs);
    for (const e of arrangement.events) this.eventsById.set(e.id, e);
    this.unsubscribeTransport = this.transport.on((e) => {
      if (e.type === 'pass-planned') this.onPassPlanned(e.pass);
      else if (e.type === 'pass-start') this.onPassStart(e.pass);
      else if (e.type === 'ended') this.finishRun(true);
    });
    this.configure();
    this.snapshot = this.buildSnapshot();
  }

  // ---------------------------------------------------------------- public API

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): SessionSnapshot => this.snapshot;

  get options(): PracticeOptions {
    return this.opts;
  }

  get activeMs(): number {
    return this.tracker.totalMs;
  }

  get hasActivity(): boolean {
    return this.hadActivity;
  }

  get practiceRange(): TickRange {
    return this.range;
  }

  /** Fractional tick for the score cursor, or null when no cursor should show. */
  cursorTick(): number | null {
    return this.cursor;
  }

  isRunning(): boolean {
    return this.status === 'count-in' || this.status === 'playing' || this.status === 'waiting';
  }

  /** Change options. Tempo and metronome apply live; anything else resets the run. */
  setOptions(partial: Partial<PracticeOptions>): void {
    const next = { ...this.opts, ...partial };
    const keys = (Object.keys(partial) as (keyof PracticeOptions)[]).filter((k) => partial[k] !== this.opts[k]);
    if (keys.length === 0) return;
    const liveKeys: (keyof PracticeOptions)[] = this.opts.mode === 'wait' ? ['tempoBpm', 'metronome', 'playOtherHand'] : ['tempoBpm', 'metronome'];
    const liveOnly = keys.every((k) => liveKeys.includes(k));
    this.opts = next;
    if (liveOnly && this.status !== 'ready' && this.status !== 'finished') {
      if (keys.includes('tempoBpm')) {
        this.transport.setTempo(this.secPerTick());
        this.rhythm?.setTolerance(this.toleranceMs());
      }
      if (keys.includes('metronome')) this.transport.setMetronome(next.metronome);
      this.emit();
      return;
    }
    this.abortRun();
    this.configure();
    this.emit();
  }

  /** Start from the beginning of the selected range (or from `fromTick`). */
  start(fromTick?: number): void {
    this.abortRun();
    this.configure();
    this.hadActivity = true;
    const startTick = fromTick !== undefined ? Math.min(Math.max(fromTick, this.range.start), this.range.end - 1) : this.range.start;
    this.firstPassStart = startTick;
    this.tracker.start();
    if (this.opts.mode === 'wait') {
      const index = this.steps.findIndex((s) => s.tick >= startTick);
      this.wait!.reset(index === -1 ? 0 : index);
      this.status = 'waiting';
      this.updateWaitTargets();
    } else {
      this.status = this.countInTicks() > 0 ? 'count-in' : 'playing';
      this.transport.start(this.transportConfig(), startTick);
      this.frame();
    }
    this.emit();
  }

  pause(): void {
    if (this.status === 'count-in' || this.status === 'playing') {
      this.transport.pause();
      this.clearDemo();
    } else if (this.status === 'waiting') {
      this.deps.out.cancelScheduled();
      this.accompaniment = [];
      this.clearDemo();
    } else return;
    this.tracker.pause();
    this.status = 'paused';
    this.countIn = null;
    this.emit();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.tracker.start();
    if (this.opts.mode === 'wait') {
      this.status = 'waiting';
    } else {
      const countIn = this.opts.mode === 'listen' ? 0 : ticksPerMeasure(this.arrangement.time);
      this.transport.resume(countIn);
      this.status = countIn > 0 ? 'count-in' : 'playing';
      this.frame();
    }
    this.emit();
  }

  /** Start over: cursor back to the start of the range, all evaluation state cleared. */
  restart(): void {
    this.start();
  }

  /** End the run early. Produces a result if anything was practised. */
  stop(): void {
    if (this.status === 'ready' || this.status === 'finished') return;
    this.finishRun(false);
  }

  /** Back to the ready state without producing a result. */
  reset(): void {
    this.abortRun();
    this.configure();
    this.emit();
  }

  dispose(): void {
    this.abortRun();
    this.unsubscribeTransport();
    this.listeners.clear();
  }

  /** A note-on from the learner (touch, computer keyboard, MIDI or microphone). */
  noteOn(midi: number, perfMs: number): void {
    if (this.status === 'waiting' && this.wait) {
      this.tracker.mark();
      this.onWaitNote(midi, perfMs);
      return;
    }
    if ((this.status === 'count-in' || this.status === 'playing') && this.rhythm) {
      this.tracker.mark();
      const t = this.deps.perfToAudio(perfMs);
      const pos = this.transport.positionAt(t);
      const j = this.rhythm.input(midi, t, pos.kind === 'play', pos.pass);
      if (j.kind === 'hit') {
        if (j.target.pass > this.pass) {
          // Shown once that repetition starts, which clears the highlights of the previous one.
          const early = this.earlyHits.get(j.target.pass) ?? new Set<string>();
          early.add(j.target.eventId);
          this.earlyHits.set(j.target.pass, early);
        } else {
          this.hit.add(j.target.eventId);
        }
        this.keyFeedback.set(midi, 'correct');
        if (j.timing !== 'on-time') this.say('info', j.timing === 'early' ? 'A little early' : 'A little late');
      } else if (j.kind === 'wrong-pitch' || j.kind === 'extra') {
        this.keyFeedback.set(midi, 'wrong');
      }
      this.emit();
      return;
    }
    if (this.status === 'playing' || this.status === 'count-in') this.tracker.mark();
  }

  noteOff(midi: number): void {
    this.wait?.noteOff(midi);
    if (this.keyFeedback.delete(midi)) {
      if (this.status === 'waiting') this.updateWaitTargets();
      this.emit();
    }
  }

  /** Advance time-based state. Call once per animation frame (and from tests). */
  frame(): void {
    if (this.status === 'waiting') {
      this.updateDemo(this.deps.audibleTime(), null);
      return;
    }
    if (this.status !== 'count-in' && this.status !== 'playing') return;
    this.transport.pump();
    if (this.transport.state === 'ended' || (this.status as SessionStatus) === 'finished') return;
    const t = this.deps.audibleTime();
    const pos = this.transport.positionAt(t);
    this.tracker.mark();
    let changed = false;

    if (pos.kind === 'count-in') {
      const ci = { beat: pos.beat ?? 1, total: pos.beatsTotal ?? 1 };
      if (this.status !== 'count-in' || this.countIn?.beat !== ci.beat) changed = true;
      this.status = 'count-in';
      this.countIn = ci;
      this.cursor = pos.playTick ?? this.passStartTick(pos.pass);
    } else if (pos.kind === 'play') {
      if (this.status !== 'playing') changed = true;
      this.status = 'playing';
      this.countIn = null;
      this.cursor = pos.tick;
    } else if (pos.kind === 'gap') {
      this.cursor = this.range.start;
      if (this.countIn) changed = true;
      this.countIn = null;
    }

    if (this.rhythm) {
      for (const m of this.rhythm.advance(t)) {
        this.missed.add(m.eventId);
        changed = true;
      }
      changed = this.updateRhythmTargets(t, pos.pass) || changed;
      changed = this.reportPasses(pos.pass, pos.kind === 'ended') || changed;
    }
    changed = this.updateDemo(t, pos.kind === 'play' ? pos.tick : null) || changed;
    if (changed) this.emit();
  }

  // ------------------------------------------------------------ configuration

  private secPerTick(): number {
    return 60 / this.opts.tempoBpm / tempoBeatTicks(this.arrangement.tempo);
  }

  private toleranceMs(): number {
    return toleranceMs(this.opts.tolerance, 60000 / this.opts.tempoBpm);
  }

  private countInTicks(): number {
    const arr = this.arrangement;
    if (this.opts.countInBars === 0) return 0;
    const bar = ticksPerMeasure(arr.time);
    let ticks = this.opts.countInBars * bar;
    // Starting on a pickup: also count the beats of the pickup's bar before it.
    if (arr.pickupTicks > 0 && this.firstPassStart < arr.pickupTicks) ticks += bar - arr.pickupTicks + this.firstPassStart;
    return ticks;
  }

  private otherHands(): Hand[] {
    return this.arrangement.hands.filter((h) => !this.hands.includes(h));
  }

  private configure(): void {
    const arr = this.arrangement;
    const last = arr.measures.length - 1;
    const from = Math.max(0, Math.min(this.opts.fromMeasure, last));
    const to = Math.max(from, Math.min(this.opts.toMeasure, last));
    this.opts = { ...this.opts, fromMeasure: from, toMeasure: to };
    this.range = measureRange(arr, from, to);
    this.hands = targetHands(arr, this.opts.hands);
    this.steps = practiceSteps(arr, this.hands, this.range);
    this.wait = this.opts.mode === 'wait' ? new WaitEvaluator(this.steps) : null;
    this.rhythm =
      this.opts.mode === 'rhythm' || this.opts.mode === 'section'
        ? new RhythmEvaluator({
            toleranceMs: this.toleranceMs(),
            anyPitch: this.opts.anyPitch,
            timeOf: (target) => this.transport.timeOf(target.pass, target.tick) ?? Infinity,
          })
        : null;
    this.rhythmTargets.clear();
    this.firstPassStart = this.range.start;
    this.status = 'ready';
    this.hit = new Set();
    this.missed = new Set();
    this.earlyHits.clear();
    this.target = EMPTY;
    this.demo = EMPTY;
    this.targetKeys = [];
    this.demoKeys = [];
    this.keyFeedback = new Map();
    this.feedback = null;
    this.result = null;
    this.accompaniment = [];
    this.passScores = [];
    this.reportedPasses.clear();
    this.pass = 0;
    this.countIn = null;
    this.cursor = this.range.start;
    this.tracker.reset();
    this.hadActivity = false;
    if (this.opts.mode === 'wait' && this.steps.length > 0) {
      this.target = new Set(this.steps[0].eventIds);
      this.targetKeys = [...this.steps[0].required];
      this.cursor = this.steps[0].tick;
    }
  }

  private transportConfig(): TransportConfig {
    const arr = this.arrangement;
    const beat = ticksPerBeat(arr.time);
    const bar = ticksPerMeasure(arr.time);
    const mode = this.opts.mode;
    const soundHands = mode === 'listen' ? this.hands : this.opts.playOtherHand ? this.otherHands() : [];
    const notes = soundHands.length > 0 ? notesInRange(arr, this.range, soundHands) : [];
    return {
      range: this.range,
      notes,
      secPerTick: this.secPerTick(),
      beatTicks: beat,
      beatsPerBar: Math.max(1, Math.round(bar / beat)),
      gridOrigin: arr.pickupTicks,
      countInTicks: this.countInTicks(),
      metronome: this.opts.metronome,
      passes: mode === 'section' ? this.opts.repeats : mode === 'listen' && this.opts.loopListen ? null : 1,
      gapSec: mode === 'section' ? this.opts.gapSec : 0,
      countInEachPass: mode === 'section',
      tailSec: this.rhythm ? this.toleranceMs() / 1000 + 0.15 : 0.4,
    };
  }

  private passStartTick(pass: number): number {
    return pass === 0 ? this.firstPassStart : this.range.start;
  }

  // ----------------------------------------------------------------- running

  private onPassPlanned(pass: number): void {
    if (!this.rhythm || this.rhythmTargets.has(pass)) return;
    const startTick = this.passStartTick(pass);
    const seen = new Set<string>();
    const targets: RhythmTarget[] = [];
    for (const n of notesInRange(this.arrangement, { start: startTick, end: this.range.end }, this.hands)) {
      const key = `${n.startTick}:${n.midi}`;
      if (seen.has(key)) continue; // unison between hands: one key press
      seen.add(key);
      targets.push({ id: `${pass}:${n.id}`, pass, midi: n.midi, tick: n.startTick, measure: n.measure, eventId: n.eventId });
    }
    this.rhythmTargets.set(pass, targets);
    this.rhythm.addTargets(targets);
  }

  private onPassStart(pass: number): void {
    this.pass = pass;
    if (pass > 0) {
      // Each repetition starts with a clean score so the learner sees the current attempt.
      this.hit = this.earlyHits.get(pass) ?? new Set();
      this.earlyHits.delete(pass);
      this.missed = new Set();
    }
    this.emit();
  }

  private reportPasses(currentPass: number, ended: boolean): boolean {
    if (!this.rhythm || this.opts.mode !== 'section') return false;
    let changed = false;
    for (const p of this.transport.passesStarted) {
      if (this.reportedPasses.has(p) || (!ended && p >= currentPass)) continue;
      const stats = this.rhythm.stats(p);
      if (stats.pending > 0 && !ended) continue;
      this.reportedPasses.add(p);
      this.passScores[p] = stats.score;
      changed = true;
    }
    return changed;
  }

  private updateRhythmTargets(t: number, pass: number): boolean {
    const targets = this.rhythmTargets.get(pass) ?? [];
    const tol = (this.rhythm?.toleranceMs ?? 0) / 1000;
    let nextTick: number | null = null;
    for (const target of targets) {
      const time = this.transport.timeOf(target.pass, target.tick);
      if (time === null || time < t - tol) continue;
      if (this.hit.has(target.eventId) || this.missed.has(target.eventId)) {
        if (time <= t) continue;
      }
      nextTick = target.tick;
      break;
    }
    const ids = new Set<string>();
    const keys: number[] = [];
    if (nextTick !== null) {
      for (const target of targets) {
        if (target.tick === nextTick) {
          ids.add(target.eventId);
          keys.push(target.midi);
        }
      }
    }
    keys.sort((a, b) => a - b);
    if (sameSet(ids, this.target) && sameList(keys, this.targetKeys)) return false;
    this.target = ids;
    this.targetKeys = keys;
    return true;
  }

  /** Recompute which notes the app is sounding right now (demo/accompaniment highlights). */
  private updateDemo(t: number, currentTick: number | null): boolean {
    const ids = new Set<string>();
    const keys = new Set<number>();
    const consider = (s: ScheduledNote) => {
      if (s.start > t || s.end <= t) return;
      keys.add(s.note.midi);
      ids.add(this.eventForTick(s.note, currentTick));
    };
    for (const s of this.transport.scheduled) consider(s);
    for (const s of this.accompaniment) consider(s);
    if (this.accompaniment.length > 0) this.accompaniment = this.accompaniment.filter((s) => s.end > t);
    const keyList = [...keys].sort((a, b) => a - b);
    if (sameSet(ids, this.demo) && sameList(keyList, this.demoKeys)) return false;
    this.demo = ids;
    this.demoKeys = keyList;
    if (this.status === 'waiting') this.emit();
    return true;
  }

  /** For tied notes, highlight the tied event under the cursor. */
  private eventForTick(note: PerfNote, tick: number | null): string {
    if (tick === null || note.eventIds.length === 1) return note.eventId;
    let id = note.eventId;
    for (const eid of note.eventIds) {
      const e = this.eventsById.get(eid);
      if (e && e.tick <= tick) id = eid;
    }
    return id;
  }

  private clearDemo(): void {
    this.demo = EMPTY;
    this.demoKeys = [];
  }

  private onWaitNote(midi: number, perfMs: number): void {
    const wait = this.wait!;
    const r = wait.noteOn(midi, perfMs);
    if (r.type === 'wrong') {
      this.keyFeedback.set(midi, 'wrong');
      this.say('gentle', 'Not quite – try the highlighted note' + (r.expected.length > 1 ? 's.' : '.'));
    } else if (r.type === 'correct' || r.type === 'repeat') {
      this.keyFeedback.set(midi, 'correct');
      this.updateWaitTargets();
    } else if (r.type === 'step-complete' || r.type === 'finished') {
      this.keyFeedback.set(midi, 'correct');
      const done = this.steps[r.step];
      for (const id of done.eventIds) this.hit.add(id);
      this.playAccompaniment(done, this.steps[r.step + 1] ?? null);
      if (this.feedback?.tone === 'gentle') this.feedback = null;
      if (r.type === 'finished') {
        this.finishRun(true);
        return;
      }
      this.updateWaitTargets();
    }
    this.emit();
  }

  private updateWaitTargets(): void {
    const step = this.wait?.current ?? null;
    if (!step) {
      this.target = EMPTY;
      this.targetKeys = [];
      return;
    }
    this.target = new Set(step.eventIds);
    const satisfied = new Set(this.wait!.satisfiedPitches());
    this.targetKeys = step.required.filter((m) => !satisfied.has(m));
    this.cursor = step.tick;
  }

  /** Wait mode: sound the other hand's notes that fall between this step and the next. */
  private playAccompaniment(step: PracticeStep, next: PracticeStep | null): void {
    if (!this.opts.playOtherHand) return;
    const others = this.otherHands();
    if (others.length === 0) return;
    const endTick = next ? next.tick : this.range.end;
    const notes = notesInRange(this.arrangement, { start: step.tick, end: endTick }, others);
    if (notes.length === 0) return;
    const spt = this.secPerTick();
    const now = this.deps.out.now() + 0.01;
    for (const n of notes) {
      const start = now + (n.startTick - step.tick) * spt;
      const soundEnd = now + (n.soundEndTick - step.tick) * spt;
      this.deps.out.scheduleNote(n.midi, n.velocity, start, Math.max(start + 0.05, soundEnd));
      this.accompaniment.push({ note: n, pass: 0, start, end: now + (n.endTick - step.tick) * spt });
    }
  }

  private say(tone: LiveFeedback['tone'], text: string): void {
    this.feedbackSeq += 1;
    this.feedback = { tone, text, seq: this.feedbackSeq };
  }

  private abortRun(): void {
    this.transport.stop();
    this.tracker.pause();
    if (this.accompaniment.length > 0) this.deps.out.cancelScheduled();
    this.accompaniment = [];
  }

  private finishRun(completed: boolean): void {
    if (this.status === 'finished') return;
    const arr = this.arrangement;
    const stoppedTick = this.cursor ?? this.range.start;
    if (!completed) {
      this.transport.stop();
      if (this.accompaniment.length > 0) this.deps.out.cancelScheduled();
    }
    this.accompaniment = [];
    this.tracker.pause();
    const base = {
      mode: this.opts.mode,
      hands: this.opts.hands,
      fromMeasure: this.opts.fromMeasure,
      toMeasure: this.opts.toMeasure,
      tempoBpm: this.opts.tempoBpm,
      activeMs: Math.round(this.tracker.totalMs),
      completed,
      stoppedAtMeasure: completed ? null : measureAtTick(arr, stoppedTick),
    };
    if (this.opts.mode === 'listen') {
      this.result = { ...base, kind: 'listening' };
    } else if (this.opts.mode === 'wait') {
      this.result = { ...base, kind: 'wait', stats: this.wait!.stats() };
    } else {
      const rhythm = this.rhythm!;
      if (completed) {
        for (const m of rhythm.finish()) this.missed.add(m.eventId);
      } else {
        for (const m of rhythm.advance(this.deps.audibleTime())) this.missed.add(m.eventId);
        // Notes that were not yet due when the learner stopped are not counted.
        rhythm.dropPendingFromPass(0);
      }
      this.reportPasses(Number.MAX_SAFE_INTEGER, true);
      const passScores = this.opts.mode === 'section' ? [...this.passScores] : [];
      this.result = { ...base, kind: 'rhythm', stats: rhythm.stats(), passScores, toleranceMs: rhythm.toleranceMs };
    }
    this.status = 'finished';
    this.target = EMPTY;
    this.targetKeys = [];
    this.clearDemo();
    this.countIn = null;
    this.emit();
  }

  // --------------------------------------------------------------- snapshots

  private buildSnapshot(): SessionSnapshot {
    const waitStats = this.wait?.stats();
    const rhythmStats = this.rhythm?.stats();
    return {
      status: this.status,
      options: this.opts,
      pass: this.pass,
      passScores: [...this.passScores],
      countIn: this.countIn,
      stepIndex: this.wait?.currentIndex ?? 0,
      stepCount: this.steps.length,
      currentMeasure: measureAtTick(this.arrangement, this.cursor ?? this.range.start),
      targetEvents: this.target,
      demoEvents: this.demo,
      hitEvents: new Set(this.hit),
      missedEvents: new Set(this.missed),
      targetKeys: this.targetKeys,
      demoKeys: this.demoKeys,
      keyFeedback: new Map(this.keyFeedback),
      feedback: this.feedback,
      toleranceMs: this.rhythm?.toleranceMs ?? this.toleranceMs(),
      live: {
        correct: waitStats?.correctPresses ?? 0,
        wrong: waitStats?.wrongPresses ?? 0,
        hits: rhythmStats?.hits ?? 0,
        missed: rhythmStats?.missed ?? 0,
        extras: (rhythmStats?.extras ?? 0) + (rhythmStats?.wrongPitch ?? 0),
      },
      result: this.result,
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const l of [...this.listeners]) l();
  }
}
