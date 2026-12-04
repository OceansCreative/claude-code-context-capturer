/**
 * Context-file size budget (v1.7.0+).
 *
 * Agent context files (CLAUDE.md / AGENTS.md / Cursor rules …) are loaded into
 * every session, so each appended capture costs tokens on every future turn.
 * Research in 2026 (e.g. the ETH Zurich ICLR study) found bloated context
 * files raise inference cost without improving task success — so we show the
 * user how big their files are getting and nudge them toward on-demand
 * storage (MCP store mode) before a file turns into noise.
 *
 * Pure and dependency-free so it can run in the options page, the preview
 * window, the offscreen document, and unit tests alike.
 */

/**
 * Rough token estimate, tuned to be cheap rather than exact.
 *
 * Latin text tokenizes at roughly 4 chars/token, while CJK text is closer to
 * 1 char/token — a capture of a Japanese article would be wildly
 * under-counted by a plain `length / 4`. So ASCII and non-ASCII code points
 * are weighted separately.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let ascii = 0;
  let other = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) < 0x80) ascii += 1;
    else other += 1;
  }
  return Math.ceil(ascii / 4 + other);
}

export type BudgetLevel = 'ok' | 'near' | 'over';

/** Fraction of the budget at which we start warning ("near"). */
export const NEAR_BUDGET_RATIO = 0.8;

/**
 * Classify a token count against a budget. A budget of 0 (or less) disables
 * the check entirely — always 'ok'.
 */
export function assessBudget(tokens: number, budget: number): BudgetLevel {
  if (!budget || budget <= 0) return 'ok';
  if (tokens > budget) return 'over';
  if (tokens >= budget * NEAR_BUDGET_RATIO) return 'near';
  return 'ok';
}

/** Size snapshot of one context file after (or before) a write. */
export interface ContextFileSize {
  fileName: string;
  tokens: number;
}

/**
 * Files from a write that crossed the budget. Returned in input order so the
 * warning names files the way the route lists them.
 */
export function filesOverBudget(
  sizes: ContextFileSize[],
  budget: number
): ContextFileSize[] {
  return sizes.filter((s) => assessBudget(s.tokens, budget) === 'over');
}

/** Compact human form: 950 → "950", 12_345 → "12.3k". */
export function formatTokens(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  return `${(tokens / 1000).toFixed(1).replace(/\.0$/, '')}k`;
}
