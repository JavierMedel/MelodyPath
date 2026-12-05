import type { Song } from '../types';

const MEASURES = 12;

/** Right hand: four measures of rest, then the melody; the F♯ is held through measures 9–12. */
const MELODY =
  'R | R | R | R | r/q F#5 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4/h. | F#4/h.~ | F#4/h.~ | F#4/h.~ | F#4/h.';

/**
 * Left hand, upper voice (stems up): a chord on beat 2. From measure 9 the chords
 * leave out the F♯ that the right hand is already holding.
 */
const CHORDS = Array.from({ length: MEASURES }, (_, i) => {
  const onG = i % 2 === 0;
  if (i < 8) return onG ? 'r/q [B3 D4 F#4]/h' : 'r/q [A3 C#4 F#4]/h';
  return onG ? 'r/q [B3 D4]/h' : 'r/q [A3 C#4]/h';
}).join(' | ');

/** Left hand, lower voice (stems down): the bass note on beat 1, alternating G and D. */
const BASS = Array.from({ length: MEASURES }, (_, i) => (i % 2 === 0 ? 'G2/h.' : 'D2/h.')).join(' | ');

export const gymnopedie1: Song = {
  id: 'gymnopedie-1',
  title: 'Gymnopédie No. 1',
  composer: 'Erik Satie',
  composerDates: '1866–1925',
  work: 'Gymnopédie No. 1',
  year: '1888',
  genre: 'impressionist',
  about:
    'Satie composed his three Gymnopédies in 1888, when he was in his early twenties and living in Montmartre in Paris. The title refers to the Gymnopaedia, a festival of dance in ancient Sparta. The first is marked “Lent et douloureux” – slow and sorrowful – and its calm, swaying chords have made it one of the best-known piano pieces ever written.',
  rights: {
    composition: 'Public domain – Satie died in 1925.',
    arrangement:
      'Arranged for MelodyPath: the opening 12 measures with Satie’s melody, bass notes and chords; in measures 9–12 the left-hand chords leave out the F♯ that the right hand is holding.',
    references: [
      {
        label: 'Mutopia Project – Satie, Gymnopédie No. 1',
        url: 'https://www.mutopiaproject.org/ftp/SatieE/gymnopedie_1/',
        note: 'A free public-domain edition based on a Dover reprint, used to check every note.',
      },
    ],
  },
  variants: [
    {
      id: 'gymnopedie-1.adapted',
      label: 'Adapted',
      extent: 'excerpt',
      extentLabel: 'opening 12 measures',
      skills: ['chords', 'hands-together', 'expression', 'bass-clef'],
      learningNote:
        'The opening of the piece: four measures for the left hand alone, then the right-hand melody enters. In every measure the left hand plays a low bass note on beat 1, then moves up to a soft chord on beat 2 and holds it through beat 3 – G with a B–D–F♯ chord, then D with an A–C♯–F♯ chord. As in Satie’s score, the bass staff shows two layers: bass notes with stems down and chords with stems up. In measures 9–12 the chords leave out the F♯, because the right hand is already holding it. Satie marks the piece pp (very quiet); the app does not score dynamics or the balance between the hands, so listen for a soft, even sound. This is only the opening – the piece continues well beyond it.',
      source: {
        id: 'gymnopedie-1.adapted',
        title: 'Gymnopédie No. 1',
        arrangementTitle: 'Satie’s bass and chords, slightly simplified',
        difficulty: 3,
        key: 'D',
        time: '3/4',
        tempo: 66,
        staves: [
          { clef: 'treble', hand: 'right', voices: [MELODY] },
          { clef: 'bass', hand: 'left', voices: [CHORDS, BASS] },
        ],
      },
    },
  ],
};
