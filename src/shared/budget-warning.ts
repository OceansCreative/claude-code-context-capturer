import { filesOverBudget, formatTokens, type ContextFileSize } from './context-budget';
import { t } from './i18n';

/**
 * The user-facing warning for a write that left one or more context files
 * over the token budget, or undefined when everything is within budget (or
 * the budget check is disabled with 0).
 */
export function budgetWarning(
  sizes: ContextFileSize[],
  budget: number
): string | undefined {
  const over = filesOverBudget(sizes, budget);
  if (over.length === 0) return undefined;
  const files = over.map((f) => `${f.fileName} (~${formatTokens(f.tokens)})`).join(', ');
  return t('budgetWarnAfterWrite', [files, formatTokens(budget)]);
}
