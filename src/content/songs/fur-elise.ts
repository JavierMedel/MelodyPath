import type { ArrangementSource } from '../../music/compile';
import type { Song } from '../types';

/** Beethoven's opening theme, unchanged; the last A is held to fill the measure. */
const MELODY =
  'E5/16 D#5 | E5 D#5 E5 B4 D5 C5 | A4/8 r/16 C4 E4 A4 | B4/8 r/16 E4 G#4 B4 | C5/8 r/16 E4 E5 D#5 | ' +
  'E5/16 D#5 E5 B4 D5 C5 | A4/8 r/16 C4 E4 A4 | B4/8 r/16 E4 C5 B4 | A4/q.';

/** Single held bass notes in place of the broken-chord figures. */
const EASY_LEFT = 'r/8 | R | A2/q. | E2/q. | A2/q. | R | A2/q. | E2/q. | A2/q.';

/** Beethoven's left-hand figures. */
const FULL_LEFT =
  'r/8 | R | A2/16 E3 A3 r/16 r/8 | E2/16 E3 G#3 r/16 r/8 | A2/16 E3 A3 r/16 r/8 | R | ' +
  'A2/16 E3 A3 r/16 r/8 | E2/16 E3 G#3 r/16 r/8 | A2/16 E3 A3 r/16 r/8';

function arrangement(
  id: string,
  arrangementTitle: string,
  difficulty: ArrangementSource['difficulty'],
  tempo: number,
  left: string,
): ArrangementSource {
  return {
    id,
    title: 'Für Elise',
    arrangementTitle,
    difficulty,
    key: 'Am',
    time: '3/8',
    tempo,
    tempoBeat: '8',
    pickup: '16 16',
    staves: [
      { clef: 'treble', hand: 'right', voices: [MELODY] },
      { clef: 'bass', hand: 'left', voices: [left] },
    ],
  };
}

export const furElise: Song = {
  id: 'fur-elise',
  title: 'Für Elise',
  composer: 'Ludwig van Beethoven',
  composerDates: '1770–1827',
  work: 'Bagatelle in A minor, WoO 59',
  year: '1810',
  genre: 'classical',
  about:
    'Beethoven’s manuscript of this short piece was dated 1810, but it was only published in 1867, forty years after his death, by the scholar Ludwig Nohl. The manuscript Nohl worked from is now lost, so nobody knows for certain who “Elise” was. One theory is that Nohl misread the name “Therese”, which would point to Therese Malfatti, a friend of Beethoven’s.',
  rights: {
    composition: 'Public domain – Beethoven died in 1827.',
    arrangement:
      'Arranged for MelodyPath: the opening theme with Beethoven’s melody unchanged. The Easy version gives the left hand single held bass notes; the Fuller version keeps Beethoven’s left-hand figures. Both hold the last A to end the excerpt.',
    references: [
      {
        label: 'Mutopia Project – Beethoven, Für Elise, WoO 59',
        url: 'https://www.mutopiaproject.org/ftp/BeethovenLv/WoO59/fur_Elise_WoO59/',
        note: 'A free public-domain edition based on the Breitkopf & Härtel edition of 1888, used to check every note.',
      },
    ],
  },
  variants: [
    {
      id: 'fur-elise.easy',
      label: 'Easy',
      extent: 'theme',
      extentLabel: 'opening theme',
      skills: ['accidentals', 'rhythm', 'hands-together', 'expression'],
      learningNote:
        'Beethoven’s opening melody, note for note. It is in 3/8 time – three eighth-note beats in each measure – so the suggested tempo counts eighth notes. The right hand rocks between E and D♯, the black key just below E, before the melody falls to A. Instead of Beethoven’s rippling left-hand figures, the left hand holds a single low A or E under each phrase. The last A is held to fill the measure; in the original the theme is played again straight away. The score marks the opening “Poco moto” (with a little movement) and pianissimo (very quiet), with the sustain pedal. The app does not mark or score dynamics or pedal, so listen for a soft, even sound yourself.',
      source: arrangement('fur-elise.easy', 'Original melody with single held bass notes', 3, 100, EASY_LEFT),
    },
    {
      id: 'fur-elise.hands',
      label: 'Fuller',
      extent: 'theme',
      extentLabel: 'opening theme',
      skills: ['accidentals', 'broken-chords', 'hands-together', 'independence', 'expression'],
      learningNote:
        'The opening theme with both hands as Beethoven wrote them. The left hand plays quick three-note figures – A–E–A for A minor and E–E–G♯ for E major – and then hands the pattern over to the right hand, which carries it upwards. The last A is held to fill the measure; in the original the theme repeats. The score’s “Poco moto”, pianissimo and sustain pedal are not marked or scored here.',
      source: arrangement('fur-elise.hands', 'Original melody and left-hand figures', 4, 120, FULL_LEFT),
    },
  ],
};
