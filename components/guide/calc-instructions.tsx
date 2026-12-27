import "./instructions.css"

export function CalcInstructions() {
  return (
    <ol className="how-steps">
      <li>
        <strong>合計金額と人数を入れる</strong>
        <p>たとえば合計金額に3,200円、人数に3人を指定すると、その場で計算されます。</p>
      </li>
      <li>
        <strong>割り方を選ぶ</strong>
        <p>
          「均等に割る」なら1,067円が2人、1,066円が1人です。「名前を付ける」で誰がいくら払うかを区別できます。
        </p>
        <p>
          「差をつける」では、普通の人を基準に「少なめ」は半分、「多め」は1.5倍の割合で分けます。
        </p>
      </li>
      <li>
        <strong>結果を送る</strong>
        <p>
          「結果をコピー」を押して、LINEなどに貼り付けます。この画面を離れると入力内容は保存されません。
        </p>
      </li>
    </ol>
  )
}
