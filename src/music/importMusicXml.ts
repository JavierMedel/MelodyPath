/**
 * Pure-TypeScript MusicXML (.musicxml / .xml) importer.
 *
 * Includes a self-contained zero-dependency XML tree parser so it works
 * identically in browsers and Node test environments (no DOMParser required).
 * Supports `<score-partwise>` scores with grand staves (`<staff>1`/`2`),
 * chords (`<chord/>`), ties, `<backup>`/`<forward>`, key/time signatures,
 * tempo markings, and exact accidental spellings.
 */
import { midiFromSpelling } from './pitch';
import { buildImportedArrangement, keyNameFromFifths, type ImportedScoreResult, type RawImportNote } from './quantize';
import { PPQ, type Hand, type Step, type TimeSignature } from './types';

interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

/** Minimal well-formed XML parser suitable for MusicXML documents. */
export function parseXml(xml: string): XmlNode {
  // Strip UTF-8 BOM, XML comments, declarations, and DOCTYPE.
  const src = xml
    .replace(/^\uFEFF/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?(?:\[[\s\S]*?\]\s*)?>/gi, '');

  const root: XmlNode = { tag: '__root__', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  const tokenRe = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:-]+)([^>]*?)(\/?)>/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(src))) {
    const textChunk = src.slice(lastIndex, m.index);
    if (textChunk) stack[stack.length - 1].text += decodeXmlEntities(textChunk);
    lastIndex = tokenRe.lastIndex;

    if (m[1] !== undefined) {
      stack[stack.length - 1].text += m[1];
      continue;
    }

    const isClose = m[2] === '/';
    const tag = m[3];
    const attrStr = m[4];
    const selfClose = m[5] === '/';

    if (isClose) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
    } else {
      const node: XmlNode = { tag, attrs: parseAttributes(attrStr), children: [], text: '' };
      stack[stack.length - 1].children.push(node);
      if (!selfClose) stack.push(node);
    }
  }

  if (root.children.length === 0) throw new Error('Could not parse XML document.');
  return root.children[0];
}

function child(node: XmlNode | undefined, tag: string): XmlNode | undefined {
  return node?.children.find((c) => c.tag === tag);
}

function children(node: XmlNode | undefined, tag: string): XmlNode[] {
  return node ? node.children.filter((c) => c.tag === tag) : [];
}

function childText(node: XmlNode | undefined, tag: string): string {
  return child(node, tag)?.text.trim() ?? '';
}

function alterToAscii(alter: number): string {
  if (alter === 2) return '##';
  if (alter === 1) return '#';
  if (alter === -1) return 'b';
  if (alter === -2) return 'bb';
  return '';
}

function cleanFileTitle(filename?: string): string {
  if (!filename) return 'Imported MusicXML piece';
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Imported MusicXML piece';
}

export interface MusicXmlImportOptions {
  id?: string;
  title?: string;
  composer?: string;
  filename?: string;
}

/** Parse uncompressed MusicXML (.musicxml / .xml) text into a compiled MelodyPath arrangement. */
export function importMusicXml(xmlText: string, options: MusicXmlImportOptions = {}): ImportedScoreResult {
  if (xmlText.startsWith('PK\u0003\u0004')) {
    throw new Error('Compressed .mxl archives are not supported yet. Please export uncompressed .musicxml or .xml (or .mid).');
  }
  const doc = parseXml(xmlText);
  if (doc.tag !== 'score-partwise') {
    throw new Error(`Unsupported MusicXML root <${doc.tag}>; expected <score-partwise>.`);
  }

  const workTitle = childText(child(doc, 'work'), 'work-title') || childText(doc, 'movement-title');
  const idNode = child(doc, 'identification');
  const composerNode = children(idNode, 'creator').find((c) => c.attrs.type === 'composer') ?? child(idNode, 'creator');
  const xmlComposer = composerNode?.text.trim() ?? '';

  const parts = children(doc, 'part');
  if (parts.length === 0) throw new Error('This MusicXML file does not contain any musical parts.');

  // Prefer the first keyboard/piano part (or first part if none labeled).
  const partList = child(doc, 'part-list');
  const scoreParts = children(partList, 'score-part');
  const pianoPartId = scoreParts.find((sp) => /piano|keyboard|klavier/i.test(childText(sp, 'part-name')))?.attrs.id;
  const part = (pianoPartId ? parts.find((p) => p.attrs.id === pianoPartId) : undefined) ?? parts[0];

  let divisions = 1;
  let tempoBpm = 100;
  let hasTempo = false;
  let time: TimeSignature = { beats: 4, beatValue: 4 };
  let hasTime = false;
  let keyName = 'C';
  let hasKey = false;
  let declaredStaves = 1;

  const rawNotes: RawImportNote[] = [];
  // Track open ties by "hand:midi" so tied note pairs merge cleanly into one sustained note.
  const openTies = new Map<string, RawImportNote>();

  let measureStartTick = 0;
  let pickupTicks = 0;
  const measures = children(part, 'measure');

  for (let measureIdx = 0; measureIdx < measures.length; measureIdx++) {
    const measure = measures[measureIdx];
    let cursorDiv = 0;
    let maxDivInMeasure = 0;
    let lastNoteStartDiv = 0;

    for (const el of measure.children) {
      if (el.tag === 'attributes') {
        const divTxt = childText(el, 'divisions');
        if (divTxt) {
          const d = Number(divTxt);
          if (d > 0) divisions = d;
        }
        const stavesTxt = childText(el, 'staves');
        if (stavesTxt) {
          const s = Number(stavesTxt);
          if (s >= 1) declaredStaves = Math.max(declaredStaves, s);
        }
        if (!hasKey) {
          const keyEl = child(el, 'key');
          if (keyEl) {
            const fifths = Number(childText(keyEl, 'fifths') || '0');
            const mode = childText(keyEl, 'mode').toLowerCase() === 'minor' ? 'minor' : 'major';
            keyName = keyNameFromFifths(fifths, mode);
            hasKey = true;
          }
        }
        if (!hasTime) {
          const timeEl = child(el, 'time');
          if (timeEl) {
            const beats = Number(childText(timeEl, 'beats'));
            const beatType = Number(childText(timeEl, 'beat-type'));
            if (beats >= 1 && beats <= 12 && (beatType === 2 || beatType === 4 || beatType === 8)) {
              time = { beats, beatValue: beatType };
              hasTime = true;
            }
          }
        }
      } else if (el.tag === 'direction' && !hasTempo) {
        const sound = child(el, 'sound');
        const tempoAttr = sound?.attrs.tempo;
        if (tempoAttr) {
          const t = Number(tempoAttr);
          if (t > 0) {
            tempoBpm = Math.round(t);
            hasTempo = true;
          }
        } else {
          const metronome = child(child(el, 'direction-type'), 'metronome');
          const perMin = Number(childText(metronome, 'per-minute'));
          if (perMin > 0) {
            tempoBpm = Math.round(perMin);
            hasTempo = true;
          }
        }
      } else if (el.tag === 'sound' && !hasTempo && el.attrs.tempo) {
        const t = Number(el.attrs.tempo);
        if (t > 0) {
          tempoBpm = Math.round(t);
          hasTempo = true;
        }
      } else if (el.tag === 'backup') {
        const dur = Number(childText(el, 'duration') || '0');
        cursorDiv = Math.max(0, cursorDiv - dur);
      } else if (el.tag === 'forward') {
        const dur = Number(childText(el, 'duration') || '0');
        cursorDiv += dur;
        if (cursorDiv > maxDivInMeasure) maxDivInMeasure = cursorDiv;
      } else if (el.tag === 'note') {
        if (child(el, 'grace')) continue;
        const isChord = Boolean(child(el, 'chord'));
        const durDiv = Number(childText(el, 'duration') || '0');
        const noteStartDiv = isChord ? lastNoteStartDiv : cursorDiv;
        if (!isChord) {
          lastNoteStartDiv = cursorDiv;
          cursorDiv += durDiv;
          if (cursorDiv > maxDivInMeasure) maxDivInMeasure = cursorDiv;
        }

        const pitchEl = child(el, 'pitch');
        if (!pitchEl || child(el, 'rest') || durDiv <= 0) continue;

        const step = childText(pitchEl, 'step').toUpperCase() as Step;
        if (!'CDEFGAB'.includes(step)) continue;
        const alter = Math.max(-2, Math.min(2, Math.round(Number(childText(pitchEl, 'alter') || '0'))));
        const octave = Number(childText(pitchEl, 'octave'));
        if (!Number.isFinite(octave)) continue;

        const midi = midiFromSpelling(step, alter, octave);
        const spelling = `${step}${alterToAscii(alter)}${octave}`;
        const staffNum = Number(childText(el, 'staff') || '0');
        let hand: Hand | undefined;
        if (declaredStaves >= 2 && (staffNum === 1 || staffNum === 2)) {
          hand = staffNum === 1 ? 'right' : 'left';
        }

        const startTick = measureStartTick + (noteStartDiv * PPQ) / divisions;
        const durationTick = (durDiv * PPQ) / divisions;

        const ties = children(el, 'tie').map((t) => t.attrs.type);
        const tieStop = ties.includes('stop');
        const tieStart = ties.includes('start');
        const tieKey = `${hand ?? 'auto'}:${midi}`;

        if (tieStop && openTies.has(tieKey)) {
          const prev = openTies.get(tieKey)!;
          prev.durationTick += durationTick;
          if (!tieStart) openTies.delete(tieKey);
          continue;
        }

        const note: RawImportNote = { startTick, durationTick, midi, spelling, ...(hand ? { hand } : {}) };
        rawNotes.push(note);
        if (tieStart) openTies.set(tieKey, note);
      }
    }

    const expectedMeasureTicks = (time.beats * 4 * PPQ) / time.beatValue;
    const expectedMeasureDivs = (time.beats * 4 * divisions) / time.beatValue;
    const isOpeningPickup =
      measureIdx === 0 && measure.attrs.implicit === 'yes' && maxDivInMeasure > 0 && maxDivInMeasure < expectedMeasureDivs;
    if (isOpeningPickup) {
      pickupTicks = (maxDivInMeasure * PPQ) / divisions;
      measureStartTick += pickupTicks;
    } else {
      measureStartTick += expectedMeasureTicks;
    }
  }

  const title = options.title?.trim() || workTitle || cleanFileTitle(options.filename);
  const composer = options.composer?.trim() || xmlComposer || 'Imported MusicXML';
  const id = options.id || `user-xml-${Date.now().toString(36)}`;

  return buildImportedArrangement({
    id,
    title,
    composer,
    keyName,
    time,
    tempoBpm,
    notes: rawNotes,
    sourceFormat: 'musicxml',
    ...(pickupTicks > 0 ? { pickupTicks } : {}),
  });
}
