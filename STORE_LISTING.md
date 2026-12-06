# Chrome Web Store Listing Materials

This file contains the text and asset specs you'll need when submitting the extension to the Chrome Web Store. Copy and paste as needed.

---

> **Keyword-stuffing policy (Yellow Argon).** The v1.7.0 submission was rejected
> because the description listed many site names in a row. Keep the store text
> as prose: describe content types ("discussion threads", "AI chat conversations")
> rather than enumerating sites, and keep the per-site detail in README/CHANGELOG.

## Store listing — short description (132 chars max)

```
Converts web pages and AI chat conversations into clean Markdown and appends them to your coding agent's context files.
```

## Store listing — detailed description (English)

```
Claude Code Context Capturer converts the current web page into clean Markdown and appends it to your project's context file, so that your coding agent can use the information you have researched.

Background
Passing a URL to an AI agent is often not enough: many pages cannot be fetched, and copying and pasting also brings in menus, ads and footers. This extension extracts only the main content, adds a short header with the source URL and date, and writes it directly into the file your agent reads.

How it works
1. Select your project folder once. The context files already in it (CLAUDE.md, AGENTS.md, Cursor rules and others) are listed so you can link them, or you can create a new one.
2. Click the toolbar button, press a shortcut, or use the right-click menu.
3. The Markdown is appended to the right file. Routing rules by URL pattern let different projects receive different captures, and one capture can update several agents' files at once.

What it captures
Articles and documentation, technical Q&A and discussion threads, code snippets, research papers, video transcripts, and your own AI chat conversations. Sites with dedicated support keep their structure (code blocks with language, nested replies, tables); everything else goes through a general-purpose article extractor. When a documentation site publishes its own Markdown version for AI tools, that version is used as-is.

Context size management
Context files are loaded into every agent session, so size matters. The extension shows each file's estimated token count, previews the before/after size, and warns when a file grows past your budget. Reference material can instead be saved as an Agent Skill, which agents open only when a task needs it, and a review screen lets you remove old captures or move them into that skill. Long pages can be condensed to key points with Chrome's on-device AI before they are written.

Additional features
• Preview and trim before writing
• Capture only the selected text
• Buffer several captures and export them together
• Re-capturing the same conversation updates it instead of duplicating it
• English and Japanese interface

Keyboard shortcuts
• Ctrl+Shift+L (Cmd+Shift+L on macOS): capture page
• Ctrl+Shift+K (Cmd+Shift+K on macOS): capture selection

Privacy
Everything runs locally in your browser. There is no telemetry, no analytics and no external server operated by the developer. File access stays on your device. The project is open source under the MIT license.

Source code: https://github.com/OceansCreative/claude-code-context-capturer
```

## Store listing — detailed description (Japanese)

```
Claude Code Context Capturer は、表示中の Web ページを整形済みの Markdown に変換し、プロジェクトのコンテキストファイルへ追記する拡張機能です。調査した内容を、そのままコーディングエージェントに渡せます。

背景
URL を渡すだけではエージェントがページを読めないことがあり、コピー&ペーストではメニューや広告まで混ざります。この拡張機能は本文だけを抽出し、出典 URL と日時を添えて、エージェントが読むファイルに直接書き込みます。

使い方
1. プロジェクトフォルダを一度選択します。フォルダ内のコンテキストファイル(CLAUDE.md、AGENTS.md、Cursor のルールなど)が一覧表示され、選んだものをリンクできます。ファイルがない場合は新規作成できます。
2. ツールバーのボタン、キーボードショートカット、右クリックメニューのいずれかでキャプチャします。
3. Markdown が適切なファイルに追記されます。URL パターンでプロジェクトごとに振り分けられ、1 回のキャプチャで複数エージェント用のファイルを同時に更新できます。

キャプチャできるもの
記事や技術ドキュメント、Q&A やディスカッションのスレッド、コードスニペット、論文、動画の文字起こし、AI チャットの会話。専用対応のあるサイトでは構造(言語付きコードブロック、返信のネスト、表)を保ち、それ以外は汎用の本文抽出で処理します。ドキュメントサイトが AI 向けに Markdown 版を公開している場合は、それをそのまま取り込みます。

コンテキストサイズの管理
コンテキストファイルはエージェントの毎セッションに読み込まれるため、サイズが重要です。各ファイルの推定トークン数、書き込み前後のサイズを表示し、予算を超えると警告します。参考資料は Agent Skill として保存でき、エージェントは必要なときだけ開きます。棚卸し画面では、古いキャプチャを削除したりスキルへ移したりできます。長いページは、書き込む前に Chrome の端末内 AI で要点に絞れます。

その他の機能
• 書き込み前にプレビューして不要部分を削除
• 選択したテキストだけをキャプチャ
• 複数のキャプチャを保存し、まとめてエクスポート
• 同じ会話を再キャプチャすると重複せず上書き更新
• 英語・日本語の UI に対応

キーボードショートカット
• Ctrl+Shift+L(macOS: Cmd+Shift+L): ページをキャプチャ
• Ctrl+Shift+K(macOS: Cmd+Shift+K): 選択範囲をキャプチャ

プライバシー
処理はすべてブラウザ内で完結します。テレメトリ、アナリティクス、独自サーバーへの送信は一切ありません。ファイルへのアクセスは端末内にとどまります。MIT ライセンスのオープンソースです。

ソースコード: https://github.com/OceansCreative/claude-code-context-capturer
```

## Category

Productivity

## Language

English (primary), Japanese (secondary)

---

## Required visual assets

### Icon (already in repo)
- `public/icons/icon-128.png` — 128×128 PNG ✓ included

### Screenshots (in `docs/screenshots/`)

The Chrome Web Store requires at least 1 and up to 5 screenshots, **1280×800 or 640×400 px**.

Available (1280×800, ready to upload):
0. `06-preview-budget-1280x800.png` — **v1.7.0**: preview capturing a docs site's own Markdown (`parser: markdown-source`) with the context-bloat budget warning (CLAUDE.md ~9.4k → ~9.6k tokens over an 8k budget)
0. `07-routes-presets-1280x800.png` — **v1.7.0**: routes section with per-file token badges (over / near budget) and the "Create new file" presets (CLAUDE.md / AGENTS.md / Cursor rule …)
1. `05-fanout-routes-1280x800.png` — **multi-agent fan-out route** linking CLAUDE.md + .cursorrules + .windsurfrules with per-file permission badges (the v0.9.0+ differentiator — lead with this)
2. `01-options-routes-1280x800.png` — the options page routes table
3. `02-popup.png` — the popup with "Capture page" / "Capture selection"
4. `03-hero.png` — hero composition
5. `04-claude-md-rendered.png` — a captured page rendered as Markdown inside CLAUDE.md

Still worth creating: the preview-before-write window, and the buffer view with multiple captures stacked.

### Promotional tile (optional but recommended)

Ready-made tiles live in `docs/brand/promo/` (re-render with `node docs/brand/promo/render.cjs`). **Upload the small promo tile** — without it the Web Store card shows only the 128px icon, tiny, in a white box.
- **Small promo tile**: 440×280 PNG
- **Large promo tile**: 920×680 PNG
- **Marquee promo tile**: 1400×560 PNG

---

## Permissions justification (for the review form)

When submitting, the Chrome Web Store will ask you to justify each permission. Use these answers:

| Permission | Justification |
|---|---|
| `activeTab` | Required to read the content of the tab the user is actively viewing, only when they invoke a capture. |
| `clipboardWrite` | Required to copy the Markdown output to the user's clipboard, which is one of the available output modes. |
| `storage` | Required to save user preferences and the optional capture buffer locally. |
| `contextMenus` | Required to add "Capture page" and "Capture selection" entries to the right-click menu. |
| `offscreen` | Required to host a hidden document where File System Access API writes and clipboard writes can run (MV3 service workers cannot access these APIs directly). |
| `<all_urls>` host permission | Required so users can capture from any site they visit. The extension does not run automatically; capture only happens when the user explicitly triggers it. On capture, the content script may also fetch the same site's own Markdown version of the page (`<page>.md` / `/llms.txt`, v1.7.0+) — same-origin only, never a third-party server. |

## Single purpose statement

```
The single purpose of this extension is to convert the web page the user is currently viewing into Markdown text and append it to the user's chosen CLAUDE.md file (or copy it to the clipboard) for use with AI coding assistants such as Claude Code.
```

## Privacy practices declaration

When asked "Does your extension handle any of the following user data?", the honest answer is:

- **Personally identifiable information** — No
- **Health information** — No
- **Financial and payment information** — No
- **Authentication information** — No
- **Personal communications** — No
- **Location** — No
- **Web history** — No
- **User activity** — No
- **Website content** — Yes, but only the page the user explicitly chooses to capture, and processed locally only

For "How is the user data used?":
- Only to provide the core extension functionality (Markdown conversion)
- Data is not sold, transferred, or used for advertising

For "Is the data encrypted in transit?":
- Not applicable — no data is transmitted off-device

## Privacy policy URL

Once published to a public URL, link to:
```
https://github.com/OceansCreative/claude-code-context-capturer/blob/main/PRIVACY.md
```

---

## Submission checklist

Before clicking "Submit for review":

- [ ] Built the extension (`npm run build`)
- [ ] Zipped the `dist/` directory contents (NOT the `dist` folder itself)
- [ ] Created a Chrome Web Store developer account ($5 one-time fee)
- [ ] Prepared at least 1 screenshot (1280×800)
- [ ] Filled in short description (≤132 chars)
- [ ] Filled in detailed description
- [ ] Selected category: Productivity
- [ ] Set primary language
- [ ] Added privacy policy URL
- [ ] Justified each permission
- [ ] Confirmed single purpose statement
- [ ] Tested the production build by loading `dist/` as an unpacked extension first
