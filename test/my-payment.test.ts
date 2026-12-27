import { describe, expect, it } from "vitest"
import { myPayment, type PaymentLine } from "@/lib/utils/my-payment"

const first = {
  fromMemberId: "a",
  fromName: "葵",
  toMemberId: "y",
  toName: "ゆう",
  amount: 1700,
  isPaid: false,
}
const next = { ...first, fromMemberId: "h", fromName: "はるか" }
const last = { ...first, fromMemberId: "k", fromName: "健太" }

describe("自分がまだ払う額と受け取る額", () => {
  it("参加者には送金先、立替者には未収金の合計を出す", () => {
    const payments: PaymentLine[] = [first, next, last]
    expect(myPayment(payments, "a")).toMatchObject({ label: "ゆうに払う", amount: 1700, pay: true })
    expect(myPayment(payments, "y")).toMatchObject({
      label: "3人から受け取る",
      amount: 5100,
      pay: false,
    })
    expect(myPayment([{ ...first, isPaid: true }, next, last], "y")).toMatchObject({
      label: "2人から受け取る",
      amount: 3400,
      total: 3,
      paid: 1,
    })
  })

  it("立替者が複数いても、自分の未払い分だけを集計する", () => {
    const other = { ...first, toMemberId: "m", toName: "みなと", amount: 100 }
    expect(myPayment([first, next, other], "a")).toMatchObject({ label: "2人に払う", amount: 1800 })
    expect(myPayment([{ ...first, isPaid: true }, next, other], "a")).toMatchObject({
      label: "みなとに払う",
      amount: 100,
    })
    expect(myPayment([first, next, other], "m")).toMatchObject({
      label: "葵から受け取る",
      amount: 100,
    })
  })

  it("対象の送金がない人と完了した人を区別する", () => {
    const payments = [{ ...first, isPaid: true }]
    expect(myPayment(payments, "h")).toMatchObject({ label: "送金なし", amount: 0 })
    expect(myPayment(payments, "a")).toMatchObject({ label: "支払い済み", amount: 0 })
    expect(myPayment(payments, "y")).toMatchObject({ label: "受け取り済み", amount: 0 })
  })
})
