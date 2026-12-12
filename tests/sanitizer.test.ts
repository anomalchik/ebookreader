import { describe, expect, it } from 'vitest';
import {
  sanitizeAndIndexChapterHtml,
  sanitizeCss,
  sanitizeHtml,
} from '$lib/core/book/sanitizer';

describe('Book HTML & CSS Sanitizer', () => {
  it('strips scripts, iframes, event handlers and javascript: links', () => {
    const dirty = `
      <p onclick="alert(1)">Безопасный текст</p>
      <script>window.hacked = true;</script>
      <iframe src="https://evil.example"></iframe>
      <a href="javascript:alert(2)">Плохая ссылка</a>
      <a href="https://example.com">Внешняя ссылка</a>
      <img src="blob:https://app/123" onerror="evil()" alt="cover" />
    `;
    const clean = sanitizeHtml(dirty);

    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('Безопасный текст');
    expect(clean).toContain('target="_blank"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('src="blob:https://app/123"');
  });

  it('assigns sequential data-block-index attributes to reading blocks', () => {
    const indexed = sanitizeAndIndexChapterHtml(`
      <section>
        <h2>Глава 1</h2>
        <p>Первый абзац</p>
        <p>Второй абзац</p>
      </section>
    `);

    expect(indexed.blockCount).toBe(3);
    expect(indexed.html).toContain('data-block-index="0"');
    expect(indexed.html).toContain('data-block-index="1"');
    expect(indexed.html).toContain('data-block-index="2"');
    expect(indexed.textLength).toBeGreaterThan(20);
  });

  it('scopes safe CSS and removes theme-breaking or dangerous rules', () => {
    const rawCss = `
      @import url("https://evil.example/x.css");
      body { background-color: #fff; color: #000; font-size: 12px; }
      p.lead { font-style: italic; text-align: center; color: red; }
    `;
    const scoped = sanitizeCss(rawCss, '.reader-content');
    expect(scoped).not.toContain('@import');
    expect(scoped).not.toContain('background-color');
    expect(scoped).not.toContain('color:');
    expect(scoped).toContain('.reader-content p.lead');
    expect(scoped).toContain('font-style: italic');
    expect(scoped).toContain('text-align: center');
  });
});
