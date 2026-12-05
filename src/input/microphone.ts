/**
 * Real-time acoustic piano pitch and chord detection using the Web Audio API.
 *
 * Pure DSP functions (`detectPitches`, `detectPitchYin`, `PitchTracker`) are
 * separated from the browser `MicrophoneManager` so they can be verified
 * deterministically in unit tests without audio hardware.
 *
 * Detection pipeline:
 *   1. RMS energy gate scaled by user sensitivity (zero false positives on silence).
 *   2. Hann-windowed zero-padded radix-2 FFT (8192 bins for sharp low-note resolution)
 *      paired with YIN time-domain pitch estimation for bass/monophonic precision.
 *   3. Iterative harmonic-comb scoring with bounded overtone subtraction across
 *      MIDI 33–96 (A1–C7), detecting single notes and simultaneous chords while
 *      suppressing subharmonic and overtone ghosts.
 *   4. Frame-to-frame confirmation and release hysteresis (`PitchTracker`) before
 *      emitting clean `press` / `release` events to `InputHub` (`source: 'mic'`).
 */
import type { InputHub } from './hub';

export const MIC_MIN_MIDI = 33; // A1 (55 Hz)
export const MIC_MAX_MIDI = 96; // C7 (2093 Hz)

export interface PitchDetectOptions {
  /** Sensitivity from 0.1 (strict / noisy room) to 1.0 (very sensitive). Default 0.5. */
  sensitivity?: number;
  /** Maximum simultaneous pitches to detect in a chord. Default 5. */
  maxPolyphony?: number;
}

export interface DetectedPitch {
  midi: number;
  /** Relative strength in 0..1. */
  strength: number;
  /** Un-normalized fundamental amplitude for acoustic re-onset tracking. */
  amplitude?: number;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

/** Root-mean-square level of a PCM frame. */
export function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sum += v * v;
  }
  return samples.length > 0 ? Math.sqrt(sum / samples.length) : 0;
}

/**
 * In-place radix-2 Cooley-Tukey FFT. `re` and `im` must share a power-of-2 length.
 */
export function fftRadix2(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  // Butterfly stages
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);
    for (let start = 0; start < n; start += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const i = start + k;
        const j = i + half;
        const uRe = re[i];
        const uIm = im[i];
        const vRe = re[j] * wRe - im[j] * wIm;
        const vIm = re[j] * wIm + im[j] * wRe;
        re[i] = uRe + vRe;
        im[i] = uIm + vIm;
        re[j] = uRe - vRe;
        im[j] = uIm - vIm;
        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * YIN monophonic fundamental frequency estimator (cumulative mean normalized
 * difference + parabolic interpolation). Returns frequency & clarity (0..1),
 * or null when no strong periodic signal is found.
 */
export function detectPitchYin(
  samples: Float32Array,
  sampleRate: number,
  threshold = 0.16,
): { frequency: number; clarity: number } | null {
  const n = Math.min(samples.length, 2048);
  const half = n >> 1;
  const minTau = Math.max(2, Math.floor(sampleRate / 2200));
  const maxTau = Math.min(half - 1, Math.ceil(sampleRate / 52));
  if (maxTau <= minTau) return null;

  const diff = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const d = samples[i] - samples[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  const cmnd = new Float32Array(maxTau + 1);
  cmnd[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmnd[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  let bestTau = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 <= maxTau && cmnd[tau + 1] < cmnd[tau]) tau++;
      bestTau = tau;
      break;
    }
  }
  if (bestTau < 0) return null;

  // Parabolic interpolation around bestTau
  let refinedTau = bestTau;
  if (bestTau > 1 && bestTau < maxTau) {
    const s0 = cmnd[bestTau - 1];
    const s1 = cmnd[bestTau];
    const s2 = cmnd[bestTau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-12) {
      const delta = (s2 - s0) / denom;
      if (Math.abs(delta) < 1) refinedTau = bestTau + delta;
    }
  }

  const frequency = sampleRate / refinedTau;
  if (!Number.isFinite(frequency) || frequency < 50 || frequency > 2300) return null;
  return { frequency, clarity: Math.max(0, Math.min(1, 1 - cmnd[bestTau])) };
}

/** Map user sensitivity (0.1..1.0) to RMS noise floor gate. */
function rmsThresholdFor(sensitivity: number): number {
  const s = Math.max(0.1, Math.min(1, sensitivity));
  // sensitivity 0.1 -> 0.040, sensitivity 0.5 -> 0.015, sensitivity 1.0 -> 0.004
  return 0.045 * Math.pow(0.09, (s - 0.1) / 0.9);
}

/** Peak magnitude in `mag` near a target frequency within ±toleranceCents. */
function peakNear(mag: Float32Array, binHz: number, freq: number, cents = 38): { amp: number; bin: number } {
  const ratio = Math.pow(2, cents / 1200);
  const center = freq / binHz;
  const lo = Math.max(1, Math.floor(Math.min(center - 1.5, (freq / ratio) / binHz)));
  const hi = Math.min(mag.length - 1, Math.ceil(Math.max(center + 1.5, (freq * ratio) / binHz)));
  let bestAmp = 0;
  let bestBin = Math.max(1, Math.min(mag.length - 1, Math.round(center)));
  for (let b = lo; b <= hi; b++) {
    if (mag[b] > bestAmp) {
      bestAmp = mag[b];
      bestBin = b;
    }
  }
  return { amp: bestAmp, bin: bestBin };
}

/**
 * Detect individual notes or simultaneous chord pitches from a mono audio frame.
 * Pure function — deterministic and free of Web Audio globals for fast unit tests.
 */
export function detectPitches(
  samples: Float32Array,
  sampleRate: number,
  options: PitchDetectOptions = {},
): DetectedPitch[] {
  const sensitivity = Math.max(0.1, Math.min(1, options.sensitivity ?? 0.5));
  const maxPolyphony = Math.max(1, Math.min(6, options.maxPolyphony ?? 5));
  const rms = computeRms(samples);
  const rmsGate = rmsThresholdFor(sensitivity);
  if (rms < rmsGate) return [];

  // Zero-pad up to 8192 bins so even low-latency 2048-sample frames keep crisp semitone separation.
  let fftSize = 2048;
  while (fftSize < samples.length * 4 && fftSize < 8192) fftSize <<= 1;
  if (fftSize < samples.length) {
    fftSize = 1;
    while (fftSize < samples.length) fftSize <<= 1;
  }

  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  const winLen = Math.min(samples.length, fftSize);
  const invLen = winLen > 1 ? 1 / (winLen - 1) : 0;
  for (let i = 0; i < winLen; i++) {
    // Hann window reduces spectral leakage between adjacent semitones.
    const w = 0.5 * (1 - Math.cos(2 * Math.PI * i * invLen));
    re[i] = samples[i] * w;
  }
  fftRadix2(re, im);

  const bins = fftSize >> 1;
  const norm = 2 / Math.max(1, winLen * 0.5); // compensated for Hann coherent gain (0.5)
  const resMag = new Float32Array(bins);
  let maxMag = 0;
  for (let b = 1; b < bins; b++) {
    const m = Math.hypot(re[b], im[b]) * norm;
    resMag[b] = m;
    if (m > maxMag) maxMag = m;
  }
  if (maxMag < rmsGate * 0.45) return [];

  const binHz = sampleRate / fftSize;
  const nyquist = sampleRate * 0.48;
  const minPeakFloor = Math.max(rmsGate * 0.35, maxMag * (0.14 - sensitivity * 0.05));

  const detected: DetectedPitch[] = [];
  const chosen = new Set<number>();
  let firstScore = 0;

  for (let iter = 0; iter < maxPolyphony; iter++) {
    let bestMidi = -1;
    let bestScore = 0;
    let bestH1 = 0;

    for (let midi = MIC_MIN_MIDI; midi <= MIC_MAX_MIDI; midi++) {
      if (chosen.has(midi)) continue;
      const f0 = midiToFrequency(midi);
      const h1 = peakNear(resMag, binHz, f0, 38);
      if (h1.amp < minPeakFloor) continue;

      const h2 = f0 * 2 < nyquist ? peakNear(resMag, binHz, f0 * 2, 38) : { amp: 0, bin: 0 };
      const h3 = f0 * 3 < nyquist ? peakNear(resMag, binHz, f0 * 3, 38) : { amp: 0, bin: 0 };

      // Guard against subharmonic ghosts: the fundamental itself must carry meaningful energy
      // compared to its 2nd/3rd harmonics (slightly more lenient for low acoustic bass strings).
      const minH1Ratio = midi < 45 ? 0.14 : 0.24;
      if (h1.amp < Math.max(h2.amp, h3.amp) * minH1Ratio) continue;

      // Require h1 to sit near a true spectral local peak (not just the skirt of an adjacent note).
      const leftNeighbor = h1.bin > 1 ? resMag[h1.bin - 1] : 0;
      const rightNeighbor = h1.bin + 1 < bins ? resMag[h1.bin + 1] : 0;
      if (h1.amp < leftNeighbor * 0.96 || h1.amp < rightNeighbor * 0.96) continue;

      let score = h1.amp * 1.5;
      const maxHarmonic = Math.min(6, Math.floor(nyquist / f0));
      for (let h = 2; h <= maxHarmonic; h++) {
        const hk = h === 2 ? h2 : h === 3 ? h3 : peakNear(resMag, binHz, f0 * h, 38);
        // Weight harmonics softly and cap harmonic contribution relative to h1 so
        // overtones of higher notes cannot boost a weak subharmonic above the true note.
        const capped = Math.min(hk.amp, h1.amp * 1.15);
        score += capped * (0.75 / Math.pow(h, 0.8));
      }

      if (score > bestScore) {
        bestScore = score;
        bestMidi = midi;
        bestH1 = h1.amp;
      }
    }

    if (bestMidi < 0) break;
    if (iter === 0) {
      firstScore = bestScore;
    } else if (bestScore < firstScore * (0.34 - sensitivity * 0.08)) {
      break;
    }

    chosen.add(bestMidi);
    detected.push({
      midi: bestMidi,
      strength: Math.min(1, bestScore / Math.max(1e-6, firstScore)),
      amplitude: bestH1,
    });

    // Bounded harmonic subtraction: clear fundamental and subtract estimated overtone
    // contribution from upper harmonics while leaving real loud octave/fifth notes intact.
    const f0 = midiToFrequency(bestMidi);
    const maxSubHarmonic = Math.min(8, Math.floor(nyquist / f0));
    for (let h = 1; h <= maxSubHarmonic; h++) {
      const fh = f0 * h;
      const ratio = Math.pow(2, 42 / 1200);
      const center = fh / binHz;
      const lo = Math.max(1, Math.floor(Math.min(center - 2, (fh / ratio) / binHz)));
      const hi = Math.min(bins - 1, Math.ceil(Math.max(center + 2, (fh * ratio) / binHz)));
      if (h === 1) {
        for (let b = lo; b <= hi; b++) resMag[b] *= 0.05;
      } else {
        const expectedOvertone = bestH1 * (0.92 / Math.pow(h, 0.58));
        for (let b = lo; b <= hi; b++) {
          resMag[b] = Math.max(0, resMag[b] - expectedOvertone);
        }
      }
    }
  }

  // Cross-check monophonic bass detections with YIN for exact low-register pitch accuracy.
  if (detected.length === 1 && detected[0].midi < 55) {
    const yin = detectPitchYin(samples, sampleRate, 0.14);
    if (yin && yin.clarity > 0.85) {
      const yinMidi = Math.round(frequencyToMidi(yin.frequency));
      if (yinMidi >= MIC_MIN_MIDI && yinMidi <= MIC_MAX_MIDI && Math.abs(yinMidi - detected[0].midi) <= 1) {
        detected[0] = { ...detected[0], midi: yinMidi };
      }
    }
  } else if (detected.length === 0) {
    // Pure very-low fundamental fallback via YIN if FFT bins were borderline.
    const yin = detectPitchYin(samples, sampleRate, 0.12);
    if (yin && yin.clarity > 0.88) {
      const yinMidi = Math.round(frequencyToMidi(yin.frequency));
      if (yinMidi >= MIC_MIN_MIDI && yinMidi <= MIC_MAX_MIDI) {
        detected.push({ midi: yinMidi, strength: yin.clarity, amplitude: rms });
      }
    }
  }

  return detected.sort((a, b) => a.midi - b.midi);
}

export interface TrackerEvent {
  type: 'on' | 'off';
  midi: number;
  velocity: number;
  /** Timestamp (ms) of initial onset detection for low-latency timing compensation. */
  onsetMs?: number;
}

interface ActivePitchState {
  emaAmp: number;
  framesSinceOnset: number;
}

interface PendingPitchState {
  count: number;
  onsetMs?: number;
}

/**
 * Temporal hysteresis tracker that converts noisy per-frame detections into
 * clean note-on / note-off transitions with minimal latency, including
 * energy-spike re-onset detection for repeated notes on ringing acoustic strings.
 */
export class PitchTracker {
  private readonly confirmFrames: number;
  private readonly releaseFrames: number;
  private readonly reonsetRatio: number;
  private readonly reonsetMinAmp: number;
  private readonly reonsetCooldownFrames: number;
  private active = new Map<number, ActivePitchState>();
  private pendingOn = new Map<number, PendingPitchState>();
  private missingFrames = new Map<number, number>();

  constructor(
    opts: {
      confirmFrames?: number;
      releaseFrames?: number;
      reonsetRatio?: number;
      reonsetMinAmp?: number;
      reonsetCooldownFrames?: number;
    } = {},
  ) {
    this.confirmFrames = Math.max(1, opts.confirmFrames ?? 2);
    this.releaseFrames = Math.max(1, opts.releaseFrames ?? 4);
    this.reonsetRatio = opts.reonsetRatio ?? 1.65;
    this.reonsetMinAmp = opts.reonsetMinAmp ?? 0.012;
    this.reonsetCooldownFrames = Math.max(2, opts.reonsetCooldownFrames ?? 6);
  }

  /** Feed one frame's detected pitches; returns newly triggered on/off events. */
  update(pitches: readonly DetectedPitch[], nowMs?: number): TrackerEvent[] {
    const events: TrackerEvent[] = [];
    const present = new Map<number, DetectedPitch>();
    for (const p of pitches) present.set(p.midi, p);

    // Handle active notes (keep alive, detect repeated-note re-onsets, or release).
    for (const [midi, state] of [...this.active.entries()]) {
      const p = present.get(midi);
      if (p) {
        this.missingFrames.delete(midi);
        state.framesSinceOnset += 1;
        if (p.amplitude !== undefined) {
          if (
            state.framesSinceOnset >= this.reonsetCooldownFrames &&
            state.emaAmp > 0 &&
            p.amplitude >= Math.max(this.reonsetMinAmp, state.emaAmp * this.reonsetRatio)
          ) {
            const velocity = Math.max(0.45, Math.min(0.95, 0.55 + p.strength * 0.4));
            events.push({ type: 'off', midi, velocity: 0, ...(nowMs !== undefined ? { onsetMs: nowMs } : {}) });
            events.push({ type: 'on', midi, velocity, ...(nowMs !== undefined ? { onsetMs: nowMs } : {}) });
            state.framesSinceOnset = 0;
            state.emaAmp = p.amplitude;
          } else {
            state.emaAmp = state.emaAmp === 0 ? p.amplitude : state.emaAmp * 0.72 + p.amplitude * 0.28;
          }
        }
      } else {
        const missed = (this.missingFrames.get(midi) ?? 0) + 1;
        if (missed >= this.releaseFrames) {
          this.active.delete(midi);
          this.missingFrames.delete(midi);
          events.push({ type: 'off', midi, velocity: 0, ...(nowMs !== undefined ? { onsetMs: nowMs } : {}) });
        } else {
          this.missingFrames.set(midi, missed);
        }
      }
    }

    // Drop unconfirmed onset candidates that disappeared before confirmation.
    for (const midi of [...this.pendingOn.keys()]) {
      if (!present.has(midi)) this.pendingOn.delete(midi);
    }

    // Confirm new notes after `confirmFrames` consecutive detections.
    for (const [midi, p] of present) {
      if (this.active.has(midi)) continue;
      const prev = this.pendingOn.get(midi);
      const count = (prev?.count ?? 0) + 1;
      const onsetMs = prev?.onsetMs ?? nowMs;
      if (count >= this.confirmFrames) {
        this.pendingOn.delete(midi);
        this.active.set(midi, { emaAmp: p.amplitude ?? 0, framesSinceOnset: 0 });
        const velocity = Math.max(0.45, Math.min(0.95, 0.55 + p.strength * 0.4));
        events.push({ type: 'on', midi, velocity, ...(onsetMs !== undefined ? { onsetMs } : {}) });
      } else {
        this.pendingOn.set(midi, { count, onsetMs });
      }
    }

    return events;
  }

  activeNotes(): number[] {
    return [...this.active.keys()].sort((a, b) => a - b);
  }

  reset(): TrackerEvent[] {
    const offs: TrackerEvent[] = [...this.active.keys()].map((midi) => ({ type: 'off', midi, velocity: 0 }));
    this.active.clear();
    this.pendingOn.clear();
    this.missingFrames.clear();
    return offs;
  }
}

export type MicState = 'unsupported' | 'insecure' | 'idle' | 'requesting' | 'listening' | 'denied' | 'error';

export interface MicStatus {
  state: MicState;
  message: string;
  /** Live input level meter (0..1) while listening. */
  level: number;
  /** Currently held MIDI notes detected by the microphone. */
  detectedNotes: number[];
  sensitivity: number;
}

export interface MicEnvironment {
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  isSecureContext: boolean;
  AudioContextCtor?: typeof AudioContext;
}

export function detectMicrophone(env: MicEnvironment): { state: MicState; message: string } {
  if (!env.isSecureContext) {
    return {
      state: 'insecure',
      message: 'Microphone listening requires a secure (https or localhost) page.',
    };
  }
  if (typeof env.getUserMedia !== 'function' || !env.AudioContextCtor) {
    return {
      state: 'unsupported',
      message: 'This browser does not support microphone audio capture. You can use a MIDI keyboard or the on-screen piano.',
    };
  }
  return {
    state: 'idle',
    message: 'Enable your microphone to play on an acoustic piano.',
  };
}

function browserMicEnvironment(): MicEnvironment {
  if (typeof navigator === 'undefined') return { isSecureContext: false };
  const mediaDevices = navigator.mediaDevices;
  const g = globalThis as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return {
    getUserMedia:
      mediaDevices && typeof mediaDevices.getUserMedia === 'function'
        ? mediaDevices.getUserMedia.bind(mediaDevices)
        : undefined,
    isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
    AudioContextCtor: g.AudioContext ?? g.webkitAudioContext,
  };
}

/**
 * Browser microphone manager that captures acoustic piano audio, runs real-time
 * pitch/chord detection, and feeds `InputHub` as `source: 'mic'`.
 */
export class MicrophoneManager {
  private status: MicStatus;
  private listeners = new Set<() => void>();
  private readonly hub: InputHub;
  private readonly env: MicEnvironment;
  private readonly tracker = new PitchTracker({ confirmFrames: 2, releaseFrames: 4 });
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private buffer: Float32Array<ArrayBuffer> | null = null;
  private raf = 0;
  private lastUiPublish = 0;

  constructor(hub: InputHub, env: MicEnvironment = browserMicEnvironment()) {
    this.hub = hub;
    this.env = env;
    const detected = detectMicrophone(env);
    this.status = { ...detected, level: 0, detectedNotes: [], sensitivity: 0.5 };
  }

  get supported(): boolean {
    return this.status.state !== 'unsupported' && this.status.state !== 'insecure';
  }

  getStatus = (): MicStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(patch: Partial<MicStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const l of [...this.listeners]) l();
  }

  setSensitivity(value: number): void {
    const clamped = Math.max(0.1, Math.min(1, value));
    if (clamped !== this.status.sensitivity) this.update({ sensitivity: clamped });
  }

  /** Request microphone permission and start listening. Must be called from a user gesture. */
  async connect(): Promise<void> {
    if (!this.supported || !this.env.getUserMedia || !this.env.AudioContextCtor) return;
    if (this.status.state === 'requesting' || this.status.state === 'listening') return;
    this.update({ state: 'requesting', message: 'Waiting for microphone permission…', level: 0, detectedNotes: [] });

    try {
      const stream = await this.env.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
      const ctx = new this.env.AudioContextCtor({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') await ctx.resume();

      const sourceNode = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;
      sourceNode.connect(analyser);

      this.stream = stream;
      this.ctx = ctx;
      this.sourceNode = sourceNode;
      this.analyser = analyser;
      this.buffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      this.tracker.reset();

      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (this.stream === stream) this.disconnect('Microphone was disconnected.');
        };
      }

      this.update({
        state: 'listening',
        message: 'Listening to acoustic piano via microphone.',
        level: 0,
        detectedNotes: [],
      });
      this.startLoop();
    } catch (err) {
      this.cleanupAudio();
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        this.update({
          state: 'denied',
          message: 'Microphone permission was not granted. Allow access in browser site settings and try again.',
          level: 0,
          detectedNotes: [],
        });
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.update({
          state: 'error',
          message: 'No microphone was found on this device.',
          level: 0,
          detectedNotes: [],
        });
      } else {
        this.update({
          state: 'error',
          message: 'Microphone capture could not be started. Check if another app is using the microphone.',
          level: 0,
          detectedNotes: [],
        });
      }
    }
  }

  disconnect(customMessage?: string): void {
    this.cleanupAudio();
    this.tracker.reset();
    this.hub.releaseWhere('mic:', 'mic');
    const detected = detectMicrophone(this.env);
    this.update({
      ...detected,
      message: customMessage ?? detected.message,
      level: 0,
      detectedNotes: [],
    });
  }

  private cleanupAudio(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.sourceNode?.disconnect();
    this.sourceNode = null;
    this.analyser = null;
    this.buffer = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (!this.analyser || !this.buffer || !this.ctx || this.status.state !== 'listening') return;
      this.analyser.getFloatTimeDomainData(this.buffer);
      const rms = computeRms(this.buffer);
      const pitches = detectPitches(this.buffer, this.ctx.sampleRate, {
        sensitivity: this.status.sensitivity,
        maxPolyphony: 5,
      });
      const now = performance.now();
      const events = this.tracker.update(pitches, now);
      const halfWindowMs = ((this.analyser.fftSize / 2) / this.ctx.sampleRate) * 1000;
      for (const ev of events) {
        if (ev.type === 'on') {
          const compensated = Math.max(0, (ev.onsetMs ?? now) - halfWindowMs);
          this.hub.press(ev.midi, ev.velocity, 'mic', `mic:${ev.midi}`, compensated);
        } else {
          this.hub.release(ev.midi, 'mic', `mic:${ev.midi}`, now);
        }
      }

      // Throttle UI meter updates to ~15 Hz (or immediately when detected notes change).
      const activeNotes = this.tracker.activeNotes();
      const notesChanged =
        activeNotes.length !== this.status.detectedNotes.length ||
        activeNotes.some((n, i) => n !== this.status.detectedNotes[i]);
      if (notesChanged || now - this.lastUiPublish >= 70) {
        this.lastUiPublish = now;
        const level = Math.min(1, rms * 7.5);
        this.update({ level, detectedNotes: activeNotes });
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
}
