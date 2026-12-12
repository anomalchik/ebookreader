import { describe, expect, it } from 'vitest';
import { clearAppAssetCaches } from '$lib/pwa/registerSw.svelte';
import { SETTINGS_STORAGE_KEY } from '$lib/storage/settingsStore.svelte';

describe('PWA Cache Cleanup on Update', () => {
  it('clears outdated app Cache Storage entries without touching localStorage user settings', async () => {
    const store = new Map<string, boolean>([
      ['workbox-precache-v2-old', true],
      ['ebookreader-v000000000001', true],
      ['ebookreader-v999999999999', true],
    ]);

    const mockCaches = {
      keys: async () => Array.from(store.keys()),
      delete: async (name: string) => store.delete(name),
    };

    Object.defineProperty(globalThis, 'caches', {
      value: mockCaches,
      configurable: true,
    });

    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ pageTheme: 'sepia', fontSize: 16 }));

    const removed = await clearAppAssetCaches('ebookreader-v999999999999');
    expect(removed).toBe(2);
    expect(Array.from(store.keys())).toEqual(['ebookreader-v999999999999']);

    // User settings in localStorage remain untouched
    expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}')).toEqual({
      pageTheme: 'sepia',
      fontSize: 16,
    });
  });
});
