/**
 * App-level credits shown on the Credits screen. Song-specific sources and
 * rights live with each song (src/content/songs/*). Every entry here was
 * checked against the installed package or the upstream licence file.
 */

export interface SoftwareCredit {
  name: string;
  /** What MelodyPath uses it for. */
  use: string;
  copyright: string;
  licence: string;
  url: string;
}

export const SOFTWARE_CREDITS: SoftwareCredit[] = [
  {
    name: 'VexFlow 5',
    use: 'Draws the sheet music.',
    copyright: 'Copyright © 2023–present VexFlow contributors; © 2010–2022 Mohit Muthanna Cheppudira.',
    licence: 'MIT License',
    url: 'https://github.com/vexflow/vexflow',
  },
  {
    name: 'Bravura music font',
    use: 'Music symbols in the notation (bundled with VexFlow).',
    copyright: 'Copyright © 2019 Steinberg Media Technologies GmbH, with Reserved Font Name “Bravura”.',
    licence: 'SIL Open Font License 1.1',
    url: 'https://github.com/steinbergmedia/bravura',
  },
  {
    name: 'Academico text font',
    use: 'Note names, finger numbers and other text inside the notation (bundled with VexFlow).',
    copyright: 'Copyright © 2022 Steinberg Media Technologies GmbH, with Reserved Font Name “Academico”.',
    licence: 'SIL Open Font License 1.1',
    url: 'https://github.com/vexflow/vexflow-fonts',
  },
  {
    name: 'React 19',
    use: 'Builds the user interface.',
    copyright: 'Copyright © Meta Platforms, Inc. and affiliates.',
    licence: 'MIT License',
    url: 'https://react.dev/',
  },
];

export const LICENCE_LINKS: Record<string, string> = {
  'MIT License': 'https://opensource.org/license/mit',
  'SIL Open Font License 1.1': 'https://openfontlicense.org/',
};

/** Plain statements about everything else in the app. */
export const ORIGINAL_WORK: { title: string; text: string }[] = [
  {
    title: 'Music arrangements',
    text: 'Every song in MelodyPath is written out for this app from a public-domain composition – either as a new arrangement or, where a version is marked Original, as the composer’s own notes for a short passage. The notes were checked against the scores listed with each song; no engraving, file or fingering was copied from them. The lesson exercises were written for MelodyPath.',
  },
  {
    title: 'Sound',
    text: 'The piano and metronome sounds are synthesised in your browser by MelodyPath’ own code. No recordings or sound samples are used.',
  },
  {
    title: 'Icons and illustrations',
    text: 'Drawn for MelodyPath as simple vector shapes.',
  },
  {
    title: 'Text fonts',
    text: 'The interface uses the fonts already installed on your device; none are downloaded.',
  },
];
