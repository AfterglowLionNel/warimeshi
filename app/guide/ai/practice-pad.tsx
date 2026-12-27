"use client"

import { useRef, useState } from "react"
import { Check, Minus, Plus, RotateCcw } from "lucide-react"

export const sampleMenu = [
  { name: "焼きおにぎり", price: 300 },
  { name: "だし巻き卵", price: 650 },
  { name: "枝豆", price: 380 },
]
const members = ["みなと", "あおい"]
const yen = (amount: number) => amount.toLocaleString("ja-JP") + "円"
const empty = () => members.map(() => sampleMenu.map(() => 0))

// A local exercise only. It has no table identifier, credentials or submission handler.
export function PracticePad() {
  const [person, setPerson] = useState(0)
  const [cart, setCart] = useState(empty)
  const [view, setView] = useState<"choose" | "review" | "done">("choose")
  const heading = useRef<HTMLHeadingElement>(null)
  const count = cart.flat().reduce((sum, n) => sum + n, 0)
  const total = cart.reduce(
    (sum, row) => row.reduce((amount, n, i) => amount + n * sampleMenu[i].price, sum),
    0,
  )

  function show(next: typeof view) {
    setView(next)
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
  }

  function row(member: number, index: number) {
    const { name, price } = sampleMenu[index]
    const qty = cart[member][index]
    function change(delta: number) {
      setCart(prev =>
        prev.map((items, m) =>
          m !== member
            ? items
            : items.map((value, i) =>
                i === index ? Math.min(99, Math.max(0, value + delta)) : value,
              ),
        ),
      )
      if (view === "review" && count + delta === 0) show("choose")
    }
    return (
      <li key={name}>
        <div>
          {name}
          <small>{yen(view === "choose" ? price : price * qty)}</small>
        </div>
        {qty > 0 && (
          <>
            <button type="button" aria-label={name + "を1つ減らす"} onClick={() => change(-1)}>
              <Minus size={18} />
            </button>
            <strong>{qty}</strong>
          </>
        )}
        <button
          type="button"
          aria-label={name + "を1つ増やす"}
          onClick={() => change(1)}
          data-added={qty > 0}
          disabled={qty >= 99}
        >
          <Plus size={18} />
        </button>
      </li>
    )
  }

  return (
    <div className="practice-pad">
      <div className="practice-heading">
        <h3 tabIndex={-1} ref={heading}>
          {view === "choose" ? "金曜のごはん" : view === "review" ? "注文の確認" : "練習完了"}
        </h3>
        <span>練習用・税込</span>
      </div>
      {view === "choose" ? (
        <>
          <div className="practice-who" role="group" aria-label="だれの注文">
            <span>だれの注文</span>
            {members.map((name, i) => (
              <button
                key={name}
                type="button"
                onClick={() => setPerson(i)}
                aria-pressed={person === i}
              >
                {name}
              </button>
            ))}
          </div>
          <ul aria-label={members[person] + "の注文"}>
            {sampleMenu.map((_, i) => row(person, i))}
          </ul>
          {count > 0 ? (
            <button type="button" className="main-action" onClick={() => show("review")}>
              <span aria-live="polite">
                {count}品 {yen(total)}
              </span>
              確認して登録
            </button>
          ) : (
            <p className="note">名前を選び、品名の横の「＋」を押してみましょう。</p>
          )}
        </>
      ) : view === "review" ? (
        <>
          {cart.map(
            (items, m) =>
              items.some(Boolean) && (
                <div key={members[m]} role="group" aria-label={members[m]}>
                  <h4>{members[m]}</h4>
                  <ul>{items.map((n, i) => n > 0 && row(m, i))}</ul>
                </div>
              ),
          )}
          <p className="practice-total" aria-live="polite">
            {count}品の小計<strong>{yen(total)}</strong>
          </p>
          <button type="button" className="main-action" onClick={() => show("done")}>
            注文を登録
          </button>
          <button type="button" className="outline-action" onClick={() => show("choose")}>
            メニューに戻る
          </button>
        </>
      ) : (
        <>
          <p role="status">
            <Check size={20} aria-hidden />
            {count}品、合計{yen(total)}です。
          </p>
          <button
            type="button"
            className="outline-action"
            onClick={() => {
              setPerson(0)
              setCart(empty())
              show("choose")
            }}
          >
            <RotateCcw size={16} aria-hidden />
            もう一度試す
          </button>
        </>
      )}
      <p className="note">実際のテーブルには保存されません。</p>
    </div>
  )
}
