import Link from "next/link"

export const metadata = { title: "使い方", description: "warimeshi を LINE で使う方法と、写真から注文を登録する方法", alternates: { canonical: "/guide" } }

const LINE_ADD_URL = "https://line.me/R/ti/p/%40724rxwqu"

function Steps({ items }: { items: React.ReactNode[] }) {
  return <ol className="list-decimal space-y-2 pl-6">{items.map((item, i) => <li key={i}>{item}</li>)}</ol>
}

// 使い方。LINE で使う人と、写真から AI で登録する人のための手順をまとめる。
export default function GuidePage() {
  return <main className="mx-auto max-w-2xl space-y-5 p-6">
    <h1 className="text-2xl font-bold">使い方</h1>
    <p>warimeshi は、飲み会の注文を記録して、割り勘を計算するサービスです。1回の飲み会ごとに「テーブル」を作り、参加した人が注文を入れます。最後に、だれがだれにいくら払うかを計算します。</p>
    <nav aria-label="このページの内容" className="space-y-1">
      <p><a className="underline underline-offset-4" href="#line">LINE で使う</a></p>
      <p><a className="underline underline-offset-4" href="#photo">写真から注文を登録する</a></p>
      <p><a className="underline underline-offset-4" href="#trouble">困ったとき</a></p>
    </nav>

    <section id="line" className="mt-8 scroll-mt-6 space-y-3">
      <h2 className="text-xl font-bold">LINE で使う</h2>
      <h3 className="pt-2 font-bold">はじめる</h3>
      <Steps items={[
        <>LINE で warimeshi を友だちに追加します。<a className="ml-1 underline underline-offset-4" href={LINE_ADD_URL}>友だちに追加する</a>（ID は @724rxwqu）</>,
        <>トークに出たカードで「はじめて使う」を押します。</>,
        <>サイトで作ったテーブルを LINE でも見るときは、「テーブル変更」→「テーブルを表示」を押し、開いたサイトでいつもどおりログインして「LINE にも表示する」を押します。トークに戻ると文が入っているので、そのまま送り、返ってきたカードの「表示する」を押します。</>,
      ]} />
      <h3 className="pt-4 font-bold">下のメニュー</h3>
      <dl className="space-y-3">
        <div><dt className="font-bold">注文する</dt><dd>LINE の中で注文の画面が開きます。保存したメニューから選ぶか、品名・金額・数量を入れて登録します。</dd></div>
        <div><dt className="font-bold">画像から追加</dt><dd>端末の写真を選ぶか、その場で撮影して送ります。何枚でもまとめて送れます。送った写真は、あなたの ChatGPT か Claude で読み取って登録します（下の「写真から注文を登録する」）。</dd></div>
        <div><dt className="font-bold">注文履歴</dt><dd>だれが何を頼んだかと、1人ずつの金額、合計を出します。</dd></div>
        <div><dt className="font-bold">精算</dt><dd>だれがだれにいくら送るかを出します。払い終えたら「支払い済みにする」を押します。精算するのは幹事です。</dd></div>
        <div><dt className="font-bold">招待する</dt><dd>テーブルの招待リンクを出します。「友だちを選ぶ」から、LINE の友だちやグループに直接送れます。</dd></div>
        <div><dt className="font-bold">テーブル変更</dt><dd>見るテーブルを選び直します。テーブルの新規作成、編集、削除（幹事だけ）もここからできます。</dd></div>
        <div><dt className="font-bold">その他</dt><dd>ChatGPT や Claude で使うための設定と、このページを開けます。</dd></div>
      </dl>
      <h3 className="pt-4 font-bold">グループで使う</h3>
      <Steps items={[
        <>飲み会の LINE グループに warimeshi を招待します。</>,
        <>幹事がグループで「わりめし」と送り、出てきた一覧から、そのグループで使うテーブルを選びます。幹事は先に warimeshi を友だちに追加しておいてください。</>,
        <>参加する人は、カードの「参加する」を押します。注文はカードの「注文する」から入れます。</>,
      ]} />
      <p>グループで使うと、だれが何を頼んだかがグループの全員に見えます。ふだんの会話には反応しません。もう一度カードを出すときは「わりめし」と送ります。</p>
    </section>

    <section id="photo" className="mt-8 scroll-mt-6 space-y-3">
      <h2 className="text-xl font-bold">写真から注文を登録する</h2>
      <p>メニューやレシートの写真を LINE に送ると、あなたの ChatGPT か Claude が写真を読んで登録します。読み取りには、あなたが使っている AI アプリを使います。warimeshi は写真を読みません。</p>
      <h3 className="pt-2 font-bold">最初に1回だけ: AI アプリに warimeshi を追加する</h3>
      <p className="font-bold">Claude の場合</p>
      <Steps items={[
        <>claude.ai を開き、左下の名前 →「設定」→「コネクタ」を開きます。</>,
        <>「カスタムコネクタを追加」を押し、名前に warimeshi、URL に https://warimeshi.com/api/mcp と入れて追加します。</>,
        <>warimeshi の行の「接続」を押します。warimeshi のログイン画面で、Google か LINE でログインし、「許可する」を押します。</>,
      ]} />
      <p className="font-bold">ChatGPT の場合</p>
      <Steps items={[
        <>chatgpt.com を開き、「設定」→「Plugins」（コネクタ）を開きます。</>,
        <>「＋」から MCP サーバーを追加し、URL に https://warimeshi.com/api/mcp、認証に OAuth を選びます。</>,
        <>warimeshi のログイン画面で、Google か LINE でログインし、「許可する」を押します。</>,
      ]} />
      <p className="text-sm text-muted-foreground">ChatGPT は、プランによっては書き込みのある連携を使えません。使えるかは ChatGPT の画面で確かめてください。</p>
      <h3 className="pt-4 font-bold">写真を送ってから登録されるまで</h3>
      <Steps items={[
        <>下のメニューの「画像から追加」を押し、「写真を選ぶ」か「撮影する」で、メニューかレシートの写真を送ります。何枚でもまとめて送れます。グループでは、先にカードの「レシートを登録」を押してから送ります。</>,
        <>出てきたカードの「ChatGPT で登録」か「Claude で登録」を押します。頼みの文が入った状態で AI アプリが開きます。</>,
        <>AI が読み取った品名と金額を見せるので、合っていれば登録を頼みます。読めなかった金額は AI が尋ねます。</>,
        <>登録が終わると、LINE のトークに注文履歴が届きます。</>,
      ]} />
      <p>預かった写真は、登録すると消え、登録しなくても24時間で消えます。1人20枚まで預かれます。</p>
    </section>

    <section id="trouble" className="mt-8 scroll-mt-6 space-y-3">
      <h2 className="text-xl font-bold">困ったとき</h2>
      <dl className="space-y-3">
        <div><dt className="font-bold">LINE にサイトのテーブルが出ない</dt><dd>「テーブル変更」→「テーブルを表示」を押し、サイトでいつものログイン方法でログインしてから「LINE にも表示する」を押してください。トークに入った文を送り、「表示する」を押すと終わりです。</dd></div>
        <div><dt className="font-bold">AI が warimeshi のツールを見つけられない</dt><dd>ChatGPT は、追加したときのツールの一覧を覚えたまま使います。「設定」→「Plugins」で warimeshi を開いて「Refresh」を押し、新しいチャットで頼み直してください。Claude は「設定」→「コネクタ」で warimeshi を一度切断してから、もう一度接続してください。</dd></div>
        <div><dt className="font-bold">写真を送ったのに登録されない</dt><dd>AI アプリで、読み取った内容への了承を求められていないか確かめてください。写真は24時間で消えるので、それより前に登録してください。</dd></div>
        <div><dt className="font-bold">AI アプリの連携を外したい</dt><dd>サイトの<Link className="underline underline-offset-4" href="/settings">設定</Link>の「連携中の AI アプリ」から外せます。</dd></div>
      </dl>
      <p><Link className="underline underline-offset-4" href="/contact">それでも解決しないときは、お問い合わせください。</Link></p>
    </section>
  </main>
}
