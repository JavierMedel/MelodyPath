import { describe, expect, it, vi } from 'vitest';
import { InputHub } from './hub';
import { MidiManager } from './midi';
import {
  MicrophoneManager,
  PitchTracker,
  computeRms,
  detectPitchYin,
  detectPitches,
  frequencyToMidi,
  midiToFrequency,
  type DetectedPitch,
  type MicEnvironment,
} from './microphone';

const SAMPLE_RATE = 44100;
const FRAME_SIZE = 4096;

/** Synthesize a realistic piano-like harmonic waveform for one or more MIDI notes. */
function synthPianoFrame(midis: number[], amplitude = 0.25): Float32Array {
  const buf = new Float32Array(FRAME_SIZE);
  const harmonics = [1.0, 0.55, 0.3, 0.16, 0.08];
  const scale = amplitude / Math.max(1, midis.length);
  for (let i = 0; i < FRAME_SIZE; i++) {
    const t = i / SAMPLE_RATE;
    let sum = 0;
    for (const m of midis) {
      const f0 = midiToFrequency(m);
      for (let h = 0; h < harmonics.length; h++) {
        sum += harmonics[h] * Math.sin(2 * Math.PI * f0 * (h + 1) * t);
      }
    }
    buf[i] = sum * scale;
  }
  return buf;
}

const p = (...midis: number[]): DetectedPitch[] => midis.map((midi) => ({ midi, strength: 0.8 }));

describe('microphone acoustic pitch & chord detection', () => {
  it('computes silence vs signal RMS accurately', () => {
    expect(computeRms(new Float32Array(1024))).toBe(0);
    expect(computeRms(synthPianoFrame([60], 0.3))).toBeGreaterThan(0.1);
  });

  it('detects single piano notes accurately across bass, middle, and treble registers', () => {
    const testNotes = [45, 52, 60, 64, 69, 76, 84]; // A2, E3, C4, E4, A4, E5, C6
    for (const midi of testNotes) {
      const frame = synthPianoFrame([midi]);
      const yin = detectPitchYin(frame, SAMPLE_RATE);
      expect(yin).not.toBeNull();
      expect(Math.round(frequencyToMidi(yin!.frequency))).toBe(midi);

      const detected = detectPitches(frame, SAMPLE_RATE, { sensitivity: 0.5 });
      expect(detected.map((d) => d.midi)).toContain(midi);
      expect(detected[0].midi).toBe(midi);
    }
  });

  it('detects simultaneous chords (triads and octaves) without false ghosts', () => {
    // C major triad: C4 (60), E4 (64), G4 (67)
    const cMaj = detectPitches(synthPianoFrame([60, 64, 67]), SAMPLE_RATE, { sensitivity: 0.55 });
    const cMajMidis = cMaj.map((d) => d.midi);
    expect(cMajMidis).toContain(60);
    expect(cMajMidis).toContain(64);
    expect(cMajMidis).toContain(67);

    // E minor triad: E4 (64), G4 (67), B4 (71)
    const eMin = detectPitches(synthPianoFrame([64, 67, 71]), SAMPLE_RATE, { sensitivity: 0.55 });
    const eMinMidis = eMin.map((d) => d.midi);
    expect(eMinMidis).toContain(64);
    expect(eMinMidis).toContain(67);
    expect(eMinMidis).toContain(71);

    // Real octave: C3 (48) + C4 (60)
    const octave = detectPitches(synthPianoFrame([48, 60]), SAMPLE_RATE, { sensitivity: 0.55 });
    const octMidis = octave.map((d) => d.midi);
    expect(octMidis).toContain(48);
    expect(octMidis).toContain(60);
  });

  it('ignores silence and quiet room noise', () => {
    const quiet = new Float32Array(FRAME_SIZE);
    for (let i = 0; i < FRAME_SIZE; i++) quiet[i] = Math.sin(i * 1.7) * 0.0005;
    expect(detectPitches(quiet, SAMPLE_RATE, { sensitivity: 0.5 })).toEqual([]);
  });

  it('detects single notes and triads accurately on low-latency 2048-sample frames via zero-padded FFT', () => {
    const frame2048 = synthPianoFrame([60, 64, 67]).subarray(0, 2048);
    const detected = detectPitches(frame2048, SAMPLE_RATE, { sensitivity: 0.55 });
    const midis = detected.map((d) => d.midi);
    expect(midis).toContain(60);
    expect(midis).toContain(64);
    expect(midis).toContain(67);
    expect(detected[0].amplitude).toBeGreaterThan(0);
  });
});

describe('PitchTracker hysteresis', () => {
  it('debounces single-frame glitches, fires on confirmed onset, and releases after grace frames', () => {
    const tracker = new PitchTracker({ confirmFrames: 2, releaseFrames: 2 });

    // Single transient frame should NOT fire a note-on
    expect(tracker.update(p(60), 100)).toEqual([]);
    expect(tracker.activeNotes()).toEqual([]);
    // Dropping immediately resets onset count
    expect(tracker.update([], 116)).toEqual([]);

    // Two consecutive frames confirm C4 + E4 chord and preserve first-frame onsetMs
    expect(tracker.update(p(60, 64), 200)).toEqual([]);
    const onEvents = tracker.update(p(60, 64), 216);
    expect(onEvents.map((e) => `${e.type}:${e.midi}`)).toEqual(['on:60', 'on:64']);
    expect(onEvents[0].onsetMs).toBe(200);
    expect(tracker.activeNotes()).toEqual([60, 64]);

    // Holding produces no duplicate note-ons
    expect(tracker.update(p(60, 64), 232)).toEqual([]);

    // 1-frame dropout stays active within grace window
    expect(tracker.update(p(60), 248)).toEqual([]);
    expect(tracker.activeNotes()).toEqual([60, 64]);
    // 2nd missed frame releases E4 while keeping C4 active
    const offEvents = tracker.update(p(60), 264);
    expect(offEvents.map((e) => `${e.type}:${e.midi}`)).toEqual(['off:64']);
    expect(tracker.activeNotes()).toEqual([60]);

    // Resetting releases remaining active notes
    const resetEvents = tracker.reset();
    expect(resetEvents.map((e) => `${e.type}:${e.midi}`)).toEqual(['off:60']);
    expect(tracker.activeNotes()).toEqual([]);
  });

  it('detects acoustic repeated-note re-onsets when a decaying note spikes sharply in amplitude', () => {
    const tracker = new PitchTracker({ confirmFrames: 2, releaseFrames: 3, reonsetRatio: 1.9, reonsetCooldownFrames: 3 });

    // Initial attack of C4
    tracker.update([{ midi: 60, strength: 0.9, amplitude: 20 }], 0);
    const first = tracker.update([{ midi: 60, strength: 0.9, amplitude: 18 }], 16);
    expect(first.map((e) => `${e.type}:${e.midi}`)).toEqual(['on:60']);

    // Sustained decay across several frames (no re-trigger)
    for (let i = 0; i < 6; i++) {
      expect(tracker.update([{ midi: 60, strength: 0.7, amplitude: 6 - i * 0.5 }], 32 + i * 16)).toEqual([]);
    }

    // Re-strike C4: sharp amplitude jump triggers clean off + on pair with onset timestamp
    const restrike = tracker.update([{ midi: 60, strength: 0.95, amplitude: 24 }], 200);
    expect(restrike.map((e) => `${e.type}:${e.midi}`)).toEqual(['off:60', 'on:60']);
    expect(restrike[1].onsetMs).toBe(200);
  });
});

describe('MicrophoneManager graceful error handling', () => {
  it('reports unsupported cleanly when getUserMedia is unavailable', async () => {
    const env: MicEnvironment = { isSecureContext: true };
    const mgr = new MicrophoneManager(new InputHub(), env);
    expect(mgr.supported).toBe(false);
    await mgr.connect();
    expect(mgr.getStatus().state).toBe('unsupported');
  });

  it('reports non-secure context error clearly', async () => {
    const env: MicEnvironment = {
      isSecureContext: false,
      getUserMedia: vi.fn(),
      AudioContextCtor: vi.fn() as unknown as typeof AudioContext,
    };
    const mgr = new MicrophoneManager(new InputHub(), env);
    await mgr.connect();
    expect(mgr.getStatus().state).toBe('insecure');
    expect(mgr.getStatus().message).toMatch(/https|localhost/i);
  });

  it('handles denied permission gracefully without throwing', async () => {
    const err = new Error('Permission denied');
    err.name = 'NotAllowedError';
    const env: MicEnvironment = {
      isSecureContext: true,
      getUserMedia: vi.fn().mockRejectedValue(err),
      AudioContextCtor: vi.fn() as unknown as typeof AudioContext,
    };
    const mgr = new MicrophoneManager(new InputHub(), env);
    await mgr.connect();
    expect(mgr.getStatus().state).toBe('denied');
    expect(mgr.getStatus().message).toMatch(/not granted|denied/i);
  });

  it('handles missing microphone device gracefully', async () => {
    const err = new Error('Requested device not found');
    err.name = 'NotFoundError';
    const env: MicEnvironment = {
      isSecureContext: true,
      getUserMedia: vi.fn().mockRejectedValue(err),
      AudioContextCtor: vi.fn() as unknown as typeof AudioContext,
    };
    const mgr = new MicrophoneManager(new InputHub(), env);
    await mgr.connect();
    expect(mgr.getStatus().state).toBe('error');
    expect(mgr.getStatus().message).toMatch(/No microphone/i);
  });

  it('handles MidiManager NotAllowedError cleanly without relying on DOMException instanceof', async () => {
    const err = new Error('MIDI blocked by user');
    err.name = 'NotAllowedError';
    const mgr = new MidiManager(new InputHub(), {
      isSecureContext: true,
      requestMIDIAccess: vi.fn().mockRejectedValue(err),
    });
    await mgr.connect();
    expect(mgr.getStatus().state).toBe('denied');
    expect(mgr.getStatus().message).toMatch(/permission was not granted/i);
  });
});
