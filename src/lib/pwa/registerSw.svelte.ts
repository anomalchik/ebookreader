/**
 * Clears ONLY Service Worker / HTTP Cache Storage entries (app shell & assets).
 * User data in IndexedDB (books, progress, bookmarks, OPDS catalogs) and
 * localStorage (settings, language) is NEVER touched.
 */
export async function clearAppAssetCaches(keepCacheName?: string): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  const keys = await caches.keys();
  const toDelete = keys.filter((key) => !keepCacheName || key !== keepCacheName);
  await Promise.all(toDelete.map((key) => caches.delete(key)));
  return toDelete.length;
}

class PwaState {
  needRefresh = $state(false);
  offlineReady = $state(false);
  private registration: ServiceWorkerRegistration | null = null;
  private refreshing = false;

  init(): void {
    if (
      !import.meta.env.PROD ||
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (this.refreshing) return;
      this.refreshing = true;
      window.location.reload();
    });

    const checkForUpdates = () => {
      void this.registration?.update().catch(() => {});
    };

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => {
          this.registration = reg;

          if (reg.waiting && navigator.serviceWorker.controller) {
            this.needRefresh = true;
          }

          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed') {
                if (navigator.serviceWorker.controller) {
                  this.needRefresh = true;
                } else {
                  this.offlineReady = true;
                }
              }
            });
          });
        })
        .catch(() => {
          // Ignore SW registration failures in unsupported contexts
        });
    });
  }

  async updateServiceWorker(): Promise<void> {
    const waiting = this.registration?.waiting;
    if (waiting) {
      // The new SW's activate handler purges all outdated Cache Storage entries
      // without touching IndexedDB or localStorage.
      waiting.postMessage({ type: 'SKIP_WAITING' });
      return;
    }

    // Fallback: manually clear app asset caches only and reload
    try {
      await clearAppAssetCaches();
    } catch {
      // Ignore cache API errors
    }
    window.location.reload();
  }

  dismiss(): void {
    this.needRefresh = false;
    this.offlineReady = false;
  }
}

export const pwaState = new PwaState();
