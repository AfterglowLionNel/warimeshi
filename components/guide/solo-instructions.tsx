import "./instructions.css"

export function SoloInstructions() {
  return (
    <>
      <ol className="how-steps">
        <li>
          <strong>自分の記録を作る</strong>
          <p>
            「新しい記録を始める」を押します。続きから始めるときは「前回の続き」から記録を開きます。
          </p>
        </li>
        <li>
          <strong>注文したものを加える</strong>
          <p>
            「注文を追加」で品名・単価・数量を入力します。追加した注文の合計が画面に表示されます。
          </p>
        </li>
        <li>
          <strong>後から見返す</strong>
          <p>ソロの「履歴」で記録名、品名、日付から検索し、記録を開きます。</p>
        </li>
      </ol>
      <p className="help-tip">
        ソロの記録はこの端末のブラウザーに保存されます。ブラウザーのデータを消すと記録も消えます。ほかの端末で使いたいときは、ログインしてグループのテーブルを作ります。1人でも利用できます。
      </p>
    </>
  )
}
