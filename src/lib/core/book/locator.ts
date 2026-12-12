export interface BookLocator {
  chapterIndex: number;
  blockIndex: number;
  charOffset: number;
}

export function createLocator(
  chapterIndex: number,
  blockIndex = 0,
  charOffset = 0,
): BookLocator {
  return {
    chapterIndex: Math.max(0, Math.floor(chapterIndex)),
    blockIndex: Math.max(0, Math.floor(blockIndex)),
    charOffset: Math.max(0, Math.floor(charOffset)),
  };
}

export function compareLocators(a: BookLocator, b: BookLocator): number {
  if (a.chapterIndex !== b.chapterIndex) return a.chapterIndex - b.chapterIndex;
  if (a.blockIndex !== b.blockIndex) return a.blockIndex - b.blockIndex;
  return a.charOffset - b.charOffset;
}

export function isValidLocator(value: unknown): value is BookLocator {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.chapterIndex === 'number' &&
    Number.isFinite(candidate.chapterIndex) &&
    candidate.chapterIndex >= 0 &&
    typeof candidate.blockIndex === 'number' &&
    Number.isFinite(candidate.blockIndex) &&
    candidate.blockIndex >= 0 &&
    typeof candidate.charOffset === 'number' &&
    Number.isFinite(candidate.charOffset) &&
    candidate.charOffset >= 0
  );
}
