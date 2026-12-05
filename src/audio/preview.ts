/**
 * One-shot playback of a short arrangement (lesson illustrations and examples).
 * Practice runs use PracticeSession instead.
 */
import { performanceNotes } from '../music/timeline';
import { secondsPerTick, ticksPerBeat, ticksPerMeasure, type Arrangement } from '../music/types';
import { audio } from './engine';
import { Transport } from './transport';

const transport = new Transport(audio);
let offEnded: (() => void) | null = null;

/**
 * Play the whole arrangement once. Call from a click handler (it unlocks
 * audio). Resolves to false when sound is unavailable. `onEnd` runs when the
 * music has finished (not when it is stopped).
 */
export async function playOnce(arr: Arrangement, onEnd?: () => void): Promise<boolean> {
  const unlocked = audio.unlock();
  if (!(await unlocked)) return false;
  stopPlayback();
  const beat = ticksPerBeat(arr.time);
  transport.start({
    range: { start: 0, end: arr.totalTicks },
    notes: performanceNotes(arr),
    secPerTick: secondsPerTick(arr.tempo),
    beatTicks: beat,
    beatsPerBar: Math.max(1, Math.round(ticksPerMeasure(arr.time) / beat)),
    gridOrigin: arr.pickupTicks,
    countInTicks: 0,
    metronome: false,
    passes: 1,
    gapSec: 0,
    countInEachPass: false,
    tailSec: 0.3,
  });
  offEnded = transport.on((e) => {
    if (e.type !== 'ended') return;
    offEnded?.();
    offEnded = null;
    transport.stop();
    onEnd?.();
  });
  return true;
}

export function stopPlayback(): void {
  offEnded?.();
  offEnded = null;
  transport.stop();
}
