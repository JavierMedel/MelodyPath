# MelodyPath — Complete Piano Learning Web App Build Prompt

You are a senior full-stack engineer, piano educator, music software developer, accessibility specialist, and product designer.

Build a complete, polished piano-learning web application called **MelodyPath**.

Work autonomously through implementation, debugging, and verification. Make sensible decisions where details are missing. Do not stop after planning, creating a landing page, or building a visual prototype. Deliver a usable application with real lessons, playable music, working controls, and persistent progress.

## 1. Product vision

Create an affordable, independent alternative to subscription piano-learning apps, inspired by the general concept of guided piano education.

The primary user is an adult beginner who has used Simply Piano before but cannot afford an ongoing subscription. They own an iPad and may also use a Mac or another computer.

The experience should make this promise:

“Learn piano step by step, practise at your own pace, and play classical melodies you recognize.”

Create an original product identity, visual design, interface, lesson wording, and curriculum. Do not copy Simply Piano’s branding, artwork, proprietary arrangements, screens, or lesson content.

The application must be useful without subscriptions, paid APIs, accounts, or an external backend.

Prioritize:

1. A complete beginner learning experience.
2. A functional practice player.
3. Memorable classical melodies.
4. Clear progression through levels.
5. Excellent touch interaction on iPad.
6. Honest feedback and transparent device capabilities.
7. A structure that supports future expansion.

## 2. Working approach

Inspect the existing project before changing it. Follow applicable repository instructions and preserve established conventions.

If starting from an empty project, use:

- React with TypeScript.
- Vite.
- A maintainable styling approach using CSS variables.
- A small routing solution where useful.
- Browser storage for progress.
- Web Audio for sound.
- A suitable notation library such as VexFlow or OpenSheetMusicDisplay, after checking its current documentation.

Use the existing stack when a suitable application already exists.

Prefer a small number of well-supported dependencies. Check current official documentation for browser APIs and dependency versions when internet access is available.

Do not make the core application depend on remote music downloads or a paid service.

Use a single canonical musical data model for notation, playback, practice targets, and scoring.

Build in vertical slices so that a user can complete an actual lesson early, then expand and refine.

If the environment limits execution or network access, continue with the strongest self-contained implementation possible and report the exact limitation.

## 3. Scope and honesty

Implement essential functionality completely before adding optional complexity.

Do not create:

- Fake working buttons.
- Fabricated microphone detection.
- Random lesson scores.
- Invented progress.
- Song cards that all open the same melody.
- Empty learning levels.
- Decorative charts without underlying data.
- A simulated MIDI connection presented as real.
- A “listening” animation unless actual audio processing is running.
- A claim that the app has been tested on an iPad unless it actually has.

A clearly labeled demonstration mode is acceptable, but it must never be confused with evaluated practice.

If something is unavailable, explain it plainly in the interface and provide a working alternative.

## 4. Visual direction

Create a warm, elegant, approachable music-learning application.

Design language:

- Warm ivory background.
- Deep navy text.
- Muted teal primary actions.
- Restrained amber highlights for achievements.
- Clean cards with subtle borders.
- Generous spacing.
- Clear typography.
- Distinctive piano and sheet-music presentation.
- Gentle animations that support learning.

Avoid excessive gradients, glowing effects, clutter, tiny controls, and childish decoration.

Use a consistent spacing and typography system.

Make the application look polished in both portrait and landscape. Give the practice workspace the most visual attention.

Design the main navigation around:

- Home.
- Learn.
- Songs.
- Progress.
- Settings.

On a wider display, use a sidebar or similarly efficient layout. On an iPad, keep the navigation compact and preserve room for the score and keyboard.

Use real interface text, not lorem ipsum.

## 5. First-run experience

Provide a short onboarding flow:

1. Welcome.
2. Experience level:
   - Complete beginner.
   - Know a few notes.
   - Returning learner.
3. Preferred input:
   - Touchscreen piano.
   - Computer keyboard.
   - Connected MIDI keyboard, when supported.
   - Microphone practice, only if implemented and supported.
4. Daily goal:
   - 5 minutes.
   - 10 minutes.
   - 20 minutes.
5. Optional sound check.

Allow onboarding to be skipped and revisited.

Do not require microphone permission during onboarding. Ask only when the user explicitly starts microphone practice.

Do not require an account.

Explain that touchscreen practice can help with notes and rhythm, while physical-keyboard technique needs a real instrument.

After onboarding, lead directly into a short first lesson.

## 6. Home screen

Include:

- A welcoming heading.
- A prominent “Continue learning” action.
- Current level and completed lessons.
- Daily practice progress based on actual recorded practice time.
- A recommended next lesson.
- A recently practised song.
- A simple weekly activity view.
- A quick “Free play” action.

A new user should see meaningful empty states and a clear first action.

Keep the screen focused. Avoid showing every metric at once.

## 7. Learning curriculum

Provide six visible learning levels with short, structured lessons.

Each level must have real playable exercises and explanatory content. A manageable starting target is four lessons per level.

### Level 1: Find your first notes

Teach:

- Groups of two and three black keys.
- Finding C and middle C.
- Finger numbers.
- C–D–E–F–G.
- Simple steady pulses.

Include:

- Find-the-note exercises.
- Short right-hand patterns.
- A very easy Ode to Joy excerpt.

### Level 2: Read and keep time

Teach:

- Basic treble-clef reading.
- Quarter, half, and whole notes.
- Simple rests.
- Bar lines.
- A 4/4 time signature.

Include:

- Rhythm exercises.
- Short reading exercises.
- A beginner Brahms’ Lullaby or Vivaldi Spring theme.

### Level 3: Introduce the left hand

Teach:

- Basic bass-clef reading.
- Left-hand note identification.
- Single bass notes.
- Alternating hands.
- Simple coordination.

Include:

- Left-hand exercises.
- Alternating-hand exercises.
- A simplified Minuet in G Major excerpt.

Attribute Minuet in G Major BWV Anh. 114 to Christian Petzold.

### Level 4: Play hands together

Teach:

- Basic intervals.
- Simple blocked chords.
- Melody with accompaniment.
- Slow hands-together practice.
- C, F, and G chord shapes.

Include:

- Chord exercises.
- Coordination exercises.
- Simplified Canon in D or Blue Danube material.

### Level 5: Add musical expression

Teach:

- Dynamics.
- Legato and staccato.
- Simple phrasing.
- Broken chords.
- Listening for balance between hands.

Include:

- Expressive playback examples.
- Simplified Für Elise.
- A manageable adapted Satie excerpt.

Do not claim to assess dynamics or articulation accurately from touchscreen input. Distinguish concepts taught from skills the app can measure.

### Level 6: Develop independence

Teach:

- More varied rhythms.
- Longer phrases.
- Independent hands.
- A gentle introduction to pedal concepts.
- How to practise a difficult passage.

Include:

- Longer practice sequences.
- Adapted Moonlight Sonata material.
- An approachable arrangement or excerpt from a more demanding classical piece.

Do not describe completion as mastery of piano or equate simplified arrangements with original concert difficulty.

For every lesson, define:

- Title.
- Learning objective.
- Short explanation.
- Demonstration.
- Playable exercise.
- Success criteria.
- Encouraging completion feedback.
- A sensible next step.

Keep instruction clear and suitable for adults.

Allow free exploration of lessons. Recommend an order without forcing users through unnecessary locks.

## 8. Classical song library

Include at least ten genuinely different, playable classical arrangements or excerpts:

1. Ode to Joy — Beethoven.
2. Für Elise — Beethoven.
3. Moonlight Sonata, first movement — Beethoven.
4. Minuet in G Major BWV Anh. 114 — Christian Petzold.
5. Canon in D — Pachelbel.
6. Spring, recognizable theme — Vivaldi.
7. Brahms’ Lullaby — Brahms.
8. The Blue Danube, recognizable theme — Johann Strauss II.
9. Gymnopédie No. 1 — Erik Satie.
10. Prelude in C Major BWV 846 — J. S. Bach.

An additional carefully sourced Chopin or Debussy piece is welcome after the core library works.

These should be pedagogically useful excerpts, generally around 8–16 measures where appropriate, rather than token sequences of a few notes.

For at least three songs, provide two meaningfully different difficulty variants.

Difficulty must reflect the arrangement actually included.

Each song must include:

- Stable ID.
- Title.
- Composer.
- Arrangement title.
- Difficulty.
- Skills practised.
- Key signature.
- Time signature.
- Suggested tempo.
- Estimated duration derived from the musical data.
- Available hands.
- Measure count.
- Source and rights metadata.
- Whether it is an excerpt or complete piece.
- A short learning note.

Song library controls:

- Search by title or composer.
- Filter by difficulty.
- Filter by skill.
- Filter by available hands.
- Favourites.
- Completion status.
- Sort by title or difficulty.

Clearly label arrangements such as:

“Beginner arrangement · opening excerpt.”

Do not imply that a simplified passage is the full original work.

## 9. Music sourcing and rights

Preferred sources to investigate:

- Mutopia Project: https://www.mutopiaproject.org/
- IMSLP: https://imslp.org/
- OpenScore collections: https://fourscoreandmore.org/openscore/

Check the specific file and licence before reusing material.

Distinguish:

- The original composition.
- A later arrangement or edition.
- A digital transcription.
- A sound recording.

Do not assume that every file associated with an old composer is freely reusable.

Prefer verified public-domain or CC0 material. Where using CC BY or CC BY-SA, preserve the required attribution, licence links, modification notices, and applicable sharing obligations for the musical material.

Record sources and credits in a dedicated application screen and data file.

Do not fabricate source URLs, licence claims, arranger names, or provenance.

If external sources are unavailable, prepare original educational arrangements of compositions whose public-domain status has been checked for the intended release context. Label the new arrangement accurately. If rights cannot be verified, omit that asset and report the gap.

Do not take arrangements or recordings from Simply Piano.

Generate playback from symbolic note data using an appropriately licensed synthesized sound or bundled sound asset. Do not embed arbitrary commercial recordings.

Music data should ship with the app so the first lesson remains usable without runtime access to a third-party music site.

## 10. Canonical musical data model

Use a typed representation that supports:

- Composition and arrangement metadata.
- Tempo.
- Time signature.
- Key signature.
- Measures.
- Notes and rests.
- Chords.
- Hand assignment.
- Voices.
- Duration.
- Onset.
- Ties where needed.
- Optional fingering.
- Optional expressive markings.

Represent musical time using integer ticks with a documented resolution, or another precise representation that avoids accumulated floating-point drift.

Store pitches as MIDI numbers with notation spelling where required. Preserve enharmonic spelling for the displayed key.

Represent simultaneous notes as simultaneous events. Do not flatten chords into an arbitrary sequence.

Keep left- and right-hand events distinguishable.

Add validation for:

- Valid pitches and durations.
- Positive tempo.
- Measure boundaries.
- Consistent IDs.
- Appropriate event timing.
- Known song references.
- Required source metadata.

Prefer musical content as data rather than scattered hard-coded JSX.

If importing MusicXML or MIDI, implement a clear conversion boundary. Do not claim a universal importer if only a narrow subset is supported.

## 11. Practice workspace

This is the core of the app.

Include:

- Song or lesson title.
- Arrangement difficulty.
- Current mode and input source.
- Readable sheet music.
- Current note or chord highlighting.
- Clear playback cursor.
- On-screen piano.
- Play, pause, resume, and restart.
- Count-in.
- Tempo adjustment.
- Metronome.
- Hand selection.
- Loop controls.
- Sound controls.
- Practice feedback.
- Exit and resume behaviour.

Use notation that preserves rhythms, rests, measures, and both staves where needed. Do not replace sheet music with a row of letter names.

Optional note labels may supplement the notation.

Make the active measure easy to follow without distracting jumps.

Highlight notation and keyboard keys from the same musical event data.

Distinguish:

- Expected notes.
- Notes played by the learner.
- Notes played by the demonstration.

Do not score demonstration playback as user input.

## 12. Practice modes

### Listen

Play the selected arrangement with synchronized notation and keyboard highlights.

No learner score.

### Wait for me

Pause progression until the learner plays the expected note or chord.

For chords, collect required notes within a documented grouping window. Make this tolerant enough for beginner playing.

Allow notes to be released and retried.

Wrong notes should provide gentle feedback without silently advancing.

Timing is not evaluated in this mode.

### Rhythm practice

Run against a fixed timeline and evaluate learner note onsets.

Keep the timeline stable when mistakes occur.

Make timing tolerance appropriate to the tempo and show the chosen tolerance or difficulty setting.

### Section practice

Select a measure range and repeat it.

Support:

- Short count-in.
- Hand selection.
- Slower tempo.
- Optional pause between repetitions.

### Free play

Let the user play notes without a score or lesson target.

Show note names and optionally the corresponding staff position.

No invented skill assessment.

## 13. Playback and audio engineering

Use the audio clock for accurate scheduling.

Do not rely on a basic setInterval as the authoritative musical clock.

Implement a short scheduling lookahead or a suitable audio scheduling library.

Ensure:

- Audio starts after an explicit user gesture.
- AudioContext can be resumed when suspended.
- Pausing cancels scheduled future playback.
- Restarting resets the cursor and evaluation state.
- Leaving the player stops sound.
- Tempo changes are applied consistently.
- Chord notes sound together.
- Sustained notes release correctly.
- Repeated notes retrigger correctly.
- There are no stuck notes after input loss.
- Switching tabs or backgrounding the app is handled safely.
- Metronome and instrument volumes are separate.

A clean synthesized piano-like sound is acceptable. A licensed piano sample set is preferable if it can be bundled reliably.

Avoid clipping and excessive volume.

Provide a visible mute control.

## 14. Input options

### Touchscreen keyboard

This is essential.

Support:

- Pointer events.
- Multiple simultaneous touches.
- Correct black-key hit areas.
- Press and release states.
- Sliding or moving off a key without leaving it stuck.
- Pointer cancellation.
- Sustain behaviour only if deliberately implemented.
- An octave or keyboard-range control.

Do not squeeze 88 tiny keys onto an iPad.

Show a useful range that can fit the arrangement. Clearly indicate octave and middle C.

Prevent unwanted page scrolling only inside the interactive keyboard region.

### Computer keyboard

Provide a documented keyboard mapping.

Include:

- Visible mapping hints.
- Note-on and note-off.
- Repeat-key suppression.
- Chord support where the hardware allows.
- Prevention of stuck notes after window blur.

Disable note shortcuts while typing in search fields or other text inputs.

### MIDI keyboard

Use actual feature detection.

When supported:

- Request access after a user action.
- List available inputs.
- Allow device selection.
- Handle note-on and note-off.
- Treat note-on with zero velocity as note-off.
- Handle disconnects.
- Clear active notes when the device changes.
- Account for overlapping same-pitch notes if relevant.
- Provide clear connection status.

Do not assume Web MIDI is available on Safari or iPadOS. Check current support where possible and always detect it at runtime.

Unsupported devices should show a concise explanation and offer touchscreen practice.

### Microphone

Treat microphone detection as an optional enhancement after the core works.

If implemented, limit the first version to monophonic pitch practice.

Include:

- Permission handling.
- Actual audio processing.
- Pitch-confidence threshold.
- Silence/noise handling.
- Stable pitch confirmation.
- Microphone stop control.
- Cleanup of audio tracks.
- Clear active-listening indicator.

Explain that microphone mode may struggle with chords, background noise, and sound from the app itself.

Prevent self-generated demonstration audio from being scored as learner input. If necessary, disable accompaniment during microphone evaluation.

Never advertise polyphonic recognition unless it is actually implemented and verified.

If a reliable microphone mode cannot be completed, leave it out of the primary workflow and document it as future work.

## 15. Scoring and feedback

Scores must come from learner input events.

Separate:

- Pitch correctness.
- Timing accuracy, when applicable.
- Completion.
- Practice time.

For rhythm mode, match inputs to expected events within a defined time window. Each expected note can only be credited once.

Avoid rewarding unlimited random key presses.

Handle:

- Missing notes.
- Wrong notes.
- Extra notes.
- Chords.
- Repeated pitches.
- Left- or right-hand filtering.
- Looped sections.
- Paused sessions.
- Tempo changes.

Use a documented scoring formula.

In Wait for me mode, show accuracy or attempts without a misleading rhythm score.

If the user only listens, show “Listening session” with no playing score.

Completion feedback should be specific and encouraging, for example:

“You completed the right-hand melody. Measures 5–6 needed a few extra attempts.”

Only make that statement if the data supports it.

Suggest a useful next action:

- Retry the difficult section.
- Slow down.
- Practise one hand.
- Continue to the next lesson.

Avoid unsupported praise such as “Your technique is perfect.”

## 16. Progress and persistence

Persist:

- Onboarding choices.
- Lesson completion.
- Song progress by arrangement and mode.
- Best relevant scores.
- Recent sessions.
- Favourites.
- Daily goal.
- Audio and display settings.
- Last practice position where sensible.

Count active practice time accurately. Exclude paused or idle time.

Store dates consistently and display activity using the user’s local date.

Use versioned storage with defensive parsing and a recovery path for invalid data.

Provide:

- Export progress as JSON.
- Import progress with validation.
- Reset progress with confirmation.
- Clear explanation that progress is stored on this device.
- No promise of cross-device synchronization.

Never send practice recordings or progress to an external service by default.

## 17. Progress screen

Show:

- Completed lessons.
- Current learning level.
- Practised songs.
- Total active practice time.
- Weekly activity.
- Skill categories based on completed exercises.
- Recent session history.

Prefer simple, understandable displays.

Do not fabricate percentile rankings or imply a scientifically validated proficiency measurement.

Use supportive wording around missed practice days.

## 18. Settings and accessibility

Settings should include:

- Daily goal.
- Instrument volume.
- Metronome volume.
- Default practice mode.
- Count-in preference.
- Note labels.
- Optional finger numbers where available.
- Reduced motion.
- Display size or notation zoom.
- Input selection.
- Export/import/reset controls.
- Music credits.

Accessibility requirements:

- Semantic controls.
- Accessible names.
- Visible keyboard focus.
- Sufficient contrast.
- Touch targets around 44 CSS pixels or larger.
- Feedback that does not rely only on colour.
- Reduced-motion support.
- No forced autoplay.
- Understandable status announcements without excessive screen-reader noise.

If notation is rendered in SVG or canvas, provide a useful text representation of the current exercise.

## 19. iPad and responsive behaviour

Design specifically for an iPad used on a stand beside a keyboard.

Landscape:

- Score above the keyboard.
- Controls within easy reach.
- Enough vertical space to read the active phrase.

Portrait:

- A usable compact layout.
- Clear notation zoom or navigation.
- An optional suggestion to rotate for more room.

Handle:

- Safe-area insets.
- Dynamic viewport height.
- Touch scrolling.
- Browser toolbar changes.
- Orientation changes.
- Audio interruption.
- Background/resume behaviour.

Do not disable browser zoom globally.

Do not require fullscreen mode.

The same application must also work on desktop and remain usable on a small mobile screen.

## 20. Offline and installable behaviour

If feasible after the core works, add progressive web app support:

- Web manifest.
- Original app icons.
- App-shell caching.
- Bundled lesson and music availability offline.
- A clear update strategy.

Only advertise offline functionality after verifying it.

Explain iPad home-screen installation using current platform instructions, if included.

Do not let a stale service worker hide new application updates or break development.

## 21. Architecture and maintainability

Keep sensible boundaries between:

- Musical content.
- Curriculum.
- Audio engine.
- Input adapters.
- Evaluation engine.
- Session state.
- Persistence.
- Notation rendering.
- UI components.

Avoid one enormous component.

Keep session state transitions explicit:

- Ready.
- Count-in.
- Playing.
- Paused.
- Completed.

Handle mode changes without leaking scheduled audio or old listeners.

Use typed interfaces for input events and expected musical events.

Make it straightforward to add another song by adding data and metadata, without editing the player engine.

Document content entry and arrangement validation.

## 22. Verification

Run the checks available in the environment.

At minimum:

- Type checking.
- Production build.
- Relevant linting, if configured.
- Focused tests for musical timing, event matching, progress calculations, and persistence validation.

Meaningful tests should cover:

1. A wrong note does not advance Wait for me mode.
2. A correct chord advances only after its required notes are collected.
3. Demonstration playback never increases the learner’s score.
4. One input cannot score the same expected event repeatedly.
5. Pausing excludes paused time from practice duration.
6. Restart clears previous attempt state.
7. Right-hand mode excludes left-hand targets.
8. Looping restarts at the correct musical position.
9. Invalid imported progress is rejected safely.
10. Unsupported MIDI does not crash the app.

If browser automation is available, verify an actual first-run journey:

- Open the app.
- Complete or skip onboarding.
- Start lesson one.
- Play expected notes using a supported input.
- Complete the lesson.
- Confirm progress persists after reload.
- Open a song.
- Change tempo.
- Select a hand.
- Loop a section.
- Favourite the song.
- Export progress.

Inspect the interface at desktop, iPad portrait, and iPad landscape dimensions.

Check for:

- Overflow.
- Tiny controls.
- Overlapping keys.
- Unreadable notation.
- Blank routes.
- Console errors.
- Silent audio failures.
- Stuck notes.
- Missing assets.

Report simulated viewport checks separately from actual device testing.

## 23. Completion criteria

The application is ready when:

- A new user can start without creating an account.
- The first lesson works end to end.
- All six levels contain real exercises.
- At least ten distinct classical arrangements or excerpts are playable.
- At least three songs have two difficulty variants.
- Sheet music, playback, and target keys stay synchronized.
- Touchscreen input works.
- Desktop keyboard input works.
- MIDI is functional where supported and handled gracefully elsewhere.
- Listen, Wait for me, rhythm, and section practice work.
- Scores are based on actual learner input.
- Progress survives a reload.
- Credits accurately identify included musical material.
- The layout is usable at iPad dimensions.
- The production build passes.
- Known limitations are stated accurately.

If a requirement cannot be completed, do not disguise it with a mock. Complete the strongest working core, explain the precise gap, and distinguish implemented features from future work.

## 24. Final delivery

After implementing and verifying the application, provide:

1. A concise explanation of what works.
2. Instructions to run it.
3. A preview or deployment URL if the environment supports one.
4. The supported input modes and detected browser limitations.
5. The included songs and arrangement variants.
6. Tests and checks actually run.
7. Any unfinished or limited functionality.
8. Where to add songs and lessons.
9. Confirmation that the core requires no paid API or subscription.

Do not stop at a proposal. Build, inspect, debug, and finish the application within the environment’s capabilities.
