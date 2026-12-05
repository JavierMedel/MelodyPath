import { describe, expect, it } from 'vitest';
import { validateArrangement } from './compile';
import { importMidiBytes } from './importMidi';
import { importMusicXml } from './importMusicXml';

/** Helper to write big-endian MIDI bytes cleanly for testing. */
function vlq(n: number): number[] {
  const bytes = [n & 0x7f];
  let v = n >> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function u16(n: number): number[] {
  return [(n >> 8) & 0xff, n & 0xff];
}

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function ascii(s: string): number[] {
  return [...s].map((c) => c.charCodeAt(0));
}

function makeTrack(events: number[]): number[] {
  const withEnd = [...events, 0x00, 0xff, 0x2f, 0x00];
  return [...ascii('MTrk'), ...u32(withEnd.length), ...withEnd];
}

function makeMidiFile(format: number, tpq: number, tracks: number[][]): Uint8Array {
  const header = [...ascii('MThd'), ...u32(6), ...u16(format), ...u16(tracks.length), ...u16(tpq)];
  return new Uint8Array([...header, ...tracks.flat()]);
}

describe('Standard MIDI File importer', () => {
  it('imports a Format 1 two-hand piano MIDI file with tempo, key, time signature, chords, and ties', () => {
    const tpq = 480;
    // Tempo 90 BPM = 666667 us/beat = 0x0A2C2B, 3/4 time, key of G major (1 sharp)
    const metaTrack = makeTrack([
      0x00, 0xff, 0x51, 0x03, 0x0a, 0x2c, 0x2b,
      0x00, 0xff, 0x58, 0x04, 0x03, 0x02, 0x18, 0x08,
      0x00, 0xff, 0x59, 0x02, 0x01, 0x00,
    ]);
    // Right hand: G4 quarter, B4 quarter, D5 half (ties across barline from beat 3 of m1 into m2!)
    const rhTrack = makeTrack([
      ...vlq(0), 0x90, 67, 80,
      ...vlq(480), 0x80, 67, 0,
      ...vlq(0), 0x90, 71, 80,
      ...vlq(480), 0x80, 71, 0,
      ...vlq(0), 0x90, 74, 80,
      ...vlq(960), 0x80, 74, 0,
    ]);
    // Left hand: G3 + B3 chord dotted half in measure 1, D3 dotted half in measure 2
    const lhTrack = makeTrack([
      ...vlq(0), 0x90, 55, 70,
      ...vlq(0), 0x90, 59, 70,
      ...vlq(1440), 0x80, 55, 0,
      ...vlq(0), 0x80, 59, 0,
      ...vlq(0), 0x90, 50, 70,
      ...vlq(1440), 0x80, 50, 0,
    ]);

    const midi = makeMidiFile(1, tpq, [metaTrack, rhTrack, lhTrack]);
    const imported = importMidiBytes(midi, { filename: 'Minuet_Test.mid' });

    expect(imported.source.title).toBe('Minuet Test');
    expect(imported.arrangement.tempo.bpm).toBe(90);
    expect(imported.arrangement.time).toEqual({ beats: 3, beatValue: 4 });
    expect(imported.arrangement.key.name).toBe('G');
    expect(imported.arrangement.hands).toEqual(['right', 'left']);
    expect(imported.arrangement.measures.length).toBe(2);
    expect(validateArrangement(imported.arrangement)).toEqual([]);

    // Confirm left-hand chord on beat 1 contains both G3 (55) and B3 (59)
    const lhFirst = imported.arrangement.events.find((e) => e.hand === 'left' && e.kind === 'note');
    expect(lhFirst?.pitches.map((p) => p.midi)).toEqual([55, 59]);
  });

  it('auto-splits single-track Format 0 MIDI around middle C and ignores percussion channel 10', () => {
    const track = makeTrack([
      // Percussion note on channel 10 (0x99) should be ignored
      ...vlq(0), 0x99, 36, 100,
      ...vlq(120), 0x89, 36, 0,
      // Bass note C3 (48) + Treble note C5 (72)
      ...vlq(0), 0x90, 48, 80,
      ...vlq(0), 0x90, 72, 80,
      ...vlq(480), 0x80, 48, 0,
      ...vlq(0), 0x80, 72, 0,
    ]);
    const midi = makeMidiFile(0, 480, [track]);
    const imported = importMidiBytes(midi, { title: 'Split Test' });
    expect(imported.arrangement.hands).toEqual(['right', 'left']);
    expect(validateArrangement(imported.arrangement)).toEqual([]);
  });

  it('rejects invalid MIDI headers gracefully', () => {
    expect(() => importMidiBytes(new Uint8Array([1, 2, 3, 4]))).toThrow(/too short/i);
    expect(() => importMidiBytes(new Uint8Array(20))).toThrow(/MThd/i);
  });
});

describe('MusicXML importer', () => {
  it('imports a grand-staff score-partwise MusicXML document with chords, accidentals, and ties', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>Prelude Study</work-title></work>
  <identification><creator type="composer">Test Composer</creator></identification>
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <key><fifths>1</fifths><mode>minor</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
      </attributes>
      <direction><sound tempo="76"/></direction>
      <note>
        <pitch><step>B</step><octave>4</octave></pitch>
        <duration>4</duration><staff>1</staff>
      </note>
      <note>
        <pitch><step>F</step><alter>1</alter><octave>4</octave></pitch>
        <duration>4</duration><staff>1</staff>
        <tie type="start"/>
      </note>
      <backup><duration>8</duration></backup>
      <note>
        <pitch><step>E</step><octave>3</octave></pitch>
        <duration>8</duration><staff>2</staff>
      </note>
      <note>
        <chord/>
        <pitch><step>G</step><octave>3</octave></pitch>
        <duration>8</duration><staff>2</staff>
      </note>
    </measure>
    <measure number="2">
      <note>
        <pitch><step>F</step><alter>1</alter><octave>4</octave></pitch>
        <duration>4</duration><staff>1</staff>
        <tie type="stop"/>
      </note>
      <note>
        <pitch><step>E</step><octave>4</octave></pitch>
        <duration>4</duration><staff>1</staff>
      </note>
      <backup><duration>8</duration></backup>
      <note><rest/><duration>8</duration><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`;

    const imported = importMusicXml(xml, { filename: 'study.musicxml' });
    expect(imported.source.title).toBe('Prelude Study');
    expect(imported.composer).toBe('Test Composer');
    expect(imported.arrangement.key.name).toBe('Em');
    expect(imported.arrangement.tempo.bpm).toBe(76);
    expect(imported.arrangement.time).toEqual({ beats: 4, beatValue: 4 });
    expect(imported.arrangement.hands).toEqual(['right', 'left']);
    expect(imported.arrangement.measures).toHaveLength(2);
    expect(validateArrangement(imported.arrangement)).toEqual([]);

    // Left hand measure 1 chord: [E3 (52), G3 (55)]
    const lhChord = imported.arrangement.events.find((e) => e.hand === 'left' && e.kind === 'note');
    expect(lhChord?.pitches.map((p) => p.midi)).toEqual([52, 55]);

    // Right hand F#4 tie across barline preserved
    const tiedStart = imported.arrangement.events.find((e) => e.hand === 'right' && e.tieToNext);
    expect(tiedStart?.pitches[0].step).toBe('F');
    expect(tiedStart?.pitches[0].alter).toBe(1);
  });

  it('supports CDATA sections and implicit opening pickup measures with accurate barline alignment', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title><![CDATA[Song <No. 1> & Pickup]]></work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes">
      <attributes>
        <divisions>2</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration></note>
    </measure>
    <measure number="1">
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration></note>
    </measure>
  </part>
</score-partwise>`;

    const imported = importMusicXml(xml);
    expect(imported.source.title).toBe('Song <No. 1> & Pickup');
    expect(imported.source.pickup).toBe('q');
    expect(imported.arrangement.measures).toHaveLength(2);
    expect(imported.arrangement.measures[0].isPickup).toBe(true);
    expect(imported.arrangement.measures[0].lengthTicks).toBe(480);
    expect(imported.arrangement.measures[1].startTick).toBe(480);
    expect(imported.arrangement.measures[1].lengthTicks).toBe(1920);
    expect(validateArrangement(imported.arrangement)).toEqual([]);
  });

  it('rejects compressed .mxl archives and invalid XML roots cleanly', () => {
    expect(() => importMusicXml('PK\u0003\u0004zipbytes')).toThrow(/\.mxl/i);
    expect(() => importMusicXml('<html/>')).toThrow(/score-partwise/i);
  });
});
