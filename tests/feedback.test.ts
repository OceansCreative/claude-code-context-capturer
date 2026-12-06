import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_REVIEW_PROMPT_STATE,
  REVIEW_PROMPT_THRESHOLD,
  STORE_REVIEW_URL,
  answerReviewPrompt,
  buildUninstallSurveyUrl,
  loadReviewPromptState,
  normalizeReviewPromptState,
  recordSuccessfulCapture,
  shouldShowReviewPrompt,
  stateAfterCapture,
} from '@/shared/feedback';

describe('normalizeReviewPromptState', () => {
  it('defaults for missing / garbage input', () => {
    expect(normalizeReviewPromptState(undefined)).toEqual(DEFAULT_REVIEW_PROMPT_STATE);
    expect(normalizeReviewPromptState('x')).toEqual(DEFAULT_REVIEW_PROMPT_STATE);
    expect(normalizeReviewPromptState({ successCount: 'NaN', status: 'weird' })).toEqual(
      DEFAULT_REVIEW_PROMPT_STATE
    );
    expect(normalizeReviewPromptState({ successCount: -4 })).toEqual(DEFAULT_REVIEW_PROMPT_STATE);
  });

  it('keeps valid values and floors the count', () => {
    expect(normalizeReviewPromptState({ successCount: 3.7, status: 'dismissed' })).toEqual({
      successCount: 3,
      status: 'dismissed',
    });
  });
});

describe('stateAfterCapture / shouldShowReviewPrompt', () => {
  it('counts up to the threshold, then shows the card', () => {
    let s = DEFAULT_REVIEW_PROMPT_STATE;
    for (let i = 0; i < REVIEW_PROMPT_THRESHOLD; i++) {
      expect(shouldShowReviewPrompt(s)).toBe(false);
      s = stateAfterCapture(s)!;
    }
    expect(s.successCount).toBe(REVIEW_PROMPT_THRESHOLD);
    expect(shouldShowReviewPrompt(s)).toBe(true);
  });

  it('stops writing once the threshold is reached', () => {
    expect(stateAfterCapture({ successCount: REVIEW_PROMPT_THRESHOLD, status: 'pending' })).toBeNull();
  });

  it('never shows or counts again after any answer', () => {
    for (const status of ['reviewed', 'feedback', 'dismissed'] as const) {
      const s = { successCount: 99, status };
      expect(shouldShowReviewPrompt(s)).toBe(false);
      expect(stateAfterCapture({ successCount: 0, status })).toBeNull();
    }
  });
});

describe('URLs', () => {
  it('review URL points at the store reviews page', () => {
    expect(STORE_REVIEW_URL).toBe(
      'https://chromewebstore.google.com/detail/bnhoinbchkcamklfcpnjplljjodiikfo/reviews'
    );
  });

  it('uninstall survey URL selects the issue form and pre-fills only the version', () => {
    const url = new URL(buildUninstallSurveyUrl('1.8.0'));
    expect(url.origin + url.pathname).toBe(
      'https://github.com/OceansCreative/claude-code-context-capturer/issues/new'
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'uninstall-feedback.yml',
      labels: 'uninstall-feedback',
      version: '1.8.0',
    });
    // Chrome caps uninstall URLs at 1023 characters.
    expect(url.toString().length).toBeLessThan(1023);
  });
});

describe('storage wrappers', () => {
  let store: Record<string, unknown>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: (keys: string[], cb: (r: Record<string, unknown>) => void) =>
            cb(Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]]))),
          set: (items: Record<string, unknown>, cb: () => void) => {
            Object.assign(store, items);
            cb();
          },
        },
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('records captures, shows at the threshold, and retires on answer', async () => {
    for (let i = 0; i < REVIEW_PROMPT_THRESHOLD + 3; i++) await recordSuccessfulCapture();
    const due = await loadReviewPromptState();
    expect(due.successCount).toBe(REVIEW_PROMPT_THRESHOLD);
    expect(shouldShowReviewPrompt(due)).toBe(true);

    await answerReviewPrompt('dismissed');
    await recordSuccessfulCapture();
    const after = await loadReviewPromptState();
    expect(after.status).toBe('dismissed');
    expect(shouldShowReviewPrompt(after)).toBe(false);
  });
});

describe('storeReviewUrl', () => {
  it('uses the Chrome Web Store review page until an Edge id is set', async () => {
    const { storeReviewUrl, STORE_REVIEW_URL, EDGE_ADDON_ID } = await import('@/shared/feedback');
    const edgeUa = 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
    const chromeUa = 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Safari/537.36';
    expect(storeReviewUrl(chromeUa)).toBe(STORE_REVIEW_URL);
    expect(storeReviewUrl(edgeUa)).toBe(
      EDGE_ADDON_ID ? `https://microsoftedge.microsoft.com/addons/detail/${EDGE_ADDON_ID}` : STORE_REVIEW_URL
    );
  });
});
