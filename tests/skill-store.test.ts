import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKILL_NAME,
  GENERATED_DESCRIPTION_PREFIX,
  buildSkillMd,
  generateDescription,
  parseReferenceMeta,
  sanitizeSkillName,
  splitFrontmatter,
  type ReferenceMeta,
} from '@/shared/skill-store';

const ref = (p: Partial<ReferenceMeta>): ReferenceMeta => ({
  fileName: p.fileName ?? 'a.md',
  title: p.title ?? 'A',
  url: p.url ?? 'https://example.com/a',
  capturedAt: p.capturedAt ?? '2026-12-01T00:00:00.000Z',
});

function frontmatterOf(md: string): Record<string, string> {
  const fm = splitFrontmatter(md)!;
  return Object.fromEntries(
    fm.yaml.split('\n').map((l) => {
      const i = l.indexOf(':');
      const v = l.slice(i + 1).trim();
      return [l.slice(0, i), v.startsWith('"') ? JSON.parse(v) : v];
    })
  );
}

describe('sanitizeSkillName', () => {
  it('lowercases and hyphenates', () => {
    expect(sanitizeSkillName('React Docs & Notes')).toBe('react-docs-notes');
  });
  it('drops reserved words and falls back to the default', () => {
    expect(sanitizeSkillName('claude-refs')).toBe('refs');
    expect(sanitizeSkillName('Anthropic')).toBe(DEFAULT_SKILL_NAME);
    expect(sanitizeSkillName('日本語')).toBe(DEFAULT_SKILL_NAME);
    expect(sanitizeSkillName('')).toBe(DEFAULT_SKILL_NAME);
  });
  it('caps at 64 characters without a trailing hyphen', () => {
    const name = sanitizeSkillName(`${'a'.repeat(63)} b`);
    expect(name.length).toBeLessThanOrEqual(64);
    expect(name.endsWith('-')).toBe(false);
  });
});

describe('parseReferenceMeta', () => {
  it('reads frontmatter fields, unquoting YAML strings', () => {
    const md = '---\nurl: https://x.dev/p\ntitle: "Intro: \\"quoted\\""\ncaptured_at: 2026-12-05T01:02:03.000Z\nparser: generic\n---\n\n# Body';
    expect(parseReferenceMeta('f.md', md)).toEqual({
      fileName: 'f.md',
      title: 'Intro: "quoted"',
      url: 'https://x.dev/p',
      capturedAt: '2026-12-05T01:02:03.000Z',
    });
  });
  it('falls back to the first H1, then the file name', () => {
    expect(parseReferenceMeta('f.md', '# Heading\n\ntext').title).toBe('Heading');
    expect(parseReferenceMeta('some-file.md', 'no heading').title).toBe('some-file');
  });
});

describe('buildSkillMd', () => {
  const refs = [
    ref({ fileName: 'old.md', title: 'Old', capturedAt: '2026-11-01T00:00:00Z' }),
    ref({ fileName: 'new.md', title: 'New [v2]', url: 'https://www.docs.dev/x', capturedAt: '2026-12-01T00:00:00Z' }),
  ];

  it('creates a fresh SKILL.md with valid frontmatter and a newest-first index', () => {
    const md = buildSkillMd(null, 'web-references', refs);
    const fm = frontmatterOf(md);
    expect(fm.name).toBe('web-references');
    expect(fm.description.startsWith(GENERATED_DESCRIPTION_PREFIX)).toBe(true);
    expect(fm.description).toContain('2 pages');
    const newIdx = md.indexOf('(references/new.md)');
    const oldIdx = md.indexOf('(references/old.md)');
    expect(newIdx).toBeGreaterThan(0);
    expect(newIdx).toBeLessThan(oldIdx);
    expect(md).toContain('- [New \\[v2\\]](references/new.md) — docs.dev, 2026-12-01');
  });

  it('keeps the user text and only replaces the index block', () => {
    const first = buildSkillMd(null, 'web-references', refs.slice(0, 1));
    const edited = first.replace('# Web references', '# My refs\n\nHand-written note.');
    const next = buildSkillMd(edited, 'web-references', refs);
    expect(next).toContain('Hand-written note.');
    expect(next).toContain('(references/new.md)');
    expect(next.match(/ccc:index:start/g)).toHaveLength(1);
    expect(frontmatterOf(next).description).toContain('2 pages');
  });

  it('leaves a user-written description alone', () => {
    const custom = '---\nname: web-references\ndescription: My own words.\n---\n\nBody\n';
    const next = buildSkillMd(custom, 'web-references', refs);
    expect(frontmatterOf(next).description).toBe('My own words.');
    expect(next).toContain('Body');
    expect(next).toContain('(references/old.md)');
  });

  it('handles CRLF input', () => {
    const first = buildSkillMd(null, 'x', refs).replace(/\n/g, '\r\n');
    const next = buildSkillMd(first, 'x', []);
    expect(next).toContain('_No references yet._');
    expect(next).not.toContain('\r');
  });
});

describe('generateDescription', () => {
  it('stays within 1024 characters even with very long titles', () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      ref({ fileName: `${i}.md`, title: 'T'.repeat(500) })
    );
    const d = generateDescription(many);
    expect(d.length).toBeLessThanOrEqual(1024);
    expect(d).toContain('20 pages');
    expect(d).toContain('Use when');
  });
  it('strips quotes and newlines from titles', () => {
    const d = generateDescription([ref({ title: 'a "b"\nc' })]);
    expect(d).toContain('"a b c"');
  });
});

describe('review regressions', () => {
  it('strips reserved words repeatedly', () => {
    expect(sanitizeSkillName('clclaudeaude')).toBe(DEFAULT_SKILL_NAME);
  });

  it('never cuts user text when an index marker was deleted', () => {
    const first = buildSkillMd(null, 'x', [ref({})]);
    const broken = `${first.replace('<!-- ccc:index:end -->', '')}\nUSER TEXT KEPT\n`;
    const second = buildSkillMd(broken, 'x', [ref({}), ref({ fileName: 'b.md', title: 'B' })]);
    expect(second).toContain('USER TEXT KEPT');
    expect(second.match(/ccc:index:start/g)).toHaveLength(1);
    expect(second.match(/ccc:index:end/g)).toHaveLength(1);
    const third = buildSkillMd(second, 'x', [ref({})]);
    expect(third).toContain('USER TEXT KEPT');
    expect(third.match(/ccc:index:start/g)).toHaveLength(1);
  });
});
