/**
 * Persistent storage for user-imported MIDI and MusicXML songs.
 *
 * Imported songs are converted into first-class `Song` objects backed by
 * MelodyPath's canonical `ArrangementSource` format so they work identically
 * across scrolling sheet music, paged sheet music, Practice/Performance modes,
 * analytics, favourites, and progress history.
 */
import { useSyncExternalStore } from 'react';
import type { ArrangementSource } from '../music/compile';
import type { ImportedScoreResult } from '../music/quantize';
import type { Song } from './types';

const STORAGE_KEY = 'melodypath:user-songs:v1';

export interface StoredUserSong {
  id: string;
  title: string;
  composer: string;
  sourceFormat: 'midi' | 'musicxml';
  importedAt: string;
  source: ArrangementSource;
}

let cache: StoredUserSong[] | null = null;
let songsCache: Song[] = [];
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of listeners) fn();
}

function toSong(entry: StoredUserSong): Song {
  const formatLabel = entry.sourceFormat === 'midi' ? 'MIDI' : 'MusicXML';
  return {
    id: entry.id,
    title: entry.title,
    composer: entry.composer,
    composerDates: formatLabel,
    work: `Imported ${formatLabel} score`,
    year: String(new Date(entry.importedAt).getFullYear() || new Date().getFullYear()),
    genre: 'custom',
    about: `Custom score imported from a ${formatLabel} file on ${new Date(entry.importedAt).toLocaleDateString()}. Stored locally in your browser.`,
    rights: {
      composition: 'User-imported score.',
      arrangement: `Imported locally from ${formatLabel} into MelodyPath.`,
      references: [],
    },
    variants: [
      {
        id: entry.source.id,
        label: 'Imported',
        extent: 'complete',
        extentLabel: `${formatLabel} import`,
        skills: entry.source.staves.length > 1 ? ['hands-together', 'chords'] : ['treble-clef', 'rhythm'],
        learningNote:
          'Start in Practice (Wait for me) mode or slow the tempo down with the speed slider while getting familiar with the notes.',
        source: entry.source,
      },
    ],
  };
}

function readStorage(): StoredUserSong[] {
  if (cache) return cache;
  try {
    if (typeof localStorage === 'undefined') {
      cache = [];
      songsCache = [];
      return cache;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cache = [];
      songsCache = [];
      return cache;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cache = [];
      songsCache = [];
      return cache;
    }
    cache = parsed.filter(
      (x): x is StoredUserSong =>
        x && typeof x.id === 'string' && typeof x.title === 'string' && x.source && typeof x.source.id === 'string',
    );
    songsCache = cache.map(toSong);
    return cache;
  } catch {
    cache = [];
    songsCache = [];
    return cache;
  }
}

function persist(entries: StoredUserSong[]): void {
  cache = entries;
  songsCache = entries.map(toSong);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // Storage full or unavailable; keep in-memory for the active session.
  }
  notify();
}

export function getUserSongs(): readonly Song[] {
  readStorage();
  return songsCache;
}

export function isUserSong(songId: string): boolean {
  return readStorage().some((s) => s.id === songId);
}

export function addUserSong(imported: ImportedScoreResult): Song {
  const existing = readStorage();
  const entry: StoredUserSong = {
    id: `custom-${imported.source.id}`,
    title: imported.source.title,
    composer: imported.composer,
    sourceFormat: imported.sourceFormat,
    importedAt: new Date().toISOString(),
    source: imported.source,
  };
  persist([entry, ...existing]);
  return songsCache[0];
}

export function removeUserSong(songId: string): void {
  const next = readStorage().filter((s) => s.id !== songId);
  persist(next);
}

export function subscribeUserSongs(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useUserSongs(): readonly Song[] {
  return useSyncExternalStore(subscribeUserSongs, getUserSongs, getUserSongs);
}
