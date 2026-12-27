# AI アプリとの連携（MCP）

Claude や ChatGPT から warimeshi の会計を読み書きするための MCP サーバーです。実装は `lib/mcp/` と `lib/oauth/` にあります。ツールは `lib/mcp/tools/` に分野ごとに置き、`lib/mcp/server.ts` が権限に応じて登録します。

## できること

| ツール | 内容 | 書き込み |
|---|---|---|
| `list_bills` | 参加中の会計を一覧。名前の一部・日付・日付の範囲・幹事かどうかで絞り込む。直近に AI で操作した会計を先頭に出し、日本時間の今日の日付を返す。候補が複数なら利用者に選ばせる | なし |
| `get_bill` | 会計の詳細、参加者（memberId）、税・お通し・チャージ、現在の合計、メニューの品数、受け取り先 | なし |
| `get_menu` | 会計に保存したメニュー（区分ごと、menuItemId と単価つき） | なし |
| `list_orders` | 注文の一覧（updatedAt つき） | なし |
| `get_settlement` | 保存済みの精算と支払いの状態（支払いごとの paymentId、受け取り先） | なし |
| `get_share_link` | 招待リンク（パスワードは返さない） | なし |
| `export_bill` | 会計を表にして書き出す。合計と内訳、各自の注文額・負担額・支払いの状態、送金、人ごとの注文、品ごとの合計。`format` は `text`（桁をそろえた表。初期値）か `markdown`、`sections` で出す部分を絞れる。整形は `lib/utils/export-bill.ts` | なし |
| `get_taxi_split` | 会計に保存したタクシー割り勘（いちばん新しいもの） | なし |
| `calculate_taxi` | タクシー割り勘（均等・途中下車。途中下車は各区間をその区間の乗客で分ける。距離は前の降車地からでも出発地からでも渡せる） | なし |
| `preview_settlement` | 精算のプレビュー。幹事には確認コードを返す。店に払った人が1人なら `payerMemberId`、2人以上なら `payers`（それぞれの額。合計は会計の総額）を渡す。だれがだれへいくら送るか（`transfers`）を返す | なし |
| `create_bill` | 会計を作る（idempotencyKey で二重作成を防ぐ）。`copyMembersFromBillId` で、前の会計の参加者を名前だけの参加者として写せる。`ownerMember` で、別の人を幹事にして作れる（下の「幹事の交代と削除」） | あり |
| `add_members` | 名前だけの参加者を足す | あり |
| `remove_member` | 参加者を外す。注文が残っている人、支払い済みの記録がある人、受け取り役の人は外せない | あり |
| `rename_member` | 参加者の名前を直す（幹事・本人・名前だけの参加者を足した人）。精算のあとに直すと、精算は再計算が必要になる | あり |
| `edit_menu_item` / `delete_menu_item` | 保存したメニューの商品を1つ直す・消す。登録済みの注文は変わらない | あり |
| `update_bill_info` | 会計名と日付を変える（幹事だけ） | あり |
| `set_join_lock` | 参加を締め切る・再開する（幹事だけ） | あり |
| `archive_bill` | 会計をアーカイブする・戻す（幹事だけ）。アーカイブ中は幹事だけが見られ、だれも変更できない | あり |
| `preview_transfer_ownership` → `transfer_ownership` | 幹事を、会計のほかの参加者に替える（今の幹事だけ）。確認コードが要る | あり |
| `preview_delete_bill` → `delete_bill` | 会計を消す（幹事だけ）。注文・精算・支払いの記録も消え、元に戻せない。確認コードが要る | あり |
| `save_taxi_split` | タクシー割り勘を計算して会計に保存する。記録は足すだけで、いちばん新しいものを表示する | あり |
| `open_order_pad` | 注文の画面（メニューから、だれが・何を・いくつをタッチで選ぶ）を AI アプリの中に出す。画面に対応していない AI アプリには、同じ内容を文章で返す | なし |
| `submit_pad_orders` | 注文の画面の「注文を登録」が呼ぶ登録。AI からは見えない（`visibility: ["app"]`）。`open_order_pad` が画面だけに渡すトークンが必要 | あり |
| `save_menu` | メニューの写真などから読んだ商品を、区分つきで会計に保存する。追加（同じ名前と単価は重ねない）と置き換えを選べる | あり |
| `prepare_orders` → `commit_orders` | 注文のプレビューと登録。印字された合計との照合、確認コード、再送の重複防止。保存したメニューの商品は `menuItemId` で指定でき、品名と単価はメニューのものを使う | あり |
| `update_order` / `delete_order` | 注文の修正・削除（楽観ロック） | あり |
| `update_shared_order` | シェアした料理の品名・単価・数量（または合計）を直し、同じ人数で 1 円単位まで割り直す | あり |
| `reassign_shared_order` | シェアする人を組み替える。合計はそのまま、新しい人数で割り直す | あり |
| `delete_shared_order` | シェアした料理を全員分まとめて消す | あり |
| `preview_bill_settings` → `update_bill_settings` | 税込／税抜、税率、お通しとチャージの1人分の金額の変更（幹事だけ、支払い済みがあると不可） | あり |
| `set_payee_note` | 受け取り先（PayPay の ID や振込先）を書く・消す（幹事だけ） | あり |
| `share_record` | 会計の記録ページの共有を始める・止める（幹事だけ）。`lib/services/record.ts` の `RECORD_PAGE_READY` を false にすると、記録ページごと止められる | あり |
| `confirm_settlement` | 精算の確定（幹事だけ） | あり |
| `mark_paid` | 支払い済み／未払いの切り替え（幹事・払う本人・受け取る人・代理で追加した人） | あり |
| `list_line_images` / `get_line_image` | LINE の公式アカウントに本人が送った写真の一覧と、1枚の画像（`LINE_IMAGES_ENABLED=1` のときだけ。[LINE 対応](line.md)） | なし |
| `finish_line_image` | 登録が済んだ LINE の写真を消す | あり |

お通しとテーブルチャージは `coverUnitPrice` と `chargeUnitPrice` で指定します。人数は参加者から求めます。古いクライアントの `coverCount` は受け取っても人数の決定には使いません。設定の更新時に省略した単価は維持し、解除するときは 0 を指定します。

金額はすべてサーバーの計算関数（`calculateBill`・`splitBill`・`orderTotal`・`calculateTaxi`）で出します。書き込みには Web と同じ `lib/services/` の関数を使うため、ロック、冪等、支払い済みの保持、権限の判定は Web と同じです。注文は、会計の参加者ならだれの名義の分でも追加・変更・削除できます（Web も同じ）。精算の確定、税・お通し・チャージ、受け取り先、会計名と日付、参加の締め切り、アーカイブ、幹事の交代、会計の削除は幹事だけです。

## 幹事の交代と削除

- 幹事にできるのは、自分のアカウント（ログインなしの参加も含む）でその会計に参加している人だけ。名前だけの参加者には渡せない。交代すると、前の幹事は参加者として残り、幹事だけの操作はできなくなる。戻せるのは新しい幹事だけ。処理は `lib/services/tables.ts` の `transferOwnership`。
- `create_bill` の `ownerMember` は、幹事にする人を「自分も参加している会計の参加者（`billId` と `memberId`）」で指定する。知らない人を勝手に幹事にできないようにするため、一緒の会計にいる人に限っている。指定した人が幹事になり、その人の一覧に会計が出る。作った人は参加者として入る。
- 交代と削除は、プレビューが返す確認コードを付けたときだけ実行する。確認コードは 10 分で切れる。交代のコードは今の幹事と渡す相手に、削除のコードは参加者・注文・支払い済みの数と金額に結び付けてあり、プレビューのあとに変わっていたらやり直しになる。
- 削除は Web の削除と同じ処理（`deleteTable`）。消したくないが片付けたい会計には、戻せる `archive_bill` を勧めるよう AI に説明している。

## 書き出し（export_bill）

「注文を一覧にして」「精算を表で出して」のような依頼に使います。サーバーが整形した文章をそのまま返し、AI には書き換えずに示すよう説明しています。

- `text`（初期値）: 桁をそろえた表。全角の文字を2桁として数えるので、AI アプリがコードブロックに入れて等幅で見せると列がそろう。LINE などの等幅でない画面では、列は少しずれる。
- `markdown`: Markdown の表。
- 金額は精算と同じ計算の結果を並べるだけで、整形の中では計算し直さない。利用者の ID や招待リンクは含めない。
- 会計の参加者だけが使える。アーカイブ済みの会計は幹事だけ。

## メニューの写真から注文する

1. 店名・支店名を伝えて Web 検索に対応した AI に公式メニューを調べてもらうか、写真を送る。検索は AI 側で行う。店・出典・品名・単価と税区分を確認し、利用者が了承してから `save_menu` で保存する。読めない価格は入れず利用者へ尋ねる。
2. 保存したメニューは、会計の画面の「メニューから注文」と、AI からの注文（`menuItemId`）で使える。
3. 単価は会計の税の区分（税込か税抜）で保存する。写真の表記が違うときは、AI が利用者に確かめる。

サーバーは画像を受け取らない。写真を読むのは AI アプリ側だけ。

## AI アプリの中の注文の画面（MCP Apps）

保存後、ボタンで選べる注文画面を出すよう依頼する。[会話例](https://warimeshi.com/guide/ai#menu)と[練習用の画面](https://warimeshi.com/guide/ai#pad)を参照。ガイド内の練習は注文を送信しない。

`open_order_pad` は、ツールの結果に画面を添える共通の仕組み（MCP Apps）で注文の画面を出す。Claude と ChatGPT が対応している。

- 画面の元は `widgets/order-pad/index.html`（外部の読み込みなしの HTML）。`node scripts/build-widget.mjs` が `@modelcontextprotocol/ext-apps` のブラウザー用のまとまりと一緒に1つの文字列へまとめ、`lib/mcp/widget/order-pad.generated.ts` に書き出す。元を直したら必ず実行する（古いままだと `test/mcp-pad.test.ts` が失敗する）。
- 資源は `ui://warimeshi/order-pad.html`、形式は `text/html;profile=mcp-app`。外部への通信先は宣言していない。
- 登録は画面から `submit_pad_orders` を呼ぶ。受け取るのは商品の ID・数量・参加者だけで、品名と単価は保存済みのメニューから取る。このときに使うトークン（2時間有効、連携と会計に結び付く）は結果の `_meta` だけに入れ、AI が読む本文には入れない。同じ送信は何度届いても1回分だけ保存する。
- 画面から直接登録できない AI アプリでは、画面が注文の内容をチャットに送り、AI が `prepare_orders` → `commit_orders` で登録する。
- 手元での確認: `node scripts/build-widget.mjs --preview <出力.html>` で、AI アプリの代わりになるページに注文の画面を埋め込んだ HTML を作れる。

## エンドポイントと認証

- MCP: `https://warimeshi.com/api/mcp`（Streamable HTTP、セッションなし。通知は 2026-07-28 の POST subscriptions/listen か、旧版の明示的な GET SSE。その他の GET と DELETE は 405）
- メタデータ: `/.well-known/oauth-protected-resource`（と `/api/mcp` を後ろに付けたパス）、`/.well-known/oauth-authorization-server`
- OAuth: `/api/oauth/authorize`、`/api/oauth/token`、`/api/oauth/revoke`、`/api/oauth/register`（DCR）
- 認可コード + PKCE（S256）のみ。アクセストークン 1 時間、refresh token 60 日（使うたびに交換し、古いものの再利用で連携ごと失効）
- トークンと認可コードは SHA-256 のハッシュだけを DB に保存
- 同意画面 `/oauth/consent/<id>` は会員のログインが必要。設定画面の「連携中の AI アプリ」から解除できる
- 監査ログ `mcp_audit_log` はツール名・会計 ID・結果だけを 90 日保存（品名や金額は保存しない）

## 連携の更新

- 通知を購読したクライアントへ、再接続時にツールやリソースの一覧変更を知らせる。更新の通知は同じワーカー・連携・購読種別で重複を抑える。購読は最大5分、アカウントごとに4本、ワーカー全体で96本まで。通知の再取得と新しい操作の承認は接続先が管理する。
- OAuth で `offline_access` を要求した場合は長期アクセスを同意画面に示す。これだけではツールを操作できない。許可の取り消しや更新期限切れは再接続が必要。
- 権限やツールが増えたときは [ChatGPT の案内](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) も参照。クライアントの承認手順は省略しない。

## 環境変数

| 変数 | 内容 |
|---|---|
| `MCP_ENABLED=1` | 有効にする。0 または未設定なら関係するルートはすべて 404 |
| `MCP_ALLOWED_EMAILS` / `MCP_ALLOWED_USER_IDS` | 使える会員を限定するときだけ設定する（メールアドレス、または users.id をカンマ区切り）。両方とも空なら会員全員が使える。ゲストは設定にかかわらず使えない |
| `MCP_CONFIRM_SECRET` | 確認コードの鍵（32 文字以上の乱数） |
| `MCP_DCR_ENABLED=1` | クライアントの動的登録を許可する（Claude と ChatGPT の接続に使う） |
| `TRUST_PROXY_HEADERS=1` | `X-Forwarded-For` を実際の接続元で上書きするプロキシの後ろで動かすときだけ 1 にする |

止めるときは `MCP_ENABLED=0` にしてアプリを再起動します。すべての連携を失効させるには `update oauth_grants set revoked_at = now() where revoked_at is null;` を実行します。

## 接続を始める

ホーム、グループ、その他、AI連携の使い方、設定から使うアプリを選ぶ。案内を閉じた場合も「その他」の「AI連携の使い方」から選べる。テーブルで「AIで記録」を押した場合は、その画面を残したまま連携できる。

連携状況は本人の許可に対して、現在の接続先で有効なアクセストークンか更新トークンが残っているかで判断する。許可だけで止まった場合や期限が切れた場合も、設定から許可を取り消せる。サービス別のボタンは登録された戻り先がすべて同じサービスの既知の形式に合うときだけ切り替える。[Claudeの戻り先](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)と[ChatGPTの戻り先](https://developers.openai.com/plugins/build/auth)を参照。これは表示上の判定で、認可の可否や操作権限は変更しない。

接続先のURLは、クリップボードへの書き込みが済んでから、固定のURLを別タブで開く。コピーに失敗したら元の画面に残り、文字列を選んでコピーできる。

テーブルの「AIで記録」は、依頼文を `q` に入れたURLでチャットを開く（`https://chatgpt.com/?q=…`、`https://claude.ai/new?q=…`）。入力欄に文が入った状態になり、送信は本人が行う。URLに入るのは画面に見せている依頼文だけで、日付とテーブル名を含み、招待URLは含まない。この開き方は、ChatGPTのWeb版にもClaudeのWeb版にも公式の説明がなく、受け取り方が変わることがある。文が入らなかったときに貼り付けられるように、押したときに同じ文をコピーする。Claudeのデスクトップ版には、同じ `q` を使う[公式の開き方](https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link)がある。

## Claude から使う

1. [Claudeの接続手順](https://warimeshi.com/guide/ai#claude)で「Claudeに追加」を押す。Claudeの追加画面に名前とURLが入る。[Anthropicの実装説明](https://github.com/anthropics/claude-ai-mcp/issues/74)の形式に従う。
2. 接続先が `https://warimeshi.com/api/mcp`、名前が `warimeshi` であることを確認する。認証はOAuth、登録方法を聞かれたら「自動登録（DCR）」を選んで追加する。
3. 一覧の「接続」を押し、テーブルが見えるアカウントでログインする。同意画面でアプリ名、戻り先、許可する操作を確認してから「許可する」を押す。
4. チャットで「金曜の飲み会の会計に、このレシートの注文を登録して」のように頼む。会計が複数あるときは候補が示されるので選ぶ。注文と精算は、内容と合計を見せてから確定する。

ログイン後に入力が消えたら「Claudeに追加」をもう一度押す。入力欄が空のままなら[手動で追加する手順](https://warimeshi.com/guide/ai#claude-manual)に切り替える。モバイルの対応や組織の制限は[Claudeの公式ヘルプ](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)を参照。追加画面を開くリンクに、アカウント情報、テーブル情報、トークンを含めない。

## ChatGPT から使う

1. スマホでもPCでも、ホームの「ChatGPT」を押す。接続先のURLがコピーされ、Web版の[プラグイン](https://chatgpt.com/plugins)が開く。元の画面には、入力する名前とURLがコピーのボタン付きで残る。「＋」から「カスタム MCP サーバーを追加」を選ぶ。アプリ内で追加の項目が見つからないときは、ブラウザーで[接続手順](https://warimeshi.com/gpt)を開く。
2. 名前を `warimeshi` とし、接続先に `https://warimeshi.com/api/mcp` を貼り付ける。認証はOAuthを選び、注意事項を確認してプラグインを作成する。
3. warimeshi のログインと同意画面で許可する。

使用できる機能はプランやワークスペースの権限によって異なる。[OpenAIの公式ヘルプ](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)を参照。

### ツールを足したあとの更新（ChatGPT）

ChatGPT は、接続したときのツールの一覧を控えとして持ち続ける。サーバー側でツールを足しても、自動では増えない。ログインし直して許可をやり直しても、一覧は更新されない（2026年11月に確認）。

1. ChatGPT の Plugins のページ（設定 → Plugins、または chatgpt.com/plugins）で warimeshi の接続を開く。
2. 「Refresh」を押し、一覧に新しいツール（`save_menu` など）が出たことを確かめる。新しい操作が無効で出たときは有効にする。
3. 新しい会話を始めて試す。

手順は OpenAI の開発者向けの説明（developers.openai.com の Apps SDK「Connect from ChatGPT」と developer mode の説明）による。画面の表記は変わることがある。

## 確認

- `node scripts/mcp-smoke.mjs`: 開発 DB と `127.0.0.1:3100` の開発サーバー（`MCP_ENABLED=1 MCP_DCR_ENABLED=1` で起動）に対して、OAuth の一連の流れと全ツール、権限の制限、注文の画面の配信と登録、書き出し、幹事の交代と削除、トークンの更新と失効を確かめる（通知と更新・非表示を含む）。1人あたり毎分 120 回の制限に当たったら、案内された秒数だけ待つ。本番には向けない。
- `test/mcp-oauth.test.ts`: 確認コード、PKCE、redirect_uri の照合、スコープ、利用者の限定、日付の検証。
