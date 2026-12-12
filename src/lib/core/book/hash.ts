export async function computeBookId(input: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', copy);
    const hashBytes = new Uint8Array(hashBuffer);
    return Array.from(hashBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Deterministic FNV-1a 64-bit fallback if subtle crypto is unavailable (e.g. insecure HTTP context)
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < copy.byteLength; i++) {
    const byte = copy[i];
    if (i % 2 === 0) {
      h1 ^= byte;
      h1 = Math.imul(h1, 0x01000193);
    } else {
      h2 ^= byte;
      h2 = Math.imul(h2, 0x01000193);
    }
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}_${copy.byteLength}`;
}
