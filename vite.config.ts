/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Recursively list files in a directory (paths relative to it, using "/"). */
function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      const full = join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(relative(dir, full).split(sep).join('/'));
    }
  };
  try {
    walk(dir);
  } catch {
    // No public directory: nothing to add.
  }
  return out;
}

/**
 * Generates `sw.js` after the bundle is written: it precaches every emitted file
 * plus the public assets, so the whole app (lessons, songs, notation fonts and
 * the synthesizer) works offline after the first visit. The cache name changes
 * whenever any file changes, and the app asks the learner before reloading.
 */
function offlineServiceWorker(): Plugin {
  let publicDir = 'public';
  return {
    name: 'pianosteps-offline-sw',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const assets = new Set<string>(['./', './index.html']);
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (fileName.endsWith('.map') || fileName === 'sw.js') continue;
        assets.add(`./${fileName}`);
        hash.update(fileName);
        hash.update(chunk.type === 'chunk' ? chunk.code : typeof chunk.source === 'string' ? chunk.source : Buffer.from(chunk.source));
      }
      for (const file of listFiles(publicDir)) {
        if (file === 'sw.js' || file.startsWith('.')) continue;
        assets.add(`./${file}`);
        hash.update(file);
        hash.update(readFileSync(join(publicDir, file)));
      }
      const version = hash.digest('hex').slice(0, 12);
      const source = `/* MelodyPath offline cache – generated at build time. */
const CACHE = 'pianosteps-${version}';
const ASSETS = ${JSON.stringify([...assets].sort(), null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('pianosteps-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // ignoreVary: servers often send "Vary: Origin", and the page's crossorigin script and
      // stylesheet requests carry an Origin header that the precache requests did not.
      if (request.mode === 'navigate') {
        const page = (await cache.match('./index.html', { ignoreVary: true })) || (await cache.match('./', { ignoreVary: true }));
        if (page) return page;
        return fetch(request);
      }
      const hit = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
      if (hit) return hit;
      return fetch(request);
    })(),
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), offlineServiceWorker()],
  build: {
    target: ['es2022', 'safari16'],
    chunkSizeWarningLimit: 2500,
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
