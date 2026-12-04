import { describe, expect, it } from 'vitest';
import {
  normalizeNewlines,
  findAlternateMarkdownHref,
  findInLlmsTxt,
  looksLikeMarkdownResponse,
  markdownUrlCandidates,
  normalizePageUrl,
  stripFrontmatter,
  titleFromMarkdown,
} from '@/shared/markdown-source';
import { findMarkdownSource, type FetchLike } from '@/content/parsers/markdown-source';

const MD = '# Getting started\n\n' + 'Install the package and run it. '.repeat(10);

describe('markdownUrlCandidates (llms.txt .md convention)', () => {
  it('appends .md to a file-less path', () => {
    expect(markdownUrlCandidates('https://docs.x.dev/guide/intro#h')).toEqual([
      'https://docs.x.dev/guide/intro.md',
    ]);
  });
  it('uses index.html.md for trailing-slash URLs, then the slashless .md', () => {
    expect(markdownUrlCandidates('https://docs.x.dev/guide/')).toEqual([
      'https://docs.x.dev/guide/index.html.md',
      'https://docs.x.dev/guide.md',
    ]);
  });
  it('handles .html pages both ways', () => {
    expect(markdownUrlCandidates('https://x.dev/a/b.html')).toEqual([
      'https://x.dev/a/b.html.md',
      'https://x.dev/a/b.md',
    ]);
  });
  it('root → /index.html.md', () => {
    expect(markdownUrlCandidates('https://x.dev/')).toEqual(['https://x.dev/index.html.md']);
  });
  it('skips query-selected pages and hash-routed SPAs (path alone is ambiguous)', () => {
    expect(markdownUrlCandidates('https://x.dev/view?doc=5')).toEqual([]);
    expect(markdownUrlCandidates('https://app.x.dev/#/docs/foo')).toEqual([]);
    expect(markdownUrlCandidates('https://app.x.dev/#!/docs/foo')).toEqual([]);
    // A plain in-page anchor is fine.
    expect(markdownUrlCandidates('https://x.dev/docs/a#install')).toEqual([
      'https://x.dev/docs/a.md',
    ]);
  });
  it('skips raw text pages and non-http URLs', () => {
    expect(markdownUrlCandidates('https://x.dev/readme.md')).toEqual([]);
    expect(markdownUrlCandidates('https://x.dev/llms.txt')).toEqual([]);
    expect(markdownUrlCandidates('file:///tmp/a')).toEqual([]);
    expect(markdownUrlCandidates('not a url')).toEqual([]);
  });
});

describe('findAlternateMarkdownHref', () => {
  it('resolves a text/markdown alternate against the page', () => {
    expect(
      findAlternateMarkdownHref(
        [
          { rel: 'alternate', type: 'application/rss+xml', href: '/feed' },
          { rel: 'alternate', type: 'text/markdown', href: 'intro.md' },
        ],
        'https://x.dev/docs/intro'
      )
    ).toBe('https://x.dev/docs/intro.md');
  });
  it('ignores cross-origin alternates', () => {
    expect(
      findAlternateMarkdownHref(
        [{ rel: 'alternate', type: 'text/markdown', href: 'https://evil.dev/a.md' }],
        'https://x.dev/docs/a'
      )
    ).toBeNull();
  });
  it('ignores non-alternate links', () => {
    expect(
      findAlternateMarkdownHref(
        [{ rel: 'stylesheet', type: 'text/markdown', href: '/a.md' }],
        'https://x.dev/'
      )
    ).toBeNull();
  });
});

describe('findInLlmsTxt', () => {
  const llms = [
    '# Example',
    '> Docs',
    '## Docs',
    '- [Intro](https://x.dev/docs/intro.md): start here',
    '- [Guide](/docs/guide/index.html.md)',
    '- [Home](https://x.dev/)',
  ].join('\n');
  it('matches a page by its .md entry', () => {
    expect(findInLlmsTxt(llms, 'https://x.dev/docs/intro#top')).toBe(
      'https://x.dev/docs/intro.md'
    );
  });
  it('matches index.html.md entries and relative links', () => {
    expect(findInLlmsTxt(llms, 'https://x.dev/docs/guide/')).toBe(
      'https://x.dev/docs/guide/index.html.md'
    );
  });
  it('matches a page whose Markdown lives under a prefix, when unambiguous', () => {
    expect(findInLlmsTxt('- [A](/md/docs/a.md)', 'https://x.dev/docs/a')).toBe(
      'https://x.dev/md/docs/a.md'
    );
    expect(
      findInLlmsTxt('- [A](/md/docs/a.md)\n- [A2](/v2/docs/a.md)', 'https://x.dev/docs/a')
    ).toBeNull();
  });
  it('does not suffix-match single-segment pages', () => {
    expect(findInLlmsTxt('- [I](/docs/intro.md)', 'https://x.dev/intro')).toBeNull();
  });
  it('ignores cross-origin entries', () => {
    expect(findInLlmsTxt('- [A](https://other.dev/docs/a.md)', 'https://x.dev/docs/a')).toBeNull();
  });
  it('returns null when the page is not listed', () => {
    expect(findInLlmsTxt(llms, 'https://x.dev/docs/other')).toBeNull();
  });
});

describe('looksLikeMarkdownResponse', () => {
  it('accepts markdown and plain text', () => {
    expect(looksLikeMarkdownResponse('text/markdown; charset=utf-8', MD)).toBe(true);
    expect(looksLikeMarkdownResponse('text/plain', MD)).toBe(true);
    expect(looksLikeMarkdownResponse(null, MD)).toBe(true);
  });
  it("rejects an SPA's HTML catch-all, even mislabelled", () => {
    expect(looksLikeMarkdownResponse('text/html', MD)).toBe(false);
    expect(looksLikeMarkdownResponse('text/plain', '<!DOCTYPE html><html>' + MD)).toBe(false);
  });
  it('rejects tiny bodies', () => {
    expect(looksLikeMarkdownResponse('text/markdown', '# hi')).toBe(false);
  });
});

describe('stripFrontmatter / titleFromMarkdown / normalizePageUrl', () => {
  it('drops a leading YAML block only', () => {
    expect(stripFrontmatter('---\ntitle: X\n---\n\n# Body\n')).toBe('# Body\n');
    expect(stripFrontmatter('# Body\n---\nnot: fm\n---\n')).toBe('# Body\n---\nnot: fm\n---\n');
  });
  it('takes the first H1 outside code fences', () => {
    expect(titleFromMarkdown('```sh\n# comment\n```\n# Real Title #\n')).toBe('Real Title');
    expect(titleFromMarkdown('## only h2')).toBeNull();
  });
  it('normalizes CRLF and CR to LF', () => {
    expect(normalizeNewlines('a\r\nb\rc\n')).toBe('a\nb\nc\n');
  });
  it('normalizes away query, hash and trailing slash', () => {
    expect(normalizePageUrl('https://x.dev/a/?q=1#h')).toBe('https://x.dev/a');
  });
});

function fakeFetch(routes: Record<string, { body: string; type?: string }>) {
  const calls: string[] = [];
  const fn: FetchLike = async (url) => {
    calls.push(url);
    const r = routes[url];
    if (!r) return new Response('not found', { status: 404 });
    return new Response(r.body, {
      status: 200,
      headers: { 'content-type': r.type ?? 'text/markdown' },
    });
  };
  return { fn, calls };
}

describe('findMarkdownSource (fetch orchestration)', () => {
  it('prefers the advertised alternate link', async () => {
    const { fn, calls } = fakeFetch({ 'https://x.dev/raw/intro.md': { body: MD } });
    const hit = await findMarkdownSource(
      'https://x.dev/docs/intro',
      [{ rel: 'alternate', type: 'text/markdown', href: '/raw/intro.md' }],
      fn
    );
    expect(hit?.sourceUrl).toBe('https://x.dev/raw/intro.md');
    expect(calls).toEqual(['https://x.dev/raw/intro.md']);
  });
  it('falls back to the <page>.md probe', async () => {
    const { fn } = fakeFetch({ 'https://x.dev/docs/intro.md': { body: MD } });
    const hit = await findMarkdownSource('https://x.dev/docs/intro', [], fn);
    expect(hit?.markdown).toBe(MD);
  });
  it('rejects an HTML catch-all and then consults /llms.txt', async () => {
    const { fn, calls } = fakeFetch({
      'https://x.dev/docs/intro.md': { body: '<!doctype html><html></html>' + MD, type: 'text/html' },
      'https://x.dev/llms.txt': { body: '- [Intro](/md/docs/intro.md)\n', type: 'text/plain' },
      'https://x.dev/md/docs/intro.md': { body: MD },
    });
    // llms.txt lists the page's Markdown under a separate /md/ tree.
    const hit = await findMarkdownSource('https://x.dev/docs/intro', [], fn);
    expect(hit?.sourceUrl).toBe('https://x.dev/md/docs/intro.md');
    expect(calls).toContain('https://x.dev/llms.txt');
  });
  it('returns null when nothing is available', async () => {
    const { fn } = fakeFetch({});
    expect(await findMarkdownSource('https://x.dev/docs/intro', [], fn)).toBeNull();
  });
  it('stops probing once the overall deadline passes', async () => {
    const { fn, calls } = fakeFetch({});
    let t = 0;
    const clock = () => {
      t += 2000; // each check advances the clock 2 s
      return t;
    };
    await findMarkdownSource('https://x.dev/docs/intro/', [], fn, clock);
    expect(calls.length).toBeLessThan(3);
  });
  it('survives a throwing fetch', async () => {
    const fn: FetchLike = async () => {
      throw new TypeError('network');
    };
    expect(await findMarkdownSource('https://x.dev/docs/intro', [], fn)).toBeNull();
  });
});
