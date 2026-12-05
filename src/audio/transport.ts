/**
 * Transport: plays a tick timeline on the audio clock.
 *
 * The audio clock (`ScheduleTarget.now()`) is authoritative. A short timer only
 * "pumps" the scheduler, which hands every note and click falling inside a small
 * lookahead window to Web Audio with an exact start time.
 *
 * The timeline is planned as consecutive segments (count-in, play, gap), one set
 * per repetition ("pass"). Pausing truncates the plan and cancels everything that
 * was scheduled; resuming or changing tempo re-plans from the current position.
 */
import type { PerfNote, TickRange } from '../music/timeline';
import type { ScheduleTarget } from './engine';

export type SegmentKind = 'count-in' | 'play' | 'gap';

export interface Segment {
  kind: SegmentKind;
  pass: number;
  audioStart: number;
  audioEnd: number;
  /** For count-in segments these are virtual ticks before the play position. */
  tickStart: number;
  tickEnd: number;
  secPerTick: number;
  /** Scheduling cursors. */
  nextNote: number;
  nextClickTick: number;
}

export interface TransportConfig {
  range: TickRange;
  /** Notes the app sounds (demonstration or accompaniment), sorted by start tick. */
  notes: PerfNote[];
  secPerTick: number;
  /** Metronome beat length in ticks. */
  beatTicks: number;
  beatsPerBar: number;
  /** A tick that falls on a downbeat (start of the first full measure). */
  gridOrigin: number;
  /** Count-in before the first pass (and resumes), in ticks. 0 = none. */
  countInTicks: number;
  metronome: boolean;
  /** Number of passes; null repeats until stopped. */
  passes: number | null;
  /** Silence between repetitions, seconds. */
  gapSec: number;
  /** Count-in before every repetition. */
  countInEachPass: boolean;
  /** Seconds after the final play segment before reporting the end (lets late notes be judged). */
  tailSec: number;
}

export type TransportState = 'stopped' | 'running' | 'paused' | 'ended';

export interface TransportPosition {
  kind: SegmentKind | 'before' | 'ended';
  pass: number;
  /** Fractional tick (virtual and below the play tick during a count-in). */
  tick: number;
  /** During a count-in: 1-based beat number and total beats. */
  beat?: number;
  beatsTotal?: number;
  /** During a count-in: the tick where playing will begin. */
  playTick?: number;
}

export type TransportEvent =
  | { type: 'pass-planned'; pass: number }
  | { type: 'pass-start'; pass: number }
  | { type: 'ended' };

export interface ScheduledNote {
  note: PerfNote;
  pass: number;
  start: number;
  /** Audio time when the notated value ends (for highlighting). */
  end: number;
}

export interface Timer {
  start(fn: () => void, ms: number): unknown;
  stop(handle: unknown): void;
}

export const intervalTimer: Timer = {
  start: (fn, ms) => setInterval(fn, ms),
  stop: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

const EPS = 1e-6;

export class Transport {
  private config: TransportConfig | null = null;
  private segs: Segment[] = [];
  private scheduledNotes: ScheduledNote[] = [];
  private timerHandle: unknown = null;
  private listeners = new Set<(e: TransportEvent) => void>();
  private stateValue: TransportState = 'stopped';
  private startedPasses = new Set<number>();
  /** Passes announced with `pass-planned` (each is announced once per run). */
  private plannedPasses = new Set<number>();
  private endAt = Infinity;
  private resumeFrom: { pass: number; tick: number } | null = null;
  private readonly out: ScheduleTarget;
  private readonly timer: Timer;
  private readonly lookahead: number;
  private readonly intervalMs: number;

  constructor(out: ScheduleTarget, options: { timer?: Timer; lookaheadSec?: number; intervalMs?: number } = {}) {
    this.out = out;
    this.timer = options.timer ?? intervalTimer;
    this.lookahead = options.lookaheadSec ?? 0.12;
    this.intervalMs = options.intervalMs ?? 25;
  }

  get state(): TransportState {
    return this.stateValue;
  }

  get segments(): readonly Segment[] {
    return this.segs;
  }

  get scheduled(): readonly ScheduledNote[] {
    return this.scheduledNotes;
  }

  get secPerTick(): number {
    return this.config?.secPerTick ?? 0;
  }

  /** Passes whose play segment has begun. */
  get passesStarted(): ReadonlySet<number> {
    return this.startedPasses;
  }

  on(listener: (e: TransportEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: TransportEvent): void {
    for (const l of [...this.listeners]) l(e);
  }

  /** Start playing from `startTick` (defaults to the range start) after the configured count-in. */
  start(config: TransportConfig, startTick?: number, leadInSec = 0.08): void {
    this.halt();
    this.config = { ...config, notes: [...config.notes].sort((a, b) => a.startTick - b.startTick) };
    this.segs = [];
    this.scheduledNotes = [];
    this.startedPasses.clear();
    this.plannedPasses.clear();
    this.endAt = Infinity;
    this.resumeFrom = null;
    const from = Math.min(Math.max(startTick ?? config.range.start, config.range.start), config.range.end);
    this.planFrom(this.out.now() + leadInSec, 0, from, config.countInTicks);
    this.stateValue = 'running';
    this.timerHandle = this.timer.start(() => this.pump(), this.intervalMs);
    this.pump();
  }

  /** Pause: cancel scheduled sound and remember the position. */
  pause(): TransportPosition | null {
    if (this.stateValue !== 'running') return null;
    const now = this.out.now();
    const pos = this.positionAt(now);
    const nextPlay = this.segs.find((s) => s.kind === 'play' && s.audioEnd > now);
    this.halt();
    this.truncateAt(now);
    this.stateValue = 'paused';
    const cfg = this.config!;
    if (pos.kind === 'play') this.resumeFrom = { pass: pos.pass, tick: pos.tick };
    else if (nextPlay) this.resumeFrom = { pass: nextPlay.pass, tick: nextPlay.tickStart };
    else this.resumeFrom = { pass: pos.pass, tick: cfg.range.start };
    return pos;
  }

  /** Resume after `pause()`, optionally with a count-in. */
  resume(countInTicks?: number, leadInSec = 0.08): void {
    if (this.stateValue !== 'paused' || !this.config || !this.resumeFrom) return;
    const { pass, tick } = this.resumeFrom;
    this.resumeFrom = null;
    this.planFrom(this.out.now() + leadInSec, pass, tick, countInTicks ?? this.config.countInTicks);
    this.stateValue = 'running';
    this.timerHandle = this.timer.start(() => this.pump(), this.intervalMs);
    this.pump();
  }

  stop(): void {
    this.halt();
    this.segs = [];
    this.scheduledNotes = [];
    this.stateValue = 'stopped';
    this.resumeFrom = null;
  }

  /** Apply a new tempo; while running, re-plan from the current position without losing the place. */
  setTempo(secPerTick: number): void {
    if (!this.config) return;
    this.config.secPerTick = secPerTick;
    if (this.stateValue !== 'running') return;
    const now = this.out.now();
    const pos = this.positionAt(now);
    if (pos.kind === 'ended' || pos.kind === 'before') return;
    this.out.cancelScheduled();
    this.dropScheduledAfter(now);
    const current = this.segmentAt(now);
    this.truncateAt(now);
    if (pos.kind === 'play') this.planFrom(now, pos.pass, pos.tick, 0, true);
    else if (pos.kind === 'count-in') this.planFrom(now, pos.pass, current ? current.tickEnd : this.config.range.start, this.config.countInTicks);
    else this.planFrom(now, pos.pass, this.config.range.start, this.config.countInEachPass ? this.config.countInTicks : 0);
    this.pump();
  }

  setMetronome(on: boolean): void {
    if (this.config) this.config.metronome = on;
  }

  /** Audio time of `tick` in `pass` under the current plan, or null if not planned. */
  timeOf(pass: number, tick: number): number | null {
    let last: Segment | null = null;
    for (const s of this.segs) {
      if (s.kind !== 'play' || s.pass !== pass) continue;
      if (tick >= s.tickStart - EPS && tick < s.tickEnd - EPS) return s.audioStart + (tick - s.tickStart) * s.secPerTick;
      last = s;
    }
    if (last && Math.abs(tick - last.tickEnd) < EPS) return last.audioEnd;
    return null;
  }

  private segmentAt(time: number): Segment | null {
    for (const s of this.segs) if (time >= s.audioStart && time < s.audioEnd) return s;
    return null;
  }

  positionAt(time: number): TransportPosition {
    const cfg = this.config;
    if (!cfg || this.segs.length === 0) return { kind: 'before', pass: 0, tick: cfg?.range.start ?? 0 };
    const first = this.segs[0];
    if (time < first.audioStart) {
      return first.kind === 'count-in'
        ? { kind: 'count-in', pass: first.pass, tick: first.tickStart, beat: 1, beatsTotal: this.countInBeats(first), playTick: first.tickEnd }
        : { kind: 'before', pass: first.pass, tick: first.tickStart };
    }
    const seg = this.segmentAt(time);
    if (!seg) {
      const last = this.segs[this.segs.length - 1];
      return { kind: 'ended', pass: last.pass, tick: cfg.range.end };
    }
    const tick = seg.tickStart + (time - seg.audioStart) / seg.secPerTick;
    if (seg.kind === 'count-in') {
      const beatsTotal = this.countInBeats(seg);
      const elapsedBeats = Math.floor((time - seg.audioStart) / (cfg.beatTicks * seg.secPerTick) + EPS);
      return { kind: 'count-in', pass: seg.pass, tick, beat: Math.min(beatsTotal, elapsedBeats + 1), beatsTotal, playTick: seg.tickEnd };
    }
    if (seg.kind === 'gap') return { kind: 'gap', pass: seg.pass, tick: cfg.range.end };
    return { kind: 'play', pass: seg.pass, tick };
  }

  private countInBeats(seg: Segment): number {
    const cfg = this.config!;
    return Math.max(1, Math.round((seg.tickEnd - seg.tickStart) / cfg.beatTicks));
  }

  private halt(): void {
    if (this.timerHandle !== null) this.timer.stop(this.timerHandle);
    this.timerHandle = null;
    this.out.cancelScheduled();
    this.dropScheduledAfter(this.out.now());
  }

  private dropScheduledAfter(time: number): void {
    this.scheduledNotes = this.scheduledNotes.filter((n) => n.start < time);
    for (const n of this.scheduledNotes) if (n.end > time) n.end = time;
  }

  /** Cut the plan at `time`: the containing segment ends there, later segments are removed. */
  private truncateAt(time: number): void {
    const kept: Segment[] = [];
    for (const s of this.segs) {
      if (s.audioStart >= time) continue;
      if (s.audioEnd > time) {
        const tick = s.tickStart + (time - s.audioStart) / s.secPerTick;
        s.audioEnd = time;
        if (s.kind !== 'gap') s.tickEnd = tick;
      }
      kept.push(s);
    }
    this.segs = kept;
    this.endAt = Infinity;
  }

  private firstClickTick(from: number): number {
    const cfg = this.config!;
    const k = Math.ceil((from - cfg.gridOrigin) / cfg.beatTicks - EPS);
    return cfg.gridOrigin + k * cfg.beatTicks;
  }

  private firstNoteIndex(fromTick: number, inclusive: boolean): number {
    const notes = this.config!.notes;
    let i = 0;
    while (i < notes.length && (inclusive ? notes[i].startTick < fromTick - EPS : notes[i].startTick <= fromTick + EPS)) i++;
    return i;
  }

  private push(kind: SegmentKind, pass: number, audioStart: number, tickStart: number, tickEnd: number, durationSec?: number, continuing = false): number {
    const cfg = this.config!;
    const audioEnd = audioStart + (durationSec ?? (tickEnd - tickStart) * cfg.secPerTick);
    this.segs.push({
      kind,
      pass,
      audioStart,
      audioEnd,
      tickStart,
      tickEnd,
      secPerTick: cfg.secPerTick,
      nextNote: kind === 'play' ? this.firstNoteIndex(tickStart, !continuing) : 0,
      nextClickTick: this.firstClickTick(tickStart),
    });
    return audioEnd;
  }

  /** Plan one pass starting at `time`: optional count-in, then play to the range end. */
  private planFrom(time: number, pass: number, tick: number, countInTicks: number, continuing = false): void {
    const cfg = this.config!;
    let t = time;
    if (countInTicks > 0) t = this.push('count-in', pass, t, tick - countInTicks, tick);
    this.push('play', pass, t, tick, cfg.range.end, undefined, continuing);
    if (!this.plannedPasses.has(pass)) {
      this.plannedPasses.add(pass);
      this.emit({ type: 'pass-planned', pass });
    }
  }

  private planNextPass(): boolean {
    const cfg = this.config!;
    const last = this.segs[this.segs.length - 1];
    const nextPass = last.pass + 1;
    if (cfg.passes !== null && nextPass >= cfg.passes) return false;
    let t = last.audioEnd;
    if (cfg.gapSec > 0) t = this.push('gap', nextPass, t, cfg.range.end, cfg.range.end, cfg.gapSec);
    this.planFrom(t, nextPass, cfg.range.start, cfg.countInEachPass ? cfg.countInTicks : 0);
    return true;
  }

  /** Schedule everything inside the lookahead window. Called by the timer; public for tests. */
  pump(): void {
    if (this.stateValue !== 'running' || !this.config) return;
    const cfg = this.config;
    const now = this.out.now();
    const horizon = now + this.lookahead;

    // Keep at least one second of plan ahead (for repeats).
    while (this.segs.length > 0 && this.segs[this.segs.length - 1].audioEnd < horizon + 1 && this.endAt === Infinity) {
      if (!this.planNextPass()) {
        this.endAt = this.segs[this.segs.length - 1].audioEnd + cfg.tailSec;
        break;
      }
    }

    for (const s of this.segs) {
      if (s.audioStart > horizon || s.audioEnd < now - 1) continue;
      // Clicks (count-in always; play only with the metronome on).
      if (s.kind !== 'gap') {
        while (s.nextClickTick < s.tickEnd - EPS) {
          const time = s.audioStart + (s.nextClickTick - s.tickStart) * s.secPerTick;
          if (time > horizon) break;
          const beatIndex = Math.round((s.nextClickTick - cfg.gridOrigin) / cfg.beatTicks);
          const accent = ((beatIndex % cfg.beatsPerBar) + cfg.beatsPerBar) % cfg.beatsPerBar === 0;
          if ((s.kind === 'count-in' || cfg.metronome) && time >= now - 0.01) this.out.scheduleClick(time, accent, s.kind === 'count-in');
          s.nextClickTick += cfg.beatTicks;
        }
      }
      if (s.kind !== 'play') continue;
      while (s.nextNote < cfg.notes.length) {
        const n = cfg.notes[s.nextNote];
        if (n.startTick >= s.tickEnd - EPS) break;
        const start = s.audioStart + (n.startTick - s.tickStart) * s.secPerTick;
        if (start > horizon) break;
        s.nextNote += 1;
        if (start < now - 0.05) continue;
        // Cap sound at the range end so repeats do not overlap too much.
        const soundEndTick = Math.min(n.soundEndTick, cfg.range.end + cfg.beatTicks / 2);
        const end = s.audioStart + (soundEndTick - s.tickStart) * s.secPerTick;
        const visualEnd = s.audioStart + (Math.min(n.endTick, cfg.range.end) - s.tickStart) * s.secPerTick;
        this.out.scheduleNote(n.midi, n.velocity, Math.max(start, now), Math.max(end, start + 0.05));
        this.scheduledNotes.push({ note: n, pass: s.pass, start, end: visualEnd });
      }
    }
    if (this.scheduledNotes.length > 400) this.scheduledNotes = this.scheduledNotes.filter((n) => n.end > now - 2);

    for (const s of this.segs) {
      if (s.kind === 'play' && now >= s.audioStart && !this.startedPasses.has(s.pass)) {
        this.startedPasses.add(s.pass);
        this.emit({ type: 'pass-start', pass: s.pass });
      }
    }

    if (now >= this.endAt) {
      if (this.timerHandle !== null) this.timer.stop(this.timerHandle);
      this.timerHandle = null;
      this.stateValue = 'ended';
      this.emit({ type: 'ended' });
    }
  }
}
