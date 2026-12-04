import { describe, expect, it } from 'vitest';
import {
  CONTEXT_FILE_PRESETS,
  getPreset,
  initialContentFor,
  savePickerTypesFor,
} from '@/shared/context-file-presets';

describe('context-file presets', () => {
  it('offers AGENTS.md alongside CLAUDE.md', () => {
    const names = CONTEXT_FILE_PRESETS.map((p) => p.suggestedName);
    expect(names).toContain('CLAUDE.md');
    expect(names).toContain('AGENTS.md');
  });
  it('places the Cursor rule under .cursor/rules/', () => {
    expect(getPreset('cursor-mdc').placementHint).toBe('.cursor/rules/');
  });
  it('throws on an unknown preset', () => {
    // @ts-expect-error deliberately invalid id
    expect(() => getPreset('nope')).toThrow();
  });
});

describe('initialContentFor', () => {
  it('seeds a .mdc rule with Cursor frontmatter (agent-requested, not always-on)', () => {
    const seed = initialContentFor('captured-context.mdc');
    expect(seed.startsWith('---\ndescription: ')).toBe(true);
    expect(seed).toContain('alwaysApply: false');
  });
  it('is case-insensitive on the extension', () => {
    expect(initialContentFor('RULES.MDC')).not.toBe('');
  });
  it('leaves Markdown context files empty', () => {
    expect(initialContentFor('AGENTS.md')).toBe('');
    expect(initialContentFor('CLAUDE.md')).toBe('');
  });
});

describe('savePickerTypesFor', () => {
  it('offers only .mdc for a Cursor rule (no .md default to append)', () => {
    expect(savePickerTypesFor('captured-context.mdc')).toEqual([
      { description: 'Cursor rule', accept: { 'text/markdown': ['.mdc'] } },
    ]);
  });
  it('offers .md for Markdown presets', () => {
    expect(savePickerTypesFor('AGENTS.md')[0].accept['text/markdown']).toEqual(['.md']);
  });
});
