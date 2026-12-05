import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_CHUNKS,
  chunkByTokens,
  splitCaptureMarkdown,
  summarizeCapture,
  summarizerAvailability,
  type SummarizerLike,
} from '@/shared/on-device-summary';
import { estimateTokens } from '@/shared/context-budget';

const HEAD = '---\nurl: https://x.dev/a\ntitle: A\ncaptured_at: 2026-12-05T00:00:00.000Z\nparser: generic\n---\n';
const FOOT = '\n\n---\n\n*Source: [A](https://x.dev/a)*\n';

describe('splitCaptureMarkdown', () => {
  it('separates frontmatter, body and footer', () => {
    const parts = splitCaptureMarkdown(`${HEAD}\n# A\n\nBody text.${FOOT}`);
    expect(parts.head).toBe(HEAD);
    expect(parts.body).toBe('# A\n\nBody text.');
    expect(parts.foot).toContain('*Source: [A](https://x.dev/a)*');
  });
  it('handles a capture without frontmatter or footer', () => {
    expect(splitCaptureMarkdown('Just body\n')).toEqual({ head: '', body: 'Just body', foot: '' });
  });
  it('recognizes the Japanese footer', () => {
    expect(splitCaptureMarkdown('Body\n\n---\n\n*出典: [A](https://x)*\n').foot).toContain('出典');
  });
});

describe('chunkByTokens', () => {
  it('keeps paragraphs together under the limit', () => {
    const text = ['a '.repeat(100), 'b '.repeat(100), 'c '.repeat(100)].join('\n\n');
    const chunks = chunkByTokens(text, 120);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(estimateTokens(c)).toBeLessThanOrEqual(120);
    expect(chunks.join(' ')).toContain('c c');
  });
  it('cuts an oversized paragraph (CJK counts ~1 token per char)', () => {
    const chunks = chunkByTokens('あ'.repeat(1000), 300);
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    for (const c of chunks) expect(estimateTokens(c)).toBeLessThanOrEqual(300);
    expect(chunks.join('')).toBe('あ'.repeat(1000));
  });
});

function fakeSummarizer(inputQuota = 4000): SummarizerLike & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    inputQuota,
    summarize: async (text: string) => {
      calls.push(text);
      return `* point ${calls.length}`;
    },
  };
}

describe('summarizeCapture', () => {
  it('keeps frontmatter and footer and replaces the body with key points', async () => {
    const s = fakeSummarizer();
    const out = await summarizeCapture(`${HEAD}\n# A\n\nLong body.${FOOT}`, s, {
      title: 'A',
      url: 'https://x.dev/a',
      locale: 'en',
    });
    expect(out.markdown.startsWith(HEAD)).toBe(true);
    expect(out.markdown).toContain('## Key points');
    expect(out.markdown).toContain('* point 1');
    expect(out.markdown).toContain('Full page: https://x.dev/a');
    expect(out.markdown).not.toContain('Long body.');
    expect(out.markdown.trimEnd().endsWith('*Source: [A](https://x.dev/a)*')).toBe(true);
    expect(out.truncated).toBe(false);
    expect(out.markdown).toContain('* point 1\n\n---\n\n*Source:');
  });

  it('summarizes in chunks and caps very long pages', async () => {
    const s = fakeSummarizer(1000);
    const body = Array.from({ length: 80 }, (_, i) => `Paragraph ${i} ${'word '.repeat(150)}`).join('\n\n');
    const progress: number[] = [];
    const out = await summarizeCapture(body, s, {
      title: 'A',
      url: 'https://x.dev/a',
      locale: 'ja',
      onChunk: (done) => progress.push(done),
    });
    expect(s.calls).toHaveLength(MAX_CHUNKS);
    expect(out.truncated).toBe(true);
    expect(out.markdown).toContain('## 要点');
    expect(out.markdown).toContain('前半のみ');
    expect(progress.at(-1)).toBe(MAX_CHUNKS);
  });
});

describe('summarizerAvailability', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('is unavailable when the API is missing', async () => {
    expect(await summarizerAvailability('en')).toBe('unavailable');
  });
  it('passes through the API answer and swallows errors', async () => {
    vi.stubGlobal('Summarizer', { availability: async () => 'downloadable', create: vi.fn() });
    expect(await summarizerAvailability('ja')).toBe('downloadable');
    vi.stubGlobal('Summarizer', { availability: async () => { throw new Error('x'); }, create: vi.fn() });
    expect(await summarizerAvailability('ja')).toBe('unavailable');
  });
});
