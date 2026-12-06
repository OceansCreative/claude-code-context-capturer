# Changelog

All notable changes are listed here. Full release notes — including build context, the underlying bug or design decision, and diff links — live on the corresponding [GitHub Release](https://github.com/OceansCreative/claude-code-context-capturer/releases).

The project follows [Semantic Versioning](https://semver.org/).

---

## v1.10.0 — Project folder quick setup, Edge Add-ons publishing

- **New:** Project folder quick setup in first-run onboarding. Selecting the project folder lists the known context files in it (CLAUDE.md, AGENTS.md, GEMINI.md, .cursorrules, .windsurfrules, .clinerules, .github/copilot-instructions.md); the selected ones become the default route (CLAUDE.md, or else AGENTS.md, is selected by default, since a symlinked or importing pair would otherwise receive each capture twice), and the folder is used for Agent Skill output. A folder without any offers to create CLAUDE.md or AGENTS.md.
- **Fixed:** Linking a file left the output mode on the clipboard default, so captures never reached the linked file until the mode was changed by hand. Linking now switches an untouched clipboard mode to file output, and the popup points out linked files that the current mode does not write to.
- **Changed:** Onboarding shows the keyboard shortcuts actually assigned in Chrome, with a link to assign one when none is set.
- **Changed:** A capture appended to an empty file no longer starts with blank lines.
- **Fixed:** When every linked file of a route had lost its write permission, the popup showed a generic write error instead of the "re-link in Options" guidance (regression from the v1.9.0 wording change).
- **New:** Microsoft Edge Add-ons publishing: `scripts/edge-publish.mjs` and a release step that submits the same zip once the Edge listing exists (see `docs/EDGE_SUBMISSION.md`), plus a manual "Edge Add-ons submit" workflow. The review card opens the Edge listing for Edge users once its id is set.

## v1.9.0 — Agent Skill output, capture inventory, on-device summary

- **New:** Agent Skill output mode. Link a project folder once; each capture is saved to `.claude/skills/<name>/references/<slug>.md` and `SKILL.md` is regenerated as an index (Agent Skills frontmatter with a generated description, plus a newest-first list of references). The user's own edits to `SKILL.md` are kept: only the marked index block is replaced, and the description only while it is still the generated one. Optional mirror to `.agents/skills/`. Re-captures of the same claude.ai conversation replace the earlier reference.
- **New:** Capture inventory. "Review captures" on each linked context file lists the entries this extension appended (date, source, tokens) and can remove them or move them into the Agent Skill. Entries are re-matched against the file's current text before any change, so an edit in between can't remove the wrong block; hand-written text is never touched.
- **New:** On-device summary in the preview window via Chrome's built-in Summarizer API (key points, frontmatter and footer kept, undoable). Shown only where the API is available.
- **Changed:** Budget warnings now point to the capture inventory and Agent Skill mode instead of MCP-store mode.

## v1.8.0 — Review prompt + uninstall survey

- **New:** One-time review card in the popup after five successful captures, offering "Write a review" (Chrome Web Store) and "Report an issue / idea" (GitHub) side by side, plus "Don't show again". Any choice retires the card. The counter lives in `chrome.storage.local`; nothing is sent.
- **New:** Uninstall survey. Removing the extension opens a short GitHub issue form (`.github/ISSUE_TEMPLATE/uninstall-feedback.yml`) asking why, with only the extension version pre-filled.

## v1.7.0 — AGENTS.md presets + context-bloat guard + llms.txt Markdown sources

- **New:** Create a new context file from a preset in Options — `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `copilot-instructions.md`, or a Cursor `.cursor/rules/*.mdc` rule (seeded with Cursor's required frontmatter as an agent-requested `alwaysApply: false` rule). Available both for new routes and as an extra file on an existing route. A confirm step warns that choosing an existing file in the save dialog replaces it (the browser truncates it) and points to "Link existing file" instead. The "link existing file" picker now offers agent rule files (`.mdc`, `.cursorrules`, `.windsurfrules`, `.clinerules`) directly.
- **New:** Context-bloat guard. A per-file token budget (default 8,000; 0 disables). The routes list shows each linked file's estimated tokens with near/over-budget badges, the preview shows before → after sizes for the target files, and a write that leaves a file over budget shows a warning in the popup / preview (amber badge) suggesting MCP-store mode. Token estimate weights CJK text at ~1 char/token so Japanese captures aren't under-counted.
- **New:** Prefer the site's own Markdown. On pages that fall through to the generic parser, look for a Markdown twin first — `<link rel="alternate" type="text/markdown">`, then the llms.txt `<page>.md` / `index.html.md` convention, then the site's `/llms.txt` index — and capture it verbatim (new parser name `markdown-source`). Same-origin only; pages selected by a query string or a hash route (`#/…`) are skipped; HTML catch-all responses are rejected; line endings are normalized to LF; each request has a 1.5 s timeout within a 3 s overall deadline; falls back to Readability. Toggle: "Prefer the site's own Markdown" (on by default).
- **Fix:** The preview window's layout was broken — Tailwind didn't scan `src/preview`, so preview-only utilities (`flex-col`, `h-screen`, …) were never generated. Header, editor, and footer now stack as designed.
- Permissions unchanged — the new fetches are same-origin requests from the content script under the existing host permission. Manifest remains `activeTab`, `clipboardWrite`, `storage`, `contextMenus`, `offscreen`. 416/416 unit tests pass (+48 vs v1.6.0); verified end-to-end in Chromium (16/16 checks).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.7.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.6.0...v1.7.0)

## v1.6.0 — Dev.to + Hashnode + Hatena parsers + per-capture route override

- **New:** Dev.to + Hashnode article parser. Captures a dev.to or Hashnode blog article, anchored on the page's schema.org `Article` JSON-LD with a DOM fallback for title, author, and body.
- **New:** Hatena parser. Captures Hatena Blog articles and Hatena Bookmark entry pages — aimed at the Japanese developer audience.
- **New:** Per-capture route override in the popup. You can now pick a single capture's destination route directly in the popup instead of relying only on URL matching; the preview confirmation shows the real target route.
- **Fix (pre-release review):** Hashnode `canHandle` is now scoped to blog subdomains, so the hashnode.com apex is no longer mis-claimed; the preview confirmation label now reflects the actual target route. See `ad4ef75`.
- Site-specific parsers now cover **GitHub / Stack Overflow / Zenn / Qiita / MDN / YouTube / Reddit / Hacker News / X (Twitter) / claude.ai / ChatGPT / Gemini / Notion / arXiv / GitHub Gist / Dev.to / Hashnode / Hatena** — 18 sources.
- Permissions unchanged from v1.5.0 — the new parsers and the route override stay within the existing `<all_urls>` host permission, and the manifest remains the strict 5: `activeTab`, `clipboardWrite`, `storage`, `contextMenus`, `offscreen`, with no `scripting`. 368/368 unit tests pass (+48 vs v1.5.0).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.6.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.5.0...v1.6.0)

## v1.5.0 — arXiv + GitHub Gist parsers

- **New:** arXiv paper parser. Captures an arxiv.org `/abs/<id>` abstract page (and `/pdf/<id>` via its abstract page) from the static server-rendered HTML, anchored on arXiv's stable `citation_*` meta tags with a DOM fallback: clean title, authors line, abstract, and a compact metadata block (categories, versioned arXiv id, submission dates, comments, journal reference and DOI when present, PDF + abstract links). Categories become tags, and the `dedupeKey` is version-stripped so re-capturing a new version updates in place.
- **New:** GitHub Gist parser. Captures a gist.github.com gist — a page that can hold many files — as a single Markdown document: each file becomes a heading plus a fenced code block, language inferred from the extension. Code files are rebuilt from the rendered highlight table (no network); Markdown/rST files fetch their Raw source for fidelity instead of the rendered HTML, falling back to the rendered view if the Raw link is gone. Re-capture updates in place.
- **Fix (pre-release review):** Gist Raw-source fetch now uses `credentials: 'omit'`. The credentialed cross-origin fetch to gist.githubusercontent.com's wildcard-ACAO host was CORS-blocked, which had made the Markdown/rST fidelity path dead. See `09ab83c`.
- Site-specific parsers now cover **GitHub / Stack Overflow / Zenn / Qiita / MDN / YouTube / Reddit / Hacker News / X (Twitter) / claude.ai / ChatGPT / Gemini / Notion / arXiv / GitHub Gist** — 15 sources.
- Permissions unchanged from v1.4.1 — both parsers stay within the existing `<all_urls>` host permission (static HTML reads and same-origin/cross-origin fetches need no new permission), and the manifest remains the strict 5: `activeTab`, `clipboardWrite`, `storage`, `contextMenus`, `offscreen`, with no `scripting`. 320/320 unit tests pass (+37 vs v1.4.1).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.5.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.4.1...v1.5.0)

## v1.4.1 — Permission-fix release (Chrome Web Store compliance)

- **Fix:** Removed the unused `scripting` permission from the manifest. It was declared but never exercised — clipboard writes go through the offscreen document (`chrome.offscreen`), not `chrome.scripting` — so the Chrome Web Store flagged v1.4.0 for an excessive permission. This release drops it. See `f48ff79`.
- Permissions are now `activeTab`, `clipboardWrite`, `storage`, `contextMenus`, `offscreen` — a strict subset of v1.4.0, with nothing added. No new permissions, ever.
- No parser or feature changes. 283/283 unit tests pass (unchanged from v1.4.0).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.4.1) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.4.0...v1.4.1)

## v1.4.0 — Gemini + Notion parsers + recent-captures list

- **New:** Gemini conversation parser. Captures a gemini.google.com `/app/<id>` or `/share/<id>` conversation from the rendered DOM, anchored on Gemini's semantic custom elements (`conversation-container` / `user-query` / `model-response`) — no obfuscated class names and no internal-API calls, so there's no account-flag risk. Falls back to the bare page title when a conversation heading isn't present.
- **New:** Notion page parser. Captures a notion.so / notion.site page via Notion's internal block API (`/api/v3/loadPageChunk`, cursor-paginated) with a DOM fallback, converting the full block tree — headings, nested lists (numbered indentation preserved), code, quotes, callouts, toggles, tables, dividers, and inline marks — to Markdown.
- **New:** Recent-captures list in the popup. The popup now shows your recent captures with one-click re-copy, backed by the existing buffer storage — no new storage surface.
- Site-specific parsers now cover **GitHub / Stack Overflow / Zenn / Qiita / MDN / YouTube / Reddit / Hacker News / X (Twitter) / claude.ai / ChatGPT / Gemini / Notion** — 13 sources.
- Pre-release review fixes: fence-aware blank-line collapsing (preserves code-block fidelity), Gemini bare-title fallback, and Notion nested-numbered-list indentation. See `7e652af`.
- Permissions unchanged from v1.3.0 — Gemini and Notion are covered by the existing `<all_urls>` host permission (`chrome.i18n`, DOM reads, and same-origin fetches need none). 283/283 unit tests pass (+58 vs v1.3.0).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.4.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.3.0...v1.4.0)

## v1.3.0 — ChatGPT support + Japanese UI + guided onboarding

- **New:** ChatGPT conversation parser. Captures a chatgpt.com / chat.openai.com conversation through ChatGPT's internal API (session token → `backend-api/conversation`), walking the mapping tree from `current_node` — mirroring the claude.ai parser's approach. Site-specific parsers now cover **GitHub / Stack Overflow / Zenn / Qiita / MDN / YouTube / Reddit / Hacker News / X (Twitter) / claude.ai / ChatGPT** — 11 sources.
- **New:** First-run onboarding checklist. On first install the options page opens with a 3-step checklist (link a context file → try a capture → you're set) that auto-checks itself from real state across all output modes. Aimed at silent churn — the "installed but never linked" drop-off.
- **New:** UI internationalization (English + Japanese). `chrome.i18n`-based localization of the popup, options, onboarding, preview, context menus, and manifest — 132 message keys per locale, English as the default with full Japanese translations. The `_locales/en` and `_locales/ja` message bundles ship in this package and Chrome picks the locale automatically from the browser language.
- Permissions unchanged from v1.2.1 — `chrome.i18n` needs no permission and ChatGPT is covered by the existing `<all_urls>` host permission. 225/225 unit tests pass (+41 vs v1.2.1).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.3.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.2.1...v1.3.0)

## v1.2.1 — New logo (A2)

- **New logo.** The extension icons are redesigned: coral capture-frame corner brackets around a cream `>` + coral `_` terminal prompt on warm charcoal (#262421 / #D97757 / #F0EEE6) — "capture the web for your CLI agent" in one mark. The 128/48/32px sizes carry the full design; 16px is a simplified `>_` toolbar variant. SVG sources live in `docs/brand/`. The new icon reaches the toolbar and the Web Store listing via this package.
- Options footer: Power Pack cross-sell link with UTM tracking (monetization Phase 0).
- No parser or feature changes. Permissions unchanged from v1.2.0. 184/184 unit tests pass.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.2.1) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.2.0...v1.2.1)

## v1.2.0 — X/Twitter thread parser

- **New:** X/Twitter site-specific parser. Captures an x.com / twitter.com status page — the focal tweet, same-author thread continuations as a numbered sequence, and replies (flat, capped at 50 with a truncation note). Quote tweets render as blockquotes, promoted content is skipped, emoji are recovered via img-alt, and mentions/hashtags/links convert to Markdown links.
- DOM-only via stable `data-testid` anchors (documented at the top of `x.ts` for future breakage diagnosis) — deliberately no internal-API calls, so no account-flag risk. Friendly error when a login wall hides the tweet. Stable `dedupeKey: x:<statusId>` so re-capturing updates in place.
- Site-specific parsers now cover **GitHub / Stack Overflow / Zenn / Qiita / MDN / YouTube / Reddit / Hacker News / X (Twitter) / claude.ai** — 10 sources.
- Docs: fan-out route screenshot added for the Web Store listing.
- Permissions unchanged from v1.1.0. 184/184 unit tests pass (+18 vs v1.1.0).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.2.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.1.0...v1.2.0)

## v1.1.0 — Reddit + Hacker News parsers

- **New:** Reddit site-specific parser. Captures a Reddit post + its comment tree via Reddit's JSON endpoint (`.json?raw_json=1`) — no scraping of the unstable shreddit DOM. Selftext and comment bodies pass through as native Markdown, nested replies render as blockquotes, deleted/removed comments are skipped (surviving children promoted), `more` stubs are tolerated with a truncation note. 100-comment cap, 15s fetch timeout, friendly 429 (rate-limit) and 403 (private/quarantined) errors. Stable `dedupeKey: reddit:<postId>` so re-capturing updates in place.
- **New:** Hacker News site-specific parser. Captures an HN item page — story (title / external link or Ask HN text / points / author) plus the full comment tree. Nesting is reconstructed from the `td.ind[indent]` attribute (with legacy spacer-width fallback) and rendered as nested blockquotes (depth capped at 10). `[dead]`/`[flagged]` comments skipped via triple detection, 100-comment cap with truncation note. Stable `dedupeKey: hn:<itemId>`.
- Site-specific parsers now cover **GitHub / Stack Overflow / Zenn / Qiita / MDN / YouTube / Reddit / Hacker News / claude.ai** — the major developer-research sources.
- Chore: vitest now excludes `.claude/` worktree checkouts (fixes test-count double-counting).
- Permissions unchanged — the existing `<all_urls>` host permission covers the same-origin fetches. 166/166 unit tests pass (+37 vs v1.0.0).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.1.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v1.0.0...v1.1.0)

## v1.0.0 — 1.0

- **1.0 milestone.** Preceded by a multi-agent pre-v1.0 code audit that surfaced no blockers. No new user-facing features over v0.9.0 — this release hardens the multi-agent fan-out reliability and the YouTube parser, and closes audit nice-to-haves.
- **Fix:** Multi-agent fan-out partial-failure signal is now surfaced to the user. When one target file in a fan-out route succeeds and another lapses (e.g. an expired permission), the outcome is no longer silently swallowed as a green checkmark — the partial failure is reported. Added unit coverage for the fan-out outcome classification and for the pre-v0.9.0 handle-shape migration.
- **Polish:** YouTube transcript fetch now enforces a 15s timeout so a hung request can't stall a capture. Added YouTube integration tests (chapter handling + auto-English caption selection). `profiles.ts` is now the single source of `PROFILES`, and the `measure-tokens` comment was corrected.
- Permissions unchanged. 129/129 unit tests pass.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v1.0.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.9.0...v1.0.0)

## v0.9.0 — Multi-agent fan-out (Cursor / Windsurf / Aider / Claude Code)

- **New:** A single context-file route can now write to **multiple** target files at once. People juggling Claude Code + Cursor (or Windsurf, or Aider) in the same project no longer need duplicate routes — link your `CLAUDE.md`, then click "+ Link another file" to add `.cursorrules` / `.windsurfrules` / etc. One capture lands in all targets.
- Schema: `ClaudeMdRoute.handle: FileSystemFileHandle` → `handles: FileSystemFileHandle[]`. Pre-v0.9.0 records are migrated lazily on first read (wrap the single handle into a 1-element array) — no user action required.
- `OffscreenAppendResult` reports per-file success; if some handles succeed and others lapse (e.g. one file's permission expired), the capture is still committed to the working files and `partialFailures` flags the bad ones.
- Options page: the section is now "Context file routes" (was "CLAUDE.md routes"). Each route shows every linked file with its own permission badge and an `unlink` button; the description calls out target paths for Claude Code, Cursor, and Windsurf so users know what to point at.
- Real-Chrome e2e: 5/5 pass — one route with two OPFS handles (CLAUDE.md + .cursorrules) writes the same Markdown to both files with proper entry headings + frontmatter.
- Permissions unchanged. 117/117 unit tests pass.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.9.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.8.0...v0.9.0)

## v0.8.0 — YouTube transcript parser

- **New:** YouTube site-specific parser. Captures the **transcript** (manual or auto-generated, English preferred), plus title / channel / duration / description, into Markdown. When the video has chapters they become `### [mm:ss] <Title>` sub-headings and segments are slotted under the right chapter; otherwise transcript lines are listed linearly with `[mm:ss]` timestamps.
- Handles `youtube.com/watch?v=`, `youtube.com/shorts/`, `youtube.com/embed/`, and `youtu.be/` URLs.
- Re-capturing the same video updates the stored entry rather than accumulating snapshots (stable `dedupeKey: youtube:<videoId>`). Tags include `youtube`, `channel:<name>`, `captions:auto|manual`, `lang:<code>`.
- Defensive: failure modes (no captions / player data not loaded / 429 from YouTube) surface descriptive errors instead of producing empty captures.
- Permissions unchanged. 22 new unit tests covering URL extraction, caption-track preference, player-response parsing (including the deeply-nested chapters path), Markdown render, and three error paths.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.8.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.7.0...v0.8.0)

## v0.7.0 — MCP server tool-set profiles + token-cost measurement

- **New:** `CCC_MCP_TOOLS` env var on the MCP server. Pick a profile (`minimal`, `lean`, `search`, `discover`, `full`) or pass an explicit comma-separated tool list. Trims the per-turn token cost the MCP host pays just to know each tool exists.
- **New:** `npm run measure-tokens` script in `mcp-server/` produces a per-tool and per-profile breakdown of how many chars / approximate tokens each tool definition costs the LLM. Results documented in the mcp-server README so users can make informed profile choices.
- The `lean` profile saves ~666 tokens/turn vs full (~52%); `minimal` saves ~1,050 tokens/turn (~82%) when the agent already knows the slug to fetch.
- **No changes to the browser extension itself** — extension stays at v0.6.0 on the Chrome Web Store. The mcp-server npm package bumps to v0.2.0; the git tag v0.7.0 marks the milestone.
- 12 new unit tests for profile parsing (51 total in mcp-server).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.7.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.6.0...v0.7.0)

## v0.6.0 — Preview before write

- **New:** Preview window between Capture and the actual write. Trim captured Markdown (drop nav menus, footers, sidebar leftovers) before it lands in clipboard / buffer / CLAUDE.md / MCP store. Default-on; toggleable in Options and via a "skip next time" checkbox on the preview itself.
- Implementation: SW stages payload + rendered Markdown + options + tabId into `chrome.storage.session`; opens `src/preview/index.html?id=...` as a popup-type window via `chrome.windows.create`. Confirm re-enters the existing `deliver()` pipeline with the user's edited content; Cancel discards.
- Permissions unchanged from v0.5.x.
- 4 new unit tests for the staging helper (95 total).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.6.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.5.1...v0.6.0)

## v0.5.1 — contextMenus duplicate-id fix

- **Fix:** `chrome.contextMenus.removeAll()` before re-creating on every `onInstalled`. The red "エラー" badge that appeared on every extension reload (with `Unchecked runtime.lastError: Cannot create item with duplicate id ccc-capture-page`) is gone. The bug was benign — the first registration's menu items were already there and right-click capture worked normally — but it polluted the extensions page and obscured real errors.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.5.1) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.5.0...v0.5.1)

## v0.5.0 — claude.ai artifacts + MCP server

- **New:** claude.ai artifact extraction (capture just the code / documents Claude wrote, drop the chat) and range selection (last N messages of a long planning conversation). Toggleable from the popup whenever you're on a `claude.ai/chat/*` URL.
- **New:** MCP server for on-demand context. Captures land as individual Markdown files in a directory you pick; a bundled Model Context Protocol server exposes `get_context` / `list_contexts` / `search_contexts` / `stats_contexts` to Claude Code, with tag and date filtering. Keeps `CLAUDE.md` small.
- **New:** In-place re-capture for claude.ai. Re-capturing the same conversation overwrites the existing file (`dedupeKey` derived from the conversation UUID) instead of accumulating duplicate snapshots. Artifacts-only mode gets its own dedupe namespace so it doesn't clobber a full capture of the same chat.
- **New:** Artifacts-as-files mode (`get_context format: "code"`). Each artifact becomes its own file with the right extension inferred from the language.
- **Fix:** Security pass — path traversal, hash collisions, CRLF handling, `extractCode` semantics, and artifact ordering all hardened.
- **Fix:** Unconfigured MCP captures directory now surfaces a clear error instead of failing silently.
- Tests: 58 → 91.
- Permissions: unchanged from v0.4.3.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.5.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.4.3...v0.5.0)

## v0.4.3 — Clipboard race fix (retry on Receiving-end-not-exist)

- **Fix:** Retries `chrome.runtime.sendMessage` to the offscreen document on `Receiving end does not exist`, covering the cold-start race the v0.4.2 ping/pong handshake didn't fully close. Production Chrome was sensitive to this; Chrome for Testing wasn't, so the e2e harness had missed it.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.4.3) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.4.2...v0.4.3)

## v0.4.2 — Offscreen ping/pong

- **Fix:** Service worker now pings the offscreen document until its `onMessage` listener is registered before sending real work. Closes the race where `chrome.offscreen.createDocument` resolves on the document's `load` event but the ESM imports haven't finished wiring up.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.4.2) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.4.1...v0.4.2)

## v0.4.1 — Clipboard writes actually land

- **Fix:** Clipboard mode silently failed when invoked from the popup (the popup steals focus from the tab, so `navigator.clipboard.writeText()` rejects with `Document is not focused`, and `chrome.scripting.executeScript` was swallowing the rejection). Clipboard writes now route through the offscreen document with the legacy `textarea + execCommand("copy")` path, which doesn't depend on tab focus. Errors are propagated instead of being silently absorbed.
- This bug shipped from v0.1.0 through v0.4.0; keyboard-shortcut and context-menu captures were unaffected because they didn't open the popup.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.4.1) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.4.0...v0.4.1)

## v0.4.0 — claude.ai conversation capture

- **New:** Capture claude.ai conversations directly to the linked `CLAUDE.md` (or clipboard / buffer). The parser hits claude.ai's internal API from inside the claude.ai tab using the user's existing session and walks the conversation tree from `current_leaf_message_uuid` back to root.
- Preserves thinking blocks, `tool_use` entries, and branch structure that DOM scraping would miss.
- Defensive: unknown content block types render as fenced JSON instead of crashing.
- The dispatcher became async so claude.ai (or any future fetch-based parser) can run without breaking the existing synchronous DOM parsers.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.4.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.3.0...v0.4.0)

## v0.3.0 — Multi-route CLAUDE.md

- **New:** Link multiple `CLAUDE.md` files and route captures by URL glob pattern. Mark exactly one route as the default to catch unmatched URLs.
- IndexedDB schema bumped to v2 with a `routes` object store. The v0.2.0 single-handle schema is migrated lazily into a default route on first read.
- Options page rewritten as a routes table with add / edit / remove.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.3.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.2.0...v0.3.0)

## v0.2.0 — Direct CLAUDE.md write

- **New:** Pick a `CLAUDE.md` file once via the File System Access API; subsequent captures append directly to it.
- MV3 service workers can't use the File System Access API, so an offscreen document hosts the write. `FileSystemFileHandle` is persisted across browser restarts via IndexedDB (chrome.storage would lose it to JSON serialization).
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.2.0) · [Diff](https://github.com/OceansCreative/claude-code-context-capturer/compare/v0.1.0...v0.2.0)

## v0.1.0 — Initial public release

- Initial release. One-click capture, site-specific parsers for GitHub / Stack Overflow / Zenn / Qiita / MDN, generic fallback via Mozilla Readability, selection mode, in-extension buffer, YAML frontmatter, English / Japanese UI, keyboard shortcuts.
- [Release notes](https://github.com/OceansCreative/claude-code-context-capturer/releases/tag/v0.1.0)
