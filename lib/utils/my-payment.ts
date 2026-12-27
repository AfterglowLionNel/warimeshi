export type PaymentLine = {
  fromMemberId: string
  toMemberId: string
  amount: number
  fromName: string
  toName: string
  isPaid: boolean
}

export function myPayment(rows: readonly PaymentLine[], memberId: string) {
  const outgoing = rows.filter(row => row.fromMemberId === memberId)
  const incoming = rows.filter(row => row.toMemberId === memberId)
  const mine = outgoing.length ? outgoing : incoming
  const open = mine.filter(row => !row.isPaid)
  const amount = open.reduce((sum, row) => sum + row.amount, 0)
  const pay = outgoing.length > 0
  const label = !mine.length
    ? "送金なし"
    : !open.length
      ? pay
        ? "支払い済み"
        : "受け取り済み"
      : pay
        ? open.length === 1
          ? `${open[0].toName}に払う`
          : `${open.length}人に払う`
        : open.length === 1
          ? `${open[0].fromName}から受け取る`
          : `${open.length}人から受け取る`
  return { label, amount, pay, total: mine.length, paid: mine.length - open.length }
}
