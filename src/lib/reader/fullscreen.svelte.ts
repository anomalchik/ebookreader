interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function checkFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  return Boolean(
    (doc.fullscreenEnabled || doc.webkitFullscreenEnabled) &&
      (typeof el.requestFullscreen === 'function' ||
        typeof el.webkitRequestFullscreen === 'function'),
  );
}

function readIsFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

class FullscreenStore {
  readonly supported = checkFullscreenSupported();
  active = $state(readIsFullscreen());

  constructor() {
    if (typeof document !== 'undefined') {
      const sync = () => {
        this.active = readIsFullscreen();
      };
      document.addEventListener('fullscreenchange', sync);
      document.addEventListener('webkitfullscreenchange', sync);
    }
  }

  async toggle(): Promise<void> {
    if (!this.supported || typeof document === 'undefined') return;
    const doc = document as FullscreenDocument;
    const el = document.documentElement as FullscreenElement;

    try {
      if (readIsFullscreen()) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } else {
        if (typeof el.requestFullscreen === 'function') {
          try {
            await el.requestFullscreen({ navigationUI: 'hide' });
          } catch {
            await el.requestFullscreen();
          }
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
        }
      }
    } catch {
      // Ignore browser rejection (e.g. missing user gesture)
    } finally {
      this.active = readIsFullscreen();
    }
  }
}

export const fullscreenStore = new FullscreenStore();
