import type { Song } from '../types';

/** A C♯ minor triplet four times – one measure. */
const C_SHARP_MINOR = 'G#3 C#4 E4 G#3 C#4 E4 G#3 C#4 E4 G#3 C#4 E4';

/** Beethoven's right-hand triplets for measures 1–5 (written in 4/4 rather than cut time). */
const TRIPLETS = [
  '!pp G#3/8t C#4 E4 G#3 C#4 E4 G#3 C#4 E4 G#3 C#4 E4',
  C_SHARP_MINOR,
  'A3 C#4 E4 A3 C#4 E4 A3 D4 F#4 A3 D4 F#4',
  'G#3 B#3 F#4 G#3 C#4 E4 G#3 C#4 D#4 F#3 B#3 D#4',
  C_SHARP_MINOR,
].join(' | ');

/** The upper notes of Beethoven's bass octaves. */
const BASS = '!pp C#3/w | B2/w | A2/h F#2/h | G#2/h G#2/h | C#3/w';

export const moonlightSonata: Song = {
  id: 'moonlight-sonata',
  title: 'Moonlight Sonata',
  composer: 'Ludwig van Beethoven',
  composerDates: '1770–1827',
  work: 'Piano Sonata No. 14 in C♯ minor, Op. 27 No. 2 – first movement',
  year: '1801, published 1802',
  genre: 'classical',
  about:
    'Beethoven called this sonata “quasi una fantasia” – in the manner of a fantasy – and dedicated it to his pupil, Countess Giulietta Guicciardi. The nickname came later: the poet Ludwig Rellstab compared the first movement to moonlight shining on Lake Lucerne, and the name “Moonlight” stuck. The movement is built from gently rocking triplets over a slow bass line.',
  rights: {
    composition: 'Public domain – Beethoven died in 1827.',
    arrangement:
      'Arranged for MelodyPath: the opening five measures with Beethoven’s right-hand triplets. The left-hand octaves are reduced to single notes, and the music is written in 4/4 instead of cut time (2/2).',
    references: [
      {
        label: 'Mutopia Project – Beethoven, Piano Sonata No. 14, Op. 27 No. 2',
        url: 'https://www.mutopiaproject.org/ftp/BeethovenLv/O27/moonlight/',
        note: 'A free edition licensed CC BY-SA 2.5. Only Beethoven’s public-domain notes were compared with it; nothing from the edition was copied.',
      },
    ],
  },
  variants: [
    {
      id: 'moonlight-sonata.adapted',
      label: 'Adapted',
      extent: 'excerpt',
      extentLabel: 'opening 5 measures',
      skills: ['broken-chords', 'rhythm', 'accidentals', 'hands-together', 'expression'],
      learningNote:
        'The famous opening: the right hand plays a steady stream of triplets – three even notes to each beat – while the left hand holds one slow bass note. Beethoven writes the bass in octaves; here only the upper note of each octave is played. The music is written in 4/4 rather than Beethoven’s cut time (2/2), so you can count four triplet beats in each measure. C♯ minor has four sharps; measure 3 needs a D natural, and measure 4 has B♯, which is played on the white key C. The melody that enters at the very end of measure 5 is left out. Beethoven asks for the whole movement to be played very delicately and with the dampers raised – that is, with the sustain pedal; the app does not mark or score pedal or dynamics. The suggested tempo is slower than most performances.',
      source: {
        id: 'moonlight-sonata.adapted',
        title: 'Moonlight Sonata',
        arrangementTitle: 'Triplets over single bass notes',
        difficulty: 4,
        key: 'C#m',
        time: '4/4',
        tempo: 52,
        staves: [
          { clef: 'treble', hand: 'right', voices: [TRIPLETS] },
          { clef: 'bass', hand: 'left', voices: [BASS] },
        ],
      },
    },
  ],
};
