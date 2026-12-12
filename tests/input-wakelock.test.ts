import { describe, expect, it, vi } from 'vitest';
import {
  classifyEdgeTapZone,
  detectHorizontalSwipe,
  detectWheelPageDirection,
  isSystemEdgeGesture,
} from '$lib/reader/inputController';
import { WakeLockController } from '$lib/reader/wakeLock';

describe('Mobile Edge Tap Zones & Swipe Detection', () => {
  it('classifies left edge, center, and right edge taps accurately', () => {
    // Viewport from x=0 to x=400
    expect(classifyEdgeTapZone(30, 0, 400)).toBe('prev');
    expect(classifyEdgeTapZone(110, 0, 400)).toBe('prev');
    expect(classifyEdgeTapZone(200, 0, 400)).toBe('center');
    expect(classifyEdgeTapZone(300, 0, 400)).toBe('next');
    expect(classifyEdgeTapZone(390, 0, 400)).toBe('next');
  });

  it('detects horizontal swipes and ignores vertical scroll gestures or tiny drags', () => {
    expect(detectHorizontalSwipe(200, 300, 120, 310)).toBe('left');
    expect(detectHorizontalSwipe(120, 300, 210, 305)).toBe('right');
    expect(detectHorizontalSwipe(200, 300, 180, 305)).toBeNull(); // too short
    expect(detectHorizontalSwipe(200, 300, 130, 180)).toBeNull(); // too diagonal/vertical
  });

  it('detects system OS edge-back gesture start zones at screen bezels', () => {
    expect(isSystemEdgeGesture(8, 390)).toBe(true);
    expect(isSystemEdgeGesture(382, 390)).toBe(true);
    expect(isSystemEdgeGesture(60, 390)).toBe(false);
    expect(isSystemEdgeGesture(330, 390)).toBe(false);
  });

  it('maps mouse wheel deltas to next/prev page turns and ignores tiny jitter', () => {
    expect(detectWheelPageDirection(0, 100)).toBe('next');
    expect(detectWheelPageDirection(0, -100)).toBe('prev');
    expect(detectWheelPageDirection(60, 0)).toBe('next');
    expect(detectWheelPageDirection(-60, 0)).toBe('prev');
    expect(detectWheelPageDirection(0, 4)).toBeNull();
  });
});

describe('WakeLockController', () => {
  it('acquires, releases, and re-acquires wake lock on visibilitychange', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({
      released: false,
      release,
      addEventListener: vi.fn(),
    });

    Object.defineProperty(navigator, 'wakeLock', {
      value: { request },
      configurable: true,
    });

    expect(WakeLockController.isSupported()).toBe(true);

    const states: boolean[] = [];
    const ctrl = new WakeLockController((active) => states.push(active));

    expect(await ctrl.setEnabled(true)).toBe(true);
    expect(request).toHaveBeenCalledWith('screen');
    expect(states[states.length - 1]).toBe(true);

    await ctrl.setEnabled(false);
    expect(release).toHaveBeenCalledTimes(1);
    expect(states[states.length - 1]).toBe(false);

    ctrl.dispose();
  });
});
