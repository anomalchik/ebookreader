import { describe, expect, it } from 'vitest';
import { ZipReader } from '$lib/core/zip/zipReader';
import { buildZip } from './helpers/zipBuilder';

describe('ZipReader', () => {
  it('detects valid ZIP archives via magic bytes', () => {
    const zipBytes = buildZip([{ name: 'hello.txt', content: 'Привет, мир!' }]);
    expect(ZipReader.isZip(zipBytes)).toBe(true);
    expect(ZipReader.isZip(new TextEncoder().encode('<?xml version="1.0"?>'))).toBe(false);
  });

  it('reads uncompressed (STORE) and compressed (DEFLATE) entries with Cyrillic names', async () => {
    const longText = 'Строка текста для проверки сжатия DEFLATE. '.repeat(50);
    const zipBytes = buildZip([
      { name: 'mimetype', content: 'application/epub+zip', compress: false },
      { name: 'книги/глава1.txt', content: longText, compress: true },
    ]);

    const reader = ZipReader.fromBuffer(zipBytes);
    expect(reader.listEntries()).toHaveLength(2);
    expect(reader.has('mimetype')).toBe(true);
    expect(reader.has('КНИГИ/ГЛАВА1.TXT')).toBe(true);

    expect(await reader.readText('mimetype')).toBe('application/epub+zip');
    expect(await reader.readText('книги/глава1.txt')).toBe(longText);
  });

  it('throws clear errors for missing files or corrupted archives', async () => {
    const zipBytes = buildZip([{ name: 'a.txt', content: 'ok' }]);
    const reader = ZipReader.fromBuffer(zipBytes);
    await expect(reader.readText('missing.txt')).rejects.toThrow(/не найден/i);
    expect(() => ZipReader.fromBuffer(new Uint8Array([1, 2, 3, 4, 5]))).toThrow(/Поврежденный/);
  });
});
