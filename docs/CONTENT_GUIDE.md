# Content guide

This guide explains how to add songs and lessons to MelodyPath. Content is plain TypeScript data, and the music is
written in a compact text notation. You don't need to change the player, the scoring or the notation renderer.

- Songs: one file per song in `src/content/songs/`, registered in `src/content/songs/index.ts`.
- Lessons: `src/content/curriculum/level1.ts` … `level6.ts`.
- Types: `src/content/types.ts`. The music compiler and its validation are in `src/music/compile.ts`.

Each piece of music is compiled into one `Arrangement` model. That same model drives the sheet music, the playback,
the highlighted keys and the scoring, so they can't disagree.

```sh
npm run validate:content   # compile and check every song and lesson
```

## Writing music

Music is written as one string per voice. Here is a complete right-hand exercise built with a helper from
`src/content/curriculum/helpers.ts`:

```ts
rightHand(
  'lesson.example',
  { title: 'Five-finger tune', arrangementTitle: 'Right hand in C position', tempo: 80 },
  "C4/q'1 D4'2 E4'3 F4'4 | G4/h'5 G4 | A4/q G4 F4 E4 | D4/h C4",
)
```

`|` separates measures and spaces separate tokens. A trailing `|` is optional, and line breaks count as spaces. Long
voices are easiest to read when built from several strings joined with `+`.

Each token is one note, chord or rest, in this order:

1. **what**: a pitch, a chord or a rest;
2. **duration** (optional): `/q`, `/8.`, `/8t` …;
3. **suffixes** (optional), in any order: `~ * > _ ( ) '1`.

For example, `E4/8.'3(` is a dotted eighth-note E above middle C, played with finger 3, starting a slur.

### Pitches

- Pitches use scientific pitch notation: a letter, an optional accidental, then the octave. `C4` is middle C (MIDI 60),
  and octave numbers change at C, so `B3` is the key just below `C4`.
- Accidentals: `#` sharp, `##` double sharp, `b` flat, `bb` double flat. `n` (natural) is also accepted, so `Fn4` is the
  same as `F4`.
- **Write what is played, not what is printed.** In G major every F is played as F sharp, so write `F#4`. The renderer
  works out which accidentals to print from the key signature and the earlier notes in the measure.
- The spelling is kept: `F#4` and `Gb4` are the same key but are printed differently. Use the composer's spelling.
- Range: `A0` to `C8`, the 88 keys of a piano.

### Durations

| Write | Value | Ticks |
|---|---|---|
| `/w` | whole note | 1920 |
| `/h` | half note | 960 |
| `/q` | quarter note | 480 |
| `/8` | eighth note | 240 |
| `/16` | sixteenth note | 120 |

- **Dotted:** add `.`, for example `/q.`, a dotted quarter (720 ticks). Only single dots are supported, and a dotted whole
  note is not.
- **Triplet:** add `t`, for example `/8t`. `C4/8t D4 E4` is three triplet eighths in the time of one quarter note. A group
  is complete when its notes add up to three of its first note. An unfinished group is an error.
- **Durations are sticky.** A token without a duration repeats the previous token's duration, even across bar lines, and
  the triplet mark carries over too. So give the note after a triplet group its own duration. Each voice starts with a
  quarter note.

### Rests

- `r` is a rest and takes a duration like a note: `r/q`, `r/8.`.
- `R` is a whole-measure rest. It fills the measure in any time signature and must be the only note or rest in its
  measure.
- Rests can't be tied and can't carry finger numbers.

### Chords

`[C4 E4 G4]/h` is a chord. The duration and suffixes come after the closing bracket. A chord needs at least two
different pitches. Write them from low to high, because finger numbers follow the same order.

### Suffixes

| Suffix | Meaning |
|---|---|
| `~` | Tie to the next note or chord in the same voice, which must contain at least one of the same pitches. A tied pitch is held on, not played again, and the learner doesn't press it again. The last note of a voice can't be tied. |
| `*` | Staccato: shorter in playback. |
| `>` | Accent: louder in playback. |
| `_` | Tenuto. |
| `(` `)` | Start and end a slur. |
| `'1` … `'5` | Finger number. A chord takes one digit per pitch, low to high: `[C4 E4 G4]/h'135`. |

### Markings

Markings are separate tokens that attach to what follows them in the same voice:

- `!pp` `!p` `!mp` `!mf` `!f` `!ff` set a dynamic on the next note; rests are skipped. A dynamic lasts until the next one
  on the same staff, and the default is *mf*.
- `!ped` presses the sustain pedal at the next note or rest. `!pedup` releases it there, and `!pedchange` releases and
  presses it again. The pedal stays down until it's released or the piece ends.
- A marking at the very end of a voice is an error.

Dynamics, accents, staccato and the pedal shape the demonstration playback, and they are drawn in the music. **None of
them are scored**: MelodyPath checks only which keys are played and, in Rhythm and Section practice, when. If a lesson
teaches them, say so in its `notMeasured` field.

Example voices using these tokens:

```ts
"!p [C4 E4 G4]/h'135 r/q E4/8* F4 | C4/8t D4 E4 F4/q !f G4/h> | E4/q._ D4/8 C4/h | R"
"!ped C3/h !pedchange G2 | !pedchange C3/w"
```

### Staves and voices

An arrangement has one staff, or two staves for a piano part:

```ts
staves: [
  { clef: 'treble', hand: 'right', voices: ['E5/h D5 | C5/w', 'C5/q B4 A4 G4 | E4/w'] },
  { clef: 'bass', hand: 'left', voices: ['C3/w | C3/w'] },
]
```

- `clef` is `'treble'` or `'bass'`. `hand` is `'right'` or `'left'`. Every note on the staff belongs to that hand, and
  the "hands" setting uses it.
- A staff can have **two voices**, for example a melody over an inner part in the same hand. Voice 1's stems point up
  and voice 2's point down.
- `stems: 'up' | 'down'` fixes the stem direction of a staff with a single voice. Otherwise stems follow the usual rule
  for their position on the staff. Use it when beams collide with the other staff; the treble staff of the Prelude in C
  uses `stems: 'up'`.
- Every voice of every staff must have the same number of measures, and every measure must add up exactly. Use rests to
  fill a measure.
- A voice can't strike a key that another voice is still holding, because a real key can't be struck while it is held
  down. The content tests check this.

The helpers `rightHand(id, meta, music)`, `leftHand(id, meta, music)` and `bothHands(id, meta, right, left)` build the
usual layouts: treble for the right hand, bass for the left. They default to C major, 4/4 time and difficulty 1. Write
the `staves` array yourself when you need two voices, an unusual clef or `stems`.

### Pickup measures

For music that starts with an upbeat, set `pickup` to its length, for example `'q'`, `'8'`, `'q.'` or `'16 16'`. It
must be shorter than a full measure.

- The pickup is the first measure of every voice, and it is numbered measure 0, so measure 1 is the first full measure,
  as in printed music. Measure numbers in the app and in error messages follow this.
- The last measure is **not** shortened to balance the pickup. Write it as a full measure, with a rest if needed.

```ts
// 3/4 with a one-beat pickup: measures 0–4
const MELODY = 'D4/q | G4/q( A4 B4) | D5/h B4/q | A4/h.~ | A4/h r/q';
const BASS = 'r/q | G3/h. | G3/h. | D3/h. | D3/h r/q';
```

### Arrangement fields

`ArrangementSource` (in `src/music/compile.ts`) has these fields:

| Field | Meaning |
|---|---|
| `id` | Unique id. The convention is `<song-id>.<name>` for song arrangements, `lesson.<name>` for lesson music and `illus.<name>` for lesson illustrations. Compiled music is cached by id, so no two pieces of music may share one. |
| `title` | Title of the piece. For a song arrangement it must equal the song's `title`. |
| `arrangementTitle` | What this arrangement is, for example `'Melody with one left-hand note per measure'`. |
| `difficulty` | `1` First steps · `2` Beginner · `3` Late beginner · `4` Early intermediate · `5` Intermediate. |
| `key` | Major: `C G D A E F Bb Eb`. Minor: `Am Em Bm F#m C#m Dm Gm`. |
| `time` | `beats/value`, where the value is 2, 4 or 8, for example `'4/4'`, `'3/4'`, `'2/2'`, `'6/8'` or `'3/8'`. |
| `tempo` | Suggested tempo in beats per minute: more than 0, and at most 300. |
| `tempoBeat` | The beat that `tempo` counts: `'q'` (default), `'h'`, `'q.'` or `'8'`. Für Elise, in 3/8, counts eighths. |
| `pickup` | Optional upbeat length, as described above. |
| `staves` | One or two staves, as described above. |

## Validation

Compiling checks the music and stops with a `ContentError` that lists **every** problem, each with where it is:

```
Invalid musical content:
 - my-song.melody staff 1 voice 1 measure 2: rhythms add up to 1440 ticks but the measure needs 1920
```

`compileArrangement` checks that:

- every token can be read and every pitch is valid;
- durations are supported, each measure adds up exactly, and triplet groups are complete;
- each tie reaches a matching pitch and the last note isn't tied;
- markings are attached to a note or rest;
- finger numbers are 1–5, with one per pitch;
- all voices have the same number of measures;
- the key, time signature, tempo and pickup are valid.

The compiled result is then checked for structure:

- event ids are unique and events are in order;
- no note crosses a bar line;
- pitches are within the piano's range, and no chord repeats a pitch;
- no voice has gaps or overlaps, and every voice ends with the piece.

**Content tests** (`src/content/content.test.ts`, run by `npm run validate:content` and `npm test`) also check:

- the library has at least ten songs, three of them with two or more arrangements;
- song ids, arrangement ids and lesson ids are unique, and no two pieces of music share an id;
- each song has a title, composer, dates, work, year and description. `rights.composition` starts with "Public domain",
  `rights.arrangement` is filled in, and there is at least one reference with a label, a note and an `https` link;
- each arrangement:
  - has an id of the form `<song-id>.<name>`;
  - has a `source.id` equal to the arrangement id and a `source.title` equal to the song title;
  - has a label, an extent label, a learning note and at least one skill;
  - compiles without one voice striking a key that another is holding;
- there are six levels, and each lesson's `level` matches the level it is filed under;
- every inline lesson exercise and notation illustration compiles, also without held-key collisions;
- `{ arrangement: … }` references and `/songs/<id>` links point to songs and arrangements that exist;
- find-keys answers are on the visible keyboard, unless any octave is accepted.

If broken music reaches the app anyway, it doesn't crash. The page says that the arrangement or exercise could not be
loaded; the song page also gives the reason. The browser console logs the details.

Validation can't tell you whether the notes are *right*. Always:

- listen to the music in Listen mode and compare it with your source, measure by measure;
- look at the notation at all three music sizes (Settings → Display) and in a narrow window.

## Adding a song

### 1. Check the rights

A composition, a printed edition, a digital transcription and a recording each have their own rights.

- Use only compositions that are in the **public domain**, and say why in `rights.composition`: "Public domain –
  Brahms died in 1897."
- **Write the arrangement yourself.** Check it against a public-domain or freely licensed edition, and list that edition
  in `references` with an `https` link. In the `note`, say how you used it and under what licence. Don't copy engraving,
  editorial fingering or other editorial markings from an edition that is still protected.
- In `rights.arrangement`, describe what each version keeps, changes and leaves out: the key, the extent, simplified
  parts, ornaments. The Credits screen shows this next to the sources.

### 2. Create the file

Create `src/content/songs/my-song.ts`:

```ts
import { bothHands, rightHand } from '../curriculum/helpers';
import type { Song } from '../types';

const MELODY = 'D4/q | G4/q( A4 B4) | D5/h B4/q | A4/h.~ | A4/h r/q';
const BASS = 'r/q | G3/h. | G3/h. | D3/h. | D3/h r/q';
const META = { title: 'My Song', tempo: 90, difficulty: 2, key: 'G', time: '3/4', pickup: 'q' } as const;

export const mySong: Song = {
  id: 'my-song',
  title: 'My Song',
  composer: 'Composer Name',
  composerDates: '1800–1870',
  work: 'Full title of the original work, Op. 1 No. 1',
  year: '1850',
  about: 'A few sentences about the piece and its background.',
  rights: {
    composition: 'Public domain – the composer died in 1870.',
    arrangement: 'Arranged for MelodyPath: what each version keeps, changes and leaves out.',
    references: [
      {
        label: 'Mutopia Project – Composer Name, Work',
        url: 'https://www.mutopiaproject.org/…',
        note: 'A free public-domain edition, used to check every note.',
      },
    ],
  },
  variants: [
    {
      id: 'my-song.melody',
      label: 'Melody',
      extent: 'theme',
      extentLabel: 'main theme',
      skills: ['treble-clef', 'rhythm'],
      learningNote: 'What this version contains, what was changed, and what to listen for.',
      source: rightHand('my-song.melody', { ...META, arrangementTitle: 'Melody for the right hand' }, MELODY),
    },
    {
      id: 'my-song.hands',
      label: 'Hands together',
      extent: 'theme',
      extentLabel: 'main theme',
      skills: ['hands-together', 'bass-clef'],
      learningNote: 'The melody over one held bass note in each measure.',
      source: bothHands('my-song.hands', { ...META, arrangementTitle: 'Melody with a held bass' }, MELODY, BASS),
    },
  ],
};
```

- `extent` is `'excerpt'`, `'theme'` or `'complete'`. `extentLabel` says how much of the piece is included, for example
  "opening 12 measures" or "first section (16 measures)".
- `skills` drive the skill filter on the Songs screen and are listed on the song's page. The options are `note-finding`,
  `treble-clef`, `bass-clef`, `rhythm`, `left-hand`, `hands-together`, `chords`, `broken-chords`, `accidentals`,
  `expression` and `independence`. The skills on the Progress screen come from lessons, not songs.
- Variants should differ in a way that matters to a learner, such as one hand or two, or a simpler or fuller
  accompaniment. Give each a distinct `label`.

### 3. Register it

Import the song in `src/content/songs/index.ts` and add it to `SONGS`, which runs roughly from easiest to hardest.

### 4. Check it

1. Run `npm run validate:content`.
2. Run `npm run dev` and open Songs → your song.
3. Listen to every arrangement and compare it with your source.
4. Try Wait for me with each hand.
5. Check the Credits screen.

### Ids are permanent

Progress is stored by **arrangement id**, favourites by **song id**, and lesson results by **lesson id**. If you rename an
id that has been published, learners lose that progress. Corrections can keep their id. A substantially different
version should be a new arrangement with a new id.

## Adding a lesson

### 1. Place it

Add the lesson to the `lessons` array in `src/content/curriculum/levelN.ts`. The order of the array is the recommended
order: Home and Learn suggest the first lesson not yet completed. Lessons are never locked.

### 2. Fill in the fields

```ts
{
  id: 'l2-example',            // stable; progress is stored by this id
  level: 2,                    // must match the level file
  title: 'Example lesson',
  objective: 'What the learner will be able to do.',
  explanation: ['Short paragraph.', 'Another short paragraph.'],
  illustration: undefined,     // optional, see below
  demonstration: 'Listen plays the exercise at the suggested tempo.',
  exercise: { … },             // see below
  successCriteria: 'Play to the end with at least 70% of your key presses correct.',
  measured: 'The notes you play, in order. Timing is not checked in Wait for me.',
  notMeasured: undefined,      // optional: what is taught but not checked
  completion: 'Shown after passing, next to the real results.',
  skills: ['treble-clef'],     // shown on the lesson; counted under "Skills practised" on Progress
  minutes: 4,
  related: { text: 'The full song is waiting in Songs.', to: '/songs/ode-to-joy' }, // optional
}
```

`successCriteria`, `measured` and `notMeasured` are shown to the learner. Keep them consistent with the exercise's
`pass` rule, so that the app never claims to check something it doesn't.

### 3. Choose the exercise

**Find the keys**: the learner answers prompts by pressing keys.

```ts
exercise: {
  kind: 'find-keys',
  instructions: 'Read each prompt and press a matching key.',
  low: 48,          // visible keys, as MIDI numbers (60 = middle C)
  high: 72,
  labels: false,    // show note names on the keys?
  maxWrong: 3,      // pass: answer every prompt with at most 3 wrong keys in total
  prompts: [
    { text: 'Press middle C.', accept: [60] },
    { text: 'Press any C.', accept: [60], anyOctave: true },
  ],
},
```

**Play music**: in Wait for me, Rhythm or Section practice.

```ts
exercise: {
  kind: 'play',
  instructions: 'Play each highlighted note.',
  mode: 'wait',                    // 'wait' | 'rhythm' | 'section'
  pass: { minAccuracy: 0.7 },
  music: rightHand('lesson.l2-example', { title: 'Example', arrangementTitle: 'Right-hand exercise', tempo: 72 }, 'C4/q D4 E4 F4 | G4/w'),
},
```

- `music` is either inline music (written with the helpers, with an id such as `lesson.<name>`) or a song arrangement:
  `{ arrangement: 'ode-to-joy.melody' }`.
- `pass`:
  - Wait for me: `{ minAccuracy: 0.7 }`, the share of key presses that were correct, from 0 to 1.
  - Rhythm and Section: `{ minScore: 60 }`, a score out of 100.
- Optional settings:

  | Setting | Effect | Default |
  |---|---|---|
  | `hands` | `'both'`, `'right'` or `'left'` | the hands the music uses |
  | `tempoBpm` | exercise tempo | the music's tempo |
  | `repeats` | repetitions in Section practice | 4 |
  | `anyPitch: true` | rhythm tapping: any key counts and only timing is checked | off |
  | `hints: 'after-mistake'` | hides the target keys until a wrong note, for reading practice | targets shown |
  | `metronome` | metronome on or off | on for Rhythm and Section, off for Wait for me |

`src/engine/lessonPass.ts` applies the pass rules. A run counts only if it is:

- in the exercise's own mode;
- over the whole exercise;
- played with the required hands;
- for Rhythm and Section, at no less than 70% of the exercise tempo.

Then:

- **Wait for me** passes when the run is finished and accuracy is at least `minAccuracy`.
- **Rhythm** passes when the run is finished and the score is at least `minScore`.
- **Section** passes when the best complete repetition scores at least `minScore`.

Listening never counts. Learners may use Wait for me to learn the notes of a Rhythm or Section exercise (except rhythm
tapping, where the notes don't matter), but only runs in the exercise's own mode can pass it.

### 4. Add an illustration (optional)

```ts
illustration: { kind: 'keyboard', low: 48, high: 71, caption: '…', showLabels: false,
                marks: [{ midi: 60, label: 'C', tone: 'teal' }] },          // tone: 'teal' | 'amber' | 'indigo'
illustration: { kind: 'notation', caption: '…',
                music: rightHand('illus.my-example', { title: '…', arrangementTitle: '…', tempo: 72 }, 'C4/q D4 E4 F4 | G4/w') },
illustration: { kind: 'fingers', caption: 'Thumb is 1, little finger is 5.' },
```

### 5. Check it

Run `npm run validate:content`. Then open the lesson with `npm run dev` and pass it. Fail it on purpose as well, to
check that the feedback makes sense.

## Checklist

- [ ] The composition is in the public domain, and the arrangement was written for MelodyPath.
- [ ] Sources are listed with `https` links and notes on how they were used.
- [ ] `npm run validate:content` and `npm test` pass.
- [ ] You listened to the music and compared it with the source, measure by measure.
- [ ] The notation looks right at every music size and in a narrow window.
- [ ] Ids follow the conventions, and no published id was renamed.
- [ ] Lesson texts (`successCriteria`, `measured`, `notMeasured`) match what the exercise actually checks.
