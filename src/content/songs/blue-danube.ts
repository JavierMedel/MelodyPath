import { bothHands } from '../curriculum/helpers';
import type { Song } from '../types';

/** The waltz tune, an octave below the 1867 piano edition, with an added closing chord. */
const TUNE =
  "D3/q'5 F#3'3 A3'1 | A3/h.~ | A3/h.~ | A3/q r/q D3/q'5 | D3/q'5 F#3'3 A3'1 | A3/h.~ | A3/h.~ | A3/q r/q C#3/q'5 | " +
  "C#3/q'5 E3'3 B3'1 | B3/h.~ | B3/h.~ | B3/q r/q C#3/q | C#3/q E3 B3 | B3/h.~ | B3/h. | [D3 A3]/h.";

/** Top notes of Strauss's answering chords, an octave lower, on beats 3 and 1. */
const ANSWERS =
  "R | r/h A4/q'3 | A4/q r/q F#4/q'1 | F#4/q r/h | R | r/h A4/q | A4/q r/q G4/q'2 | G4/q r/h | " +
  "R | r/h B4/q'4 | B4/q r/q G4/q | G4/q r/h | R | r/h B4/q | B4/q r/q F#4/q | F#4/h.";

export const blueDanube: Song = {
  id: 'blue-danube',
  title: 'The Blue Danube',
  composer: 'Johann Strauss II',
  composerDates: '1825–1899',
  work: 'An der schönen blauen Donau (The Blue Danube), Op. 314',
  year: '1867',
  genre: 'waltz',
  about:
    'Strauss first wrote The Blue Danube as a choral waltz for the Vienna Men’s Choral Association, which performed it in February 1867. Played by orchestra, it soon became one of the most famous waltzes ever written, and it is often called Austria’s unofficial national anthem. The Viennese publisher C. A. Spina brought out the piano version the same year.',
  rights: {
    composition: 'Public domain – Johann Strauss II died in 1899.',
    arrangement:
      'Arranged for MelodyPath: the opening of Waltz No. 1 with the melody in the left hand and short answering notes in the right. The waltz accompaniment is left out and a closing chord is added.',
    references: [
      {
        label: 'Wikimedia Commons – The Blue Danube, first piano edition (Spina, 1867)',
        url: 'https://commons.wikimedia.org/wiki/File:Donauwalzer_Spina_04.jpg',
        note: 'A scan of the 1867 first edition, which is in the public domain. Used to check the melody, the answering chords and the rhythm.',
      },
    ],
  },
  variants: [
    {
      id: 'blue-danube.theme',
      label: 'Theme',
      extent: 'theme',
      extentLabel: 'opening of Waltz No. 1 (16 measures)',
      skills: ['left-hand', 'bass-clef', 'hands-together', 'rhythm'],
      learningNote:
        'Here the left hand carries the famous tune – D, F♯, A, then a long held A – one octave lower than in the 1867 piano edition. In measures 9 and 13 the hand opens wide for C♯, E and B. While the left hand holds each long note, the right hand answers with short notes on beats 3 and 1; they are the top notes of Strauss’s answering chords, written an octave lower, with his half notes shortened to quarter notes. The waltz accompaniment is left out. The closing D major chord was added to round off the excerpt – in the original the waltz carries straight on.',
      source: bothHands(
        'blue-danube.theme',
        {
          title: 'The Blue Danube',
          arrangementTitle: 'Waltz melody in the left hand, answers in the right',
          tempo: 120,
          difficulty: 3,
          key: 'D',
          time: '3/4',
        },
        ANSWERS,
        TUNE,
      ),
    },
  ],
};
