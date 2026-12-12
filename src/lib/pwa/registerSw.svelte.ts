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

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './' })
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

  updateServiceWorker(): void {
    const waiting = this.registration?.waiting;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }

  dismiss(): void {
    this.needRefresh = false;
    this.offlineReady = false;
  }
}

export const pwaState = new PwaState();
