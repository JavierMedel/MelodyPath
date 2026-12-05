/**
 * Pure-TypeScript Standard MIDI File (.mid / .midi) parser (SMF Formats 0 & 1).
 *
 * Extracts tempo, time signature, key signature, track names, and Note On/Off
 * pairs (excluding GM percussion channel 10), assigns treble/bass hands from
 * track registers or middle-C split, and compiles into a validated MelodyPath
 * Arrangement.
 */
import { buildImportedArrangement, keyNameFromFifths, type ImportedScoreResult, type RawImportNote } from './quantize';
import { PPQ, type Hand, type TimeSignature } from './types';

class ByteReader {
  pos = 0;
  private readonly view: DataView;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining(): number {
    return this.bytes.length - this.pos;
  }

  u8(): number {
    if (this.pos >= this.bytes.length) throw new Error('Unexpected end of MIDI file.');
    return this.bytes[this.pos++];
  }

  u16(): number {
    if (this.pos + 2 > this.bytes.length) throw new Error('Unexpected end of MIDI file.');
    const v = this.view.getUint16(this.pos, false);
    this.pos += 2;
    return v;
  }

  u32(): number {
    if (this.pos + 4 > this.bytes.length) throw new Error('Unexpected end of MIDI file.');
    const v = this.view.getUint32(this.pos, false);
    this.pos += 4;
    return v;
  }

  ascii(len: number): string {
    if (this.pos + len > this.bytes.length) throw new Error('Unexpected end of MIDI file.');
    let out = '';
    for (let i = 0; i < len; i++) out += String.fromCharCode(this.bytes[this.pos + i]);
    this.pos += len;
    return out;
  }

  skip(len: number): void {
    this.pos = Math.min(this.bytes.length, this.pos + len);
  }

  vlq(): number {
    let val = 0;
    for (let i = 0; i < 4; i++) {
      const b = this.u8();
      val = (val << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) return val;
    }
    return val;
  }
}

interface ParsedTrack {
  name: string;
  notes: { startTick: number; durationTick: number; midi: number }[];
}

function cleanFileTitle(filename?: string): string {
  if (!filename) return 'Imported MIDI piece';
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Imported MIDI piece';
}

export interface MidiImportOptions {
  id?: string;
  title?: string;
  composer?: string;
  filename?: string;
}

/** Parse Standard MIDI File bytes into a compiled MelodyPath arrangement. */
export function importMidiBytes(data: Uint8Array | ArrayBuffer, options: MidiImportOptions = {}): ImportedScoreResult {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < 14) throw new Error('This file is too short to be a valid MIDI file.');

  const r = new ByteReader(bytes);
  const headerTag = r.ascii(4);
  if (headerTag !== 'MThd') throw new Error('Invalid MIDI file: missing MThd header.');
  const headerLen = r.u32();
  if (headerLen < 6) throw new Error('Invalid MIDI file header length.');
  const format = r.u16();
  const trackCount = r.u16();
  const division = r.u16();
  if (headerLen > 6) r.skip(headerLen - 6);

  if (format > 2) throw new Error(`Unsupported MIDI format ${format}.`);
  if ((division & 0x8000) !== 0) {
    throw new Error('SMPTE timecode MIDI files are not supported; export using ticks-per-quarter-note.');
  }
  const tpq = division;
  if (tpq <= 0) throw new Error('Invalid MIDI ticks-per-quarter-note division.');

  const scale = PPQ / tpq;
  let tempoBpm = 100;
  let hasTempo = false;
  let time: TimeSignature = { beats: 4, beatValue: 4 };
  let hasTime = false;
  let keyName = 'C';
  let hasKey = false;
  let firstTrackTitle = '';

  const tracks: ParsedTrack[] = [];

  for (let t = 0; t < trackCount && r.remaining >= 8; t++) {
    const chunkTag = r.ascii(4);
    const chunkLen = r.u32();
    const chunkEnd = Math.min(bytes.length, r.pos + chunkLen);
    if (chunkTag !== 'MTrk') {
      r.pos = chunkEnd;
      continue;
    }

    let absTick = 0;
    let runningStatus = 0;
    let trackName = '';
    const active = new Map<string, number>(); // "ch:midi" -> startTick
    const notes: ParsedTrack['notes'] = [];

    while (r.pos < chunkEnd) {
      const delta = r.vlq();
      absTick += delta;
      if (r.pos >= chunkEnd) break;

      let status = r.u8();
      if (status < 0x80) {
        if (!runningStatus) break;
        r.pos -= 1;
        status = runningStatus;
      } else if (status < 0xf0) {
        runningStatus = status;
      }

      if (status === 0xff) {
        // Meta event
        if (r.pos >= chunkEnd) break;
        const metaType = r.u8();
        const len = r.vlq();
        const dataEnd = Math.min(chunkEnd, r.pos + len);

        if (metaType === 0x51 && len === 3 && !hasTempo) {
          const usPerBeat = (r.u8() << 16) | (r.u8() << 8) | r.u8();
          if (usPerBeat > 0) {
            tempoBpm = Math.round(60_000_000 / usPerBeat);
            hasTempo = true;
          }
        } else if (metaType === 0x58 && len >= 2 && !hasTime) {
          const num = r.u8();
          const denomPow = r.u8();
          const denom = 1 << denomPow;
          if (num >= 1 && num <= 12 && (denom === 2 || denom === 4 || denom === 8)) {
            time = { beats: num, beatValue: denom };
            hasTime = true;
          }
        } else if (metaType === 0x59 && len === 2 && !hasKey) {
          const rawSf = r.u8();
          const sf = rawSf > 127 ? rawSf - 256 : rawSf;
          const mi = r.u8();
          keyName = keyNameFromFifths(sf, mi === 1 ? 'minor' : 'major');
          hasKey = true;
        } else if (metaType === 0x03 && len > 0) {
          const name = r.ascii(Math.min(len, chunkEnd - r.pos)).replace(/\0/g, '').trim();
          if (!trackName) trackName = name;
          if (!firstTrackTitle && name) firstTrackTitle = name;
        } else if (metaType === 0x2f) {
          r.pos = chunkEnd;
          break;
        }
        r.pos = dataEnd;
      } else if (status === 0xf0 || status === 0xf7) {
        const len = r.vlq();
        r.pos = Math.min(chunkEnd, r.pos + len);
      } else {
        const kind = status & 0xf0;
        const ch = status & 0x0f;
        if (kind === 0xc0 || kind === 0xd0) {
          r.skip(1);
        } else if (kind === 0x80 || kind === 0x90) {
          const midi = r.u8();
          const vel = r.u8();
          if (ch === 9) continue; // Ignore GM percussion channel 10
          const key = `${ch}:${midi}`;
          if (kind === 0x90 && vel > 0) {
            const prevStart = active.get(key);
            if (prevStart !== undefined && absTick > prevStart) {
              notes.push({ startTick: prevStart * scale, durationTick: (absTick - prevStart) * scale, midi });
            }
            active.set(key, absTick);
          } else {
            const start = active.get(key);
            if (start !== undefined) {
              active.delete(key);
              notes.push({
                startTick: start * scale,
                durationTick: Math.max(tpq / 4, absTick - start) * scale,
                midi,
              });
            }
          }
        } else {
          r.skip(2);
        }
      }
    }

    // Close any unclosed notes at track end with a quarter-note tail.
    for (const [key, start] of active) {
      const midi = Number(key.split(':')[1]);
      notes.push({ startTick: start * scale, durationTick: Math.max(tpq / 2, absTick - start) * scale, midi });
    }
    if (notes.length > 0) tracks.push({ name: trackName, notes });
    r.pos = chunkEnd;
  }

  if (tracks.length === 0) {
    throw new Error('This MIDI file does not contain any piano notes.');
  }

  // Assign hands: if exactly two pitched tracks with separated registers (typical
  // right-hand / left-hand piano MIDI), keep each track on its own hand.
  const allNotes: RawImportNote[] = [];
  if (tracks.length === 2) {
    const avg = (tr: ParsedTrack) => tr.notes.reduce((s, n) => s + n.midi, 0) / tr.notes.length;
    const [a0, a1] = [avg(tracks[0]), avg(tracks[1])];
    const [hiIdx, loIdx] = a0 >= a1 ? [0, 1] : [1, 0];
    const separated = Math.abs(a0 - a1) >= 5;
    if (separated) {
      for (const n of tracks[hiIdx].notes) allNotes.push({ ...n, hand: 'right' });
      for (const n of tracks[loIdx].notes) allNotes.push({ ...n, hand: 'left' });
    }
  }
  if (allNotes.length === 0) {
    for (const tr of tracks) {
      const lower = tr.name.toLowerCase();
      const explicitHand: Hand | undefined =
        /\b(left|lh|bass)\b/.test(lower) ? 'left' : /\b(right|rh|treble|melody)\b/.test(lower) ? 'right' : undefined;
      for (const n of tr.notes) allNotes.push({ ...n, ...(explicitHand ? { hand: explicitHand } : {}) });
    }
  }

  const title = options.title?.trim() || cleanFileTitle(options.filename) || firstTrackTitle || 'Imported MIDI piece';
  const id = options.id || `user-midi-${Date.now().toString(36)}`;

  return buildImportedArrangement({
    id,
    title,
    composer: options.composer ?? 'Imported MIDI',
    keyName,
    time,
    tempoBpm,
    notes: allNotes,
    sourceFormat: 'midi',
  });
}
