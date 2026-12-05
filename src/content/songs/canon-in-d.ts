import { bothHands } from '../curriculum/helpers';
import type { Song } from '../types';

/** The first violin's opening melody, quarter notes doubled to half notes, with a closing D. */
const MELODY = 'F#5/h E5 | D5 C#5 | B4 A4 | B4 C#5 | D5 C#5 | B4 A4 | G4 F#4 | G4 E4 | D4/w';

/** Two rounds of the eight-note ground bass, doubled to half notes, with a closing D. */
const BASS = 'D3/h A2 | B2 F#2 | G2 D2 | G2 A2 | D3/h A2 | B2 F#2 | G2 D2 | G2 A2 | D3/w';

export const canonInD: Song = {
  id: 'canon-in-d',
  title: 'Canon in D',
  composer: 'Johann Pachelbel',
  composerDates: '1653–1706',
  work: 'Canon and Gigue in D major for three violins and basso continuo',
  year: 'c. 1680–1706',
  genre: 'baroque',
  about:
    'Pachelbel’s Canon is built on a bass line of eight notes that repeats 28 times. Above it, three violins play the same music in canon: each enters two measures after the one before, like voices singing a round. The piece was little known until the 20th century; after recordings in the late 1960s it became one of the most popular pieces of classical music, especially at weddings.',
  rights: {
    composition: 'Public domain – Pachelbel died in 1706.',
    arrangement:
      'Arranged for MelodyPath: the first violin’s opening melody in the right hand over the repeating bass line in the left hand, with note values doubled and a closing D added in both hands.',
    references: [
      {
        label: 'Mutopia Project – Pachelbel, Canon for three violins and bass',
        url: 'https://www.mutopiaproject.org/ftp/PachelbelJ/Canon_per_3_Violini_e_Basso/',
        note: 'A free edition licensed CC BY 4.0. Only Pachelbel’s public-domain notes were compared with it; nothing from the edition was copied.',
      },
    ],
  },
  variants: [
    {
      id: 'canon-in-d.easy',
      label: 'Easy',
      extent: 'theme',
      extentLabel: 'main melody over the repeating bass',
      skills: ['hands-together', 'bass-clef', 'accidentals'],
      learningNote:
        'The first violin’s opening melody over two rounds of Pachelbel’s bass line. Every note value is doubled, so both hands play half notes together. The left hand repeats the same eight notes – D, A, B, F♯, G, D, G, A – while the right hand steps down the scale. D major has two sharps, F♯ and C♯. The last measure adds a closing D in both hands; in the original the canon carries on for many more rounds.',
      source: bothHands(
        'canon-in-d.easy',
        { title: 'Canon in D', arrangementTitle: 'Bass line and melody in half notes', tempo: 80, difficulty: 3, key: 'D' },
        MELODY,
        BASS,
      ),
    },
  ],
};
