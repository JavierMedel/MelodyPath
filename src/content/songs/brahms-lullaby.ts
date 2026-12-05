import { bothHands, rightHand } from '../curriculum/helpers';
import type { Song } from '../types';

/** First half of the verse, moved from E♭ major into C major. The last note is held to close the excerpt. */
const MELODY =
  "E4/8'1 E4 | G4/q.'2 E4/8 E4/q | G4/q r/q E4/8 G4/8 | C5/q'5 B4/q. A4/8 | A4/q G4/q D4/8'1 E4/8 | " +
  "F4/q D4/q D4/8 E4/8 | F4/q r/q D4/8 F4/8 | B4/8'4 A4/8 G4/q B4/q | C5/h.";

/** One bass note per measure: C (I) for two measures, G (V7) for five, then C. */
const BASS = "r/q | C3/h.'5 | C3 | G3'1 | G3 | G3 | G3 | G3 | C3";

const META = { title: 'Brahms’ Lullaby', tempo: 76, difficulty: 2, time: '3/4', pickup: 'q' } as const;

export const brahmsLullaby: Song = {
  id: 'brahms-lullaby',
  title: 'Brahms’ Lullaby',
  composer: 'Johannes Brahms',
  composerDates: '1833–1897',
  work: 'Wiegenlied (“Guten Abend, gut’ Nacht”), Op. 49 No. 4',
  year: '1868',
  genre: 'romantic',
  about:
    'Brahms wrote this cradle song in 1868 for Bertha Faber, who had sung in the women’s choir he directed in Hamburg, to celebrate the birth of her son. The words of the first verse come from Des Knaben Wunderhorn, a famous collection of German folk poetry. Written for voice and piano, it has become one of the best-known lullabies in the world.',
  rights: {
    composition: 'Public domain – Brahms died in 1897.',
    arrangement:
      'Arranged for MelodyPath: the first half of the verse melody, moved from E♭ major into C major, with the last note held to close the excerpt. The left-hand bass notes were written for this app and replace Brahms’ rocking piano accompaniment.',
    references: [
      {
        label: 'Mutopia Project – Brahms, Wiegenlied Op. 49 No. 4',
        url: 'https://www.mutopiaproject.org/ftp/BrahmsJ/O49/Wiegenlied/',
        note: 'A free public-domain edition of the song for voice and piano, used to check the melody and its harmony.',
      },
    ],
  },
  variants: [
    {
      id: 'brahms-lullaby.melody',
      label: 'Melody',
      extent: 'theme',
      extentLabel: 'first half of the verse',
      skills: ['treble-clef', 'rhythm'],
      learningNote:
        'The first half of the verse, moved from E♭ major into C major. The tune starts with two eighth notes on count 3 – a pickup – so count “1, 2” before you play them. Watch the dotted quarter notes and the quarter rests that let each phrase breathe. The last note is held to end the excerpt; in the song the melody carries on.',
      source: rightHand(
        'brahms-lullaby.melody',
        { ...META, arrangementTitle: 'Melody in C major for the right hand' },
        MELODY,
      ),
    },
    {
      id: 'brahms-lullaby.hands',
      label: 'Hands together',
      extent: 'theme',
      extentLabel: 'first half of the verse',
      skills: ['rhythm', 'left-hand', 'bass-clef', 'hands-together'],
      learningNote:
        'The same melody with one long left-hand bass note in each measure: C for the first two measures, G for the next five, and C again at the end. These notes were written for this app; they replace Brahms’ gently rocking, off-beat accompaniment so you can concentrate on fitting the hands together. The left hand rests during the pickup and starts on count 1. Moved from E♭ major into C major; the last note is held to end the excerpt.',
      source: bothHands(
        'brahms-lullaby.hands',
        { ...META, arrangementTitle: 'Melody in C major with left-hand bass notes' },
        MELODY,
        BASS,
      ),
    },
  ],
};
