import { describe, expect, it } from 'vitest';
import type { ScheduleTarget } from '../audio/engine';
import type { Timer } from '../audio/transport';
import { bpmFromPercent, speedPercent, tempoLimits } from '../components/practice/model';
import { performanceAnalytics, practisedArrangements } from '../lib/progress';
import { compileArrangement } from '../music/compile';
import { importMusicXml } from '../music/importMusicXml';
import { PracticeSession, type PracticeOptions } from './session';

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

const manualTimer: Timer = { start: () => 0, stop: () => undefined };

const piece = compileArrangement({
  id: 'analytics-test',
  title: 'Analytics Piece',
  arrangementTitle: 'Test',
  difficulty: 1,
  key: 'C',
  time: '4/4',
  tempo: 120, // 0.5s per quarter note
  staves: [
    {
      clef: 'treble',
      hand: 'right',
      voices: ['C4/q D4 E4 F4 | G4/h [C4 E4]/h'],
    },
  ],
});

function createSession(options: Partial<PracticeOptions>) {
  const out = new FakeOutput();
  const session = new PracticeSession(
    piece,
    { out, perfToAudio: (ms) => ms / 1000, audibleTime: () => out.now(), perfNow: () => out.ms, timer: manualTimer },
    options,
  );
  const advanceBy = (sec: number) => {
    const target = out.ms + Math.round(sec * 1000);
    while (out.ms < target) {
      out.ms = Math.min(out.ms + 10, target);
      session.frame();
    }
  };
  const tap = (...midis: number[]) => {
    for (const m of midis) session.noteOn(m, out.ms);
    for (const m of midis) session.noteOff(m);
  };
  return { out, session, advanceBy, tap, snap: () => session.getSnapshot() };
}

describe('Practice (Wait) mode analytics & visual cues', () => {
  it('tracks streaks, longest streak, upcoming blue notes, wrong flash, and completion percentage', () => {
    const { session, tap, snap } = createSession({ mode: 'wait', countInBars: 0 });
    session.start();

    let s = snap();
    expect(s.status).toBe('waiting');
    expect(s.targetKeys).toEqual([60]);
    // Upcoming blue cue looks ahead to D4 (62)
    expect(s.upcomingKeys).toEqual([62]);
    expect(s.upcomingEvents.size).toBeGreaterThan(0);
    expect(s.completionPct).toBe(0);

    // Play C4, D4, E4 correctly -> streak 3, bestStreak 3
    tap(60);
    tap(62);
    tap(64);
    s = snap();
    expect(s.streak).toBe(3);
    expect(s.bestStreak).toBe(3);
    expect(s.completionPct).toBe(50);

    // Play wrong note (C#4 = 61) -> streak resets to 0, bestStreak stays 3, wrongFlash active
    tap(61);
    s = snap();
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(3);
    expect(s.wrongFlashEvents.size).toBeGreaterThan(0);

    // Finish remaining notes (F4, G4, and chord [C4, E4])
    tap(65);
    tap(67);
    tap(60, 64);

    s = snap();
    expect(s.status).toBe('finished');
    expect(s.completionPct).toBe(100);
    expect(s.result?.kind).toBe('wait');
    if (s.result?.kind === 'wait') {
      // After the wrong press, F4 + G4 + [C4, E4] forms a 4-note streak (surpassing the earlier 3).
      expect(s.result.bestStreak).toBe(4);
      expect(s.result.completionPct).toBe(100);
      expect(s.result.overallAccuracy).toBeCloseTo(7 / 8, 4);
    }
  });
});

describe('Performance (Rhythm) mode scroll sync, count-in, pause/resume, and timing accuracy', () => {
  it('scrolls smoothly through negative count-in ticks and arrives at measure 1 with zero drift', () => {
    const { session, advanceBy, snap } = createSession({
      mode: 'rhythm',
      tempoBpm: 120, // 0.5s/beat -> 1 bar (4 beats) = 2.0s
      countInBars: 1,
    });
    session.start();

    expect(snap().status).toBe('count-in');
    // At start of 1-bar count-in (4/4 = 1920 ticks + 0.08s lead-in), scrollTick starts below -1920
    const t0 = session.scrollTick();
    expect(t0).not.toBeNull();
    expect(t0!).toBeLessThan(-1800);

    // Halfway through count-in (0.08s lead-in + 1.0s) -> scrollTick around -960
    advanceBy(1.08);
    const tHalf = session.scrollTick()!;
    expect(tHalf).toBeGreaterThan(t0!);
    expect(tHalf).toBeCloseTo(-960, -1);

    // Right at beat 1 (another 1.0s) -> playing begins at tick 0 with zero drift
    advanceBy(1.0);
    expect(snap().status).toBe('playing');
    expect(session.scrollTick()!).toBeCloseTo(0, -1);

    // Advance 2 beats (1.0s at 120 BPM) -> exact tick 960
    advanceBy(1.0);
    expect(session.scrollTick()!).toBeCloseTo(960, -1);
  });

  it('pauses and resumes cleanly without jumping or losing count-in sync', () => {
    const { session, advanceBy, snap } = createSession({
      mode: 'rhythm',
      tempoBpm: 120,
      countInBars: 1,
    });
    session.start();

    // Advance past lead-in (0.08s) + count-in (2.0s) + 1 beat (0.5s) -> tick 480
    advanceBy(2.58);
    const pausedAtTick = session.scrollTick()!;
    expect(pausedAtTick).toBeCloseTo(480, -1);

    session.pause();
    expect(snap().status).toBe('paused');

    // Wait 30 seconds while paused -> position must NOT drift
    advanceBy(30);
    expect(session.scrollTick()!).toBeCloseTo(pausedAtTick, 0);

    // Resume -> triggers 1-bar count-in (0.08s lead-in + 2.0s) before resuming right at pausedAtTick
    session.resume();
    expect(snap().status).toBe('count-in');
    advanceBy(2.08);
    expect(snap().status).toBe('playing');
    expect(session.scrollTick()!).toBeCloseTo(pausedAtTick, -1);
  });

  it('evaluates timing accuracy, streaks, and completion in Performance mode', () => {
    const { session, advanceBy, tap, snap } = createSession({
      mode: 'rhythm',
      tempoBpm: 120, // 0.5s per quarter note
      countInBars: 0,
    });
    session.start();

    // Align with transport's 0.08s lead-in, then play every note on beat
    advanceBy(0.08);
    const stepTimes: [number, number[]][] = [
      [0, [60]],
      [0.5, [62]],
      [1.0, [64]],
      [1.5, [65]],
      [2.0, [67]],
      [3.0, [60, 64]],
    ];
    let elapsed = 0;
    for (const [sec, notes] of stepTimes) {
      advanceBy(sec - elapsed);
      elapsed = sec;
      tap(...notes);
    }
    // Advance past end of piece
    advanceBy(2.0);

    const s = snap();
    expect(s.status).toBe('finished');
    expect(s.result?.kind).toBe('rhythm');
    if (s.result?.kind === 'rhythm') {
      expect(s.result.stats.hits).toBe(7);
      expect(s.result.stats.missed).toBe(0);
      expect(s.result.bestStreak).toBe(7);
      expect(s.result.overallAccuracy).toBe(1);
      expect(s.result.timingAccuracy).toBeGreaterThan(0.9);
      expect(s.result.completionPct).toBe(100);
    }
  });

  it('tracks simultaneous chord targets individually in Performance mode (green only when all notes hit, red if any missed)', () => {
    const { session, advanceBy, tap, snap } = createSession({
      mode: 'rhythm',
      tempoBpm: 120,
      countInBars: 0,
    });
    session.start();

    // Advance to the [C4, E4] chord at beat 7 (3.0s + 0.08s lead-in)
    advanceBy(3.08);
    const chordEvent = piece.events.find((e) => e.kind === 'note' && e.pitches.length === 2)!;

    // Hit only C4 (60) of the chord -> NOT green yet; E4 (64) stays highlighted as remaining target key
    tap(60);
    let s = snap();
    expect(s.hitEvents.has(chordEvent.id)).toBe(false);
    expect(s.targetKeys).toContain(64);
    expect(s.targetKeys).not.toContain(60);

    // Wait past tolerance window without playing E4 -> chord turns red (missed), not green
    advanceBy(0.5);
    s = snap();
    expect(s.missedEvents.has(chordEvent.id)).toBe(true);
    expect(s.hitEvents.has(chordEvent.id)).toBe(false);
  });

  it('loops selected sections seamlessly in both Practice (wait) and Performance (rhythm) modes when loopSection is enabled', () => {
    // Wait mode loop over measure 0 (4 notes: C4, D4, E4, F4)
    const waitRun = createSession({ mode: 'wait', fromMeasure: 0, toMeasure: 0, loopSection: true, countInBars: 0 });
    waitRun.session.start();
    waitRun.tap(60);
    waitRun.tap(62);
    waitRun.tap(64);
    waitRun.tap(65);
    let ws = waitRun.snap();
    expect(ws.status).toBe('waiting');
    expect(ws.pass).toBe(1);
    expect(ws.targetKeys).toEqual([60]); // Looped back to C4
    expect(ws.streak).toBe(4);
    expect(ws.completionPct).toBe(100);
    waitRun.session.stop();
    expect(waitRun.snap().status).toBe('finished');

    // Rhythm mode loop over measure 0 (4 beats = 2.0s at 120 BPM)
    const rhythmRun = createSession({ mode: 'rhythm', fromMeasure: 0, toMeasure: 0, loopSection: true, countInBars: 0 });
    rhythmRun.session.start();
    rhythmRun.advanceBy(2.3);
    const rs = rhythmRun.snap();
    expect(rs.status).toBe('playing');
    expect(rs.pass).toBe(1);
    rhythmRun.session.stop();
    expect(rhythmRun.snap().status).toBe('finished');
  });
});

describe('25% to 150% speed controls & historical performance analytics', () => {
  it('computes 25%–150% BPM bounds and percentage conversions accurately', () => {
    const limits = tempoLimits(piece); // piece tempo = 120 BPM
    expect(limits.min).toBe(30);
    expect(limits.max).toBe(180);
    expect(speedPercent(piece, 30)).toBe(25);
    expect(speedPercent(piece, 180)).toBe(150);
    expect(bpmFromPercent(piece, 50)).toBe(60);
    expect(bpmFromPercent(piece, 125)).toBe(150);
  });

  it('aggregates historical accuracy, timing accuracy, completion, and longest streak', () => {
    const summary = performanceAnalytics({
      lessons: {},
      songs: {},
      favourites: [],
      daily: {},
      sessions: [
        {
          id: '1',
          endedAt: '2026-04-01T10:00:00Z',
          kind: 'song',
          refId: 'a',
          title: 'Song A',
          mode: 'rhythm',
          hands: 'both',
          activeMs: 12000,
          outcome: 'completed',
          score: 82,
          accuracy: 0.8,
          timingAccuracy: 0.85,
          bestStreak: 9,
          completionPct: 100,
        },
        {
          id: '2',
          endedAt: '2026-04-02T10:00:00Z',
          kind: 'song',
          refId: 'a',
          title: 'Song A',
          mode: 'wait',
          hands: 'right',
          activeMs: 15000,
          outcome: 'stopped',
          score: null,
          accuracy: 0.96,
          bestStreak: 18,
          completionPct: 60,
        },
      ],
    });
    expect(summary.longestStreak).toBe(18);
    expect(summary.avgAccuracy).toBeCloseTo(0.88, 5);
    expect(summary.avgTiming).toBeCloseTo(0.85, 5);
    expect(summary.avgCompletion).toBeCloseTo(0.8, 5);
    expect(summary.recentTrend).toHaveLength(2);
  });

  it('includes practised user-imported songs in practisedArrangements', () => {
    const xml = `<score-partwise><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note></measure></part></score-partwise>`;
    const imported = importMusicXml(xml, { id: 'user-xml-test', title: 'Custom Etude' });
    const customSong = {
      id: 'custom-user-xml-test',
      title: 'Custom Etude',
      composer: 'Me',
      composerDates: 'MusicXML',
      work: 'Imported',
      year: '2026',
      about: 'Imported',
      rights: { composition: '', arrangement: '', references: [] },
      variants: [
        {
          id: imported.source.id,
          label: 'Imported',
          extent: 'complete' as const,
          extentLabel: 'MusicXML import',
          skills: [],
          learningNote: '',
          source: imported.source,
        },
      ],
    };
    const progress = {
      lessons: {},
      songs: {
        [imported.source.id]: {
          activeMs: 5000,
          lastPosition: null,
          modes: { wait: { attempts: 1, completions: 1, bestScore: null, bestAccuracy: 0.95, lastAt: '2026-04-03T12:00:00Z' } },
        },
      },
      favourites: [],
      daily: {},
      sessions: [],
    };
    const practised = practisedArrangements(progress, [customSong]);
    expect(practised).toHaveLength(1);
    expect(practised[0].song.title).toBe('Custom Etude');
  });
});
