/**
 * Review prompt + uninstall feedback (v1.8.0+).
 *
 * Two lightweight feedback loops, both local-only:
 *
 * 1. Review prompt — after a few successful captures, the popup shows a single
 *    small card asking whether the extension is useful, offering BOTH a store
 *    review link and a "report an issue / request" link side by side (no
 *    satisfaction gate: every user sees both, as Chrome Web Store policy on
 *    rating manipulation expects). Any button retires the card for good.
 *
 * 2. Uninstall survey — `chrome.runtime.setUninstallURL` opens a short form
 *    when the extension is removed, so we can learn why people leave. Nothing
 *    is sent by the extension itself; the browser just opens the page.
 *
 * The counter lives in chrome.storage.local (per device, no sync write-rate
 * limits). Pure state logic is exported separately for unit tests.
 */

/** Chrome Web Store item id of the published extension. */
export const STORE_ITEM_ID = 'bnhoinbchkcamklfcpnjplljjodiikfo';
export const STORE_REVIEW_URL = `https://chromewebstore.google.com/detail/${STORE_ITEM_ID}/reviews`;

/**
 * Microsoft Edge Add-ons id, filled in once the Edge listing is approved
 * (v1.10.0+). While empty, Edge users are sent to the Chrome Web Store
 * listing, which Edge can also install from.
 */
export const EDGE_ADDON_ID = '';

/** The review page for the store the user installed from. */
export function storeReviewUrl(userAgent: string): string {
  if (EDGE_ADDON_ID && /\bEdg\//.test(userAgent)) {
    return `https://microsoftedge.microsoft.com/addons/detail/${EDGE_ADDON_ID}`;
  }
  return STORE_REVIEW_URL;
}

const REPO_URL = 'https://github.com/OceansCreative/claude-code-context-capturer';
export const FEEDBACK_URL = `${REPO_URL}/issues/new/choose`;

/** Successful captures before the review card appears. */
export const REVIEW_PROMPT_THRESHOLD = 5;

export type ReviewPromptStatus = 'pending' | 'reviewed' | 'feedback' | 'dismissed';

export interface ReviewPromptState {
  /** Successful captures counted so far (stops counting at the threshold). */
  successCount: number;
  /** 'pending' until the user clicks any button on the card. */
  status: ReviewPromptStatus;
}

export const DEFAULT_REVIEW_PROMPT_STATE: ReviewPromptState = {
  successCount: 0,
  status: 'pending',
};

/** Normalize whatever is in storage (missing, partial, corrupted) into a valid state. */
export function normalizeReviewPromptState(raw: unknown): ReviewPromptState {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<ReviewPromptState>;
  const count = Number(obj.successCount);
  const status: ReviewPromptStatus =
    obj.status === 'reviewed' || obj.status === 'feedback' || obj.status === 'dismissed'
      ? obj.status
      : 'pending';
  return {
    successCount: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
    status,
  };
}

/**
 * State after one more successful capture, or `null` when nothing needs to be
 * written (already answered, or already at the threshold) — keeps storage
 * writes off the capture hot path once the card is due.
 */
export function stateAfterCapture(
  state: ReviewPromptState,
  threshold = REVIEW_PROMPT_THRESHOLD
): ReviewPromptState | null {
  if (state.status !== 'pending') return null;
  if (state.successCount >= threshold) return null;
  return { ...state, successCount: state.successCount + 1 };
}

/** Whether the popup should show the review card. */
export function shouldShowReviewPrompt(
  state: ReviewPromptState,
  threshold = REVIEW_PROMPT_THRESHOLD
): boolean {
  return state.status === 'pending' && state.successCount >= threshold;
}

/**
 * Uninstall survey URL: a GitHub issue form, with the extension version
 * pre-filled (issue forms fill a field from the query parameter of the same
 * id). Only the version is included — no identifiers, no usage data.
 */
export function buildUninstallSurveyUrl(version: string): string {
  const params = new URLSearchParams({
    template: 'uninstall-feedback.yml',
    labels: 'uninstall-feedback',
    version,
  });
  return `${REPO_URL}/issues/new?${params.toString()}`;
}

// ---------------------------------------------------------------------------
// chrome.storage.local wrappers
// ---------------------------------------------------------------------------

const REVIEW_PROMPT_KEY = 'ccc.reviewPrompt';

export async function loadReviewPromptState(): Promise<ReviewPromptState> {
  return new Promise((resolve) => {
    chrome.storage.local.get([REVIEW_PROMPT_KEY], (result) => {
      resolve(normalizeReviewPromptState(result?.[REVIEW_PROMPT_KEY]));
    });
  });
}

async function saveReviewPromptState(state: ReviewPromptState): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [REVIEW_PROMPT_KEY]: state }, () => resolve());
  });
}

/** Count one successful capture (called by the service worker). */
export async function recordSuccessfulCapture(): Promise<void> {
  const next = stateAfterCapture(await loadReviewPromptState());
  if (next) await saveReviewPromptState(next);
}

/** Retire the card with the user's choice. */
export async function answerReviewPrompt(
  status: Exclude<ReviewPromptStatus, 'pending'>
): Promise<void> {
  const current = await loadReviewPromptState();
  await saveReviewPromptState({ ...current, status });
}
