# warimeshi の開発

ナレッジの適用は `DesignMotionKnowledge/docs/site-production-contract.md` に従う。手元では `.design-motion-knowledge/` から開ける。
案件の設計正本は [docs/design-spec.md](docs/design-spec.md)、公開した変更の記録は [CHANGELOG.md](CHANGELOG.md)。制作と検証の対応は [knowledge-compliance.json](knowledge-compliance.json) で管理する。

- 主要操作は、計算→共有、注文→保存→再開、招待→参加→精算、タクシー→保存。
- 金額の総和、非負整数円、支払履歴、所属の一意性、ゲストと会員の権限を保つ。
- 本番データと開発・テスト用DBを分離する。開発サーバーとproduction buildの検証後に本番へ反映する。
- 通常確認は `pnpm verify`、知識の参照確認は `pnpm knowledge:check`、公開前は `pnpm knowledge:release`。
- 未実測の画面、実OAuth、実機、公開SHAを合格扱いしない。確かめた結果は、日付を付けて [docs/verification](docs/verification/README.md) に書く。
- リポジトリの文書とコメントには、第三者に見せられる内容だけを書く。サーバーの構成やパス、個人の環境、接続先の識別子、作業の途中経過は書かない。「今回」「未反映」のように時間がたつと誤りになる書き方をしない。作業の記録は、Gitの対象外の `.artifacts/` に置く。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
