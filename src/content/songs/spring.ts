import { rightHand } from '../curriculum/helpers';
import type { Song } from '../types';

/** Vivaldi's measures 1–3 in C major, every value doubled (one original measure = two here). */
const THEME =
  "C4/q'1 | E4/q'3 E4 E4 D4/8'2 C4/8'1 | G4/h.'5 G4/8 F4/8'4 | E4/q'3 E4 E4 D4/8 C4/8 | G4/h. G4/8 F4/8 | " +
  "E4/q'3 F4/8'4 G4/8'5 F4/q'4 E4/q'3 | D4/q'5 B3/q'3 G3/q'1 C4/q'4";

export const spring: Song = {
  id: 'spring',
  title: 'Spring',
  composer: 'Antonio Vivaldi',
  composerDates: '1678–1741',
  work: 'Violin Concerto in E major “Spring”, Op. 8 No. 1, RV 269 (The Four Seasons)',
  year: 'published 1725',
  genre: 'baroque',
  about:
    '“Spring” is the first of the four violin concertos known as The Four Seasons. They were published in Amsterdam in 1725 in Vivaldi’s collection Il cimento dell’armonia e dell’inventione (“The contest between harmony and invention”), each with a sonnet – possibly written by Vivaldi himself – describing the scenes the music paints. The bright opening theme welcomes the spring; straight after it, the violins imitate birdsong.',
  rights: {
    composition: 'Public domain – Vivaldi died in 1741.',
    arrangement:
      'Arranged for MelodyPath: the opening theme of the first movement for the right hand, moved from E major down into C major, with every note value doubled so the rhythm is easier to read.',
    references: [
      {
        label: 'Mutopia Project – Vivaldi, Spring, first movement',
        url: 'https://www.mutopiaproject.org/ftp/VivaldiA/O8/spring/',
        note: 'A free edition licensed CC BY-SA 3.0. Only Vivaldi’s public-domain notes were compared with it; nothing from the edition was copied.',
      },
    ],
  },
  variants: [
    {
      id: 'spring.theme',
      label: 'Theme',
      extent: 'theme',
      extentLabel: 'opening theme',
      skills: ['treble-clef', 'rhythm'],
      learningNote:
        'Vivaldi’s first three measures, moved from E major down into C major around middle C. Every note value is doubled – his eighth notes become quarter notes – so each of his measures takes two measures here. The theme starts with a one-note pickup and stays in C position until the last measure, where the hand moves down to G position with finger 5 on D. Vivaldi’s Allegro is much faster than the suggested tempo; speed up only once the rhythm feels secure.',
      source: rightHand(
        'spring.theme',
        { title: 'Spring', arrangementTitle: 'Theme in C major for the right hand', tempo: 80, difficulty: 2, pickup: 'q' },
        THEME,
      ),
    },
  ],
};
