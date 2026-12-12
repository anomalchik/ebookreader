export type TapZone = 'prev' | 'center' | 'next';
export type SwipeDirection = 'left' | 'right' | null;

export function classifyEdgeTapZone(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  edgeRatio = 0.28,
): TapZone {
  if (rectWidth <= 0) return 'center';
  const rel = (clientX - rectLeft) / rectWidth;
  if (rel <= edgeRatio) return 'prev';
  if (rel >= 1 - edgeRatio) return 'next';
  return 'center';
}

export function isSystemEdgeGesture(
  startX: number,
  viewportWidth: number,
  edgeMarginPx = 28,
): boolean {
  if (viewportWidth <= edgeMarginPx * 2) return false;
  return startX <= edgeMarginPx || startX >= viewportWidth - edgeMarginPx;
}

export function detectHorizontalSwipe(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  minDistance = 48,
): SwipeDirection {
  const dx = endX - startX;
  const dy = endY - startY;
  if (Math.abs(dx) < minDistance) return null;
  if (Math.abs(dx) < Math.abs(dy) * 1.3) return null;
  return dx < 0 ? 'left' : 'right';
}

export type WheelPageDirection = 'prev' | 'next' | null;

export function detectWheelPageDirection(
  deltaX: number,
  deltaY: number,
  minDelta = 10,
): WheelPageDirection {
  const primary = Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX;
  if (Math.abs(primary) < minDelta) return null;
  return primary > 0 ? 'next' : 'prev';
}
