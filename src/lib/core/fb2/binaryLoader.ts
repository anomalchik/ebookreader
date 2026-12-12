interface BinaryRecord {
  id: string;
  contentType: string;
  base64: string;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  const binaryStr = atob(cleaned);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

export class Fb2BinaryLoader {
  private readonly records = new Map<string, BinaryRecord>();
  private readonly lowerMap = new Map<string, string>();
  private readonly blobCache = new Map<string, Blob>();
  private readonly urlCache = new Map<string, string>();

  add(id: string, contentType: string, base64: string): void {
    const cleanId = id.replace(/^#/, '').trim();
    if (!cleanId) return;
    this.records.set(cleanId, {
      id: cleanId,
      contentType: contentType || 'application/octet-stream',
      base64,
    });
    this.lowerMap.set(cleanId.toLowerCase(), cleanId);
  }

  private resolveKey(ref: string): string | undefined {
    const clean = ref.replace(/^#/, '').trim();
    if (this.records.has(clean)) return clean;
    return this.lowerMap.get(clean.toLowerCase());
  }

  getBlob(ref: string): { blob: Blob; contentType: string } | null {
    const key = this.resolveKey(ref);
    if (!key) return null;

    const record = this.records.get(key)!;
    let blob = this.blobCache.get(key);
    if (!blob) {
      try {
        const bytes = base64ToUint8Array(record.base64);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        blob = new Blob([copy], { type: record.contentType });
        this.blobCache.set(key, blob);
      } catch {
        return null;
      }
    }

    return { blob, contentType: record.contentType };
  }

  getBlobUrl(ref: string): string | null {
    const key = this.resolveKey(ref);
    if (!key) return null;

    const existing = this.urlCache.get(key);
    if (existing) return existing;

    const result = this.getBlob(key);
    if (!result) return null;

    const url = URL.createObjectURL(result.blob);
    this.urlCache.set(key, url);
    return url;
  }

  dispose(): void {
    for (const url of this.urlCache.values()) {
      URL.revokeObjectURL(url);
    }
    this.urlCache.clear();
    this.blobCache.clear();
  }
}
