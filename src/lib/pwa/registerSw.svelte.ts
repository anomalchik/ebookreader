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
  private initialized = false;
  private refreshing = false;

  private trackInstalling(worker: ServiceWorker | null): void {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') {
        if (navigator.serviceWorker.controller) {
          this.needRefresh = true;
        } else {
          this.offlineReady = true;
        }
      }
    });
  }

  private register(): void {
    navigator.serviceWorker
      .register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((reg) => {
        this.registration = reg;

        if (reg.waiting && navigator.serviceWorker.controller) {
          this.needRefresh = true;
        }

        if (reg.installing) {
          this.trackInstalling(reg.installing);
        }

        reg.addEventListener('updatefound', () => {
          this.trackInstalling(reg.installing);
        });

        // Proactively check for a newer build right after launch
        void reg.update().catch(() => {});
      })
      .catch(() => {
        // Ignore SW registration failures in unsupported contexts
      });
  }

  init(): void {
    if (
      this.initialized ||
      !import.meta.env.PROD ||
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }
    this.initialized = true;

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

    window.addEventListener('focus', checkForUpdates);

    // Since App mounts after async initLocale(), window 'load' may already have fired!
    if (document.readyState === 'complete') {
      this.register();
    } else {
      window.addEventListener('load', () => this.register(), { once: true });
    }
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
