# Chrome Web Store Listing Materials

This file contains the text and asset specs you'll need when submitting the extension to the Chrome Web Store. Copy and paste as needed.

---

## Store listing — short description (132 chars max)

```
Capture web pages, ChatGPT, Gemini & claude.ai chats, YouTube to Markdown. Fan out to CLAUDE.md / .cursorrules / .windsurfrules.
```

## Store listing — detailed description (English)

```
Claude Code Context Capturer turns any web page into clean Markdown and writes it directly to your project's CLAUDE.md — closing the "I researched something for an hour, now my AI agent has none of that context" loop.

Why use it?
• URLs alone don't always work — many LLMs can't fetch external content reliably
• Copy-pasting brings noise (ads, menus, footers)
• Manual paste-into-CLAUDE.md doesn't survive busy days
• Different projects need different context files

What it does:
• Direct write to CLAUDE.md — pick the file once with the File System Access API; subsequent captures append to it automatically
• Multi-project routing — link multiple CLAUDE.md files and route by URL glob (e.g. github.com/anthropic/* → one file, zenn.dev/* → another)
• Multi-agent fan-out (v0.9.0+) — one route can write to multiple context files at once. Same capture lands in CLAUDE.md (Claude Code), .cursorrules (Cursor), and .windsurfrules (Windsurf) without setting up duplicate routes per agent
• claude.ai conversation capture — capture your brainstorm conversations with Claude (thinking blocks, tool_use, branches preserved) straight into your project context
• Artifacts-only capture & range selection (v0.5.0+) — for long claude.ai planning chats, capture just the code/documents Claude wrote or only the last N messages, toggleable from the popup
• Re-capture updates in place (v0.5.0+) — re-capturing the same claude.ai conversation overwrites the existing capture instead of creating duplicate snapshots
• YouTube transcript capture (v0.8.0+) — for tutorials, talks, and conference recordings: pulls the transcript (manual or auto-generated) plus title / channel / chapters / duration. Chapters become sub-headings with [mm:ss] timestamps
• Preview before write (v0.6.0+) — review the captured Markdown in a window, trim cruft like nav menus or sidebar leftovers, then confirm. Optional, toggleable from a "skip next time" checkbox
• MCP server for on-demand context (v0.5.0+) — save captures to a directory and the bundled MCP server hands them to Claude Code only when it asks for them, keeping CLAUDE.md small. Tools: get_context / list_contexts / search_contexts / stats_contexts, with tag/date filtering. v0.7.0 added the CCC_MCP_TOOLS env var to trim the tool set and save ~666 tokens/turn vs the full set
• Reddit thread capture (v1.1.0+) — captures a post plus its comment tree via Reddit's JSON API: selftext and comments as native Markdown, nested replies as blockquotes, deleted/removed comments skipped, capped at 100 comments with a truncation note
• Hacker News thread capture (v1.1.0+) — captures the story (title, link, points, author, Ask HN text) and the comment tree with nesting preserved as quotes; [dead]/[flagged] skipped, capped at the first 100 comments
• X / Twitter thread capture (v1.2.0+) — captures the visible thread on a status page straight from the DOM (no internal API calls): focal tweet, same-author continuations as a numbered sequence, and replies flat (capped at 50). Mentions/hashtags/links become Markdown links, emoji preserved, quote tweets as blockquotes, media as [image]/[video] placeholders, promoted content skipped
• ChatGPT conversation capture (v1.3.0+) — captures a chatgpt.com (or chat.openai.com) conversation via the internal API instead of scraping the unstable DOM: user/assistant turns preserved, code as fenced blocks, images as [image] placeholders, tool calls compact, system/hidden messages skipped, model tagged, re-capture updates in place
• Gemini conversation capture (v1.4.0+) — captures a gemini.google.com /app (or /share) conversation. Gemini has no clean JSON API, so this reads the rendered DOM anchored on stable semantic elements (conversation-container, user-query, model-response), not obfuscated class names: user/model turns preserved, code as fenced blocks with language, lists/tables/inline code preserved, screen-reader duplicate text stripped, re-capture updates in place
• Notion page capture (v1.4.0+) — captures a notion.so / notion.site page via Notion's internal block API (/api/v3/loadPageChunk) instead of the virtualized DOM: headings, paragraphs, bulleted/numbered/to-do lists (nested), code blocks with language, quotes, callouts, toggles, and tables converted to Markdown. Empty blocks skipped, falls back to a DOM parse if the API is unreachable, friendly errors for logged-out/private pages, re-capture updates in place
• arXiv paper capture (v1.5.0+) — captures an arxiv.org/abs/<id> abstract page (and /pdf/<id> via its abstract page) from the static server-rendered HTML, anchored on arXiv's stable citation_* meta tags with a DOM fallback: clean title, authors line, abstract, and a compact metadata block (categories, versioned arXiv id, submission dates, comments, journal reference and DOI when present, PDF + abstract links). Categories become tags, re-capturing a new version updates in place (dedupe key is version-stripped), unexpected layouts surface a friendly error
• GitHub Gist capture (v1.5.0+) — captures a gist.github.com gist (a page that can hold many files) as a single Markdown document: each file becomes a heading plus a fenced code block, language inferred from the extension. Code files are rebuilt from the rendered highlight table (no network); Markdown/rST files fetch their Raw source for fidelity instead of the rendered HTML, falling back to the rendered view if the Raw link is gone. Description (or first filename) as title, author + created time captured, friendly error when no file content is found, re-capture updates in place
• Dev.to + Hashnode article capture (v1.6.0+) — captures a developer-blog article as clean Markdown from the server-rendered page, anchored on the schema.org Article JSON-LD (title / author / date / tags) with DOM fallbacks. Dev.to reads #article-body (no extra API call); Hashnode reads the .prose body, scoped to hashnode.dev / hashnode.com only (custom-domain Hashnode blogs fall through to the generic parser). Code blocks keep their language, images become Markdown, tags prefixed with the platform, re-capture updates in place; feed/tag/profile pages are skipped and a missing body surfaces a friendly error
• Hatena capture (v1.6.0+) — Hatena Blog articles (*.hatenablog.com/.jp, *.hateblo.jp, *.hatenadiary.com/.jp) captured like Zenn/Qiita: title, blog name/author, published date, categories as tags, and the /entry/ body as clean Markdown. Hatena Bookmark entry pages (b.hatena.ne.jp/entry/…) captured as a lightweight discussion: the bookmarked page's title + URL (decoded from the entry URL) plus the public user comments (user, date, stars, tags), capped at 100. Both read the server-rendered DOM only (no API calls), re-capture updates in place, listing/home pages fall through to generic, and missing content surfaces a friendly error. Custom-domain Hatena blogs fall through to generic
• Create AGENTS.md / Cursor rules in place (v1.7.0+) — create a new CLAUDE.md, AGENTS.md (Codex and other AGENTS.md-aware agents), GEMINI.md, copilot-instructions.md, or a Cursor .cursor/rules/*.mdc rule from the options page and link it in one step. New .mdc rules come with the frontmatter Cursor needs (an agent-requested rule, loaded only when relevant)
• Context-bloat guard (v1.7.0+) — context files load into every agent session, so each capture costs tokens forever. See each linked file's estimated token size, the before → after size in the preview, and a warning when a capture pushes a file past your budget (default 8,000 tokens) — with a nudge toward on-demand MCP storage
• Prefer the site's own Markdown (v1.7.0+) — on docs sites that publish a Markdown version for AI (llms.txt convention: <page>.md, /llms.txt, or a text/markdown alternate link), the extension captures that verbatim — code fences, tables and callouts intact — instead of scraping HTML. Same-site requests only; falls back to Readability
• Site-specific parsers for GitHub, Stack Overflow, Hacker News, X/Twitter, Zenn, Qiita, MDN
• Generic parser (Mozilla Readability) for everything else
• Selection mode: capture just what you've highlighted
• Buffer mode: stack captures in extension storage for later export
• YAML frontmatter with URL, title, captured_at, tags
• One-click from toolbar / keyboard shortcut / right-click menu
• English and Japanese UI

Keyboard shortcuts:
• Ctrl+Shift+L (Cmd+Shift+L on macOS) — capture page
• Ctrl+Shift+K (Cmd+Shift+K on macOS) — capture selection

Privacy first:
• 100% local processing — nothing leaves your device
• No telemetry, no analytics, no external servers
• File handles stored locally in IndexedDB
• Open source under the MIT license

Source code: https://github.com/OceansCreative/claude-code-context-capturer
```

## Store listing — detailed description (Japanese)

```
Claude Code Context Capturer は、開いている Web ページを Markdown に変換して、プロジェクトの CLAUDE.md に直接書き込む Chrome 拡張機能です。「1 時間調べ物した内容が AI エージェントに伝わらない」という日常を解消します。

こんなときに便利:
• URL だけだと LLM が読み込めないことがある
• ページ全体をコピーすると広告・メニュー・フッターが混入する
• 手動コピペで CLAUDE.md を更新する習慣が続かない
• 複数プロジェクトで context file を使い分けたい

機能:
• CLAUDE.md への直接書き込み — File System Access API で一度ファイルを指定すれば、以降のキャプチャは自動で append
• マルチプロジェクト振り分け — URL パターン(glob)で複数の CLAUDE.md を使い分け(例: github.com/anthropic/* → 仕事用、zenn.dev/* → 個人メモ)
• マルチエージェント同時書き込み (v0.9.0+) — 1 つのルートが複数のコンテキストファイルへ同時 append。CLAUDE.md(Claude Code)、.cursorrules(Cursor)、.windsurfrules(Windsurf) を並行して使うユーザーは、ルートを重複設定せず単一キャプチャで全エージェントを更新可能
• claude.ai 会話のキャプチャ — claude.ai でブレストした会話を、thinking blocks / tool_use / branch 構造を保ったままプロジェクトの context file に流し込み
• アーティファクト抽出 & 範囲選択 (v0.5.0+) — 長い claude.ai 設計会話から、Claude が書いたコード／ドキュメントだけ、または直近 N 件のメッセージだけを選んでキャプチャ。popup からトグル可能
• 再キャプチャは上書き更新 (v0.5.0+) — 同じ claude.ai 会話を再キャプチャすると新しいスナップショットを増やさず既存ファイルを上書きします
• YouTube transcript キャプチャ (v0.8.0+) — チュートリアル動画 / 講演 / カンファレンス録画から transcript(手動字幕 / 自動字幕)とタイトル / チャンネル / chapters / 長さを抽出。chapter があれば [mm:ss] タイムスタンプ付き sub-heading として整形
• 書き込み前プレビュー (v0.6.0+) — 別ウィンドウでキャプチャした Markdown を確認し、ナビゲーションメニュー / サイドバー残骸など不要箇所を削ってから confirm。「次回スキップ」チェックで一時無効化可能
• MCP サーバーによるオンデマンド供給 (v0.5.0+) — キャプチャを専用ディレクトリへ 1 件 1 ファイルで保存し、付属の MCP サーバーが Claude Code から要求された時だけ渡します。CLAUDE.md を肥大化させずに参照可能。tools: get_context / list_contexts / search_contexts / stats_contexts、タグ・日付フィルタ対応。v0.7.0 で CCC_MCP_TOOLS env var が追加され、ツールセットを絞ってターンあたり〜666 トークン削減可能
• Reddit スレッドキャプチャ (v1.1.0+) — post とコメントツリーを Reddit の JSON API 経由で取得。selftext / コメントは Markdown のまま、ネストは blockquote で表現、deleted / removed はスキップ、最大 100 コメントで truncation を明記
• Hacker News スレッドキャプチャ (v1.1.0+) — item ページのストーリー(タイトル / リンク / points / 投稿者 / Ask HN 本文)とコメントツリーをネスト構造(引用)を保って抽出。[dead] / [flagged] はスキップ、最初の 100 コメントでキャップ
• X / Twitter スレッドキャプチャ (v1.2.0+) — status ページに表示中のスレッドを DOM から直接抽出(内部 API は不使用)。focal tweet + 同一著者の続きツイート(番号付き)+ リプライ(フラット・最大 50 件)。mention / hashtag / リンクは Markdown リンク化、絵文字保持、引用ツイートは blockquote、画像 / 動画は [image] / [video] プレースホルダ、プロモ枠はスキップ
• ChatGPT 会話キャプチャ (v1.3.0+) — chatgpt.com(旧 chat.openai.com)の会話を内部 API 経由で抽出(不安定な DOM は不使用)。user / assistant のターンを保持、code はコードフェンス、画像は [image] プレースホルダ、tool 呼び出しはコンパクト、system / 非表示メッセージはスキップ、model をタグ化、再キャプチャは上書き更新
• Gemini 会話キャプチャ (v1.4.0+) — gemini.google.com の /app(および /share)会話を抽出。Gemini にはクリーンな JSON API がないため、難読化クラス名ではなく安定したセマンティック要素(conversation-container / user-query / model-response)に依存して描画済み DOM を解析。user / model のターンを保持、code は言語付きコードフェンス、リスト / テーブル / インライン code を再現、スクリーンリーダ用の重複テキストはスキップ、再キャプチャは上書き更新
• Notion ページキャプチャ (v1.4.0+) — notion.so / notion.site のページを内部ブロック API(/api/v3/loadPageChunk)経由で抽出(仮想化 DOM は不使用)。見出し / 段落 / 箇条書き・番号付き・ToDo リスト(ネスト対応)/ 言語付きコードブロック / 引用 / コールアウト / トグル / テーブルを Markdown に変換。空ブロックはスキップ、API 不達時はレンダリング済み DOM にフォールバック、ログアウト / 非公開ページはフレンドリーなエラー、再キャプチャは上書き更新
• arXiv 論文キャプチャ (v1.5.0+) — arxiv.org の /abs/<id> アブストラクトページ(/pdf/<id> はアブストラクトページ経由で同一論文扱い)を静的 HTML から抽出。安定した citation_* メタタグを主アンカーに、無ければ DOM へフォールバック: タイトル / 著者行 / abstract / コンパクトなメタ情報ブロック(カテゴリ / バージョン付き arXiv id / 投稿日 / コメント / あれば journal reference と DOI / PDF・アブストラクトのリンク)を生成。カテゴリはタグ化、別バージョンの再キャプチャは上書き更新(dedupe キーは版を除去)、想定外レイアウトはフレンドリーなエラー
• GitHub Gist キャプチャ (v1.5.0+) — gist.github.com の gist(複数ファイルを含むことがある)を 1 つの Markdown として抽出。各ファイルを見出し＋言語付きコードフェンスで出力し、言語は拡張子から推定。コードは描画済みハイライトテーブルから復元(ネットワーク不要)、Markdown / rST はレンダリング済み HTML ではなく Raw ソースを取得して忠実に再現(取得不可ならレンダリング結果にフォールバック)。説明(なければ先頭ファイル名)をタイトルに、著者と作成日時も取得、ファイル内容が取れないときはフレンドリーなエラー、再キャプチャは上書き更新
• Dev.to + Hashnode 記事キャプチャ (v1.6.0+) — 開発者ブログの記事を server-rendered ページからクリーンな Markdown で抽出。schema.org の Article JSON-LD(タイトル / 著者 / 公開日 / タグ)を主アンカーに、無ければ DOM へフォールバック。Dev.to は #article-body を解析(追加 API 不要)、Hashnode は .prose 本文を解析し hashnode.dev / hashnode.com のみに限定(カスタムドメインは汎用パーサーにフォールバック)。コードブロックは言語を保持、画像は Markdown 化、タグはプラットフォーム名を prefix、再キャプチャは上書き更新。フィード / タグ / プロフィールページは対象外、本文が取れないときはフレンドリーなエラー
• Hatena(はてな)キャプチャ (v1.6.0+) — はてなブログの記事(*.hatenablog.com/.jp、*.hateblo.jp、*.hatenadiary.com/.jp)を Zenn / Qiita 同様に抽出(タイトル / ブログ名・著者 / 公開日 / カテゴリをタグ化 / 本文をクリーンな Markdown)。はてなブックマークのエントリーページ(b.hatena.ne.jp/entry/…)は軽量なディスカッションとして抽出: 対象ページのタイトル + URL(エントリー URL からデコード)と公開コメント一覧(ユーザー / 日付 / スター / タグ、最大 100 件)。どちらも描画済み DOM のみ(API 不使用)、再キャプチャは上書き更新、一覧 / トップページは generic にフォールバック、コンテンツが取れないときはフレンドリーなエラー。独自ドメインのはてなブログは generic にフォールバック
• AGENTS.md / Cursor ルールをその場で作成 (v1.7.0+) — 設定画面から CLAUDE.md・AGENTS.md(Codex など AGENTS.md 対応エージェント)・GEMINI.md・copilot-instructions.md・Cursor の .cursor/rules/*.mdc を新規作成し、そのままリンク。.mdc は Cursor が必要とする frontmatter 付き(関連するときだけ読み込まれるルール)
• コンテキスト肥大化の警告 (v1.7.0+) — コンテキストファイルはエージェントの毎セッションに読み込まれます。各ファイルの推定トークン数、プレビューでの書き込み前→後のサイズを表示し、予算(既定 8,000 トークン)を超えると警告して MCP ストアモードを提案
• サイト自身の Markdown 版を優先 (v1.7.0+) — AI 向けに Markdown 版を公開しているドキュメントサイト(llms.txt 方式の <ページ>.md、/llms.txt、text/markdown の alternate リンク)では、HTML を解析せずその Markdown をそのまま取り込み(コードフェンス・表・注記を保持)。同一サイトへのリクエストのみ、なければ Readability にフォールバック
• GitHub・Stack Overflow・Hacker News・X / Twitter・Zenn・Qiita・MDN のサイト別パーサー
• その他のサイトは Mozilla Readability で本文抽出
• 選択範囲モード(テキスト選択時はその部分のみ)
• バッファモード(複数キャプチャを溜めて一括エクスポート)
• YAML frontmatter で URL・タイトル・取得日時・タグを自動付与
• ツールバー / ショートカット / 右クリックメニュー対応
• 英語・日本語 UI

キーボードショートカット:
• Ctrl+Shift+L(macOS: Cmd+Shift+L) — ページ全体
• Ctrl+Shift+K(macOS: Cmd+Shift+K) — 選択範囲

プライバシー:
• 100% ローカル処理 — データは端末から外に出ません
• テレメトリ・アナリティクス・外部サーバーへの通信は一切なし
• ファイルハンドルは IndexedDB にローカル保存
• MIT ライセンスのオープンソース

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
| `scripting` | Required to execute the clipboard write call inside the active tab's context. |
| `contextMenus` | Required to add "Capture page" and "Capture selection" entries to the right-click menu. |
| `offscreen` | Required to host a hidden document where File System Access API writes can run (MV3 service workers cannot access FSA directly). |
| `<all_urls>` host permission | Required so users can capture from any site they visit. The extension does not run automatically — capture only happens when the user explicitly triggers it. On capture, the content script may also fetch the same site's own Markdown version of the page (`<page>.md` / `/llms.txt`, v1.7.0+) — same-origin only, never a third-party server. |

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
