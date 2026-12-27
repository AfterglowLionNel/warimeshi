// 店に払った人が複数いるときの送金を決める。
// 各自の差額 = 負担額 − 払った額。差額がプラスの人（払う側）からマイナスの人（受け取る側）へ、
// 額の大きい順に組み合わせる。同額のときは参加順。払った人が1人なら、全員がその人へ自分の負担額を送る。

export type Transfer = { from: string; to: string; amount: number }

export function netTransfers(
  memberOrder: readonly string[],
  shares: Readonly<Record<string, number>>,
  paid: Readonly<Record<string, number>>,
): Transfer[] {
  const debtors: { id: string; amount: number; index: number }[] = []
  const creditors: { id: string; amount: number; index: number }[] = []
  let balance = 0
  memberOrder.forEach((id, index) => {
    const share = shares[id] ?? 0,
      given = paid[id] ?? 0
    if (!Number.isSafeInteger(share) || !Number.isSafeInteger(given) || share < 0 || given < 0)
      throw new RangeError("金額が不正です")
    const net = share - given
    balance += net
    if (net > 0) debtors.push({ id, amount: net, index })
    else if (net < 0) creditors.push({ id, amount: -net, index })
  })
  if (balance !== 0) throw new RangeError("負担額の合計と払った額の合計が一致しません")
  const bySize = (a: { amount: number; index: number }, b: { amount: number; index: number }) =>
    b.amount - a.amount || a.index - b.index
  debtors.sort(bySize)
  creditors.sort(bySize)
  const transfers: Transfer[] = []
  let d = 0,
    c = 0
  while (d < debtors.length && c < creditors.length) {
    const amount = Math.min(debtors[d].amount, creditors[c].amount)
    transfers.push({ from: debtors[d].id, to: creditors[c].id, amount })
    debtors[d].amount -= amount
    creditors[c].amount -= amount
    if (debtors[d].amount === 0) d++
    if (creditors[c].amount === 0) c++
  }
  return transfers
}

// The position of a checkbox must not change when the corresponding payment is updated.
// Apply this order only after the netting algorithm has assigned each transfer.
export function byMemberOrder(members: readonly { id: string }[]) {
  const index = new Map(members.map((m, i) => [m.id, i]))
  const rank = (id: string) => index.get(id) ?? members.length
  type Pair = { fromMemberId: string; toMemberId: string }
  return (a: Pair, b: Pair) =>
    rank(a.fromMemberId) - rank(b.fromMemberId) || rank(a.toMemberId) - rank(b.toMemberId)
}
