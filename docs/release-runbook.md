# 公開とDBの移行

コミットを公開環境へ反映し、問題があれば元に戻すための手順です。始める前に、データベースの接続先、動いているコミット、適用済みの移行を読み取りだけで確かめ、推測で進めません。

<a id="google-login-local"></a>
## 開発用のログインを設定する

GoogleとLINEのクライアントは、開発用と公開用を分けます。公開用のIDとシークレットは、手元の環境に入れません。

| 用途 | Googleに登録する戻り先 | LINEに登録する戻り先 |
|---|---|---|
| 開発 | `http://127.0.0.1:3100/api/auth/callback/google` | `http://127.0.0.1:3100/api/auth/callback/line` |
| 公開 | `https://warimeshi.com/api/auth/callback/google` | `https://warimeshi.com/api/auth/callback/line` |

Googleは次の順で設定します。

1. [Google Auth Platform](https://console.cloud.google.com/auth/clients) で、[公開用と分けた開発用のプロジェクト](https://developers.google.com/identity/protocols/oauth2/policies)を開く。公開状態は「テスト」のままにする。
2. 「クライアントを作成」から「ウェブ アプリケーション」を選び、上の表の戻り先を登録する。
3. IDとシークレットを `.env.local` の `AUTH_GOOGLE_ID` と `AUTH_GOOGLE_SECRET` に入れ、開発サーバーを再起動する。

LINEは、[LINE Developers](https://developers.line.biz/console/) で開発用のLINEログインチャネルを作り、IDとシークレットを `AUTH_LINE_ID` と `AUTH_LINE_SECRET` に入れます。[公開前のチャネルを使えるのは、権限のある人だけ](https://developers.line.biz/ja/docs/line-login/getting-started/)です。Messaging APIのチャネルとは別のものなので、取り違えないようにします。

ブラウザーで開くアドレス、`AUTH_URL`、`NEXT_PUBLIC_SITE_URL` は、すべて `http://127.0.0.1:3100` にそろえます。`localhost` と `127.0.0.1` はCookieを共有しません。

設定したら `pnpm test:login google line` を実行します。この検査は、各社へ移る直前までを確かめます。IDやシークレットの誤りは、開発用のアカウントで実際にログインして確かめます。

## 公開する前に確認する

開発サーバーを起動して、次を実行します。HTTPと権限の検査は、開発用のデータベースにテスト用の会計を作ります。結合テストに使うデータベースの作り方は、[README](../README.md#テストと検査) にあります。

```powershell
pnpm verify
pnpm test:integration
$env:REMEDIATION_URL = 'http://127.0.0.1:3100'
pnpm test:login
pnpm test:http
pnpm test:permissions
```

本番用のビルドも、手元で起動して確かめます。`WARIMESHI_BUILD_DIR` に別の出力先を指定すると、開発サーバーを止めずにビルドできます。

```powershell
$env:AUTH_URL = 'http://127.0.0.1:3113'
$env:NEXT_PUBLIC_SITE_URL = $env:AUTH_URL
$env:WARIMESHI_BUILD_DIR = '.next-preview'
$env:DB_POOL_MAX = '6'
pnpm build
node scripts/remediation-readiness.mjs
```

`remediation-readiness.mjs` は、データベースが応答しなくなったときと、復旧したときの動きを確かめます。続けて、公開する画面を確かめるために、出力に静的ファイルを加えて起動します。

```powershell
$preview = Join-Path $env:WARIMESHI_BUILD_DIR 'standalone'
Copy-Item -LiteralPath public -Destination $preview -Recurse -Force
Copy-Item -LiteralPath (Join-Path $env:WARIMESHI_BUILD_DIR 'static') -Destination (Join-Path $preview $env:WARIMESHI_BUILD_DIR) -Recurse -Force
$env:HOSTNAME = '127.0.0.1'
$env:PORT = '3113'
node --env-file=.env.local (Join-Path $preview 'server.js')
```

別のシェルで `REMEDIATION_URL` を `http://127.0.0.1:3113`、`REMEDIATION_MODE` を `production`、`WARIMESHI_BUILD_DIR` を同じ出力先にして、`node scripts/remediation-pages.mjs` と、HTTPと権限の検査を実行します。

依存パッケージは `pnpm audit`、画面の確認記録は `pnpm knowledge:release` で確かめます。

## 公開する

1. 公開するコミットから、手元の設定、データベース、確認記録を除いた配布物を作る。
2. サーバーの別のディレクトリで、ロックファイルのとおりに依存パッケージを入れ、公開用の環境変数でビルドする。手元で確認に使ったビルドは公開しない。
3. サーバーの中だけで接続できるポートで起動し、公開ページと `/api/health` を確かめる。
4. データベースのバックアップを取り、動いているバージョンと設定を残したまま、新しいバージョンに切り替える。
5. 公開ページ、静的ファイル、ログインの保護、エラーの件数、応答時間を確かめる。

GitHubへのpushでは、公開環境は変わりません。LINEの下部メニューを変えたときは、新しいバージョンに切り替えたあとで、`node scripts/line-richmenu.mjs` を実行して登録し直します。

確認のために、公開環境へ会計や注文を作りません。共有したときの画像を変えた場合は、画像のURLに付けたクエリ `v` を新しくします。

## データベースを移行する

移行は `lib/db/migrations/` にあり、`pnpm db:migrate` で番号の順に適用します。公開環境では、次の順で進めます。

1. バックアップを別のデータベースへ復元し、そこで移行を試す。会計、参加者、注文、支払いの件数と金額が、移行の前後で変わらないことを確かめる。
2. これから適用する移行について、次のSQLの結果が0件であることを確かめる。重複があると、移行はエラーで止まる。自動では直さず、金額と支払いの記録を確認してから直し方を決める。

   ```sql
   -- 0003: 同じ会計に同じ人が2回参加している
   SELECT table_id, user_id, count(*) FROM table_members
   WHERE user_id IS NOT NULL GROUP BY table_id, user_id HAVING count(*) > 1;

   -- 0003: 同じ会計に、同じ人からの支払いが2件ある
   SELECT table_id, from_member_id, count(*) FROM payments
   GROUP BY table_id, from_member_id HAVING count(*) > 1;

   -- 0010: 1つの料理に同じ人の行が2つある
   SELECT shared_group_id, member_id, count(*) FROM orders
   WHERE shared_group_id IS NOT NULL AND deleted_at IS NULL
   GROUP BY shared_group_id, member_id HAVING count(*) > 1;
   ```

3. アプリからの書き込みを止め、直前のバックアップを取ってから適用する。
4. 件数と金額をもう一度比べ、違いがなければ新しいバージョンを起動する。

`db:push` で作ったデータベースには、移行の履歴がありません。履歴を推測で書き足さず、先に実際の定義と比べます。バックアップには参加者の名前と支払いの記録が含まれるので、Git、ログ、外部のサービスに置きません。

## 元に戻す

金額や支払いの記録が合わない、主な操作ができない、権限のない人に見えるなどの問題があれば、書き込みを止め、ログを保存してから前のバージョンに戻します。

- 移行で追加したテーブル、列、索引は残す。前のバージョンは、追加した列を使わずに動く。
- 税、お通し、チャージを設定した会計があるときは、その設定を計算できるバージョンに戻す。
- `0010` の索引があると、2026年12月27日より前のバージョンでは、同じ料理をシェアしていた2つのアカウントをまとめる操作だけがエラーになる。データは変わらない。
- `0011` は、LINEから受け取った写真を削除する。前のバージョンに戻しても、写真は戻らない。
- LINEの下部メニューは、アプリを戻しても変わらない。戻したバージョンの `node scripts/line-richmenu.mjs` で登録し直す。
- バックアップからの復元では、公開後に保存された注文と支払いが失われる。先に差分の扱いを決める。

## 確認記録の検査とCI

`pnpm knowledge:check` は、画面のレビュー記録と画像が、今のコードと制作基準に合っているかをハッシュで照合します。対象のファイルは `knowledge-compliance.json` に書いてあります。検査の成功は記録が最新であることを示すもので、画面の動作を保証するものではありません。

制作基準は、非公開のリポジトリ `DesignMotionKnowledge` にあります。GitHub Actionsでは、次の設定を使って取得します。

| 設定 | 種類 | 内容 |
|---|---|---|
| `DESIGN_MOTION_KNOWLEDGE_REPO` | 変数 | 取得するリポジトリ |
| `DESIGN_MOTION_KNOWLEDGE_REF` | 変数 | 取得するコミット |
| `DESIGN_MOTION_KNOWLEDGE_SSH_KEY` | シークレット | 読み取り専用のデプロイキー |

制作基準を新しくしたときは、そのコミットをGitHubへpushし、`DESIGN_MOTION_KNOWLEDGE_REF` を更新します。更新しないと、手元の記録とCIの制作基準が合わず、CIが失敗します。
