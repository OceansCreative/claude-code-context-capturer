import { describe, expect, it } from 'vitest';
import {
  entryToReferenceFile,
  matchEntryIds,
  parseCapturedEntries,
  removeEntries,
} from '@/shared/context-entries';
import { parseReferenceMeta } from '@/shared/skill-store';
import { buildAppendBlock } from '@/shared/file-appender';

const fm = (url: string, title: string) =>
  `---\nurl: ${url}\ntitle: ${title}\ncaptured_at: 2026-12-05T00:00:00.000Z\nparser: generic\n---\n`;
const footer = (url: string) => `\n\n---\n\n*Source: [t](${url})*\n`;

const USER = '# Project rules\n\nUse pnpm.\n';
const e1 = buildAppendBlock('## 2026-12-01 10:00 — First page', `${fm('https://a.dev/1', 'First page')}\n## Inner heading\n\nBody one.${footer('https://a.dev/1')}`);
const e2 = buildAppendBlock('## 2026-12-02 11:30 — Second', `Body two without frontmatter.${footer('https://b.dev/2')}`);
const FILE = USER + e1 + e2;

describe('parseCapturedEntries', () => {
  it('finds each capture with its stamp, title and url', () => {
    const entries = parseCapturedEntries(FILE);
    expect(entries.map((e) => [e.stamp, e.title, e.url])).toEqual([
      ['2026-12-01 10:00', 'First page', 'https://a.dev/1'],
      ['2026-12-02 11:30', 'Second', 'https://b.dev/2'],
    ]);
    expect(entries[0].tokens).toBeGreaterThan(0);
    expect(entries[0].content.startsWith('---\nurl:')).toBe(true);
    expect(entries[0].content).toContain('Inner heading');
  });

  it('ignores headings inside code fences and hand-written headings', () => {
    const text = `${USER}\n\`\`\`md\n## 2026-01-01 00:00 — inside fence\n\`\`\`\n\n## Notes\n`;
    expect(parseCapturedEntries(text)).toEqual([]);
  });

  it('stops at the footer so text written after the last capture is kept', () => {
    const text = `${FILE}\nHand-written trailer.\n`;
    const [, second] = parseCapturedEntries(text);
    expect(text.slice(second.start, second.end)).not.toContain('Hand-written trailer');
  });

  it('handles CRLF files', () => {
    expect(parseCapturedEntries(FILE.replace(/\n/g, '\r\n'))).toHaveLength(2);
  });
});

describe('removeEntries', () => {
  it('removes one entry and keeps everything else byte-for-byte', () => {
    const [first, second] = parseCapturedEntries(FILE);
    const out = removeEntries(FILE, [first.id]);
    // One blank line separates the remaining blocks.
    expect(out).toBe(USER + e2.replace(/^\n/, ''));
    expect(out).not.toContain('Body one');
    expect(removeEntries(FILE, [second.id])).toBe(`${USER + e1.replace(/\n$/, '')}\n`);
  });

  it('removes all entries, leaving the hand-written part', () => {
    const ids = parseCapturedEntries(FILE).map((e) => e.id);
    expect(removeEntries(FILE, ids)).toBe(USER);
  });

  it('keeps text after the last capture', () => {
    const text = `${FILE}\nHand-written trailer.\n`;
    const ids = parseCapturedEntries(text).map((e) => e.id);
    const out = removeEntries(text, ids);
    expect(out).toContain('Use pnpm.');
    expect(out).toContain('Hand-written trailer.');
    expect(out).not.toContain('Body two');
  });

  it('works when the file is only captures', () => {
    const text = (e1 + e2).replace(/^\n+/, '');
    const ids = parseCapturedEntries(text).map((e) => e.id);
    expect(removeEntries(text, ids)).toBe('');
  });

  it('ignores unknown ids', () => {
    expect(removeEntries(FILE, ['999999'])).toBe(FILE);
  });
});


describe('matchEntryIds', () => {
  it('re-finds entries after the file shifted', () => {
    const [, second] = parseCapturedEntries(FILE);
    const shifted = `<!-- new line at top -->\n${FILE}`;
    const ids = matchEntryIds(shifted, [second]);
    expect(ids).toHaveLength(1);
    expect(removeEntries(shifted, ids)).not.toContain('Body two');
    expect(removeEntries(shifted, ids)).toContain('Body one');
  });
  it('returns nothing when the entry was edited or removed', () => {
    const [first] = parseCapturedEntries(FILE);
    expect(matchEntryIds(FILE.replace('Body one.', 'Edited.'), [first])).toEqual([]);
  });
});

describe('entryToReferenceFile', () => {
  const slug = (title: string) => title.toLowerCase().replace(/\W+/g, '-');
  it('keeps existing frontmatter', () => {
    const [first] = parseCapturedEntries(FILE);
    const file = entryToReferenceFile(first, slug);
    expect(file.fileName).toBe('first-page.md');
    expect(parseReferenceMeta(file.fileName, file.content)).toMatchObject({
      title: 'First page',
      url: 'https://a.dev/1',
      capturedAt: '2026-12-05T00:00:00.000Z',
    });
  });
  it('adds a minimal header when there is none', () => {
    const [, second] = parseCapturedEntries(FILE);
    const file = entryToReferenceFile(second, slug);
    expect(parseReferenceMeta(file.fileName, file.content)).toMatchObject({
      title: 'Second',
      url: 'https://b.dev/2',
      capturedAt: '2026-12-02T11:30:00',
    });
    expect(file.content).toContain('Body two without frontmatter.');
  });
});

describe('review regressions', () => {
  it('never removes a footer-less capture (its end is unknowable)', () => {
    const noFooter = buildAppendBlock('## 2026-12-03 09:00 — No footer', 'Captured body.');
    const text = `${USER}${noFooter}\n\nMy own notes after it.\n`;
    const [entry] = parseCapturedEntries(text);
    expect(entry.boundaryKnown).toBe(false);
    expect(removeEntries(text, [entry.id])).toBe(text);
    expect(matchEntryIds(text, [entry])).toEqual([]);
  });

  it('handles a longer fence wrapping a shorter one', () => {
    const body = `${fm('https://m.dev/x', 'Nested')}\n\`\`\`\`md\n\`\`\`js\nx()\n\`\`\`\n## 2026-01-01 00:00 — not a heading\n*Source: [fake](https://evil)*\n\`\`\`\`${footer('https://m.dev/x')}`;
    const text = USER + buildAppendBlock('## 2026-12-04 08:00 — Nested', body) + e2;
    const entries = parseCapturedEntries(text);
    expect(entries.map((e) => e.title)).toEqual(['Nested', 'Second']);
    expect(entries[0].url).toBe('https://m.dev/x');
    expect(text.slice(entries[0].start, entries[0].end)).not.toContain('Body two');
    expect(removeEntries(text, [entries[0].id])).toContain('Body two');
  });

  it('keeps CRLF line endings when removing', () => {
    const crlf = FILE.replace(/\n/g, '\r\n');
    const [first] = parseCapturedEntries(crlf);
    const out = removeEntries(crlf, [first.id]);
    expect(out).not.toMatch(/[^\r]\n/);
    expect(out).toContain('Body two');
  });

  it('normalizes CRLF in moved reference files', () => {
    const [first] = parseCapturedEntries(FILE.replace(/\n/g, '\r\n'));
    expect(entryToReferenceFile(first, () => 'x').content).not.toContain('\r');
  });
});
