# Microsoft Edge Add-ons への公開手順

Chrome Web Store と同じパッケージ（zip）を Microsoft Edge Add-ons に公開するための手順です。初回の提出は Partner Center で手作業で行います。2 回目以降は、リリース時に GitHub Actions が自動で提出します。

---

## 1. 開発者アカウントの登録（初回のみ）

1. https://partner.microsoft.com/dashboard/microsoftedge/public/login?ref=dd を開き、Microsoft アカウントでサインインします。
2. Microsoft Edge プログラムの開発者登録を行います（登録料は不要です）。
3. 発行者の表示名は Chrome Web Store と同じ名前にそろえることをおすすめします。

## 2. 初回の提出

### パッケージ

- GitHub Releases の最新版から `claude-code-context-capturer-vX.Y.Z.zip` をダウンロードし、そのままアップロードします。
- Chrome 版と同じ zip を使用します。Edge 用の変更は必要ありません。

### 提供範囲（Availability）

- 公開範囲：Public
- 市場：すべての市場

### プロパティ（Properties）

| 項目 | 入力内容 |
|---|---|
| カテゴリ | Developer tools（なければ Productivity） |
| プライバシーポリシーの要否 | 必要（Yes） |
| プライバシーポリシーの URL | https://github.com/OceansCreative/claude-code-context-capturer/blob/main/PRIVACY.md |
| Web サイトの URL | https://github.com/OceansCreative/claude-code-context-capturer |
| サポート連絡先 | https://github.com/OceansCreative/claude-code-context-capturer/issues |
| 成人向けコンテンツ | なし |

### ストアの掲載情報（Store listings）

英語と日本語の 2 言語を登録します。

- **説明（Description）**：`STORE_LISTING.md` の「detailed description」の英語版と日本語版をそのまま使用します。Chrome Web Store の掲載文と同じ内容です。
- **短い説明（Short description）**：`STORE_LISTING.md` の「short description」を使用します。
- **ロゴ**：300×300 px の PNG。`docs/brand/edge-logo-300.png` を使用します。
- **スクリーンショット**：`docs/screenshots/` の 1280×800 の画像を使用します（`05`、`06`、`07`、`01` の順）。
- **小さいプロモーションタイル**：440×280 px。`docs/brand/promo/` にある Chrome 用のタイルをそのまま使用できます。
- **検索キーワード**：サイト名を並べず、機能を表す語にとどめます（例：Markdown, CLAUDE.md, AGENTS.md, context, coding agent, web clipper）。Chrome Web Store で指摘されたキーワードの詰め込みを避けるためです。

### 審査担当者向けメモ（Notes for certification）

```
This extension converts the page the user chooses to capture into Markdown and appends it to a local file the user links through the File System Access API (for example CLAUDE.md or AGENTS.md), or copies it to the clipboard. It runs only when the user triggers a capture from the toolbar, a keyboard shortcut or the context menu. No data is sent to the developer or any third party; there is no telemetry.

To test: open the options page, click "Select project folder" and choose any empty folder, then click "Create CLAUDE.md". Open any article page and press Ctrl+Shift+L. The page content is appended to the new CLAUDE.md.

The same package is published on the Chrome Web Store (id bnhoinbchkcamklfcpnjplljjodiikfo). Source code: https://github.com/OceansCreative/claude-code-context-capturer
```

### 権限の説明

審査で求められた場合は `STORE_LISTING.md` の「Permissions justification」の表をそのまま使用します。

## 3. 承認後に行う作業

1. 公開された Edge Add-ons のページの URL から、アドオン ID（`/addons/detail/` の後ろの文字列）を確認します。
2. `src/shared/feedback.ts` の `EDGE_ADDON_ID` にその ID を設定します。Edge のユーザーがレビュー依頼カードからレビューを書くときに、Edge Add-ons のページが開くようになります。
3. 次の「自動提出の設定」を行います。

## 4. 自動提出の設定（2 回目以降の更新用）

1. Partner Center の Microsoft Edge プログラムで「Publish API」を開きます。
2. 「enable the new experience」の「Enable」を押し、続けて「Create API credentials」を押します。
3. 表示された **Client ID** と **API key** を控えます。API key には有効期限があります（Partner Center に表示されます）。
4. 拡張機能の「Extension identity」から **Product ID** を控えます。
5. GitHub リポジトリの Settings → Secrets and variables → Actions に、次の 3 つのシークレットを登録します。

   | シークレット名 | 値 |
   |---|---|
   | `EDGE_PRODUCT_ID` | Product ID |
   | `EDGE_CLIENT_ID` | Client ID |
   | `EDGE_API_KEY` | API key |

   これらの値はチャットや Issue には貼らず、GitHub の画面で直接入力してください。

登録後は、main にバージョンを上げたコミットを push すると、Release ワークフローが GitHub Release の作成と Chrome Web Store への提出に続いて、Edge Add-ons にも同じ zip を提出します。

- シークレットが未登録のあいだ、Edge への提出は通知を出して何もせずに終了します。リリース自体は失敗しません。
- Edge への提出が失敗しても、GitHub Release と Chrome Web Store への提出には影響しません。Actions の「Edge Add-ons submit」ワークフローを、タグを指定して手動で実行すると再提出できます。
- API key の期限が切れた場合は、Partner Center で新しいキーを作成し、`EDGE_API_KEY` を更新してください。
- 掲載情報（説明文やスクリーンショット）は自動では更新されません。変更する場合は Partner Center で編集してください。
