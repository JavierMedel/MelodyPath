#!/usr/bin/env node
/**
 * Browser end-to-end check of the production build: `npm run e2e`.
 *
 * Builds the app (unless --skip-build), serves dist/ with `vite preview` and
 * drives Microsoft Edge (or Google Chrome) through playwright-core:
 *
 *  1. journey – the first-run journey on a desktop viewport: onboarding →
 *     lesson one answered on the computer keyboard (with one deliberate wrong
 *     key) → a Wait-for-me lesson played by clicking the highlighted keys →
 *     reload and check that progress persisted → a song: arrangement,
 *     favourite, tempo, hand selection, a looped section and Listen →
 *     export progress → reload with the network switched off.
 *  2. touch – touchscreen input on a simulated iPad: a tap, a three-finger
 *     chord, a slide across the keys, a lesson played by tapping, and no stuck
 *     notes afterwards.
 *  3. midi – a browser without Web MIDI: the app explains it and keeps working.
 *  4. layout – every main route at desktop, laptop and iPad sizes: horizontal
 *     overflow, small touch targets, overlapping piano keys, notation size,
 *     blank routes, the rotate tip, console errors and missing assets.
 *
 * Screenshots and report.json are written to e2e-screenshots/. The viewports
 * are simulated in a desktop browser – this is not testing on real devices.
 *
 * Options:
 *   --skip-build        use the existing dist/ folder
 *   --headed            show the browser window
 *   --port <n>          preview server port (default 4173)
 *   --out <dir>         output folder (default e2e-screenshots)
 *   --channel <name>    msedge or chrome (default: msedge, then chrome)
 *   --only <parts>      comma-separated subset of journey,touch,midi,layout
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes(name);
const option = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const PORT = Number(option('--port', '4173'));
const BASE = `http://127.0.0.1:${PORT}/`;
const OUT = resolve(ROOT, option('--out', 'e2e-screenshots'));
const PARTS = option('--only', 'journey,touch,midi,layout')
  .split(',')
  .map((s) => s.trim());
const STORAGE_KEY = 'pianosteps.state';

const DESKTOP = { name: 'desktop', width: 1440, height: 900, touch: false };
const IPAD_PORTRAIT = { name: 'ipad-portrait', width: 820, height: 1180, touch: true };
const IPAD_LANDSCAPE = { name: 'ipad-landscape', width: 1180, height: 820, touch: true };
const VIEWPORTS = [
  DESKTOP,
  { name: 'laptop', width: 1280, height: 720, touch: false },
  IPAD_PORTRAIT,
  IPAD_LANDSCAPE,
  { name: 'ipad-small-portrait', width: 768, height: 1024, touch: true },
  { name: 'ipad-small-landscape', width: 1024, height: 768, touch: true },
];

const ROUTES = [
  { name: 'home', path: '/' },
  { name: 'learn', path: '/learn' },
  { name: 'lesson', path: '/learn/l1-find-c' },
  { name: 'exercise-find-keys', path: '/learn/l1-black-keys/exercise', keyboard: true },
  { name: 'exercise-play', path: '/learn/l1-fingers/exercise', score: true, keyboard: true, workspace: true },
  { name: 'exercise-level6', path: '/learn/l6-prelude/exercise', score: true, keyboard: true, workspace: true },
  { name: 'songs', path: '/songs' },
  { name: 'song', path: '/songs/fur-elise' },
  { name: 'practice-melody', path: '/practice/ode-to-joy.melody', score: true, keyboard: true, workspace: true },
  { name: 'practice-hands', path: '/practice/fur-elise.hands', score: true, keyboard: true, workspace: true },
  { name: 'practice-prelude', path: '/practice/prelude-in-c.original', score: true, keyboard: true, workspace: true },
  { name: 'free-play', path: '/free-play', keyboard: true },
  { name: 'progress', path: '/progress' },
  { name: 'settings', path: '/settings' },
  { name: 'credits', path: '/credits' },
  { name: 'welcome', path: '/welcome' },
  { name: 'not-found', path: '/no-such-page', expectTitle: 'Page not found' },
];

/** Lesson one ("Groups of two and three"): prompt → one accepted key. Update if the lesson changes. */
const LESSON_ONE_ANSWERS = {
  'Press any black key that belongs to a group of two.': 61,
  'Now press any black key in a group of three.': 66,
  'Press the left key of a group of two.': 61,
  'Press the right key of a group of two.': 63,
  'Press the middle key of a group of three.': 68,
  'Press the left key of a group of three.': 66,
  'Press the right key of a group of three.': 70,
};

/** Computer-keyboard layout of the app (src/input/computerKeyboard.ts): semitone offset → KeyboardEvent.code. */
const CODE_FOR_OFFSET = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ results */

const results = [];
const consoleProblems = [];
const assetProblems = [];
const externalRequests = new Set();
let offlinePhase = false;

function record(area, name, status, detail = '') {
  results.push({ area, name, status, detail });
  const mark = status === 'pass' ? 'PASS' : status === 'warn' ? 'WARN' : 'FAIL';
  console.log(`  ${mark}  ${name}${detail ? ` – ${detail}` : ''}`);
}
const check = (area, name, ok, detail) => record(area, name, ok ? 'pass' : 'fail', detail);
const warn = (area, name, detail) => record(area, name, 'warn', detail);

function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleProblems.push(`${label}: [${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleProblems.push(`${label}: [uncaught] ${e.message}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!/^(data|blob):/.test(u) && !u.startsWith(BASE)) externalRequests.add(u);
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    const reason = r.failure()?.errorText ?? 'failed';
    // Aborted requests are cancelled navigations and downloads, not missing files.
    if (/^(data|blob):/.test(u) || reason.includes('ERR_ABORTED')) return;
    assetProblems.push(`${label}: ${reason} ${u}${offlinePhase ? ' (while offline)' : ''}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) assetProblems.push(`${label}: HTTP ${r.status()} ${r.url()}`);
  });
}

/** Runs one part of a scenario; an exception fails that part (with a screenshot) and the run continues. */
async function phase(area, name, page, fn) {
  try {
    await fn();
  } catch (error) {
    const message = String(error?.message ?? error).split('\n')[0];
    record(area, name, 'fail', `stopped: ${message}`);
    if (page) await page.screenshot({ path: join(OUT, `error-${slug(area)}-${slug(name)}.png`) }).catch(() => {});
  }
}

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

/* ------------------------------------------------------------ build & serve */

function build() {
  console.log('Building the production bundle (npm run build) …');
  const r = spawnSync('npm run build', { cwd: ROOT, stdio: 'inherit', shell: true });
  if (r.status !== 0) {
    console.error('The build failed – fix it before running the browser checks.');
    process.exit(1);
  }
}

async function startServer() {
  const vite = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`vite preview exited:\n${log}`);
    try {
      const res = await fetch(BASE);
      if (res.ok) return child;
    } catch {
      // not listening yet
    }
    await sleep(250);
  }
  child.kill();
  throw new Error(`vite preview did not start on port ${PORT}:\n${log}`);
}

async function launchBrowser() {
  const requested = option('--channel', null);
  const channels = requested ? [requested] : ['msedge', 'chrome'];
  let lastError;
  for (const channel of channels) {
    try {
      const browser = await chromium.launch({ channel, headless: !hasFlag('--headed') });
      return { browser, channel };
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Could not start ${channels.join(' or ')}: ${lastError?.message?.split('\n')[0]}`);
}

/* ---------------------------------------------------------- browser helpers */

/** Init script: counts AudioContexts and started sound sources, to catch silent audio failures. */
function audioProbe() {
  const probe = { contexts: [], starts: 0 };
  Object.defineProperty(window, '__e2eAudio', { value: probe, configurable: true });
  const Native = window.AudioContext;
  if (typeof Native === 'function') {
    window.AudioContext = class extends Native {
      constructor(...args) {
        super(...args);
        probe.contexts.push(this);
      }
    };
  }
  const proto = window.AudioScheduledSourceNode?.prototype;
  if (proto) {
    const start = proto.start;
    proto.start = function (...args) {
      probe.starts += 1;
      return start.apply(this, args);
    };
  }
}

async function newContext(browser, vp, { initScripts = [] } = {}) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    hasTouch: vp.touch,
    isMobile: vp.touch,
    deviceScaleFactor: vp.touch ? 2 : 1,
    acceptDownloads: true,
  });
  await context.addInitScript(audioProbe);
  for (const script of initScripts) await context.addInitScript(script);
  return context;
}

const audioState = (page) =>
  page.evaluate(() => {
    const p = window.__e2eAudio;
    const ctx = p?.contexts[p.contexts.length - 1];
    return { contexts: p?.contexts.length ?? 0, state: ctx?.state ?? 'none', time: ctx?.currentTime ?? 0, starts: p?.starts ?? 0 };
  });

const readState = (page) =>
  page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, STORAGE_KEY);

/** Client-side navigation (same document, like following a link). */
async function go(page, path) {
  await page.evaluate((p) => {
    location.hash = p;
  }, path);
  await page.waitForFunction((p) => location.hash === `#${p}`, path);
  await page.waitForTimeout(300);
  await page.locator('h1').first().waitFor({ timeout: 10_000 });
}

async function skipOnboarding(page) {
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.waitForFunction(() => location.hash === '' || location.hash === '#/' || location.hash === '#');
  await page.locator('h1').first().waitFor();
}

/** Plays notes on the app's computer-keyboard piano, moving the octave with Z / X when needed. */
class KeyboardDriver {
  constructor(page) {
    this.page = page;
    this.base = 60;
  }

  /** The octave resets to middle C when the page loads. */
  reset() {
    this.base = 60;
  }

  async play(midis, holdMs = 70) {
    const lo = Math.min(...midis);
    const hi = Math.max(...midis);
    let want = this.base;
    while (lo < want) want -= 12;
    while (hi > want + 17) want += 12;
    if (lo < want) throw new Error(`notes ${midis.join(', ')} do not fit in one computer-keyboard octave`);
    while (this.base > want) {
      await this.page.keyboard.press('KeyZ');
      this.base -= 12;
    }
    while (this.base < want) {
      await this.page.keyboard.press('KeyX');
      this.base += 12;
    }
    const codes = midis.map((m) => CODE_FOR_OFFSET[m - this.base]);
    for (const code of codes) await this.page.keyboard.down(code);
    await this.page.waitForTimeout(holdMs);
    for (const code of codes) await this.page.keyboard.up(code);
  }
}

async function keyPoint(page, scope, midi) {
  const key = page.locator(`${scope} .piano-key[data-midi="${midi}"]`);
  await key.scrollIntoViewIfNeeded();
  const box = await key.boundingBox();
  if (!box) throw new Error(`key ${midi} is not visible`);
  const black = ((await key.getAttribute('class')) ?? '').includes(' black');
  // Aim low on white keys so the press cannot land on a neighbouring black key.
  return { x: box.x + box.width / 2, y: box.y + box.height * (black ? 0.55 : 0.85) };
}

/** Plays notes by clicking the on-screen keys with the mouse (one at a time). */
async function clickKeys(page, midis) {
  for (const midi of midis) {
    const p = await keyPoint(page, '.ws-keyboard', midi);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.waitForTimeout(60);
    await page.mouse.up();
  }
}

/** Plays notes by tapping the on-screen keys (one at a time). */
async function tapKeys(page, midis) {
  for (const midi of midis) {
    const p = await keyPoint(page, '.ws-keyboard', midi);
    await page.touchscreen.tap(p.x, p.y);
  }
}

/** Waits until Wait-for-me shows target keys (or the result). */
async function waitTargets(page) {
  const handle = await page.waitForFunction(
    () => {
      if (document.querySelector('.ws-result')) return { done: true };
      const keys = [...document.querySelectorAll('.ws-keyboard .piano-key.is-target')].map((k) => Number(k.dataset.midi));
      const m = /Step (\d+) of (\d+)/.exec(document.querySelector('.ws-transport .ws-live')?.textContent ?? '');
      return keys.length ? { done: false, keys, step: m ? Number(m[1]) : null, of: m ? Number(m[2]) : null } : null;
    },
    null,
    { timeout: 8000, polling: 50 },
  );
  return handle.jsonValue();
}

/** Plays Wait-for-me by reading the highlighted keys; stops at the result or after `maxSteps`. */
async function playWaitMode(page, play, maxSteps = 400) {
  const seen = [];
  let of = null;
  for (let n = 0; n < maxSteps; n++) {
    const t = await waitTargets(page);
    if (t.done) return { finished: true, seen, of };
    of ??= t.of;
    seen.push(t.keys);
    await play(t.keys);
    await page.waitForFunction(
      (prev) => {
        if (document.querySelector('.ws-result')) return true;
        const m = /Step (\d+) of/.exec(document.querySelector('.ws-transport .ws-live')?.textContent ?? '');
        return m !== null && Number(m[1]) !== prev;
      },
      t.step,
      { timeout: 5000, polling: 50 },
    );
  }
  const finished = (await page.locator('.ws-result').count()) > 0;
  return { finished, seen, of };
}

async function closeResult(page) {
  const panel = page.locator('.ws-result');
  await panel.waitFor({ timeout: 3000 }).catch(() => {});
  if ((await panel.count()) > 0) await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await panel.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
}

const stopRun = (page) => page.getByRole('button', { name: 'Stop and show the result' }).click();

/* --------------------------------------------------------------- 1. journey */

async function journey(browser) {
  const A = 'journey';
  console.log(`\n1. First-run journey (${DESKTOP.width}×${DESKTOP.height}, mouse and computer keyboard)`);
  const context = await newContext(browser, DESKTOP);
  const page = await context.newPage();
  watch(page, 'journey');
  const kb = new KeyboardDriver(page);
  const reload = async () => {
    await page.reload();
    kb.reset();
    await page.locator('h1').first().waitFor();
  };

  await phase(A, 'Onboarding', page, async () => {
    await page.goto(BASE);
    const welcome = page.getByRole('heading', { level: 1, name: 'Welcome to MelodyPath' });
    await welcome.waitFor({ timeout: 10_000 });
    check(A, 'Open the app: a first visit shows the welcome screen, no account needed', true);
    await page.screenshot({ path: join(OUT, 'journey-01-welcome.png') });
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByRole('radio', { name: /Complete beginner/ }).check();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('radio', { name: /Computer keyboard/ }).check();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('radio', { name: /10 minutes a day/ }).check();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Play a test sound' }).click();
    await page.getByText(/You should hear four rising notes|could not be started/).waitFor({ timeout: 5000 });
    await page.waitForTimeout(400);
    const heard = await page.getByText(/You should hear four rising notes/).isVisible();
    const audio = await audioState(page);
    check(A, 'Test sound plays (AudioContext running, notes scheduled)', heard && audio.state === 'running' && audio.starts > 0, `AudioContext ${audio.state}, ${audio.starts} sound sources started`);
    await page.getByRole('button', { name: 'Start the first lesson' }).click();
    await page.waitForFunction(() => location.hash === '#/learn/l1-black-keys');
    await page.locator('h1').first().waitFor();
    check(A, 'Complete onboarding: it leads to lesson one', true, await page.locator('h1').first().innerText());
  });

  await phase(A, 'Lesson one', page, async () => {
    await go(page, '/learn/l1-black-keys');
    await page.getByRole('link', { name: 'Start the exercise' }).click();
    await page.waitForFunction(() => location.hash === '#/learn/l1-black-keys/exercise');
    const meta = page.locator('.find-keys .prompt-meta');
    await meta.waitFor();
    const total = Number(/of (\d+)/.exec(await meta.innerText())?.[1] ?? 0);
    // One wrong key first: it must be counted and must not advance the prompt.
    await kb.play([60]);
    await page.locator('.ws-live .bad', { hasText: '1 wrong' }).waitFor({ timeout: 3000 });
    check(A, 'A wrong key is counted and does not advance the prompt', (await meta.innerText()).startsWith('Prompt 1 of'), await meta.innerText());
    for (let i = 0; i < total; i++) {
      const text = (await page.locator('.find-keys .prompt').first().innerText()).trim();
      const midi = LESSON_ONE_ANSWERS[text];
      if (midi === undefined) throw new Error(`unexpected prompt “${text}” – update LESSON_ONE_ANSWERS`);
      await kb.play([midi]);
      if (i < total - 1) await meta.filter({ hasText: `Prompt ${i + 2} of` }).waitFor({ timeout: 4000 });
    }
    const heading = page.locator('#find-keys-result');
    await heading.waitFor({ timeout: 4000 });
    const score = await page.locator('.result-score').innerText();
    check(A, `Play lesson one on the computer keyboard (${total} prompts)`, (await heading.innerText()) === 'Exercise passed', `${await heading.innerText()}: ${score}`);
    await page.screenshot({ path: join(OUT, 'journey-02-lesson-one-passed.png') });
    await page.waitForTimeout(600); // the store saves 400 ms after a change
    const saved = (await readState(page))?.progress?.lessons?.['l1-black-keys'];
    check(A, 'Lesson one is saved as completed', Boolean(saved?.completedAt), saved ? `attempts ${saved.attempts}, accuracy ${saved.bestAccuracy ?? saved.accuracy ?? '–'}` : 'no record');
  });

  await phase(A, 'Wait-for-me lesson', page, async () => {
    await go(page, '/learn/l1-fingers/exercise');
    await page.locator('.score-svg').waitFor({ timeout: 10_000 });
    const before = await audioState(page);
    await page.locator('.btn-play').click();
    const run = await playWaitMode(page, (midis) => clickKeys(page, midis));
    const after = await audioState(page);
    const extra = (await page.locator('.ws-result .result-extra').innerText().catch(() => '')).trim();
    check(A, 'Play a Wait-for-me lesson by clicking the highlighted keys', run.finished && run.seen.length === run.of, `${run.seen.length} of ${run.of} steps, one press each`);
    check(A, 'The lesson is passed and marked complete', /Lesson complete/.test(extra), extra.split('\n')[0]);
    check(A, 'Targets follow the music (C position, C4–G4)', run.seen.flat().every((m) => m >= 60 && m <= 67), `first targets ${run.seen.slice(0, 5).map((s) => s.join('+')).join(', ')} …`);
    check(A, 'The learner’s key presses make sound', after.starts > before.starts, `${after.starts - before.starts} sound sources started`);
    await page.screenshot({ path: join(OUT, 'journey-03-wait-lesson-result.png') });
  });

  await phase(A, 'Progress after reload', page, async () => {
    await page.waitForTimeout(600);
    await reload();
    await go(page, '/learn/l1-black-keys');
    const again = await page.getByRole('link', { name: 'Practise again' }).isVisible();
    const lessons = (await readState(page))?.progress?.lessons ?? {};
    const done = ['l1-black-keys', 'l1-fingers'].filter((id) => lessons[id]?.completedAt);
    check(A, 'Progress survives a reload', again && done.length === 2, `lesson page offers “Practise again”: ${again}; completed: ${done.join(', ') || 'none'}`);
  });

  await phase(A, 'Song', page, async () => {
    await go(page, '/songs');
    await page.getByRole('link', { name: /Ode to Joy/ }).first().click();
    await page.waitForFunction(() => location.hash.startsWith('#/songs/ode-to-joy'));
    await page.locator('h1').first().waitFor();
    check(A, 'Open a song from the library', (await page.locator('h1').first().innerText()).includes('Ode to Joy'));
    const arrangement = page.getByRole('radiogroup', { name: 'Arrangement' });
    await arrangement.getByRole('radio', { name: /Hands together/ }).click();
    check(A, 'Choose the two-hand arrangement', (await arrangement.getByRole('radio', { name: /Hands together/ }).getAttribute('aria-checked')) === 'true');
    const fav = page.locator('.song-header .fav-btn');
    await fav.click();
    await page.waitForTimeout(200);
    check(A, 'Favourite the song', (await fav.getAttribute('aria-pressed')) === 'true' && ((await fav.getAttribute('class')) ?? '').includes('is-on'));
    await page.screenshot({ path: join(OUT, 'journey-04-song.png'), fullPage: true });
    await page.locator('.variant-panel a.btn-primary').click();
    await page.waitForFunction(() => location.hash.startsWith('#/practice/ode-to-joy.hands'));
    await page.locator('.score-svg').waitFor({ timeout: 10_000 });
  });

  await phase(A, 'Tempo', page, async () => {
    const tempo = page.locator('.tempo-control output');
    const bpm = async () => parseInt(await tempo.innerText(), 10);
    const b0 = await bpm();
    await page.getByRole('button', { name: 'Faster' }).click();
    await page.getByRole('button', { name: 'Faster' }).click();
    const b1 = await bpm();
    await page.getByRole('button', { name: 'Slower' }).click();
    const b2 = await bpm();
    check(A, 'Change the tempo', b1 > b0 && b2 < b1 && b2 > b0, `${b0} → ${b1} → ${b2} BPM`);
  });

  const modes = page.getByRole('radiogroup', { name: 'Practice mode' });

  await phase(A, 'Hands', page, async () => {
    await modes.getByRole('radio', { name: 'Wait for me' }).click();
    // Both hands: the first step asks for the left hand's C3 together with the melody's E4.
    await page.locator('.btn-play').click();
    const both = await waitTargets(page);
    await stopRun(page);
    await closeResult(page);
    const hands = page.getByRole('radiogroup', { name: 'Hands' });
    await hands.getByRole('radio', { name: 'Right', exact: true }).click();
    const selected = (await hands.getByRole('radio', { name: 'Right', exact: true }).getAttribute('aria-checked')) === 'true';
    await page.locator('.btn-play').click();
    const right = await playWaitMode(page, (midis) => kb.play(midis), 6);
    const lowest = Math.min(...right.seen.flat());
    check(
      A,
      'Select a hand: Right hand asks only for right-hand notes',
      selected && both.keys.includes(48) && right.seen.length === 6 && lowest >= 55 && right.seen[0].join() === '64',
      `both hands, step 1: ${both.keys.join('+')}; right hand, steps 1–6: ${right.seen.map((s) => s.join('+')).join(', ')}`,
    );
    await stopRun(page);
    await closeResult(page);
  });

  await phase(A, 'Section loop', page, async () => {
    await modes.getByRole('radio', { name: 'Section practice' }).click();
    const rangeButton = page.locator('.ws-toolbar button[aria-haspopup="dialog"]').filter({ hasText: 'Measures' });
    const before = (await rangeButton.innerText()).replace(/\s+/g, ' ').trim();
    await rangeButton.click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('From').selectOption({ index: 2 });
    await dialog.getByLabel('To').selectOption({ index: 3 });
    const fromLabel = (await dialog.getByLabel('From').locator('option:checked').innerText()).trim();
    await dialog.getByRole('button', { name: 'Done' }).click();
    const after = (await rangeButton.innerText()).replace(/\s+/g, ' ').trim();
    check(A, 'Choose a section of the piece', after !== before, `${before} → ${after}`);
    // Log every status line so the first moment of the second repetition can be checked.
    await page.evaluate(() => {
      const el = document.querySelector('.ws-status-line');
      const log = [];
      window.__e2eStatus = log;
      const note = () => {
        const t = el?.textContent ?? '';
        if (log[log.length - 1] !== t) log.push(t);
      };
      note();
      if (el) new MutationObserver(note).observe(el, { subtree: true, childList: true, characterData: true });
    });
    const a0 = await audioState(page);
    await page.locator('.btn-play').click();
    await page.waitForFunction(() => (window.__e2eStatus ?? []).some((t) => /repetition 2/.test(t)), null, { timeout: 45_000 });
    const statuses = await page.evaluate(() => window.__e2eStatus);
    const firstOfSecond = statuses.find((t) => /repetition 2/.test(t)) ?? '';
    check(A, 'Loop a section: the repeat starts again at the beginning of the section', firstOfSecond.startsWith(fromLabel), `“${firstOfSecond}”, section starts at ${fromLabel}`);
    const a1 = await audioState(page);
    check(A, 'Section practice plays sound (count-in, metronome, other hand)', a1.state === 'running' && a1.starts > a0.starts, `AudioContext ${a1.state}, ${a1.starts - a0.starts} sound sources started`);
    await page.screenshot({ path: join(OUT, 'journey-05-section-loop.png') });
    await stopRun(page);
    await closeResult(page);
  });

  await phase(A, 'Listen', page, async () => {
    await modes.getByRole('radio', { name: 'Listen' }).click();
    const a0 = await audioState(page);
    await page.locator('.btn-play').click();
    // Sample which keys and which notes in the score are lit while the music plays.
    const samples = await page.evaluate(async () => {
      const out = [];
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 100));
        out.push({
          keys: document.querySelectorAll('.ws-keyboard .piano-key.is-demo').length,
          notes: document.querySelectorAll('.score-svg .is-demo').length,
        });
      }
      return out;
    });
    const a1 = await audioState(page);
    const lit = samples.filter((s) => s.keys > 0 || s.notes > 0);
    const together = lit.filter((s) => s.keys > 0 && s.notes > 0);
    check(A, 'Listen plays the music and lights the keys', a1.starts > a0.starts && lit.length > 0, `${a1.starts - a0.starts} sound sources started, keys lit in ${lit.length} of ${samples.length} samples`);
    check(A, 'Sheet music and keyboard highlight the same moments', lit.length > 0 && together.length >= lit.length * 0.8, `${together.length} of ${lit.length} lit samples show both`);
    await stopRun(page);
    await page.waitForTimeout(400);
    const stuck = await page.locator('.ws-keyboard .piano-key.is-demo, .ws-keyboard .piano-key.is-active').count();
    check(A, 'No keys stay lit after stopping playback', stuck === 0, `${stuck} lit`);
    await closeResult(page);
  });

  await phase(A, 'Export', page, async () => {
    await go(page, '/settings');
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10_000 }), page.getByRole('button', { name: 'Export progress' }).click()]);
    const file = join(OUT, download.suggestedFilename() || 'melodypath-backup.json');
    await download.saveAs(file);
    const backup = JSON.parse(readFileSync(file, 'utf8'));
    const lessons = backup?.data?.progress?.lessons ?? {};
    const favourites = backup?.data?.progress?.favourites ?? [];
    check(
      A,
      'Export progress as a file',
      Boolean(lessons['l1-black-keys']?.completedAt) && favourites.includes('ode-to-joy'),
      `${download.suggestedFilename()}: ${Object.keys(lessons).length} lesson records, favourites: ${favourites.join(', ')}`,
    );
  });

  await phase(A, 'Favourite after reload', page, async () => {
    await page.waitForTimeout(600);
    await reload();
    await go(page, '/songs/ode-to-joy');
    check(A, 'The favourite survives a reload', (await page.locator('.song-header .fav-btn').getAttribute('aria-pressed')) === 'true');
  });

  await phase('offline', 'Offline', page, async () => {
    const controlled = await page
      .waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    check('offline', 'The service worker is installed and controls the page', controlled);
    if (!controlled) return;
    await context.setOffline(true);
    offlinePhase = true;
    try {
      await reload();
      check('offline', 'The app reloads with the network switched off', (await page.title()).includes('MelodyPath'), await page.title());
      await go(page, '/practice/fur-elise.easy');
      await page.locator('.score-svg').waitFor({ timeout: 10_000 });
      check('offline', 'A song’s sheet music opens offline', true);
      await go(page, '/learn/l2-treble-staff');
      await go(page, '/credits');
      check('offline', 'Other pages open offline', (await page.locator('h1').first().innerText()).length > 0);
      await page.screenshot({ path: join(OUT, 'journey-06-offline.png') });
    } finally {
      await context.setOffline(false);
      offlinePhase = false;
    }
  });

  await context.close();
}

/* ----------------------------------------------------------------- 2. touch */

async function touch(browser) {
  const T = 'touch';
  console.log(`\n2. Touchscreen (simulated iPad ${IPAD_LANDSCAPE.width}×${IPAD_LANDSCAPE.height})`);
  const context = await newContext(browser, IPAD_LANDSCAPE);
  const page = await context.newPage();
  watch(page, 'touch');

  await phase(T, 'Free play', page, async () => {
    await page.goto(BASE);
    await skipOnboarding(page);
    await go(page, '/free-play');
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    check(T, 'The simulated iPad reports a touch (coarse) pointer', coarse);
    const c4 = await keyPoint(page, '.freeplay-kb', 60);
    await page.touchscreen.tap(c4.x, c4.y);
    await page.waitForTimeout(250);
    const label = (await page.locator('.freeplay-note .name').getAttribute('aria-label')) ?? '';
    check(T, 'Tap a key', /Last played/.test(label), label);

    const cdp = await context.newCDPSession(page);
    const e4 = await keyPoint(page, '.freeplay-kb', 64);
    const g4 = await keyPoint(page, '.freeplay-kb', 67);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: c4.x, y: c4.y, id: 1 },
        { x: e4.x, y: e4.y, id: 2 },
        { x: g4.x, y: g4.y, id: 3 },
      ],
    });
    await page.waitForTimeout(250);
    const held = await page.$$eval('.freeplay-kb .piano-key.is-active', (els) => els.map((e) => Number(e.dataset.midi)));
    const chordWhileHeld = await page.locator('.freeplay-note.is-chord').count();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
    const chordAfter = await page.locator('.freeplay-note.is-chord').count();
    const chordLabel = (await page.locator('.freeplay-note .name').getAttribute('aria-label')) ?? '';
    const stuckAfterChord = await page.locator('.freeplay-kb .piano-key.is-active').count();
    check(T, 'Three fingers play a chord', [60, 64, 67].every((m) => held.includes(m)) && chordWhileHeld > 0, `held: ${held.join(', ')}`);
    check(T, 'The chord stays on screen after the fingers lift', chordAfter > 0, chordLabel);

    // Slide from C4 to G4 without lifting the finger.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c4.x, y: c4.y, id: 1 }] });
    for (let i = 1; i <= 8; i++) {
      const x = c4.x + ((g4.x - c4.x) * i) / 8;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: c4.y, id: 1 }] });
      await page.waitForTimeout(30);
    }
    const sliding = await page.$$eval('.freeplay-kb .piano-key.is-active', (els) => els.map((e) => Number(e.dataset.midi)));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
    const stuckAfterSlide = await page.locator('.freeplay-kb .piano-key.is-active').count();
    check(T, 'Sliding a finger moves to the new key', sliding.length === 1 && sliding[0] === 67, `held at the end of the slide: ${sliding.join(', ') || 'none'}`);
    check(T, 'No stuck notes after lifting the fingers', stuckAfterChord === 0 && stuckAfterSlide === 0, `${stuckAfterChord} after the chord, ${stuckAfterSlide} after the slide`);
    const audio = await audioState(page);
    check(T, 'Touch input makes sound', audio.state === 'running' && audio.starts > 0, `AudioContext ${audio.state}, ${audio.starts} sound sources started`);
  });

  await phase(T, 'Lesson by touch', page, async () => {
    await go(page, '/learn/l1-fingers/exercise');
    await page.locator('.score-svg').waitFor({ timeout: 10_000 });
    await page.locator('.btn-play').tap();
    const run = await playWaitMode(page, (midis) => tapKeys(page, midis), 5);
    check(T, 'Play a Wait-for-me lesson by tapping the highlighted keys', run.seen.length === 5, `${run.seen.length} steps: ${run.seen.map((s) => s.join('+')).join(', ')}`);
    await stopRun(page);
    await closeResult(page);
  });

  await context.close();
}

/* ------------------------------------------------------------------ 3. midi */

async function noMidi(browser) {
  const M = 'midi';
  console.log('\n3. A browser without Web MIDI (as on iPad Safari)');
  const context = await newContext(browser, DESKTOP, {
    initScripts: [
      () => {
        delete Navigator.prototype.requestMIDIAccess;
      },
    ],
  });
  const page = await context.newPage();
  watch(page, 'no-midi');

  await phase(M, 'No Web MIDI', page, async () => {
    await page.goto(BASE);
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    const option = page.getByRole('radio', { name: /MIDI keyboard or digital piano/ });
    const explained = await page.getByText(/does not support Web MIDI/).first().isVisible();
    check(M, 'Onboarding disables the MIDI option and says why', (await option.isDisabled()) && explained);
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await page.locator('h1').first().waitFor();
    await go(page, '/settings');
    check(M, 'Settings explain that MIDI is unavailable', await page.getByText(/does not support Web MIDI/).first().isVisible());
    await go(page, '/learn/l1-fingers/exercise');
    await page.locator('.btn-play').click();
    const kb = new KeyboardDriver(page);
    const run = await playWaitMode(page, (midis) => kb.play(midis), 3);
    check(M, 'Lessons still work without MIDI (computer keyboard)', run.seen.length === 3);
    await stopRun(page);
    await closeResult(page);
  });

  await context.close();
}

/* ---------------------------------------------------------------- 4. layout */

/** Runs in the page: measures what a person would notice as broken. */
function auditPage({ touch }) {
  const describe = (el) => {
    const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 36);
    const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    return `${el.tagName.toLowerCase()}${cls}${name ? ` “${name}”` : ''}`;
  };
  const vw = document.documentElement.clientWidth;
  const out = {
    h1: document.querySelector('h1')?.textContent?.trim() ?? null,
    textLength: document.body.innerText.trim().length,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: vw,
    overflowing: [],
    small: [],
    pianos: [],
    notation: null,
    scoreError: Boolean(document.querySelector('.score-error')),
    rotateTip: /turn your device sideways/.test(document.body.innerText),
  };

  if (out.scrollWidth > vw + 1) {
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || (r.right <= vw + 1 && r.left >= -1)) continue;
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') {
          clipped = true;
          break;
        }
      }
      if (!clipped) out.overflowing.push(`${describe(el)} (${Math.round(r.left)}–${Math.round(r.right)} px)`);
      if (out.overflowing.length >= 6) break;
    }
  }

  const controls = document.querySelectorAll('button, a[href], [role="radio"], [role="switch"], select, input:not([type="hidden"]), summary');
  for (const el of controls) {
    if (el.closest('.piano') || el.closest('.visually-hidden')) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden') continue;
    // Links inside running text are exempt from target-size rules (WCAG 2.5.8).
    if (el.tagName === 'A' && cs.display === 'inline' && !el.classList.contains('btn')) continue;
    const target = el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox') && el.closest('label') ? el.closest('label') : el;
    const r = target.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    if (Math.min(w, h) < (touch ? 44 : 24)) out.small.push({ what: describe(target), w, h });
  }

  for (const piano of document.querySelectorAll('.piano')) {
    const rects = (sel) => [...piano.querySelectorAll(sel)].map((k) => k.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    const whites = rects('.piano-key.white');
    const blacks = rects('.piano-key.black');
    let overlaps = 0;
    // Neighbouring white keys share a 1px border (margin-right: -1px); anything more is a real overlap.
    for (const list of [whites, blacks]) for (let i = 1; i < list.length; i++) if (list[i].left < list[i - 1].right - 1.5) overlaps++;
    let misplaced = 0;
    for (const b of blacks) {
      const cx = (b.left + b.right) / 2;
      const onBoundary = whites.some((w) => Math.abs(w.right - cx) <= w.width * 0.3);
      if (!onBoundary || (whites.length > 0 && b.height >= whites[0].height)) misplaced++;
    }
    out.pianos.push({
      keys: whites.length + blacks.length,
      whiteWidth: whites.length ? Math.round(Math.min(...whites.map((w) => w.width))) : 0,
      blackWidth: blacks.length ? Math.round(Math.min(...blacks.map((b) => b.width))) : 0,
      whiteHeight: whites.length ? Math.round(whites[0].height) : 0,
      overlaps,
      misplaced,
    });
  }

  const svg = document.querySelector('.score-svg');
  if (svg) {
    const spaces = [];
    for (const stave of svg.querySelectorAll('.vf-stave')) {
      const ys = [...stave.querySelectorAll('path')]
        .map((p) => p.getBoundingClientRect())
        .filter((r) => r.height < 1.5 && r.width > 20)
        .map((r) => r.top)
        .sort((a, b) => a - b);
      if (ys.length >= 5) spaces.push((ys[4] - ys[0]) / 4);
    }
    const host = svg.closest('.ws-score') ?? svg.parentElement;
    out.notation = {
      staffSpace: spaces.length ? Math.round(Math.min(...spaces) * 10) / 10 : null,
      width: Math.round(svg.getBoundingClientRect().width),
      hostWidth: host ? host.clientWidth : null,
    };
  }
  return out;
}

async function layout(browser) {
  const L = 'layout';
  console.log('\n4. Layout audit (simulated viewports – not real devices)');
  mkdirSync(join(OUT, 'layout'), { recursive: true });
  const summary = [];
  for (const vp of VIEWPORTS) {
    const context = await newContext(browser, vp);
    const page = await context.newPage();
    watch(page, vp.name);
    const failures = [];
    const small = new Map();
    let narrowestWhite = Infinity;
    let smallestStaff = Infinity;
    await phase(L, `${vp.name} ${vp.width}×${vp.height}`, page, async () => {
      await page.goto(BASE);
      await skipOnboarding(page);
      for (const route of ROUTES) {
        await go(page, route.path);
        if (route.score) await page.locator('.score-svg').first().waitFor({ timeout: 10_000 }).catch(() => {});
        await page.waitForTimeout(350);
        const a = await page.evaluate(auditPage, { touch: vp.touch });
        await page.screenshot({ path: join(OUT, 'layout', `${vp.name}--${route.name}.png`), fullPage: !route.workspace });
        const where = route.name;
        if (!a.h1 || a.textLength < 40) failures.push(`${where}: blank or missing heading`);
        if (route.expectTitle && a.h1 !== route.expectTitle) failures.push(`${where}: expected “${route.expectTitle}”, got “${a.h1}”`);
        if (a.scrollWidth > a.viewportWidth + 1) failures.push(`${where}: page is ${a.scrollWidth - a.viewportWidth}px wider than the screen (${a.overflowing.join('; ') || 'source not found'})`);
        if (route.keyboard && a.pianos.length === 0) failures.push(`${where}: no piano keyboard`);
        for (const p of a.pianos) {
          if (p.overlaps || p.misplaced) failures.push(`${where}: ${p.overlaps} overlapping and ${p.misplaced} misplaced piano keys`);
          if (vp.touch && p.whiteWidth < 22) failures.push(`${where}: white keys only ${p.whiteWidth}px wide`);
          narrowestWhite = Math.min(narrowestWhite, p.whiteWidth);
        }
        if (route.score && !a.notation) failures.push(`${where}: no sheet music`);
        if (a.scoreError) failures.push(`${where}: the sheet music shows an error`);
        if (a.notation) {
          if (a.notation.staffSpace !== null) smallestStaff = Math.min(smallestStaff, a.notation.staffSpace);
          if (a.notation.staffSpace !== null && a.notation.staffSpace < 7) failures.push(`${where}: staff lines only ${a.notation.staffSpace}px apart`);
          if (a.notation.hostWidth !== null && a.notation.width > a.notation.hostWidth + 1) failures.push(`${where}: sheet music ${a.notation.width}px is wider than its ${a.notation.hostWidth}px area`);
        }
        if (route.workspace && vp.touch) {
          const portrait = vp.height > vp.width;
          if (a.rotateTip !== portrait) failures.push(`${where}: rotate tip ${a.rotateTip ? 'shown in landscape' : 'missing in portrait'}`);
        }
        for (const s of a.small) {
          const minSide = Math.min(s.w, s.h);
          if (minSide < 24) failures.push(`${where}: control too small to tap or click – ${s.what} ${s.w}×${s.h}px`);
          else {
            const entry = small.get(s.what) ?? { w: s.w, h: s.h, routes: [] };
            entry.routes.push(where);
            small.set(s.what, entry);
          }
        }
      }
      check(L, `${vp.name} ${vp.width}×${vp.height}: ${ROUTES.length} routes`, failures.length === 0, failures.length ? `\n      - ${failures.join('\n      - ')}` : `white keys ≥ ${narrowestWhite}px, staff spaces ≥ ${smallestStaff}px`);
      if (small.size > 0) {
        const list = [...small.entries()].map(([what, e]) => `${what} ${e.w}×${e.h}px (${e.routes.length} page${e.routes.length === 1 ? '' : 's'})`);
        warn(L, `${vp.name}: controls smaller than the 44px touch guideline`, `\n      - ${list.join('\n      - ')}`);
      }
    });
    summary.push({ viewport: vp, failures, smallControls: [...small.entries()].map(([what, e]) => ({ what, ...e })) });
    await context.close();
  }
  return summary;
}

/* ------------------------------------------------------------------- main */

mkdirSync(OUT, { recursive: true });
if (!hasFlag('--skip-build')) build();
if (!existsSync(join(ROOT, 'dist', 'index.html'))) {
  console.error('dist/index.html is missing – run without --skip-build.');
  process.exit(1);
}

const server = await startServer();
let browser;
let channel = '';
let layoutSummary = [];
const started = Date.now();
try {
  ({ browser, channel } = await launchBrowser());
  console.log(`Browser: ${channel} ${browser.version()} · app: ${BASE}`);
  if (PARTS.includes('journey')) await journey(browser);
  if (PARTS.includes('touch')) await touch(browser);
  if (PARTS.includes('midi')) await noMidi(browser);
  if (PARTS.includes('layout')) layoutSummary = await layout(browser);
} finally {
  await browser?.close().catch(() => {});
  server.kill();
}

console.log('\n5. Console, assets and network');
check('health', 'No console errors or warnings', consoleProblems.length === 0, consoleProblems.length ? `\n      - ${[...new Set(consoleProblems)].slice(0, 20).join('\n      - ')}` : '');
check('health', 'No missing or failed assets', assetProblems.length === 0, assetProblems.length ? `\n      - ${[...new Set(assetProblems)].slice(0, 20).join('\n      - ')}` : '');
check('health', 'No requests to other servers', externalRequests.size === 0, externalRequests.size ? [...externalRequests].slice(0, 10).join(', ') : '');

const failed = results.filter((r) => r.status === 'fail');
const warned = results.filter((r) => r.status === 'warn');
writeFileSync(
  join(OUT, 'report.json'),
  JSON.stringify(
    {
      date: new Date().toISOString(),
      browser: `${channel} ${browser?.version?.() ?? ''}`.trim(),
      note: 'Viewports are simulated in a desktop browser (with touch emulation for iPad sizes). This is not testing on real devices.',
      results,
      layout: layoutSummary,
      consoleProblems: [...new Set(consoleProblems)],
      assetProblems: [...new Set(assetProblems)],
      externalRequests: [...externalRequests],
    },
    null,
    2,
  ),
);
const seconds = Math.round((Date.now() - started) / 1000);
console.log(`\n${results.length - failed.length - warned.length} passed, ${warned.length} warnings, ${failed.length} failed in ${seconds}s. Screenshots and report.json: ${OUT}`);
process.exitCode = failed.length > 0 ? 1 : 0;
