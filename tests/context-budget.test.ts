import { describe, expect, it } from 'vitest';
import {
  assessBudget,
  estimateTokens,
  filesOverBudget,
  formatTokens,
} from '@/shared/context-budget';
import { budgetWarning } from '@/shared/budget-warning';

describe('estimateTokens', () => {
  it('is 0 for empty text', () => {
    expect(estimateTokens('')).toBe(0);
  });
  it('counts ASCII at ~4 chars/token', () => {
    expect(estimateTokens('a'.repeat(400))).toBe(100);
  });
  it('counts CJK at ~1 char/token (not under-counted like length/4)', () => {
    expect(estimateTokens('日本語のテキスト')).toBe(8);
  });
  it('mixes both', () => {
    expect(estimateTokens('abcd日本')).toBe(3);
  });
});

describe('assessBudget', () => {
  it('budget 0 disables the check', () => {
    expect(assessBudget(1_000_000, 0)).toBe('ok');
  });
  it('ok below 80%', () => {
    expect(assessBudget(799, 1000)).toBe('ok');
  });
  it('near from 80% up to the budget', () => {
    expect(assessBudget(800, 1000)).toBe('near');
    expect(assessBudget(1000, 1000)).toBe('near');
  });
  it('over past the budget', () => {
    expect(assessBudget(1001, 1000)).toBe('over');
  });
});

describe('filesOverBudget / formatTokens / budgetWarning', () => {
  const sizes = [
    { fileName: 'CLAUDE.md', tokens: 9200 },
    { fileName: 'AGENTS.md', tokens: 300 },
  ];
  it('returns only files past the budget, in order', () => {
    expect(filesOverBudget(sizes, 8000).map((f) => f.fileName)).toEqual(['CLAUDE.md']);
  });
  it('formats compactly', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(9200)).toBe('9.2k');
    expect(formatTokens(8000)).toBe('8k');
  });
  it('builds a warning naming the file and budget', () => {
    const w = budgetWarning(sizes, 8000);
    expect(w).toContain('CLAUDE.md (~9.2k)');
    expect(w).toContain('~8k-token budget');
    expect(w).not.toContain('AGENTS.md');
  });
  it('no warning when within budget or disabled', () => {
    expect(budgetWarning(sizes, 20000)).toBeUndefined();
    expect(budgetWarning(sizes, 0)).toBeUndefined();
  });
});
