import { bothHands } from '../curriculum/helpers';
import type { Song } from '../types';

/** Measures 1–6 of the melody, then the cadence of measures 15–16. */
const EASY_RIGHT =
  "D5/q'5 G4/8'1 A4'2 B4'3 C5'4 | D5/q'5 G4'1 G4 | E5/q'3 C5/8'1 D5'2 E5'3 F#5'4 | G5/q'5 G4'1 G4 | " +
  "C5/q'4 D5/8'5 C5'4 B4'3 A4'2 | B4/q'3 C5/8'4 B4'3 A4'2 G4'1 | A4/q'3 B4/8'4 A4'3 G4'2 F#4'1 | G4/h.'2";

/** One note per measure, taken from Petzold's bass line. */
const EASY_LEFT = "G3/h.'5 | B3'3 | C4'2 | B3'3 | A3'4 | G3'5 | D4'1 | G3'5";

/** Measures 1–16 (the first section) without ornaments. */
const FULL_RIGHT =
  'D5/q G4/8 A4 B4 C5 | D5/q G4 G4 | E5/q C5/8 D5 E5 F#5 | G5/q G4 G4 | C5/q D5/8 C5 B4 A4 | B4/q C5/8 B4 A4 G4 | ' +
  'F#4/q G4/8 A4 B4 G4 | A4/h. | D5/q G4/8 A4 B4 C5 | D5/q G4 G4 | E5/q C5/8 D5 E5 F#5 | G5/q G4 G4 | ' +
  'C5/q D5/8 C5 B4 A4 | B4/q C5/8 B4 A4 G4 | A4/q B4/8 A4 G4 F#4 | G4/h.';

const FULL_LEFT =
  '[G3 B3 D4]/h A3/q | B3/h. | C4/h. | B3/h. | A3/h. | G3/h. | D4/q B3/q G3/q | D4/q D3/8 C4/8 B3/8 A3/8 | ' +
  'B3/h A3/q | G3/q B3/q G3/q | C4/h. | B3/q C4/8 B3/8 A3/8 G3/8 | A3/h F#3/q | G3/h B3/q | C4/q D4/q D3/q | G3/h G2/q';

export const minuetInG: Song = {
  id: 'minuet-in-g',
  title: 'Minuet in G',
  composer: 'Christian Petzold',
  composerDates: '1677–1733',
  work: 'Minuet in G major, BWV Anh. 114',
  year: 'c. 1725',
  genre: 'baroque',
  about:
    'This minuet was copied into the 1725 Notebook for Anna Magdalena Bach, a book of keyboard pieces and songs kept by Johann Sebastian Bach’s family. For a long time it was believed to be by Bach himself, which is why it still carries a number in the Bach catalogue. In the 1970s it was identified as the work of Christian Petzold, a respected organist in Dresden.',
  rights: {
    composition: 'Public domain – Petzold died in 1733.',
    arrangement:
      'Arranged for MelodyPath: the Easy version shortens the first section to eight measures with one left-hand note per measure; the Fuller version keeps the melody and bass line of the whole first section. Both leave out the ornaments.',
    references: [
      {
        label: 'Mutopia Project – Minuet in G, BWV Anh. 114',
        url: 'https://www.mutopiaproject.org/ftp/BachJS/BWVAnh114/anna-magdalena-04/',
        note: 'A free public-domain edition based on the Bach-Gesellschaft edition, used to check every note.',
      },
    ],
  },
  variants: [
    {
      id: 'minuet-in-g.easy',
      label: 'Easy',
      extent: 'excerpt',
      extentLabel: 'opening, shortened to 8 measures',
      skills: ['left-hand', 'hands-together', 'accidentals', 'bass-clef'],
      learningNote:
        'Measures 1–6 of the original melody, followed by the closing measures 15–16 so the excerpt ends at home on G. The left hand plays one long note in each measure, taken from Petzold’s bass line. The key signature has one sharp, so every F is played as F♯ – the black key just below G. The ornaments are left out.',
      source: bothHands(
        'minuet-in-g.easy',
        {
          title: 'Minuet in G',
          arrangementTitle: 'Melody with one left-hand note per measure',
          tempo: 88,
          difficulty: 3,
          key: 'G',
          time: '3/4',
        },
        EASY_RIGHT,
        EASY_LEFT,
      ),
    },
    {
      id: 'minuet-in-g.hands',
      label: 'Fuller',
      extent: 'excerpt',
      extentLabel: 'first section (16 measures)',
      skills: ['hands-together', 'independence', 'accidentals', 'bass-clef', 'rhythm'],
      learningNote:
        'The whole first section, measures 1–16, with Petzold’s melody and bass line. The left hand now moves in quarter and eighth notes of its own, so the hands no longer always play together. Left out: the ornaments (four mordents on C, in measures 3, 5, 11 and 13, and a grace note in measure 8), the repeat, and the second section. In measure 1 the left hand is written as one chord; the original writes the same notes as two voices. No fingering is printed – use what feels comfortable.',
      source: bothHands(
        'minuet-in-g.hands',
        {
          title: 'Minuet in G',
          arrangementTitle: 'Original melody and bass line, without ornaments',
          tempo: 96,
          difficulty: 4,
          key: 'G',
          time: '3/4',
        },
        FULL_RIGHT,
        FULL_LEFT,
      ),
    },
  ],
};
