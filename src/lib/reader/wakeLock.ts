interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

export class WakeLockController {
  private sentinel: WakeLockSentinelLike | null = null;
  private desired = false;
  private readonly onVisibilityChange: () => void;
  private onStateChange?: (active: boolean) => void;

  constructor(onStateChange?: (active: boolean) => void) {
    this.onStateChange = onStateChange;
    this.onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && this.desired) {
        void this.acquire();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  static isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean((navigator as unknown as NavigatorWithWakeLock).wakeLock?.request)
    );
  }

  private async acquire(): Promise<boolean> {
    if (!WakeLockController.isSupported()) {
      this.onStateChange?.(false);
      return false;
    }

    if (this.sentinel && !this.sentinel.released) {
      this.onStateChange?.(true);
      return true;
    }

    try {
      const nav = navigator as unknown as NavigatorWithWakeLock;
      const lock = await nav.wakeLock!.request('screen');
      this.sentinel = lock;
      lock.addEventListener?.('release', () => {
        if (this.sentinel === lock) {
          this.sentinel = null;
          this.onStateChange?.(false);
        }
      });
      this.onStateChange?.(true);
      return true;
    } catch {
      this.onStateChange?.(false);
      return false;
    }
  }

  async setEnabled(enabled: boolean): Promise<boolean> {
    this.desired = enabled;
    if (enabled) {
      return this.acquire();
    }
    await this.release();
    return false;
  }

  async release(): Promise<void> {
    const active = this.sentinel;
    this.sentinel = null;
    if (active && !active.released) {
      try {
        await active.release();
      } catch {
        // Ignore release errors
      }
    }
    this.onStateChange?.(false);
  }

  dispose(): void {
    this.desired = false;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    void this.release();
  }
}
