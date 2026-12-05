import { bothHands } from '../curriculum/helpers';
import type { Song } from '../types';

const rep = (chord: string, n: number) => Array<string>(n).fill(chord).join(' ');

/** Right-hand melody for the pickup and measures 1–23, without grace notes, turn or fermata. */
const MELODY_OPENING = [
  '!p B3/8. B4/16',
  'B4/h. C5/q',
  'B4/h. C5/q',
  'B4/h. C5/q',
  'B4/h. Bb4/q',
  'A4/h. B4/q',
  'A4/h. B4/q',
  'A4/h. B4/8. A4/16',
  'A4/h. G#4/q>~',
  'G#4/q A4/8 B4 D5 C5 E4 A4',
  'F#4/h. A4/q',
  'F#4/h. A4/q',
  'G4/8 F#4 C4> B3 D#4 F#4 D5/8t C5 B4',
  '!p B4/h. C5/q',
  'B4/h. C5/q',
  'B4/h. C5/q',
  'B4/8. A#4/16 A#4/q G5/q F#5/8. E5/16',
  '!f E5/8 D#5 C6 D#5 D#5 E5 G5 B4',
  'D5/8 C5 E5/8t E4 A4 F#4/q. A4/8',
  '!p F#4/h. A4/q',
  'F#4/h.~ F#4/8. E4/16',
  'E4/h. F#4/q',
  'E4/h. F#4/q',
  'E4/h r/h',
];

const EASY_RIGHT = [
  ...MELODY_OPENING,
  '!pp [F#3 B3 E4]/h [F#3 B3 D#4]/h',
  '[G3 B3 E4]/w',
].join(' | ');

const FULL_RIGHT = [
  ...MELODY_OPENING,
  '!pp [E3 F#3 B3 E4]/h [D#3 F#3 B3 D#4]/h',
  '[E3 G3 B3 E4]/w',
].join(' | ');

/** Sustained left-hand chords struck once at each harmony change, with measures 17–18 and 24–25 simplified. */
const EASY_LEFT = [
  'r/q',
  '!pp [G3 B3 E4]/w',
  '[F#3 A3 E4]/h [F#3 A3 D#4]/h',
  '[F3 A3 D#4]/h [F3 A3 D4]/q [F3 G#3 D4]/q',
  '[E3 G#3 D4]/h [E3 G3 D4]/q [E3 G3 C#4]/q',
  '[E3 G3 C4]/h [E3 F#3 C4]/h',
  '[E3 F#3 C4]/h [D#3 F#3 C4]/h',
  '[D3 F#3 C4]/w',
  '[D3 F3 C4]/h [D3 F3 B3]/h',
  '[C3 E3 B3]/q [C3 E3 A3]/h.',
  '[B2 E3 A3]/q [B2 D#3 A3]/q [C3 E3 A3]/h',
  '[B2 D#3 A3]/h [C3 E3 A3]/h',
  '[B2 D#3 A3]/q r/q r/h',
  '[G3 B3 E4]/w',
  '[F#3 A3 E4]/h [F3 A3 D#4]/h',
  '[F3 G#3 D#4]/q [F3 G#3 D4]/q [E3 G#3 D4]/h',
  '[E3 G3 D4]/q [E3 G3 C#4]/q [C#3 E3 A#3]/q [C3 E3 A3]/q',
  '!mf [B2 F#3 A3]/h [G3 B3 E4]/h',
  '[A3 C4 E4]/q [E3 F#3 C4]/q [B2 E3 B3]/q [C3 E3 A3]/q',
  '!pp [B2 E3 B3]/h [C3 E3 A3]/h',
  '[B2 E3 B3]/h [B2 D#3 B3]/q [B2 D#3 A3]/q',
  '[C3 G3]/h [C3 Bb3]/q [C3 E3 A3]/q',
  '[B2 E3 A3]/q [B2 E3 G#3]/q [B2 E3 G3]/h',
  '[Bb2 C3 G3]/h r/h',
  'B2/h B2/h',
  'E2/w',
].join(' | ');

/** Chopin's steady repeated eighth-note accompaniment and closing bass octaves. */
const FULL_LEFT = [
  'r/q',
  `!pp [G3 B3 E4]/8 ${rep('[G3 B3 E4]', 7)}`,
  `${rep('[F#3 A3 E4]', 4)} ${rep('[F#3 A3 D#4]', 4)}`,
  `${rep('[F3 A3 D#4]', 4)} ${rep('[F3 A3 D4]', 2)} ${rep('[F3 G#3 D4]', 2)}`,
  `${rep('[E3 G#3 D4]', 4)} ${rep('[E3 G3 D4]', 2)} ${rep('[E3 G3 C#4]', 2)}`,
  `${rep('[E3 G3 C4]', 4)} ${rep('[E3 F#3 C4]', 4)}`,
  `${rep('[E3 F#3 C4]', 4)} ${rep('[D#3 F#3 C4]', 4)}`,
  rep('[D3 F#3 C4]', 8),
  `${rep('[D3 F3 C4]', 4)} ${rep('[D3 F3 B3]', 4)}`,
  `${rep('[C3 E3 B3]', 2)} ${rep('[C3 E3 A3]', 6)}`,
  `${rep('[B2 E3 A3]', 2)} ${rep('[B2 D#3 A3]', 2)} ${rep('[C3 E3 A3]', 4)}`,
  `${rep('[B2 D#3 A3]', 4)} ${rep('[C3 E3 A3]', 4)}`,
  '[B2 D#3 A3]/q r/q r/h',
  `[G3 B3 E4]/8 ${rep('[G3 B3 E4]', 7)}`,
  `${rep('[F#3 A3 E4]', 4)} ${rep('[F3 A3 D#4]', 4)}`,
  `${rep('[F3 G#3 D#4]', 2)} ${rep('[F3 G#3 D4]', 2)} ${rep('[E3 G#3 D4]', 4)}`,
  `${rep('[E3 G3 D4]', 2)} ${rep('[E3 G3 C#4]', 2)} ${rep('[C#3 E3 A#3]', 2)} ${rep('[C3 E3 A3]', 2)}`,
  `!mf [B1 B2] ${rep('[A3 C4 F#4 A4]', 3)} [G3 B3 D#4 F#4] ${rep('[G3 B3 E4]', 3)}`,
  `${rep('[A3 C4 E4]', 2)} A2 [E3 F#3 C4] ${rep('[B2 E3 B3]', 2)} ${rep('[C3 E3 A3]', 2)}`,
  `!pp ${rep('[B2 E3 B3]', 4)} ${rep('[C3 E3 A3]', 4)}`,
  `${rep('[B2 E3 B3]', 4)} ${rep('[B2 D#3 B3]', 2)} ${rep('[B2 D#3 A3]', 2)}`,
  `${rep('[C3 G3]', 4)} ${rep('[C3 Bb3]', 2)} ${rep('[C3 E3 A3]', 2)}`,
  `${rep('[B2 E3 A3]', 2)} ${rep('[B2 E3 G#3]', 2)} ${rep('[B2 E3 G3]', 4)}`,
  '[Bb2 C3 G3]/h r/h',
  '[B1 B2]/h [B1 F#2 B2]/h',
  '[E1 E2]/w',
].join(' | ');

export const preludeInEMinor: Song = {
  id: 'prelude-in-e-minor',
  title: 'Prelude in E minor',
  composer: 'Frédéric Chopin',
  composerDates: '1810–1849',
  work: '24 Preludes, Op. 28: No. 4 in E minor',
  year: '1838–1839',
  genre: 'romantic',
  about:
    'Written during Chopin’s bleak winter on Majorca in 1838–1839, this short prelude is one of the 24 Preludes, Op. 28 – one in every major and minor key. A quiet, singing right-hand melody hovers over left-hand chords that sink slowly, half a step at a time, until a sudden climax in measure 17 and a silent pause before the closing chords. At Chopin’s request it was played on the organ at his funeral in Paris.',
  rights: {
    composition: 'Public domain – Chopin died in 1849.',
    arrangement:
      'Arranged for MelodyPath: the complete 25-measure prelude in two versions, written in 4/4 (instead of Chopin’s 2/2) so you can count four slow beats to each measure. Easy sustains each left-hand chord until the harmony changes and simplifies measures 17–18 and the closing chords; Fuller keeps Chopin’s repeated eighth-note chords and bass octaves, leaving out the ornaments (grace notes in measures 11 and 19, and the turn in measure 16), pedal markings and fermatas.',
    references: [
      {
        label: 'Mutopia Project – Chopin, Prelude in E minor, Op. 28 No. 4 (Peters, 1879)',
        url: 'https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-4/',
        note: 'A free public-domain edition based on C. F. Peters (1879), used to check the notes.',
      },
      {
        label: 'Mutopia Project – Chopin, Prelude in E minor, Op. 28 No. 4 (Scholtz / Peters, 1900)',
        url: 'https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-4a/',
        note: 'A free public-domain edition based on Herrmann Scholtz’s Peters edition (c. 1900), used to cross-check every measure.',
      },
    ],
  },
  variants: [
    {
      id: 'prelude-in-e-minor.easy',
      label: 'Easy',
      extent: 'complete',
      extentLabel: 'complete prelude (25 measures)',
      skills: ['chords', 'accidentals', 'hands-together', 'bass-clef', 'expression'],
      learningNote:
        'The complete 25-measure prelude in its original key of E minor (one sharp, F♯), written in 4/4 instead of Chopin’s 2/2 so you can count four slow quarter-note beats per measure. The right hand plays the full melody, while the left hand holds each chord until the harmony shifts instead of repeating it on every eighth note. In measures 17–18 the left-hand leaps and bass octaves are simplified, and measures 24–25 use three-note right-hand chords over a single bass note. Left out: the grace notes in measures 11 and 19, the turn in measure 16, the fermatas in measures 23 and 25, and pedal markings. Watch the many accidentals as the chords step down chromatically (B♭, G♯, D♯, C♯ and A♯). Dynamic markings shape the demonstration playback and are not scored.',
      source: bothHands(
        'prelude-in-e-minor.easy',
        {
          title: 'Prelude in E minor',
          arrangementTitle: 'Melody with sustained left-hand chords',
          tempo: 56,
          difficulty: 3,
          key: 'Em',
          time: '4/4',
          pickup: 'q',
        },
        EASY_RIGHT,
        EASY_LEFT,
      ),
    },
    {
      id: 'prelude-in-e-minor.hands',
      label: 'Fuller',
      extent: 'complete',
      extentLabel: 'complete prelude (25 measures)',
      skills: ['chords', 'accidentals', 'hands-together', 'independence', 'rhythm', 'expression'],
      learningNote:
        'The complete 25-measure prelude in E minor with Chopin’s steady repeated eighth-note chords in the left hand, the climax in measure 17, the three-against-two triplet in measure 18, and the full closing chords in measures 24–25. Like the Easy version, it is written in 4/4 instead of 2/2 for steady four-beat counting, and leaves out the grace notes in measures 11 and 19, the turn in measure 16, the fermatas in measures 23 and 25, and pedal markings. Keep the left hand quieter than the right so the melody sings over the slowly shifting harmony; dynamic markings shape the demonstration playback and are not scored.',
      source: bothHands(
        'prelude-in-e-minor.hands',
        {
          title: 'Prelude in E minor',
          arrangementTitle: 'Complete prelude with repeated left-hand chords',
          tempo: 56,
          difficulty: 4,
          key: 'Em',
          time: '4/4',
          pickup: 'q',
        },
        FULL_RIGHT,
        FULL_LEFT,
      ),
    },
  ],
};
