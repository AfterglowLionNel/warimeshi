import type { SettleBody } from "@/lib/services/settlement"
import type { TableMember } from "@/lib/types/group"
import type { FunAdjustment } from "@/lib/utils/bill-adjustments"

/** 複数人で払ったときの入力を読む。会計の合計と同じになると complete が true になり、確定できる。 */
export function readPaidAmounts(
  members: Pick<TableMember, "id">[],
  paidAmounts: Record<string, string>,
  totalAmount: number,
) {
  const invalid = members.some(m => {
    const value = paidAmounts[m.id] ?? ""
    return value !== "" && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
  })
  const entries = members
    .map(m => ({
      memberId: m.id,
      amount: /^\d+$/.test(paidAmounts[m.id] ?? "") ? Number(paidAmounts[m.id]) : 0,
    }))
    .filter(p => p.amount > 0 && Number.isSafeInteger(p.amount))
  const total = entries.reduce((sum, p) => sum + p.amount, 0)
  const remaining = totalAmount - total
  const complete = entries.length > 0 && !invalid && remaining === 0
  return { entries, total, remaining, invalid, complete }
}

/** 同じ割り方か。保存した会計では項目や人の順番が変わるので、順番の違いは無視する。 */
export const isSameSplit = (a: Partial<SettleBody>, b: Partial<SettleBody>) =>
  splitKey(a) === splitKey(b)

function splitKey({
  payerId,
  payers = [],
  splitMode = "equal",
  memberWeights = {},
  exemptMemberId,
  funAdjustment = { type: "none" },
}: Partial<SettleBody>) {
  // 立て替えた人が1人なら、額は会計の合計と決まっているので比べない。
  const paid =
    payers.length > 1
      ? payers.map(p => `${p.memberId}:${p.amount}`).sort()
      : [payers[0]?.memberId ?? payerId]
  const weights = splitMode === "weighted" ? Object.entries(memberWeights).sort() : []
  const { type, targetMemberId, amount } = funAdjustment
  return JSON.stringify([paid, splitMode, weights, exemptMemberId, type, targetMemberId, amount])
}

/** 参加者・立替者・免除の人が変わったあとに、成り立たなくなった割引や抽選の結果を外す。 */
export function keepValidAdjustment(
  adjustment: FunAdjustment,
  {
    members,
    exemptMemberId,
    mainPayer,
  }: {
    members: Pick<TableMember, "id">[]
    exemptMemberId: string | null
    mainPayer: string | undefined
  },
): FunAdjustment {
  const { type, targetMemberId } = adjustment
  const eligibleCount = members.filter(member => member.id !== exemptMemberId).length
  if ((type === "remainder_roulette" || type === "lucky_discount") && eligibleCount < 2)
    return { type: "none" }
  // 立替者の割引は、立替者が変わったら新しい立替者へ移す。
  if (type === "organizer_bonus" && targetMemberId !== mainPayer)
    return { ...adjustment, targetMemberId: mainPayer, amount: adjustment.amount || 500 }
  const targetIsGone =
    !members.some(m => m.id === targetMemberId) || targetMemberId === exemptMemberId
  if (type !== "none" && targetMemberId && targetIsGone) return { type: "none" }
  return adjustment
}

/** 選んだ割引や抽選の結果を、画面に出す1文にする。 */
export function describeAdjustment(
  adjustment: FunAdjustment,
  members: Pick<TableMember, "id" | "display_name">[],
) {
  const target = members.find(m => m.id === adjustment.targetMemberId)
  if (adjustment.type === "none" || !target) return null
  if (adjustment.type === "remainder_roulette")
    return `${target.display_name} が100円未満の端数を担当`
  if (adjustment.type === "full_burden_roulette") return `${target.display_name} が全額担当`
  return `${target.display_name}が最大500円引き`
}
