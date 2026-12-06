import { describe, expect, it } from 'vitest';
import {
  findContextFiles,
  modeAfterLinking,
  shouldSuggestFileMode,
  type DirLike,
} from '@/shared/project-setup';

/** A fake directory tree: string = file, object = directory. */
type Tree = { [name: string]: string | Tree };

function fakeDir(tree: Tree): DirLike {
  const notFound = () => new DOMException('missing', 'NotFoundError');
  const mismatch = () => new DOMException('wrong kind', 'TypeMismatchError');
  return {
    async getDirectoryHandle(name) {
      const entry = tree[name];
      if (entry === undefined) throw notFound();
      if (typeof entry === 'string') throw mismatch();
      return fakeDir(entry);
    },
    async getFileHandle(name) {
      const entry = tree[name];
      if (entry === undefined) throw notFound();
      if (typeof entry !== 'string') throw mismatch();
      return { kind: 'file', name } as unknown as FileSystemFileHandle;
    },
  };
}

describe('findContextFiles', () => {
  it('finds known files in a fixed order, including nested ones', async () => {
    const found = await findContextFiles(
      fakeDir({
        'AGENTS.md': '',
        'CLAUDE.md': '',
        'README.md': '',
        '.github': { 'copilot-instructions.md': '' },
      })
    );
    expect(found.map((f) => f.path)).toEqual([
      'CLAUDE.md',
      'AGENTS.md',
      '.github/copilot-instructions.md',
    ]);
    expect(found[0].handle.name).toBe('CLAUDE.md');
  });

  it('skips directories with a known file name and missing parents', async () => {
    const found = await findContextFiles(
      fakeDir({ '.clinerules': { 'rules.md': '' }, '.github': 'not a dir' })
    );
    expect(found).toEqual([]);
  });

  it('returns nothing for an empty folder', async () => {
    expect(await findContextFiles(fakeDir({}))).toEqual([]);
  });
});

describe('modeAfterLinking', () => {
  it('switches only the untouched clipboard default', () => {
    expect(modeAfterLinking('clipboard', 'context-file')).toBe('claude-md');
    expect(modeAfterLinking('clipboard', 'skill')).toBe('skill');
    expect(modeAfterLinking('append-buffer', 'context-file')).toBeNull();
    expect(modeAfterLinking('both', 'skill')).toBeNull();
    expect(modeAfterLinking('mcp-store', 'context-file')).toBeNull();
  });
});

describe('shouldSuggestFileMode', () => {
  it('flags a linked target that the mode never writes to', () => {
    expect(shouldSuggestFileMode({ mode: 'clipboard', hasLinkedRoute: true, hasSkillDir: false })).toBe(true);
    expect(shouldSuggestFileMode({ mode: 'both', hasLinkedRoute: false, hasSkillDir: true })).toBe(true);
  });

  it('stays quiet when nothing is linked or the mode already writes files', () => {
    expect(shouldSuggestFileMode({ mode: 'clipboard', hasLinkedRoute: false, hasSkillDir: false })).toBe(false);
    expect(shouldSuggestFileMode({ mode: 'claude-md', hasLinkedRoute: true, hasSkillDir: false })).toBe(false);
    expect(shouldSuggestFileMode({ mode: 'skill', hasLinkedRoute: false, hasSkillDir: true })).toBe(false);
  });
});

describe('findContextFiles errors', () => {
  it('reports errors other than not-found', async () => {
    const dir: DirLike = {
      async getDirectoryHandle() {
        throw new DOMException('denied', 'NotAllowedError');
      },
      async getFileHandle() {
        throw new DOMException('denied', 'NotAllowedError');
      },
    };
    await expect(findContextFiles(dir)).rejects.toThrow('denied');
  });
});

describe('defaultSelection', () => {
  it('prefers CLAUDE.md, then AGENTS.md, then the first file', async () => {
    const { defaultSelection } = await import('@/shared/project-setup');
    expect(defaultSelection([{ path: 'AGENTS.md' }, { path: 'CLAUDE.md' }])).toBe('CLAUDE.md');
    expect(defaultSelection([{ path: '.cursorrules' }, { path: 'AGENTS.md' }])).toBe('AGENTS.md');
    expect(defaultSelection([{ path: '.cursorrules' }])).toBe('.cursorrules');
    expect(defaultSelection([])).toBeNull();
  });
});

describe('modeHintKind', () => {
  it('uses buffer wording only for the buffer mode', async () => {
    const { modeHintKind } = await import('@/shared/project-setup');
    expect(modeHintKind('append-buffer')).toBe('buffer');
    expect(modeHintKind('clipboard')).toBe('clipboard');
    expect(modeHintKind('both')).toBe('clipboard');
  });
});
