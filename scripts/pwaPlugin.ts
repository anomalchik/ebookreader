import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export interface LitePwaOptions {
  basePath: string;
}

function collectFiles(dir: string, rootDir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, rootDir, out);
    } else {
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (rel === 'sw.js' || rel.endsWith('.map')) continue;
      out.push(rel);
    }
  }
  return out;
}

export function litePwaPlugin(options: LitePwaOptions): Plugin {
  const scope = options.basePath.startsWith('/') ? options.basePath : './';
  let outDir = 'dist';

  return {
    name: 'lite-pwa',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml() {
      return [
        {
          tag: 'link',
          attrs: { rel: 'manifest', href: './manifest.webmanifest' },
          injectTo: 'head',
        },
      ];
    },
    closeBundle() {
      if (!fs.existsSync(outDir)) return;

      // 1. Write Web App Manifest
      const manifest = {
        name: 'EbookReader',
        short_name: 'EbookReader',
        description: 'EbookReader — локальная PWA-читалка электронных книг EPUB и FB2 с поддержкой OPDS',
        lang: 'ru',
        start_url: scope,
        scope,
        display: 'standalone',
        orientation: 'any',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        categories: ['books', 'utilities'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        file_handlers: [
          {
            action: scope,
            accept: {
              'application/epub+zip': ['.epub'],
              'application/x-fictionbook+xml': ['.fb2'],
              'text/xml': ['.fb2'],
              'application/zip': ['.fb2.zip'],
            },
          },
        ],
      };

      fs.writeFileSync(
        path.join(outDir, 'manifest.webmanifest'),
        JSON.stringify(manifest),
        'utf8',
      );

      // 2. Collect all emitted assets and compute deterministic build cache version
      const files = collectFiles(outDir, outDir).sort();
      const hash = crypto.createHash('sha256');
      for (const rel of files) {
        hash.update(rel);
        hash.update(fs.readFileSync(path.join(outDir, rel)));
      }
      const cacheName = `ebookreader-v${hash.digest('hex').slice(0, 12)}`;
      const precacheList = ['./', ...files.map((f) => `./${f}`)];

      // 3. Emit lean offline-first Service Worker
      const swSource = `const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_URLS = ${JSON.stringify(precacheList)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        PRECACHE_URLS.map((url) =>
          fetch(new Request(url, { cache: 'reload' })).then((res) => {
            if (!res.ok) throw new Error('Failed to precache ' + url);
            return cache.put(url, res);
          })
        )
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  // Delete all outdated Cache Storage entries (including legacy caches),
  // leaving user data in IndexedDB and localStorage completely untouched.
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => cached || fetch(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      });
    })
  );
});
`;

      fs.writeFileSync(path.join(outDir, 'sw.js'), swSource, 'utf8');
    },
  };
}
