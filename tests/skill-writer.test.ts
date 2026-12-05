import { describe, expect, it } from 'vitest';
import { uniqueName } from '@/shared/skill-writer';

describe('uniqueName', () => {
  it('keeps a free name and suffixes a taken one', () => {
    expect(uniqueName('a.md', new Set())).toBe('a.md');
    expect(uniqueName('a.md', new Set(['a.md']))).toBe('a-2.md');
    expect(uniqueName('a.md', new Set(['a.md', 'a-2.md']))).toBe('a-3.md');
  });
});
