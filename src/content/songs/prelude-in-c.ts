import type { ArrangementSource } from '../../music/compile';
import type { Song } from '../types';

type Harmony = [string, string, string, string, string];

/** The five notes of each harmony in measures 1–19, low to high (Bach's own spelling). */
const HARMONIES: Harmony[] = [
  'C4 E4 G4 C5 E5',
  'C4 D4 A4 D5 F5',
  'B3 D4 G4 D5 F5',
  'C4 E4 G4 C5 E5',
  'C4 E4 A4 E5 A5',
  'C4 D4 F#4 A4 D5',
  'B3 D4 G4 D5 G5',
  'B3 C4 E4 G4 C5',
  'A3 C4 E4 G4 C5',
  'D3 A3 D4 F#4 C5',
  'G3 B3 D4 G4 B4',
  'G3 Bb3 E4 G4 C#5',
  'F3 A3 D4 A4 D5',
  'F3 Ab3 D4 F4 B4',
  'E3 G3 C4 G4 C5',
  'E3 F3 A3 C4 F4',
  'D3 F3 A3 C4 F4',
  'G2 D3 G3 B3 F4',
  'C3 E3 G3 C4 E4',
].map((text) => text.split(' ') as Harmony);

/** Builds the three voices from one pattern per measure. */
function voices(pattern: (h: Harmony) => { right: string; middle: string; bass: string }) {
  const bars = HARMONIES.map(pattern);
  const join = (key: 'right' | 'middle' | 'bass') => bars.map((b) => b[key]).join(' | ');
  return { right: join('right'), middle: join('middle'), bass: join('bass') };
}

/** Bach's half-measure pattern at doubled note values, played once per measure. */
const EASY = voices(([n1, n2, n3, n4, n5]) => ({
  right: `r/q ${n3}/8 ${n4} ${n5} ${n3} ${n4} ${n5}`,
  middle: `r/8 ${n2}/q.~ ${n2}/h`,
  bass: `${n1}/w`,
}));

/** Bach's own notes: the pattern twice in every measure. */
const ORIGINAL = voices(([n1, n2, n3, n4, n5]) => {
  const right = `r/8 ${n3}/16 ${n4} ${n5} ${n3} ${n4} ${n5}`;
  const middle = `r/16 ${n2}/8.~ ${n2}/q`;
  return { right: `${right} ${right}`, middle: `${middle} ${middle}`, bass: `${n1}/h ${n1}/h` };
});

function arrangement(
  id: string,
  arrangementTitle: string,
  difficulty: ArrangementSource['difficulty'],
  tempo: number,
  music: { right: string; middle: string; bass: string },
): ArrangementSource {
  return {
    id,
    title: 'Prelude in C',
    arrangementTitle,
    difficulty,
    key: 'C',
    time: '4/4',
    tempo,
    staves: [
      // Upward stems keep the arpeggio's beams clear of the held middle voice just below.
      { clef: 'treble', hand: 'right', stems: 'up', voices: [music.right] },
      { clef: 'bass', hand: 'left', voices: [music.middle, music.bass] },
    ],
  };
}

export const preludeInC: Song = {
  id: 'prelude-in-c',
  title: 'Prelude in C',
  composer: 'Johann Sebastian Bach',
  composerDates: '1685–1750',
  work: 'The Well-Tempered Clavier, Book I: Prelude No. 1 in C major, BWV 846',
  year: '1722',
  genre: 'baroque',
  about:
    'This prelude opens the first book of The Well-Tempered Clavier, which Bach completed in 1722: a prelude and fugue in each of the 24 major and minor keys. The whole prelude grows from a single broken-chord pattern, played twice in every measure while the harmony slowly changes. In the 19th century Charles Gounod wrote a melody to sing above it, creating his famous “Ave Maria”.',
  rights: {
    composition: 'Public domain – Bach died in 1750.',
    arrangement:
      'Arranged for MelodyPath: measures 1–19 in two versions. Easy plays each harmony’s pattern once per measure at doubled note values; Original gives Bach’s own notes for these measures.',
    references: [
      {
        label: 'Mutopia Project – Bach, Prelude No. 1, BWV 846',
        url: 'https://www.mutopiaproject.org/ftp/BachJS/BWV846/wtk1-prelude1/',
        note: 'A free public-domain edition, used to check every note.',
      },
    ],
  },
  variants: [
    {
      id: 'prelude-in-c.easy',
      label: 'Easy',
      extent: 'excerpt',
      extentLabel: 'measures 1–19',
      skills: ['broken-chords', 'hands-together', 'bass-clef'],
      learningNote:
        'One harmony per measure. Bach plays his five-note pattern twice in each measure in sixteenth notes; here it is played once, in eighth notes, which gives you time to read each new chord. The left hand plays the lowest note and holds it, then adds the second note just after and holds that too; the right hand plays the top three notes twice. Several measures use sharps or flats that are not in the key signature – look for them before you start. These are measures 1–19 of the 35-measure prelude.',
      source: arrangement('prelude-in-c.easy', 'Each harmony once per measure, in eighth notes', 3, 72, EASY),
    },
    {
      id: 'prelude-in-c.original',
      label: 'Original',
      extent: 'excerpt',
      extentLabel: 'measures 1–19',
      skills: ['broken-chords', 'hands-together', 'independence', 'rhythm'],
      learningNote:
        'Bach’s own notes for measures 1–19 of the 35-measure prelude, unchanged. Every measure plays the same pattern twice in sixteenth notes: the left hand holds a low note and adds a second one, and the right hand plays the top three notes twice. Bach wrote no tempo or dynamics in the score; aim for a calm, perfectly even flow.',
      source: arrangement('prelude-in-c.original', 'Bach’s own notes', 4, 60, ORIGINAL),
    },
  ],
};
