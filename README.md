# warimeshi

飲み会や旅行の注文を記録し、だれがだれにいくら払うかを計算するWebアプリです。<https://warimeshi.com> で公開しています。計算と記録だけを行い、送金の機能はありません。

<p>
  <img src="public/guide/orders.png" width="260" alt="グループの注文の画面。合計、1人あたりの額、各自の注文額、注文の一覧が並ぶ">
  &nbsp;&nbsp;
  <img src="public/guide/taxi-example.png" width="300" alt="タクシーの割り勘の入力画面。メーター料金と、降りる場所ごとの距離と人数を入れる">
</p>

## できること

| 機能 | 内容 |
|---|---|
| グループの会計 | 招待リンクで集まった参加者が注文を記録し、負担額と支払い状況を共有する。会員登録をしなくても、ゲストとして作成と参加ができる |
| タクシーの割り勘 | 途中で降りる人がいるとき、各区間の料金をその区間に乗っていた人で分ける |
| 割り勘の計算 | 金額と人数から、1円単位の内訳を出す。人によって負担に差をつけられる |
| ソロの注文メモ | 自分の注文とメモを、使っているブラウザーの中だけに保存する。人数を入れると、1人分の額も計算する |
| AIアプリとの連携 | ChatGPTやClaudeに会話やレシートの写真を渡して、注文を登録する |
| LINE公式アカウント | トークから注文を登録し、注文履歴と精算を確認する |

## しくみ

1つのNext.jsアプリが、画面、API、AIアプリ向けのMCPサーバー、LINEのWebhookを受け持ちます。

| 役割 | 使っているもの |
|---|---|
| 画面とAPI | Next.js 16（App Router）、React 19、TypeScript、Tailwind CSS 4 |
| データベース | PostgreSQL 16、Drizzle ORM |
| ログイン | Auth.js（Google、LINE）。ゲストには期限付きのトークンを発行する |
| 参加者どうしの同期 | Server-Sent Events。届かないときに備えて、定期的にも読み直す |
| AIアプリとの連携 | MCP、OAuthの認可サーバー |
| LINE | Messaging API、LIFF |
| テスト | Vitest、PGlite、PostgreSQL |

金額と権限の処理は `lib/services/` と `lib/utils/` にまとめています。画面、AIアプリ、LINEのどこから操作しても、同じ関数で計算し、権限を確かめます。

金額は0以上の整数の円で扱い、全員の負担額の合計を会計の総額と一致させます。割り切れない分は、端数の大きい人から1円ずつ足します。端数が等しければ、並び順が先の人から足します。

通信の再送や同時の操作で同じ注文や支払いが2件できないように、送信ごとの識別子と、データベースの一意索引で防いでいます。支払い済みの金額が変わる計算は保存せず、先に未払いへ戻すよう案内します。

| フォルダー | 内容 |
|---|---|
| `app/` | 画面とAPIのルート |
| `components/` | 画面の部品 |
| `lib/services/`、`lib/utils/` | 会計、注文、参加者、精算の処理と、金額の計算 |
| `lib/mcp/`、`lib/oauth/`、`lib/line/` | AIアプリとLINEの接続 |
| `lib/db/` | テーブルの定義と移行 |
| `test/`、`scripts/` | テストと、検査や素材の書き出しに使うスクリプト |
| `docs/` | 仕様と手順。`docs/verification/` は、金額、権限、画面を確かめた記録 |

## 開発環境

Node.js 24、pnpm 10、Dockerを使います。

1. 依存パッケージを入れて、環境変数のファイルを作ります。`.env.local` の `AUTH_SECRET` と `INVITE_PASSWORD_SECRET` には、`openssl rand -base64 32` で作った別々の値を入れます。

   ```sh
   pnpm install --frozen-lockfile
   cp .env.example .env.local
   ```

2. 開発用のデータベースを起動し、テーブルを作ります。

   ```sh
   docker compose up -d --wait
   pnpm db:migrate
   ```

3. 開発サーバーを起動して、`http://127.0.0.1:3100` を開きます。

   ```sh
   pnpm dev --hostname 127.0.0.1 --port 3100
   ```

GoogleとLINEのログインは、それぞれのIDとシークレットを設定すると表示されます。ゲストで使うだけなら要りません。設定の手順は [公開とDBの移行](docs/release-runbook.md#google-login-local) にあります。

## テストと検査

| コマンド | 内容 |
|---|---|
| `pnpm lint`、`pnpm format:check`、`pnpm typecheck`、`pnpm test` | lint、書式の検査、型検査、単体テスト |
| `pnpm format` | Prettierで書式をそろえる |
| `pnpm test:integration` | PostgreSQLを使う結合テスト。専用のデータベースが要る |
| `pnpm test:http`、`pnpm test:permissions` | 起動中の開発サーバーに対する、HTTPの操作と権限の検査 |
| `pnpm test:login` | ログイン画面と、認証を始めるまでの検査 |
| `pnpm build` | 本番用のビルドと、生成したファイルの検査 |
| `pnpm knowledge:check` | 画面の確認記録が、今のコードと合っているかの検査 |
| `pnpm verify` | lint、書式の検査、型検査、単体テスト、確認記録の検査をまとめて実行する |

結合テストは、実行するたびにデータを消します。そのため、名前が `warimeshi_remediation_test` で始まるデータベースでしか動きません。初めて実行するときは、次のように作ります。

```sh
docker compose exec db createdb -U warimeshi_dev warimeshi_remediation_test
export TEST_DATABASE_URL=postgres://warimeshi_dev:warimeshi_dev@127.0.0.1:55439/warimeshi_remediation_test
DATABASE_URL=$TEST_DATABASE_URL pnpm db:migrate
pnpm test:integration
```

HTTPと権限の検査は、本番につながないように、接続先が `127.0.0.1` の開発サーバーと開発用のデータベースのときだけ動きます。権限の検査は、リクエスト数の上限に合わせて待つので、終わるまで数分かかります。

`pnpm knowledge:check` は、画面の制作基準をまとめた非公開のリポジトリを使います。参照できない環境では失敗するので、`pnpm lint`、`pnpm format:check`、`pnpm typecheck`、`pnpm test` を個別に実行してください。

GitHub Actionsでは、2つのジョブを並行に実行します。1つは、lint、書式の検査、型検査、単体テスト、本番用のビルド、依存パッケージの脆弱性の検査、確認記録の検査です。もう1つは、PostgreSQLを使う結合テストと、本番用のビルドを起動して行う検査です。HTTPの操作、公開ページ、ログインの設定、AIアプリとの連携、権限、データベースの停止と復旧を確かめます。

## 文書

- [画面と会計の仕様](docs/design-spec.md)
- [画面の制作方針](docs/site-production-brief.md)
- [メニュー、税、お通し、チャージ](docs/menu-import.md)
- [AIアプリとの連携](docs/mcp.md)
- [LINE公式アカウント](docs/line.md)
- [保存するデータ](docs/data-inventory.md)
- [素材と取り入れたコードの出典](docs/asset-ledger.md)
- [公開とDBの移行](docs/release-runbook.md)
- [確認記録](docs/verification/README.md)
- [変更の記録](CHANGELOG.md)

## ライセンス

ソースコードを含むすべてのファイルの利用条件は [LICENSE](LICENSE) のとおりです。フォントやアイコン、取り入れたライブラリーのコードなど第三者の素材には、[それぞれのライセンス](docs/asset-ledger.md)が適用されます。
