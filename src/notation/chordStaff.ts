/**
 * Free play's staff display: a grand staff showing the notes being held as a
 * chord of whole notes (middle C and above on the treble staff, below it on
 * the bass staff). It is a picture of staff positions only – no rhythm.
 */
import { Accidental, Formatter, Renderer, Stave, StaveConnector, StaveNote, Voice } from 'vexflow/bravura';
import type { SpelledPitch } from '../music/types';

const ACCIDENTALS: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 1: '#', 2: '##' };
const WIDTH = 200;
const HEIGHT = 230;
const TREBLE_Y = 10;
const BASS_Y = 110;

function voiceFor(pitches: SpelledPitch[], clef: 'treble' | 'bass'): Voice | null {
  if (pitches.length === 0) return null;
  const sorted = [...pitches].sort((a, b) => a.midi - b.midi);
  const note = new StaveNote({ keys: sorted.map((p) => `${p.step.toLowerCase()}/${p.octave}`), duration: 'w', clef });
  sorted.forEach((p, i) => {
    const acc = ACCIDENTALS[p.alter];
    if (acc) note.addModifier(new Accidental(acc), i);
  });
  return new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables([note]);
}

export function renderChordStaff(container: HTMLElement, pitches: SpelledPitch[], scale = 1): void {
  container.replaceChildren();
  const renderer = new Renderer(container as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(Math.round(WIDTH * scale), Math.round(HEIGHT * scale));
  const ctx = renderer.getContext();
  ctx.scale(scale, scale);

  const x = 22;
  const width = WIDTH - x - 6;
  const treble = new Stave(x, TREBLE_Y, width).addClef('treble');
  const bass = new Stave(x, BASS_Y, width).addClef('bass');
  Stave.formatBegModifiers([treble, bass]);
  treble.setContext(ctx).draw();
  bass.setContext(ctx).draw();
  new StaveConnector(treble, bass).setType('brace').setContext(ctx).draw();
  new StaveConnector(treble, bass).setType('singleLeft').setContext(ctx).draw();
  new StaveConnector(treble, bass).setType('singleRight').setContext(ctx).draw();

  const parts: [Stave, Voice | null][] = [
    [treble, voiceFor(pitches.filter((p) => p.midi >= 60), 'treble')],
    [bass, voiceFor(pitches.filter((p) => p.midi < 60), 'bass')],
  ];
  const voices = parts.map(([, v]) => v).filter((v): v is Voice => v !== null);
  if (voices.length === 0) return;
  const start = Math.max(treble.getNoteStartX(), bass.getNoteStartX());
  treble.setNoteStartX(start);
  bass.setNoteStartX(start);
  const formatter = new Formatter();
  for (const v of voices) formatter.joinVoices([v]);
  formatter.format(voices, Math.max(20, treble.getNoteEndX() - start - 10));
  for (const [stave, voice] of parts) voice?.draw(ctx, stave);

  const svg = container.querySelector('svg');
  svg?.setAttribute('aria-hidden', 'true');
}
