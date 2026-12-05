import { bothHands, rightHand } from '../curriculum/helpers';
import type { Song } from '../types';

/** First half of the theme (measures 1–8), in C major. */
const FIRST_HALF =
  "E4/q'3 E4 F4'4 G4'5 | G4 F4 E4 D4 | C4'1 C4 D4 E4 | E4/q. D4/8 D4/h | " +
  'E4/q E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4/q. C4/8 C4/h';

/** Measures 9–16. The E in measure 12 is tied over the bar line, as in the original. */
const SECOND_HALF =
  "D4/q'2 D4 E4 C4 | D4/q E4/8 F4/8 E4/q C4/q | D4/q E4/8 F4/8 E4/q D4/q | C4/q D4 G3'1 E4'3~ | " +
  'E4/q E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4/q. C4/8 C4/h';

const LEFT_HAND =
  "C3/w'5 | G3'1 | C3 | G3 | C3 | G3 | C3 | G3/h C3/h | " +
  'G3/h C3/h | G3/h C3/h | G3/w | C3/w | C3/w | G3/w | C3/w | G3/h C3/h';

export const odeToJoy: Song = {
  id: 'ode-to-joy',
  title: 'Ode to Joy',
  composer: 'Ludwig van Beethoven',
  composerDates: '1770–1827',
  work: 'Symphony No. 9 in D minor, Op. 125',
  year: '1822–24',
  genre: 'classical',
  about:
    'Beethoven set Friedrich Schiller’s poem “An die Freude” (“To Joy”) in the last movement of his Ninth Symphony, first performed in Vienna on 7 May 1824. The theme is first played by the cellos and double basses alone, then taken up by the rest of the orchestra, and later sung by the soloists and choir. An instrumental version of the melody is used as the anthem of the European Union.',
  rights: {
    composition: 'Public domain – Beethoven died in 1827.',
    arrangement:
      'Arranged for MelodyPath in C major (the symphony states the theme in D major). The Melody version is the first half of the theme for the right hand; Hands together is the complete theme with a simple left-hand part written for this app.',
    references: [
      {
        label: 'Ode to Joy – Wikipedia',
        url: 'https://en.wikipedia.org/wiki/Ode_to_Joy',
        note: 'Used to check the sung melody and the background facts. Wikipedia text is licensed CC BY-SA; nothing was copied.',
      },
      {
        label: 'Symphony No. 9 (Beethoven) – Wikipedia',
        url: 'https://en.wikipedia.org/wiki/Symphony_No._9_(Beethoven)',
        note: 'Its music example shows the theme as the cellos and double basses first play it. Used to check the notes; nothing was copied.',
      },
    ],
  },
  variants: [
    {
      id: 'ode-to-joy.melody',
      label: 'Melody',
      extent: 'theme',
      extentLabel: 'first half of the theme',
      skills: ['note-finding', 'treble-clef'],
      learningNote:
        'The first eight measures of the theme, moved from D major into C major so the whole tune fits under five fingers: right thumb on middle C, finger 3 on E. The phrase is played twice – the first time it ends on D, the second time it comes home to C. The rhythm follows the sung version, where each syllable gets its own note; when the cellos and double basses first play the theme, some of these repeated notes are joined into longer ones.',
      source: rightHand(
        'ode-to-joy.melody',
        { title: 'Ode to Joy', arrangementTitle: 'Right-hand melody in C major', tempo: 80, difficulty: 1 },
        FIRST_HALF,
      ),
    },
    {
      id: 'ode-to-joy.hands',
      label: 'Hands together',
      extent: 'theme',
      extentLabel: 'complete theme',
      skills: ['treble-clef', 'bass-clef', 'left-hand', 'hands-together'],
      learningNote:
        'The complete 16-measure theme, like the Melody version moved from D major into C major. The left hand plays one or two long notes in each measure – C or G, the two most important notes of the key – so you can concentrate on playing together. In measure 12 the melody dips to the G below middle C: stretch your thumb down to it, then bring the hand straight back to C position to play the tied E with finger 3. Beethoven’s orchestra harmonises the theme far more richly; this left-hand part was written for learning.',
      source: bothHands(
        'ode-to-joy.hands',
        { title: 'Ode to Joy', arrangementTitle: 'Melody in C major with long left-hand notes', tempo: 80, difficulty: 2 },
        `${FIRST_HALF} | ${SECOND_HALF}`,
        LEFT_HAND,
      ),
    },
  ],
};
