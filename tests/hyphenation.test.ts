import { describe, expect, it } from 'vitest';
import {
  SOFT_HYPHEN,
  hyphenateHtml,
  hyphenateText,
  hyphenateWord,
} from '$lib/core/hyphenation/hyphenator';

const showBreaks = (word: string) => hyphenateWord(word).replaceAll(SOFT_HYPHEN, '-');

describe('Self-written RU + EN Hyphenation Engine', () => {
  it('hyphenates Russian words respecting ь/ъ/й, double consonants and syllable rules', () => {
    expect(showBreaks('молоко')).toBe('мо-ло-ко');
    expect(showBreaks('книга')).toBe('кни-га');
    expect(showBreaks('касса')).toBe('кас-са');
    expect(showBreaks('подъезд')).toBe('подъ-езд');
    expect(showBreaks('майка')).toBe('май-ка');
    expect(showBreaks('пальто')).toBe('паль-то');
    expect(showBreaks('читатель')).toBe('чи-та-тель');

    // Every single hyphenation point must leave >= 2 chars and >= 1 vowel on both sides, and never start right side with ь/ъ/й
    for (const w of ['окно', 'осень', 'улица', 'объявление', 'библиотека', 'перелистывание']) {
      const hyphenated = showBreaks(w);
      let idx = hyphenated.indexOf('-');
      while (idx !== -1) {
        const left = hyphenated.slice(0, idx).replaceAll('-', '');
        const right = hyphenated.slice(idx + 1).replaceAll('-', '');
        expect(left.length).toBeGreaterThanOrEqual(2);
        expect(right.length).toBeGreaterThanOrEqual(2);
        expect(left).toMatch(/[аеёиоуыэюя]/i);
        expect(right).toMatch(/[аеёиоуыэюя]/i);
        expect(right[0]).not.toMatch(/[ьъй]/i);
        idx = hyphenated.indexOf('-', idx + 1);
      }
    }
  });

  it('hyphenates English words using Liang patterns', () => {
    expect(showBreaks('reading')).toContain('-');
    expect(showBreaks('information')).toContain('-');
    expect(showBreaks('development')).toContain('-');
    expect(showBreaks('international')).toContain('-');

    // Does not split inseparable digraphs
    expect(showBreaks('watching')).not.toMatch(/c-h|t-h|s-h/);
  });

  it('skips short words, uppercase acronyms, URLs and code blocks', () => {
    expect(hyphenateWord('дом')).toBe('дом');
    expect(hyphenateWord('book')).toBe('book');
    expect(hyphenateWord('EPUB')).toBe('EPUB');
    expect(hyphenateWord('СССР')).toBe('СССР');

    const withUrl = hyphenateText('Смотрите https://example.com/documentation сегодня');
    expect(withUrl).toContain('https://example.com/documentation');
    expect(withUrl).toContain(SOFT_HYPHEN);

    const html = hyphenateHtml('<p>Библиотека</p><code>documentation</code>');
    expect(html).toContain(SOFT_HYPHEN);
    expect(html.replaceAll(SOFT_HYPHEN, '')).toContain('<p>Библиотека</p>');
    expect(html).toContain('<code>documentation</code>');
  });
});
