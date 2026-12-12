import type { ZipEntryInfo } from './types';

const SIG_LOCAL_FILE = 0x04034b50;
const SIG_CENTRAL_DIR = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const MAX_EOCD_SEARCH = 65535 + 22;

function toUint8Array(input: ArrayBuffer | Uint8Array): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

function normalizeZipPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function decodeZipFilename(bytes: Uint8Array, isUtf8: boolean): string {
  if (isUtf8) {
    return new TextDecoder('utf-8').decode(bytes);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Older Russian ZIP tools (e.g. DOS/Windows) often encode filenames in CP866 or Windows-1251
    for (const enc of ['ibm866', 'windows-1251', 'latin1']) {
      try {
        return new TextDecoder(enc).decode(bytes);
      } catch {
        // Try next encoding
      }
    }
    return new TextDecoder('utf-8').decode(bytes);
  }
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Браузер не поддерживает DecompressionStream для распаковки ZIP');
  }

  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();

  // Pass an independent ArrayBuffer slice so TypeScript & streams are happy with BufferSource
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);

  const writePromise = writer.write(copy).then(() => writer.close());
  const reader = stream.readable.getReader();

  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      totalLength += value.byteLength;
    }
  }

  await writePromise;

  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export class ZipReader {
  private readonly bytes: Uint8Array;
  private readonly view: DataView;
  private readonly entries: Map<string, ZipEntryInfo>;
  private readonly lowerMap: Map<string, string>;

  private constructor(bytes: Uint8Array, entries: Map<string, ZipEntryInfo>) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.entries = entries;
    this.lowerMap = new Map();
    for (const key of entries.keys()) {
      this.lowerMap.set(key.toLowerCase(), key);
    }
  }

  static isZip(input: ArrayBuffer | Uint8Array): boolean {
    const bytes = toUint8Array(input);
    if (bytes.byteLength < 4) return false;
    return (
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
        (bytes[2] === 0x05 && bytes[3] === 0x06))
    );
  }

  static fromBuffer(input: ArrayBuffer | Uint8Array): ZipReader {
    const bytes = toUint8Array(input);
    if (bytes.byteLength < 22) {
      throw new Error('Поврежденный ZIP-архив: слишком маленький размер файла');
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Search backwards for End of Central Directory signature
    const minOffset = Math.max(0, bytes.byteLength - MAX_EOCD_SEARCH);
    let eocdOffset = -1;
    for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === SIG_EOCD) {
        const commentLen = view.getUint16(i + 20, true);
        if (i + 22 + commentLen === bytes.byteLength) {
          eocdOffset = i;
          break;
        }
      }
    }

    if (eocdOffset === -1) {
      throw new Error('Поврежденный ZIP-архив: не найден заголовок EOCD');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const centralDirSize = view.getUint32(eocdOffset + 12, true);
    const centralDirOffset = view.getUint32(eocdOffset + 16, true);

    if (
      totalEntries === 0xffff ||
      centralDirSize === 0xffffffff ||
      centralDirOffset === 0xffffffff
    ) {
      throw new Error('Архивы ZIP64 пока не поддерживаются');
    }

    if (centralDirOffset + centralDirSize > bytes.byteLength) {
      throw new Error('Поврежденный ZIP-архив: некорректное смещение каталога');
    }

    const entries = new Map<string, ZipEntryInfo>();
    let cursor = centralDirOffset;

    for (let i = 0; i < totalEntries; i++) {
      if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== SIG_CENTRAL_DIR) {
        throw new Error('Поврежденный ZIP-архив: ошибка чтения Central Directory');
      }

      const flags = view.getUint16(cursor + 8, true);
      const compressionMethod = view.getUint16(cursor + 10, true);
      const crc32 = view.getUint32(cursor + 16, true);
      const compressedSize = view.getUint32(cursor + 20, true);
      const uncompressedSize = view.getUint32(cursor + 24, true);
      const nameLen = view.getUint16(cursor + 28, true);
      const extraLen = view.getUint16(cursor + 30, true);
      const commentLen = view.getUint16(cursor + 32, true);
      const localHeaderOffset = view.getUint32(cursor + 42, true);

      const nameStart = cursor + 46;
      const nameEnd = nameStart + nameLen;
      if (nameEnd > bytes.byteLength) {
        throw new Error('Поврежденный ZIP-архив: обрезано имя файла');
      }

      const isUtf8 = (flags & 0x0800) !== 0;
      const rawName = decodeZipFilename(bytes.subarray(nameStart, nameEnd), isUtf8);
      const name = normalizeZipPath(rawName);

      entries.set(name, {
        name,
        compressedSize,
        uncompressedSize,
        compressionMethod,
        localHeaderOffset,
        crc32,
        isDirectory: name.endsWith('/'),
        utf8: isUtf8,
      });

      cursor = nameEnd + extraLen + commentLen;
    }

    return new ZipReader(bytes, entries);
  }

  listEntries(): ZipEntryInfo[] {
    return Array.from(this.entries.values());
  }

  getEntry(path: string): ZipEntryInfo | undefined {
    const normalized = normalizeZipPath(path);
    const direct = this.entries.get(normalized);
    if (direct) return direct;
    const lowerKey = this.lowerMap.get(normalized.toLowerCase());
    return lowerKey ? this.entries.get(lowerKey) : undefined;
  }

  has(path: string): boolean {
    return this.getEntry(path) !== undefined;
  }

  async readBytes(path: string): Promise<Uint8Array> {
    const entry = this.getEntry(path);
    if (!entry) {
      throw new Error(`Файл не найден в архиве: ${path}`);
    }
    if (entry.isDirectory) {
      return new Uint8Array(0);
    }

    const offset = entry.localHeaderOffset;
    if (offset + 30 > this.bytes.byteLength || this.view.getUint32(offset, true) !== SIG_LOCAL_FILE) {
      throw new Error(`Поврежденный заголовок файла в архиве: ${entry.name}`);
    }

    const localNameLen = this.view.getUint16(offset + 26, true);
    const localExtraLen = this.view.getUint16(offset + 28, true);
    const dataStart = offset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;

    if (dataEnd > this.bytes.byteLength) {
      throw new Error(`Выход за пределы архива при чтении: ${entry.name}`);
    }

    const rawData = this.bytes.subarray(dataStart, dataEnd);

    if (entry.compressionMethod === 0) {
      return rawData.slice();
    }

    if (entry.compressionMethod === 8) {
      return inflateRaw(rawData);
    }

    throw new Error(
      `Неподдерживаемый метод сжатия ZIP (${entry.compressionMethod}) для файла ${entry.name}`,
    );
  }

  async readText(path: string, encoding = 'utf-8'): Promise<string> {
    const data = await this.readBytes(path);
    return new TextDecoder(encoding).decode(data);
  }
}
