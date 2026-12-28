# 見直し前と見直し後の画面

見直し前は、2026年12月22日に各画面を作り始めたときの最初の画面で、そのうち5つは試作の1案目である。見直し後は、2026年12月28日に本番用のビルドで撮った。スマホは390×844、PCは1440×900で、会計と参加者は架空のものである。

会計は、どちらも「金曜の打ち上げ」の4人、注文8件、6,800円である。見直し後には、あとから加えたお通しとテーブルチャージの2,000円が入り、合計は8,800円になる。参加者の名前も一部が違う。

見直しの基準には、最初に作ったタクシーの試作（[スマホ](benchmark/taxi-mobile.png)、[PC](benchmark/taxi-desktop.png)）を使った。金額をすぐに入れられること、降りる順に人数と金額が並ぶことを引き継いだ。

## 主な画面

### 注文 `/group/table/[token]`

合計と各自の注文額を先に読めるようにした。明細は、だれが、何を、いくらで頼んだかを列にそろえ、行を押すと編集できる。削除は編集の画面に移し、確かめてから行う。

| | 見直し前 | 見直し後 |
| --- | --- | --- |
| スマホ | <img src="screens/before/orders-mobile.png" width="220" alt="見直し前（スマホ）"> | <img src="screens/after/orders-mobile.png" width="220" alt="見直し後（スマホ）"> |
| PC | <img src="screens/before/orders-desktop.png" width="400" alt="見直し前（PC）"> | <img src="screens/after/orders-desktop.png" width="400" alt="見直し後（PC）"> |

### お会計

設定と負担額を、折りたたまずに並べた。確定する前に、送金先を確かめられる。見直し前は会計を確定したあと、見直し後は確定する前の画面である。

| | 見直し前 | 見直し後 |
| --- | --- | --- |
| スマホ | <img src="screens/before/checkout-mobile.png" width="220" alt="見直し前（スマホ）"> | <img src="screens/after/checkout-mobile.png" width="220" alt="見直し後（スマホ）"> |
| PC | <img src="screens/before/checkout-desktop.png" width="400" alt="見直し前（PC）"> | <img src="screens/after/checkout-desktop.png" width="400" alt="見直し後（PC）"> |

### タクシー `/taxi`

入力している間も、1人あたりの金額が画面に残る。同じ場所で降りる人の1円の差は、1つの見出しにまとめた。

| | 見直し前 | 見直し後 |
| --- | --- | --- |
| スマホ | <img src="screens/before/taxi-mobile.png" width="220" alt="見直し前（スマホ）"> | <img src="screens/after/taxi-mobile.png" width="220" alt="見直し後（スマホ）"> |
| PC | <img src="screens/before/taxi-desktop.png" width="400" alt="見直し前（PC）"> | <img src="screens/after/taxi-desktop.png" width="400" alt="見直し後（PC）"> |

## そのほかの画面

| 画面 | 見直し前の課題 | 変えたこと | 見直し前 | 見直し後 |
| --- | --- | --- | --- | --- |
| トップページ `/` | 紹介文だけで、何ができるのか、AIをどう使うのかが伝わらなかった | できることを6枚の短冊に書き、「健太に450円のハイボールを2杯」と900円の例、LINEの友だち追加のボタンを置いた | [スマホ](screens/before/home-mobile.png)・[PC](screens/before/home-desktop.png) | [スマホ](screens/after/home-mobile.png)・[PC](screens/after/home-desktop.png) |
| トップページ（参加中のテーブルがあるとき） | AIで記録する入口が、ほかの機能の案内と並んでいた | 「注文を続ける」のすぐ下に「AIで記録」を置いた | [スマホ](screens/before/returning-mobile.png)・[PC](screens/before/returning-desktop.png) | [スマホ](screens/after/returning-mobile.png)・[PC](screens/after/returning-desktop.png) |
| グループ `/group` | 参加する前から、一覧の読み込みを待たされた | 作成と参加のボタン、支払いまでの手順をすぐに表示する | [スマホ](screens/before/group-mobile.png)・[PC](screens/before/group-desktop.png) | [スマホ](screens/after/group-mobile.png)・[PC](screens/after/group-desktop.png) |
| テーブルの一覧 `/group` | 一覧の下に、ゲストの記録を引き継ぐ案内が続いていた | 一覧とAIの案内だけにし、引き継ぎは設定にまとめた | [スマホ](screens/before/list-mobile.png)・[PC](screens/before/list-desktop.png) | [スマホ](screens/after/list-mobile.png)・[PC](screens/after/list-desktop.png) |
| テーブルの作成 `/group/create` | ほかの画面と見出しの形が違い、欄ごとの説明が多かった | 見出しをそろえ、説明を減らした。前の段階に戻っても入力は残る | [スマホ](screens/before/create-mobile.png)・[PC](screens/before/create-desktop.png) | [スマホ](screens/after/create-mobile.png)・[PC](screens/after/create-desktop.png) |
| 招待から参加 `/group/join/[token]` | 幹事の名前がなく、だれの会計に入るのか分かりにくかった | 会計の名前を見出しにし、日付、人数、幹事の名前を並べた | [スマホ](screens/before/join-mobile.png)・[PC](screens/before/join-desktop.png) | [スマホ](screens/after/join-mobile.png)・[PC](screens/after/join-desktop.png) |
| 会計から開いたタクシー `/group/table/[token]/taxi` | 割り方の選択と、任意の名前の欄が目立っていた | 割り方の選択をなくし、名前と場所は控えめな欄にした | [スマホ](screens/before/groupTaxi-mobile.png)・[PC](screens/before/groupTaxi-desktop.png) | [スマホ](screens/after/groupTaxi-mobile.png)・[PC](screens/after/groupTaxi-desktop.png) |
| 割り勘計算機 `/calc` | 説明と割り方の選択が先にあり、結果が画面の下に隠れた | 金額と人数を先に置き、結果を同じ画面に出した | [スマホ](screens/before/calc-mobile.png)・[PC](screens/before/calc-desktop.png) | [スマホ](screens/after/calc-mobile.png)・[PC](screens/after/calc-desktop.png) |
| ソロ `/solo` | 前の記録を続けるには、履歴から探す必要があった | 前回の記録の名前、日付、金額を先頭に出した | [スマホ](screens/before/solo-mobile.png)・[PC](screens/before/solo-desktop.png) | [スマホ](screens/after/solo-mobile.png)・[PC](screens/after/solo-desktop.png) |
| ソロの履歴 `/solo/history` | 「セッション」という言葉が分かりにくく、記録を検索できなかった | 「記録の履歴」とし、名前、品名、日付で検索できるようにした | [スマホ](screens/before/history-mobile.png)・[PC](screens/before/history-desktop.png) | [スマホ](screens/after/history-mobile.png)・[PC](screens/after/history-desktop.png) |
| ソロの記録 `/solo/[sessionId]` | 合計と1人あたりの額が同じ枠にあり、各行に削除のボタンがあった | 合計だけを先に見せ、行を押すと編集できるようにした | [スマホ](screens/before/soloDetail-mobile.png)・[PC](screens/before/soloDetail-desktop.png) | [スマホ](screens/after/soloDetail-mobile.png)・[PC](screens/after/soloDetail-desktop.png) |
| 共有した記録 `/record/[token]` | 各自の金額だけでは、だれがだれに払うのか分からなかった | 「葵 → ひなた」のように、払う人と受け取る人を並べた | [スマホ](screens/before/record-mobile.png)・[PC](screens/before/record-desktop.png) | [スマホ](screens/after/record-mobile.png)・[PC](screens/after/record-desktop.png) |
| ヘルプ `/guide` | 1つの長いページに説明が続き、計算機とソロの項目がなかった | 項目を選んで読む形にし、計算機、ソロ、アカウントの説明を加えた | [スマホ](screens/before/guide-mobile.png)・[PC](screens/before/guide-desktop.png) | [スマホ](screens/after/guide-mobile.png)・[PC](screens/after/guide-desktop.png) |
| AI連携の使い方 `/guide/ai` | 会話の例が先に続き、接続の手順までが遠かった | 接続のボタンと手順へのリンクを先頭に置き、会話の例は目的ごとに選べるようにした | [スマホ](screens/before/ai-mobile.png)・[PC](screens/before/ai-desktop.png) | [スマホ](screens/after/ai-mobile.png)・[PC](screens/after/ai-desktop.png) |
| その他 `/menu` | 見出しが店の「メニュー」と同じで、ソロやAI連携へ進めなかった | 「その他」とし、ソロ、AI連携、ヘルプへのリンクを加えた | [スマホ](screens/before/menu-mobile.png)・[PC](screens/before/menu-desktop.png) | [スマホ](screens/after/menu-mobile.png)・[PC](screens/after/menu-desktop.png) |
| ログイン `/auth/login` | ログインせずに使えるのは、ソロだけに見えた | グループ割り勘も、ログインせずに使えると分かるようにした | [スマホ](screens/before/login-mobile.png)・[PC](screens/before/login-desktop.png) | [スマホ](screens/after/login-mobile.png)・[PC](screens/after/login-desktop.png) |
| ログインの失敗 `/auth/error` | 「予期しないエラー」とだけ伝え、何ができなかったのか分からなかった | 「ログインできませんでした」と伝え、問い合わせへも進めるようにした | [スマホ](screens/before/authError-mobile.png)・[PC](screens/before/authError-desktop.png) | [スマホ](screens/after/authError-mobile.png)・[PC](screens/after/authError-desktop.png) |
| 設定 `/settings` | AIアプリを新しくつなぐ入口が、文字のリンクだけだった | ClaudeとChatGPTの接続のボタンを並べた | [スマホ](screens/before/settings-mobile.png)・[PC](screens/before/settings-desktop.png) | [スマホ](screens/after/settings-mobile.png)・[PC](screens/after/settings-desktop.png) |
| 問い合わせ `/contact` | 説明が文章だけで、自分で直す手順がなかった | 相談する窓口と、自分で直す手順を分けた | [スマホ](screens/before/contact-mobile.png)・[PC](screens/before/contact-desktop.png) | [スマホ](screens/after/contact-mobile.png)・[PC](screens/after/contact-desktop.png) |
| データの取り扱い `/privacy` | 見出しのない長い文が続き、知りたい項目を探しにくかった | 保存する場所ごとに見出しを作り、先頭から移動できるようにした | [スマホ](screens/before/privacy-mobile.png)・[PC](screens/before/privacy-desktop.png) | [スマホ](screens/after/privacy-mobile.png)・[PC](screens/after/privacy-desktop.png) |
| LINEで開く `/liff` | 開けなかったときに、次の操作がなかった | やり直しと、テーブルの一覧へのボタンを置いた | [スマホ](screens/before/liff-mobile.png)・[PC](screens/before/liff-desktop.png) | [スマホ](screens/after/liff-mobile.png)・[PC](screens/after/liff-desktop.png) |
| LINEで招待 `/liff/invite` | 「開いています…」だけで、何の画面か分からなかった | 「LINEで招待」の見出しを付け、開けないときのやり直しを置いた | [スマホ](screens/before/liffInvite-mobile.png)・[PC](screens/before/liffInvite-desktop.png) | [スマホ](screens/after/liffInvite-mobile.png)・[PC](screens/after/liffInvite-desktop.png) |
| LINEのリンク `/line/link` | 期限が切れたことは伝えていたが、LINEへ戻るボタンがなかった | LINEに戻るボタンと、手順へのボタンを置いた | [スマホ](screens/before/line-mobile.png)・[PC](screens/before/line-desktop.png) | [スマホ](screens/after/line-mobile.png)・[PC](screens/after/line-desktop.png) |
| 連携の許可 `/oauth/consent/[requestId]` | 許可する操作の説明が長く、許可のボタンが画面の下に隠れた | 操作を3つにまとめ、1つの画面で判断できるようにした。詳しい説明は別に開ける | [スマホ](screens/before/consent-mobile.png)・[PC](screens/before/consent-desktop.png) | [スマホ](screens/after/consent-mobile.png)・[PC](screens/after/consent-desktop.png) |

店のメニューから注文する画面（[スマホ](screens/after/food-mobile.png)、[PC](screens/after/food-desktop.png)）には、見直し前の画像がない。

LINEの3つの画面は、LINEにつながらない場合と、リンクの期限が切れた場合を撮った。LINEで招待する画面の見直し前は、JavaScriptを無効にして、読み込み中の表示を撮ったものである。

## WebKitで絵が文字に重なる

会計画面の「タクシー代を記録」の絵が、WebKitだけで350×161pxに広がり、文字に重なっていた。絵（SVG）の幅を指定していなかったためである。

`components/group/table.css` で、絵の幅を列に合わせた。390pxの画面で、絵は66×30pxになった。WebKit、Chromium、Firefoxの幅320、390、1280pxで、文字に重ならず、押すとタクシーの画面へ移ることを確かめた。

<img src="details/taxi-picture.png" width="640" alt="WebKitでの修正前と修正後">
