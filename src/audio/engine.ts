/**
 * Web Audio engine: a synthesized piano-like instrument, metronome clicks and
 * the clock mapping between input timestamps and the audio clock.
 *
 * Signal chain:
 *   piano voices → instrumentGain ┐
 *   clicks       → metronomeGain  ├→ masterGain (mute) → compressor → destination
 *
 * The AudioContext is created lazily and only resumed from a user gesture.
 */

export interface ScheduleTarget {
  /** Audio-clock time in seconds. */
  now(): number;
  scheduleNote(midi: number, velocity: number, start: number, end: number): void;
  scheduleClick(time: number, accent: boolean, countIn: boolean): void;
  /** Cancel every scheduled note that has not finished and silence those sounding. */
  cancelScheduled(): void;
}

interface Voice {
  midi: number;
  start: number;
  end: number;
  gain: GainNode;
  filter: BiquadFilterNode;
  oscillators: OscillatorNode[];
  noise?: AudioBufferSourceNode;
  live: boolean;
  /** Owner key for live notes (input source), to keep sources independent. */
  owner?: string;
  released: boolean;
}

type EngineListener = (event: 'interrupted' | 'resumed') => void;

const MAX_VOICES = 48;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class AudioEngine implements ScheduleTarget {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private instrument!: GainNode;
  private metronome!: GainNode;
  private wave!: PeriodicWave;
  private noiseBuffer!: AudioBuffer;
  private voices: Voice[] = [];
  private clicks: { osc: OscillatorNode; time: number }[] = [];
  private listeners = new Set<EngineListener>();
  private instrumentVolume = 0.8;
  private metronomeVolume = 0.6;
  private muted = false;
  private expectedRunning = false;

  get supported(): boolean {
    return typeof window !== 'undefined' && ('AudioContext' in window || 'webkitAudioContext' in window);
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  on(listener: EngineListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Create/resume the AudioContext. Call from a user gesture (click, key or pointer handler). */
  async unlock(): Promise<boolean> {
    if (!this.supported) return false;
    if (!this.ctx) this.create();
    const ctx = this.ctx!;
    this.expectedRunning = true;
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    return ctx.state === 'running';
  }

  /** Resume synchronously-initiated from a gesture without awaiting (keeps the gesture activation on iOS). */
  unlockFromGesture(): void {
    void this.unlock();
  }

  private create(): void {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    // iOS/iPadOS 16.4+: play through the speaker even with the ring/silent switch on.
    if (nav.audioSession) {
      try {
        nav.audioSession.type = 'playback';
      } catch {
        /* not supported */
      }
    }
    const Ctor: typeof AudioContext =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;
    compressor.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(compressor);
    this.instrument = ctx.createGain();
    this.instrument.gain.value = this.instrumentVolume;
    this.instrument.connect(this.master);
    this.metronome = ctx.createGain();
    this.metronome.gain.value = this.metronomeVolume;
    this.metronome.connect(this.master);

    // Piano-like harmonic spectrum; brightness is shaped per voice with a filter envelope.
    const partials = [0, 1, 0.55, 0.32, 0.22, 0.14, 0.09, 0.06, 0.045, 0.03, 0.02, 0.012];
    const real = new Float32Array(partials.length);
    const imag = new Float32Array(partials);
    this.wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });

    this.noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    ctx.addEventListener('statechange', () => {
      const state = ctx.state as string;
      if ((state === 'suspended' || state === 'interrupted') && this.expectedRunning) {
        this.silence();
        this.listeners.forEach((l) => l('interrupted'));
      } else if (state === 'running') {
        this.listeners.forEach((l) => l('resumed'));
      }
    });
  }

  now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /** Map a `performance.now()`-based event timestamp to the audio clock, as heard by the learner. */
  perfToAudio(perfMs: number): number {
    const ctx = this.ctx;
    if (!ctx) return 0;
    if (typeof ctx.getOutputTimestamp === 'function') {
      const ts = ctx.getOutputTimestamp();
      if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
        return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
      }
    }
    const latency = (ctx as AudioContext & { outputLatency?: number }).outputLatency ?? ctx.baseLatency ?? 0;
    return ctx.currentTime - latency + (perfMs - performance.now()) / 1000;
  }

  /** Audio-clock time currently reaching the speakers (for visual synchronisation). */
  audibleTime(): number {
    return this.perfToAudio(performance.now());
  }

  setInstrumentVolume(v: number): void {
    this.instrumentVolume = v;
    if (this.ctx) this.instrument.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  setMetronomeVolume(v: number): void {
    this.metronomeVolume = v;
    if (this.ctx) this.metronome.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
  }

  private startVoice(midi: number, velocity: number, start: number, live: boolean, owner?: string): Voice | null {
    const ctx = this.ctx;
    if (!ctx || midi < 21 || midi > 108) return null;
    this.voices = this.voices.filter((v) => !((v.released || !v.live) && v.end + 1 < ctx.currentTime));

    // Repeated note: quickly damp the previous voice of the same key so the new strike is clear.
    for (const v of this.voices) {
      if (v.midi === midi && !v.released && v.start <= start && (v.live || v.end > start)) this.release(v, Math.max(start, ctx.currentTime), 0.012);
    }
    // Voice limit: steal the oldest.
    const active = this.voices.filter((v) => !v.released);
    if (active.length >= MAX_VOICES) this.release(active[0], Math.max(start, ctx.currentTime), 0.01);

    const vel = Math.max(0.05, Math.min(1, velocity));
    const freq = midiToFreq(midi);
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    const bright = Math.min(16000, freq * (4 + 10 * vel));
    const dark = Math.min(12000, Math.max(freq * 2.2, 500));
    filter.frequency.setValueAtTime(bright, start);
    filter.frequency.setTargetAtTime(dark, start + 0.01, 0.35 + (108 - midi) * 0.006);

    // Lower notes ring longer, like real strings.
    const decay = Math.max(0.45, Math.min(3.2, 3.2 - (midi - 36) * 0.042));
    const loudnessComp = 1 + Math.max(0, 60 - midi) * 0.008;
    const peak = 0.2 * Math.pow(vel, 1.4) * loudnessComp;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.005);
    gain.gain.setTargetAtTime(peak * 0.42, start + 0.005, 0.09);
    gain.gain.setTargetAtTime(0.0001, start + 0.25, decay);

    const oscillators: OscillatorNode[] = [];
    for (const detune of [-3, 3]) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(this.wave);
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(start);
      oscillators.push(osc);
    }

    // A short, soft hammer noise gives the attack some definition.
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = Math.min(6000, freq * 3);
    noiseFilter.Q.value = 1.2;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, start);
    noiseGain.gain.linearRampToValueAtTime(0.05 * vel, start + 0.002);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.035);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.instrument);
    noise.start(start);
    noise.stop(start + 0.05);

    filter.connect(gain);
    gain.connect(this.instrument);
    const voice: Voice = { midi, start, end: Infinity, gain, filter, oscillators, noise, live, owner, released: false };
    oscillators[0].onended = () => {
      gain.disconnect();
      filter.disconnect();
    };
    this.voices.push(voice);
    return voice;
  }

  private release(v: Voice, at: number, timeConstant = 0.07): void {
    const ctx = this.ctx;
    if (!ctx || v.released) return;
    v.released = true;
    const when = Math.max(at, ctx.currentTime);
    v.end = when;
    if (when < v.start) {
      // Never started: just make sure it never sounds.
      v.gain.gain.cancelScheduledValues(0);
      v.gain.gain.setValueAtTime(0, ctx.currentTime);
      for (const o of v.oscillators) {
        try {
          o.stop(v.start + 0.001);
        } catch {
          /* already stopped */
        }
      }
      return;
    }
    v.gain.gain.cancelScheduledValues(when);
    v.gain.gain.setTargetAtTime(0, when, timeConstant);
    for (const o of v.oscillators) {
      try {
        o.stop(when + timeConstant * 8 + 0.05);
      } catch {
        /* already stopped */
      }
    }
  }

  scheduleNote(midi: number, velocity: number, start: number, end: number): void {
    const v = this.startVoice(midi, velocity, start, false);
    if (!v) return;
    v.end = end;
    v.gain.gain.setTargetAtTime(0, end, 0.08);
    for (const o of v.oscillators) o.stop(end + 0.7);
  }

  /** Immediate note for live input. */
  noteOn(midi: number, velocity: number, owner = 'input'): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.startVoice(midi, velocity, this.ctx.currentTime, true, owner);
  }

  noteOff(midi: number, owner = 'input'): void {
    if (!this.ctx) return;
    for (const v of this.voices) {
      if (v.live && v.midi === midi && v.owner === owner && !v.released) this.release(v, this.ctx.currentTime);
    }
  }

  /** Play a short note now (for previews, e.g. tapping a note name). */
  preview(midi: number, velocity = 0.6, seconds = 0.8): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01;
    this.scheduleNote(midi, velocity, t, t + seconds);
  }

  scheduleClick(time: number, accent: boolean, countIn: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = countIn ? 'triangle' : 'sine';
    osc.frequency.value = countIn ? (accent ? 1320 : 990) : accent ? 1760 : 1180;
    const level = countIn ? 0.5 : accent ? 0.45 : 0.3;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(level, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + (countIn ? 0.09 : 0.05));
    osc.connect(g);
    g.connect(this.metronome);
    osc.start(time);
    osc.stop(time + 0.12);
    const click = { osc, time };
    this.clicks.push(click);
    osc.onended = () => {
      g.disconnect();
      this.clicks = this.clicks.filter((c) => c !== click);
    };
  }

  cancelScheduled(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      if (!v.live && !v.released && v.end > now) this.release(v, now, 0.03);
    }
    for (const c of this.clicks) {
      if (c.time > now) {
        try {
          c.osc.stop(0);
        } catch {
          /* already stopped */
        }
      }
    }
  }

  /** Silence everything (live and scheduled). */
  silence(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const v of this.voices) if (!v.released) this.release(v, now, 0.02);
  }

  liveNotesOff(owner?: string): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const v of this.voices) if (v.live && !v.released && (!owner || v.owner === owner)) this.release(v, now, 0.04);
  }
}

export const audio = new AudioEngine();
