# MelodyPath

Learn to play the piano step by step with classical melodies – in the browser, on an iPad or a computer.
There is no account, no subscription and no paid API. Everything runs on your device, and progress is stored only
in your browser.

MelodyPath is designed for adult beginners. Short lessons teach the keyboard, note reading and rhythm. You then
practise real public-domain pieces with sheet music that stays in step with the sound and the highlighted keys. Every
score comes from what you actually play.

## Features

- **Learn** – 6 levels and 31 lessons, from the groups of black keys and middle C to broken chords, the sustain pedal
  and hand independence. Each lesson has an explanation, a demonstration to listen to and an exercise. Exercises are
  finding keys, Wait for me, rhythm practice (with the notes, or tapping any key) and section practice. Each one is
  checked from your key presses.
- **Songs** – 11 classical pieces in 17 arrangements (listed below). The library has search, filters by difficulty,
  hands, skill and progress, and favourites.
- **Four practice modes**:
  - *Listen* – a demonstration, never scored.
  - *Wait for me* – the music waits until you play the right notes; timing is not scored.
  - *Rhythm practice* – each note is judged against the beat.
  - *Section practice* – repeats a range of measures and scores each repetition.

  You can choose both hands, right or left, change the tempo, pick the measures, and hear the other hand played for you.
- **Free play** – play anything and see the note or chord name, and where it sits on the staff. Nothing is scored.
- **Progress** – shows:
  - active practice time per day against a gentle daily goal;
  - lessons completed per level and skills practised;
  - results per song and recent sessions.

  Only active time counts: paused time is left out, and gaps without playing count for at most 30 seconds.
- **Offline** – after the first visit to a production build, the whole app works without a network: lessons, songs,
  notation fonts and sounds. It can be installed to the Home Screen or desktop.
- **Comfort and accessibility** – keyboard navigation, screen-reader labels, reduced motion and high contrast. There are
  three music sizes, and note names and finger numbers can be switched on or off.

## Playing: touch, computer keyboard or MIDI

| Input | Where | Details |
|---|---|---|
| On-screen piano | Everywhere (touch, pen or mouse) | Multi-touch chords and sliding across the keys. Arrow buttons shift the visible keys. |
| Computer keyboard | Browsers with a physical keyboard | `A S D F G H J K L ; '` are white keys starting on C, and `W E T Y U O P` are the black keys. `Z` / `X` move an octave down / up. The app reads physical key positions, so AZERTY and QWERTZ layouts work too. |
| MIDI keyboard (USB or Bluetooth) | Chrome and Edge on computers | Uses Web MIDI after you allow access. Velocity and the sustain pedal (CC64) shape the sound, but the pedal is not scored. |

Safari on iPad, iPhone and Mac does not support Web MIDI. The app detects this, explains it, and keeps the
other inputs working. There is no microphone input.

## Songs and arrangements

| Song | Composer | Arrangements (difficulty, extent) |
|---|---|---|
| Ode to Joy | Beethoven | **Melody** (First steps, first half of the theme) · **Hands together** (Beginner, complete theme) |
| Spring (The Four Seasons) | Vivaldi | **Theme** (Beginner, opening theme) |
| Brahms’ Lullaby | Brahms | **Melody** (Beginner) · **Hands together** (Beginner), first half of the verse |
| Canon in D | Pachelbel | **Easy** (Late beginner, main melody over the repeating bass) |
| Minuet in G | Christian Petzold | **Easy** (Late beginner, opening shortened to 8 measures) · **Fuller** (Early intermediate, first section) |
| The Blue Danube | Johann Strauss II | **Theme** (Late beginner, opening of Waltz No. 1) |
| Gymnopédie No. 1 | Satie | **Adapted** (Late beginner, opening 12 measures) |
| Für Elise | Beethoven | **Easy** (Late beginner, opening theme) · **Fuller** (Early intermediate, opening theme) |
| Prelude in C, BWV 846 | J. S. Bach | **Easy** (Late beginner, measures 1–19) · **Original** (Early intermediate, measures 1–19) |
| Prelude in E minor, Op. 28 No. 4 | Frédéric Chopin | **Easy** (Late beginner, complete prelude) · **Fuller** (Early intermediate, complete prelude) |
| Moonlight Sonata, 1st movement | Beethoven | **Adapted** (Early intermediate, opening 5 measures) |

All compositions are in the public domain. The arrangements were written for MelodyPath, and their notes were checked
against free editions:

- Mutopia Project editions for most pieces;
- a scan of the 1867 first edition for The Blue Danube;
- Wikipedia's music examples for Ode to Joy.

Some of these editions have a Creative Commons licence. For those, only the composer's notes were compared and nothing
from the edition was copied. The in-app **Credits** screen lists the sources for each piece and what the arrangements
change, such as the key, the extent, or ornaments left out.

## Running it

You need Node.js 20.19+ or 22.12+ and npm.

```sh
npm install
npm run dev        # development server at http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload. The offline service worker is not used in development. |
| `npm run build` | Type-checks, then builds the production app into `dist/`, including the offline service worker. |
| `npm run preview` | Serves `dist/` at http://localhost:4173. Use it to try offline mode and installing. |
| `npm test` | Unit, engine, state and content tests (Vitest). |
| `npm run validate:content` | Runs only the content checks: every song and lesson compiles and is consistent. |
| `npm run typecheck` / `npm run lint` | TypeScript / oxlint. |
| `npm run e2e` | Browser end-to-end check (see below). |
| `npm run icons` | Redraws the app icons and favicon in `public/`. |
| `npm run licenses` | Regenerates `public/third-party-licenses.txt`. |

### Browser end-to-end check

```sh
npm run e2e                          # build, then run every part
npm run e2e -- --skip-build          # reuse the existing dist/
npm run e2e -- --only journey,touch  # parts: journey, touch, midi, layout
npm run e2e -- --headed              # watch the browser
```

The check serves the production build and drives a browser already installed on the machine (Microsoft Edge, or else
Google Chrome) through `playwright-core`; nothing is downloaded. It covers four parts:

1. **Journey** – the first-run journey: onboarding, lesson one, a played lesson, progress surviving a reload, a song
   with tempo, hand, loop and favourite, exporting progress, and loading offline.
2. **Touch** – touch input on a simulated iPad.
3. **MIDI** – a browser without Web MIDI.
4. **Layout** – a layout audit of every main screen at six desktop and iPad sizes.

Screenshots and `report.json` are written to `e2e-screenshots/`. The iPad sizes are simulated in a desktop
browser, which is not the same as testing on a real iPad.

## Deploying and installing

Run `npm run build`, then upload the contents of `dist/` to any static web host. Paths are relative and screens use
hash URLs (`#/songs/fur-elise`), so it works from a sub-folder without any server rewrites. Serve it over HTTPS, because
the offline service worker and Web MIDI need a secure connection (`localhost` also counts as secure).

When a new version is deployed, the app downloads it in the background and then offers to reload. It never switches
by itself, and the offer is not shown during practice, lesson exercises or onboarding.

- **iPad**: open the site in Safari, tap Share, then *Add to Home Screen*. Open it once while online; after that it works
  offline. Landscape shows the most keys.
- **Computer (Chrome or Edge)**: use the install button in the address bar.

## Your data

Everything is stored in one `localStorage` entry, `pianosteps.state`. It holds a versioned and validated record of
progress, practice sessions, favourites and settings.

- **Settings → Your data** lets you export it to a JSON file, import it on another device, or reset it.
- Imports are checked strictly and rejected as a whole if they are malformed.
- Nothing is sent to any server, and the app makes no requests to other sites.
- Safari may remove data for websites that haven’t been opened for a few weeks. Adding the app to the Home Screen and
  exporting now and then keeps progress safe.

## Project structure

```
src/
  music/       canonical Arrangement model, the authoring notation compiler, pitch and timeline helpers
  content/     songs/ (one file per song), curriculum/ (one file per level), credits, content tests
  engine/      practice session state machine and evaluators: Wait for me, rhythm, find-keys, lesson pass rules, active time
  audio/       Web Audio piano synthesizer, metronome and look-ahead transport
  input/       input hub and sound routing, computer keyboard and Web MIDI adapters
  notation/    VexFlow rendering (bundled font), highlights and cursor, plain-text version of the score
  state/       persisted store, schema validation, import/export
  components/  UI components (piano keyboard, score view, practice toolbar …)
  pages/       screens
  lib/         router, PWA status, progress summaries and helpers
  styles/      CSS with design tokens in CSS variables
scripts/       e2e check, icon generator, licence collector
docs/          CONTENT_GUIDE.md
```

## Adding songs and lessons

Songs and lessons are data. Adding one doesn't involve the player, the evaluators or the notation code. See
[docs/CONTENT_GUIDE.md](docs/CONTENT_GUIDE.md) for the music notation used in content files, the validation rules, and
step-by-step instructions.

## Known limitations

- **No microphone input.** Play with touch, the computer keyboard or a MIDI keyboard.
- **No Web MIDI on iPad or in Safari.** This is a browser limitation; touch and keyboard input work.
- **Only pitch and timing are scored.** Dynamics, pedalling and phrasing are explained, but they are not marked in the
  scores or assessed. Wait for me scores notes but not timing.
- **The piano sound is synthesised** with Web Audio, not sampled from a real piano.
- **Practice time includes Listen mode.** Listening counts as active practice time, but it never counts as playing
  a song through or as passing a lesson.
- **No real-device testing yet.** iPad layouts were checked at simulated sizes in a desktop browser, not on a real iPad.
- **Large first download.** The JavaScript bundle is about 1.2 MB (about 550 KB compressed), mostly the notation
  library. It is cached for offline use after the first visit.

## Licences

The app's code, lessons, arrangements, icons and sounds were made for MelodyPath. Third-party software and fonts
(React, VexFlow, and the Bravura and Academico fonts) are listed with their licences in
`public/third-party-licenses.txt`, which the app also serves.
