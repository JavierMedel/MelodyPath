import { useSyncExternalStore } from 'react';
import { useSettings } from '../state/store';

const query = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

function subscribe(listener: () => void): () => void {
  query?.addEventListener('change', listener);
  return () => query?.removeEventListener('change', listener);
}

export function useSystemReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => query?.matches ?? false, () => false);
}

/** Reduced motion from the app setting or the operating system preference. */
export function useReducedMotion(): boolean {
  const settings = useSettings();
  const system = useSystemReducedMotion();
  return settings.motion === 'reduce' || system;
}
