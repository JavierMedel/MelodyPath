import { useSyncExternalStore } from 'react';
import type { Settings } from '../state/schema';

const QUERY = '(prefers-color-scheme: dark)';

function subscribe(cb: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(QUERY);
  mq.addEventListener?.('change', cb);
  return () => mq.removeEventListener?.('change', cb);
}

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(QUERY).matches;
}

export function useSystemDarkMode(): boolean {
  return useSyncExternalStore(subscribe, getSystemDark, () => false);
}

export function useResolvedTheme(preference: Settings['theme']): 'light' | 'dark' {
  const systemDark = useSystemDarkMode();
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemDark ? 'dark' : 'light';
}
