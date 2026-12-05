import { buildFrontmatter, buildSourceFooter } from '@/shared/frontmatter-builder';
import { loadOptions, saveOptions, markCaptured } from '@/shared/options-storage';
import { appendToBuffer, readBuffer } from '@/shared/buffer-storage';
import { buildEntryHeading } from '@/shared/file-appender';
import { listRoutes } from '@/shared/handle-store';
import { resolveTargetRoute } from '@/shared/route-matcher';
import {
  stageCapture,
  loadStagedCapture,
  removeStagedCapture,
} from '@/shared/preview-stage';
import { buildContextSlug, dedupePrefix } from '@/shared/slug';
import { buildArtifactFiles } from '@/shared/artifact-file';
import { t } from '@/shared/i18n';
import { budgetWarning } from '@/shared/budget-warning';
import { sanitizeSkillName } from '@/shared/skill-store';
import { buildUninstallSurveyUrl, recordSuccessfulCapture } from '@/shared/feedback';
import type {
  CapturedContext,
  OffscreenAppendResult,
  OffscreenClipboardResult,
  OffscreenMcpStoreResult,
  OffscreenMessage,
  OffscreenSkillResult,
  RuntimeMessage,
  UserOptions,
} from '@/shared/types';

/**
 * Background service worker.
 *
 * Responsibilities:
 * - Listen for keyboard shortcuts and context menu clicks
 * - Forward capture requests to the active tab's content script
 * - Render the captured context into final Markdown
 * - Copy to clipboard or append to the buffer
 */

// ---------------------------------------------------------------------------
// Context menu setup
// ---------------------------------------------------------------------------

chrome.runtime.onInstalled.addListener((details) => {
  // onInstalled fires on install AND on every extension update / reload.
  // contextMenus.create() with a duplicate id reports "Cannot create item
  // with duplicate id" via chrome.runtime.lastError (an unchecked-lastError
  // console warning, not a throw) because Chrome persists menu items across
  // reloads.
  // Wipe first, then recreate — the standard MV3 idiom.
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'ccc-capture-page',
      title: t('contextMenuCapturePage'),
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: 'ccc-capture-selection',
      title: t('contextMenuCaptureSelection'),
      contexts: ['selection'],
    });
  });

  // v1.8.0+: open a short "why did you uninstall?" form on removal. Set on
  // install AND update so existing users get it too. The browser only opens
  // the page; the extension sends nothing.
  void Promise.resolve(
    chrome.runtime.setUninstallURL(
      buildUninstallSurveyUrl(chrome.runtime.getManifest().version)
    )
  ).catch(() => undefined);

  // First install ONLY (not update / reload / browser restart): open the
  // options page with ?welcome=1 so the first-run onboarding checklist walks
  // the user through linking a context file. Skipping this is the silent-churn
  // path — installed but never linked, so nothing is ever captured.
  if (details.reason === 'install') {
    void chrome.tabs.create({
      url: chrome.runtime.getURL('src/options/index.html?welcome=1'),
    });
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === 'ccc-capture-page') {
    void requestCapture(tab.id, 'CAPTURE_PAGE');
  } else if (info.menuItemId === 'ccc-capture-selection') {
    void requestCapture(tab.id, 'CAPTURE_SELECTION');
  }
});

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

chrome.commands.onCommand.addListener((command) => {
  void (async () => {
    const tab = await getActiveTab();
    if (!tab?.id) return;
    if (command === 'capture-page') {
      await requestCapture(tab.id, 'CAPTURE_PAGE');
    } else if (command === 'capture-selection') {
      await requestCapture(tab.id, 'CAPTURE_SELECTION');
    }
  })();
});

// ---------------------------------------------------------------------------
// Popup-driven captures (via runtime.sendMessage)
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message.type === 'PREVIEW_CONFIRM') {
    void (async () => {
      const staged = await loadStagedCapture(message.stageId);
      if (!staged) {
        sendResponse({ ok: false, error: 'Staged capture expired.' });
        return;
      }
      try {
        // Honor the "skip preview next time" checkbox.
        if (message.skipFutureWrites) {
          await saveOptions({ ...staged.options, previewBeforeWrite: false });
        }
        const outcome = await deliver(
          message.editedMarkdown,
          staged.payload,
          staged.options,
          staged.tabId,
          staged.routeId
        );
        const warning = await notifyDelivery(outcome, staged.options);
        await removeStagedCapture(message.stageId);
        sendResponse({ ok: true, ...(warning ? { warning } : {}) });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        await notify(errMsg, 'error');
        sendResponse({ ok: false, error: errMsg });
      }
    })();
    return true;
  }
  if (message.type === 'PREVIEW_CANCEL') {
    void removeStagedCapture(message.stageId).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === 'RECOPY_BUFFER_ENTRY') {
    void (async () => {
      try {
        const entry = (await readBuffer()).find((e) => e.id === message.id);
        if (!entry) {
          sendResponse({ ok: false, error: 'Capture not found in buffer.' });
          return;
        }
        // Reuse the capture pipeline's clipboard path: offscreen document,
        // so the write doesn't depend on the popup keeping focus.
        await writeToClipboardViaOffscreen(entry.markdown);
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return true;
  }
  if (message.type === 'CAPTURE_PAGE' || message.type === 'CAPTURE_SELECTION') {
    void (async () => {
      const tab = await getActiveTab();
      if (!tab?.id) {
        sendResponse({ type: 'CAPTURE_ERROR', error: 'No active tab.' });
        return;
      }
      const result = await requestCapture(tab.id, message.type, message.routeId);
      sendResponse(result);
    })();
    return true; // keep the message channel open for async response
  }
  return false;
});

// ---------------------------------------------------------------------------
// Capture pipeline
// ---------------------------------------------------------------------------

async function requestCapture(
  tabId: number,
  type: 'CAPTURE_PAGE' | 'CAPTURE_SELECTION',
  explicitRouteId?: string
): Promise<RuntimeMessage> {
  try {
    const options = await loadOptions();
    const response = await chrome.tabs.sendMessage<RuntimeMessage, RuntimeMessage>(
      tabId,
      {
        type,
        // Forward parser-relevant options so the content script (which can't
        // read chrome.storage) can honor claude.ai capture preferences.
        options: {
          claudeAiArtifactsOnly: options.claudeAiArtifactsOnly,
          claudeAiMaxMessages: options.claudeAiMaxMessages,
          preferMarkdownSource: options.preferMarkdownSource,
        },
      }
    );

    if (response.type === 'CAPTURE_ERROR') {
      await notify(response.error, 'error');
      return response;
    }

    if (response.type !== 'CAPTURE_RESULT') {
      return { type: 'CAPTURE_ERROR', error: 'Unexpected response from content script.' };
    }

    const finalMarkdown = renderFinalMarkdown(response.payload, options);

    if (options.previewBeforeWrite) {
      // Stage and surface the preview window. The user reviews, possibly
      // edits, then Confirm re-enters deliver via the PREVIEW_CONFIRM handler.
      // Carry the per-capture route override along so it survives that round-trip.
      const stageId = await stageCapture(
        response.payload,
        finalMarkdown,
        options,
        tabId,
        explicitRouteId
      );
      await openPreviewWindow(stageId);
      return { type: 'CAPTURE_PENDING_PREVIEW', payload: response.payload };
    }

    const outcome = await deliver(
      finalMarkdown,
      response.payload,
      options,
      tabId,
      explicitRouteId
    );
    const warning = await notifyDelivery(outcome, options);

    return {
      type: 'CAPTURE_RESULT',
      payload: response.payload,
      ...(warning ? { warning } : {}),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await notify(message, 'error');
    return { type: 'CAPTURE_ERROR', error: message };
  }
}

/** Build the final Markdown string by composing frontmatter + body + footer. */
function renderFinalMarkdown(ctx: CapturedContext, options: UserOptions): string {
  let body = ctx.body;

  if (options.maxBodyLength > 0 && body.length > options.maxBodyLength) {
    body =
      body.slice(0, options.maxBodyLength) +
      `\n\n*[truncated at ${options.maxBodyLength} chars]*`;
  }

  const parts: string[] = [];
  if (options.includeFrontmatter) {
    parts.push(buildFrontmatter(ctx));
  }
  parts.push(body);
  if (options.includeSourceFooter) {
    parts.push(buildSourceFooter(ctx, options.locale));
  }

  let output = parts.join('\n');

  if (options.wrapInCodeBlock) {
    output = `\`\`\`markdown\n${output}\n\`\`\``;
  }

  return output;
}

/** Outcome of a delivery: files that wrote but lapsed get reported so the
 *  user sees a warning instead of an unqualified success. */
interface DeliveryOutcome {
  partialFailures?: { fileName: string; reason: string }[];
  /** v1.7.0+: post-append size of each written context file. */
  sizes?: { fileName: string; tokens: number }[];
}

/** Send the rendered Markdown to the configured destination(s). */
async function deliver(
  markdown: string,
  ctx: CapturedContext,
  options: UserOptions,
  _tabId: number,
  explicitRouteId?: string
): Promise<DeliveryOutcome> {
  if (options.defaultMode === 'clipboard' || options.defaultMode === 'both') {
    await writeToClipboardViaOffscreen(markdown);
  }
  if (options.defaultMode === 'append-buffer' || options.defaultMode === 'both') {
    await appendToBuffer(ctx, markdown);
  }
  if (options.defaultMode === 'claude-md') {
    return await appendToClaudeMd(ctx, markdown, explicitRouteId);
  }
  if (options.defaultMode === 'mcp-store') {
    await writeToMcpStore(ctx, markdown);
  }
  if (options.defaultMode === 'skill') {
    await writeToSkill(ctx, markdown, options);
  }
  return {};
}

/**
 * Notify the result of a delivery. A fan-out route that wrote some files but
 * not others (e.g. one target's permission lapsed) committed real data to the
 * surviving files — so it's NOT a hard error — but flashing "Captured ✓" would
 * hide that the other files silently went stale. Surface the lapsed file names
 * with an error-level badge so the user knows to re-link them.
 */
async function notifyDelivery(
  outcome: DeliveryOutcome,
  options: UserOptions
): Promise<string | undefined> {
  // Reaching notifyDelivery means deliver() resolved without throwing — i.e. a
  // capture genuinely landed (or partially landed). Record it so the onboarding
  // "Try a capture" step auto-checks, regardless of output mode. No-op after the
  // first capture, so this stays off the sync-write hot path.
  await markCaptured();

  if (outcome.partialFailures?.length) {
    const names = outcome.partialFailures.map((f) => f.fileName).join(', ');
    await notify(
      `Captured, but not written to: ${names}. Write permission has expired; re-link the file in Options.`,
      'error'
    );
    return undefined;
  }
  // v1.8.0+: count fully successful captures for the one-time review card.
  await recordSuccessfulCapture().catch(() => undefined);
  // v1.7.0+: the write landed, but a context file has outgrown its budget.
  // Not an error — tell the user (popup / preview) and flag the badge.
  const warning = budgetWarning(outcome.sizes ?? [], options.contextFileTokenBudget);
  if (warning) {
    await notify(warning, 'warning');
    return warning;
  }
  await notify('Captured ✓', 'success');
  return undefined;
}

/**
 * Write the capture as a standalone `<slug>.md` file into the linked MCP
 * contexts directory (via the offscreen document's FSA access). The companion
 * MCP server reads that directory to expose captures to Claude Code on demand.
 */
async function writeToMcpStore(
  ctx: CapturedContext,
  markdown: string
): Promise<void> {
  const baseSlug = buildContextSlug(ctx);

  // The complete set for this capture: the main file, plus one file per
  // code/document artifact (claude.ai) so `get_context` can return a single
  // artifact's code directly — "one code = one file".
  const files = [
    { fileName: `${baseSlug}.md`, content: markdown },
    ...buildArtifactFiles(ctx),
  ];

  // Write as a replace-set: when this capture has a stable identity
  // (dedupeKey, e.g. a claude.ai conversation), any previous version is removed
  // first by its stable prefix — so re-capturing UPDATES it instead of
  // accumulating duplicate snapshots, even if the conversation title changed.
  const cleanupPrefix = ctx.dedupeKey ? dedupePrefix(ctx.dedupeKey) : null;
  const result = await sendToOffscreenWithRetry<OffscreenMcpStoreResult>({
    target: 'offscreen',
    type: 'WRITE_MCP_FILESET',
    cleanupPrefix,
    files,
  });
  if (!result?.ok) {
    const reason = result?.reason ?? 'write-failed';
    const detail = result?.message ?? 'Unknown error';
    throw new Error(`${reason}: ${detail}`);
  }
}

/**
 * v1.9.0+: save the capture as a reference file of the project's Agent Skill.
 * Same file set and re-capture semantics as the MCP store (one file per
 * capture, claude.ai artifacts split out, deduped captures replaced), but
 * written under `.claude/skills/<name>/references/` with SKILL.md as the index.
 */
async function writeToSkill(
  ctx: CapturedContext,
  markdown: string,
  options: UserOptions
): Promise<void> {
  const files = [
    { fileName: `${buildContextSlug(ctx)}.md`, content: markdown },
    ...buildArtifactFiles(ctx),
  ];
  const result = await sendToOffscreenWithRetry<OffscreenSkillResult>({
    target: 'offscreen',
    type: 'WRITE_SKILL_FILESET',
    skillName: sanitizeSkillName(options.skillName),
    cleanupPrefix: ctx.dedupeKey ? dedupePrefix(ctx.dedupeKey) : null,
    files,
    mirrorAgents: options.skillMirrorAgents,
  });
  if (!result?.ok) {
    throw new Error(`${result?.reason ?? 'write-failed'}: ${result?.message ?? 'Unknown error'}`);
  }
}

/**
 * Resolve the right route for this capture's URL and forward the rendered
 * Markdown to the offscreen document, which performs the FSA write.
 */
async function appendToClaudeMd(
  ctx: CapturedContext,
  markdown: string,
  explicitRouteId?: string
): Promise<DeliveryOutcome> {
  const routes = await listRoutes();
  if (routes.length === 0) {
    throw new Error('no-route: No CLAUDE.md is linked. Configure routes in settings.');
  }
  // An explicit routeId from the popup's per-capture override wins; a falsy or
  // stale id falls back to URL-pattern matching (resolveRoute).
  const route = resolveTargetRoute(explicitRouteId, ctx.url, routes);
  if (!route) {
    throw new Error(
      `no-route: No route matches ${ctx.url}. Add a matching pattern or set a default route in settings.`
    );
  }

  const heading = buildEntryHeading(ctx);
  const result = await sendToOffscreenWithRetry<OffscreenAppendResult>({
    target: 'offscreen',
    type: 'APPEND_TO_CLAUDE_MD',
    routeId: route.id,
    content: markdown,
    heading,
  });
  if (!result?.ok) {
    // Throw so requestCapture's try/catch surfaces the error to the popup.
    const reason = result?.reason ?? 'write-failed';
    const detail = result?.message ?? 'Unknown error';
    throw new Error(`${reason}: ${detail}`);
  }
  return {
    ...(result.partialFailures?.length ? { partialFailures: result.partialFailures } : {}),
    ...(result.sizes?.length ? { sizes: result.sizes } : {}),
  };
}

/**
 * Write to the system clipboard via the offscreen document.
 *
 * Why not chrome.scripting.executeScript on the active tab:
 *   navigator.clipboard.writeText() rejects with "Document is not focused"
 *   when the popup is open (the popup steals focus from the tab). Worse,
 *   chrome.scripting.executeScript silently swallows the inner Promise
 *   rejection — the outer call resolves successfully and in Chrome the
 *   error surfaces NOWHERE in the return value (result is just undefined;
 *   the InjectionResult.error field exists only in Firefox — crbug.com/1271527).
 *   So captures looked like they succeeded but the clipboard stayed empty.
 *
 * The offscreen document's clipboard access doesn't depend on tab focus,
 * because the offscreen reasons array includes CLIPBOARD and the offscreen
 * uses the legacy textarea + execCommand("copy") path.
 */
async function writeToClipboardViaOffscreen(text: string): Promise<void> {
  const result = await sendToOffscreenWithRetry<OffscreenClipboardResult>({
    target: 'offscreen',
    type: 'WRITE_TO_CLIPBOARD',
    content: text,
  });
  if (!result?.ok) {
    throw new Error(`clipboard-failed: ${result?.message ?? 'Unknown error'}`);
  }
}

/**
 * Send a message to the offscreen document, retrying transparently if the
 * runtime says "Receiving end does not exist". That error fires whenever
 * the offscreen's onMessage listener isn't fully registered yet — which
 * can happen even after createDocument resolves and even after a successful
 * PING handshake, because Chrome's message routing has subtle timing
 * windows when the SW just cold-started or the offscreen page is still
 * loading its ESM chunks.
 *
 * Retries: up to 8 attempts, 50ms between, ~400ms worst case before throw.
 */
async function sendToOffscreenWithRetry<T>(
  message: OffscreenMessage,
  retries = 8,
  delayMs = 50
): Promise<T> {
  await ensureOffscreen();
  let lastError: unknown;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return (await chrome.runtime.sendMessage(message)) as T;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Only retry on the specific race-condition error. Anything else is
      // a real failure and should propagate immediately.
      if (!/Receiving end does not exist|Could not establish connection/.test(msg)) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError ?? new Error('offscreen sendMessage failed after retries');
}

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreen(): Promise<void> {
  if (await chrome.offscreen.hasDocument?.()) {
    // Document exists, but verify the listener is actually wired up. After a
    // service worker restart, chrome.offscreen.hasDocument() can return true
    // for a document whose script context hasn't fully bootstrapped.
    await waitForOffscreenReady();
    return;
  }
  if (creatingOffscreen) {
    await creatingOffscreen;
    await waitForOffscreenReady();
    return;
  }
  creatingOffscreen = chrome.offscreen
    .createDocument({
      url: 'src/offscreen/index.html',
      // BLOBS for FSA writes to the linked CLAUDE.md.
      // CLIPBOARD so the textarea + execCommand("copy") fallback works
      // without active-tab focus (the popup steals focus from the captured
      // tab; writes from a content-script-injected navigator.clipboard call
      // silently fail in that case).
      reasons: [chrome.offscreen.Reason.BLOBS, chrome.offscreen.Reason.CLIPBOARD],
      justification: t('offscreenJustification'),
    })
    .finally(() => {
      creatingOffscreen = null;
    });
  await creatingOffscreen;
  // createDocument resolves on the document's "load" event, before its ESM
  // script chunks have finished executing and registered their onMessage
  // handler. Without this readiness probe, the very next runtime.sendMessage
  // races and fails with "Receiving end does not exist".
  await waitForOffscreenReady();
}

async function waitForOffscreenReady(timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const reply = (await chrome.runtime.sendMessage({
        target: 'offscreen',
        type: 'PING',
      })) as { ok?: boolean } | undefined;
      if (reply?.ok) return;
    } catch (err) {
      lastError = err;
    }
    // Short backoff — the listener usually wires up within a few ms.
    await new Promise((r) => setTimeout(r, 25));
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`offscreen-not-ready: gave up after ${timeoutMs}ms (${detail})`);
}

/**
 * Open the preview window for a staged capture. The user reviews / edits /
 * confirms there; that triggers PREVIEW_CONFIRM back to this SW, which
 * re-enters the delivery pipeline with the edited Markdown.
 *
 * `popup` window type so it floats over the current window without consuming
 * a real browser tab.
 */
async function openPreviewWindow(stageId: string): Promise<void> {
  const url = chrome.runtime.getURL(
    `src/preview/index.html?id=${encodeURIComponent(stageId)}`
  );
  await chrome.windows.create({
    url,
    type: 'popup',
    width: 900,
    height: 700,
  });
}

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function notify(
  message: string,
  level: 'success' | 'warning' | 'error'
): Promise<void> {
  // Simple badge feedback. Notifications API would require an extra permission.
  const text = level === 'success' ? '✓' : '!';
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({
    color: level === 'success' ? '#22c55e' : level === 'warning' ? '#f59e0b' : '#ef4444',
  });
  setTimeout(() => {
    void chrome.action.setBadgeText({ text: '' });
  }, 2000);

  // Log for debugging.
  if (level === 'error') {
    console.error('[CCC]', message);
  } else if (level === 'warning') {
    console.warn('[CCC]', message);
  } else {
    console.info('[CCC]', message);
  }
}
