/**
 * Service-worker registration for offline use (production builds only).
 * A new version never takes over silently: the learner is told an update is
 * ready and chooses when to reload, so a practice session is never cut short.
 */
import { useSyncExternalStore } from 'react';

export interface PwaStatus {
  /** The service worker is registered and controls the page (offline use works). */
  offlineCapable: boolean;
  /** First install finished – shown once. */
  offlineReady: boolean;
  /** A newer version is installed and waiting. */
  updateReady: boolean;
  /** Registration was attempted but is not possible here (dev server, file://, unsupported). */
  unavailableReason: string | null;
}

let status: PwaStatus = {
  offlineCapable: typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !!navigator.serviceWorker.controller,
  offlineReady: false,
  updateReady: false,
  unavailableReason: null,
};
const listeners = new Set<() => void>();
let waitingWorker: ServiceWorker | null = null;
let reloadRequested = false;

function update(patch: Partial<PwaStatus>): void {
  status = { ...status, ...patch };
  for (const l of [...listeners]) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePwaStatus(): PwaStatus {
  return useSyncExternalStore(subscribe, () => status);
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) {
    update({ unavailableReason: 'Offline mode is only enabled in the built app (npm run build).' });
    return;
  }
  if (!('serviceWorker' in navigator)) {
    update({ unavailableReason: 'This browser does not support offline web apps.' });
    return;
  }
  if (!window.isSecureContext) {
    update({ unavailableReason: 'Offline use needs the app to be served over https (or localhost).' });
    return;
  }

  const sw = navigator.serviceWorker;
  sw.addEventListener('controllerchange', () => {
    update({ offlineCapable: true });
    if (reloadRequested) location.reload();
  });

  const register = () => {
    sw.register('./sw.js')
      .then((reg) => {
        const track = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state !== 'installed') return;
            if (sw.controller) {
              waitingWorker = worker;
              update({ updateReady: true });
            } else {
              update({ offlineReady: true });
            }
          });
        };
        if (reg.waiting && sw.controller) {
          waitingWorker = reg.waiting;
          update({ updateReady: true });
        }
        track(reg.installing);
        reg.addEventListener('updatefound', () => track(reg.installing));
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => undefined);
        });
      })
      .catch(() => {
        update({ unavailableReason: 'Offline support could not be set up in this browser. The app still works online.' });
      });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

/** Activate the waiting version and reload once it takes control. */
export function applyUpdate(): void {
  if (!waitingWorker) return;
  reloadRequested = true;
  waitingWorker.postMessage('SKIP_WAITING');
}

export function dismissOfflineReady(): void {
  update({ offlineReady: false });
}

export function dismissUpdate(): void {
  update({ updateReady: false });
}
