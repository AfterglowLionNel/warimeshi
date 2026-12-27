// 少なめ 0.5 : 普通 1 : 多め 1.5。小数の誤差が出ないように、2倍した整数で持つ。
export const WEIGHT_MULTIPLIERS = {
  less: 1,
  normal: 2,
  more: 3,
} as const

export const FUN_ADJUSTMENT_TYPES = [
  "none",
  "remainder_roulette",
  "lucky_discount",
  "organizer_bonus",
  "full_burden_roulette",
] as const

type FunAdjustmentType = (typeof FUN_ADJUSTMENT_TYPES)[number]

export type FunAdjustment = {
  type: FunAdjustmentType
  targetMemberId?: string
  amount?: number
}

function distributeAmount(
  memberAmounts: Record<string, number>,
  memberIds: string[],
  amount: number,
) {
  if (amount <= 0 || memberIds.length === 0) return

  const base = Math.floor(amount / memberIds.length)
  let remainder = amount - base * memberIds.length

  for (const id of memberIds) {
    memberAmounts[id] = (memberAmounts[id] || 0) + base + (remainder > 0 ? 1 : 0)
    if (remainder > 0) remainder -= 1
  }
}

function applyMemberDiscount(
  memberAmounts: Record<string, number>,
  memberIds: string[],
  targetMemberId: string | undefined,
  amount: number,
) {
  if (!targetMemberId || !memberIds.includes(targetMemberId)) return

  const currentAmount = memberAmounts[targetMemberId] || 0
  const discount = Math.min(amount, Math.max(0, currentAmount))
  if (discount <= 0) return

  const recipients = memberIds.filter(id => id !== targetMemberId)
  if (recipients.length === 0) return

  memberAmounts[targetMemberId] = currentAmount - discount
  distributeAmount(memberAmounts, recipients, discount)
}

export function applyMemberExemption(
  memberAmounts: Record<string, number>,
  memberIds: string[],
  exemptMemberId: string | null,
) {
  if (!exemptMemberId || !memberIds.includes(exemptMemberId)) return

  const currentAmount = memberAmounts[exemptMemberId] || 0
  if (currentAmount <= 0) {
    memberAmounts[exemptMemberId] = 0
    return
  }

  memberAmounts[exemptMemberId] = 0
  distributeAmount(
    memberAmounts,
    memberIds.filter(id => id !== exemptMemberId),
    currentAmount,
  )
}

export function applyFunAdjustment(
  memberAmounts: Record<string, number>,
  memberIds: string[],
  funAdjustment: FunAdjustment,
  exemptMemberId: string | null,
) {
  if (funAdjustment.type === "none") return
  const eligibleMemberIds = memberIds.filter(id => id !== exemptMemberId)
  if (!funAdjustment.targetMemberId || !eligibleMemberIds.includes(funAdjustment.targetMemberId))
    return

  if (funAdjustment.type === "full_burden_roulette") {
    const totalAmount = memberIds.reduce((sum, id) => sum + (memberAmounts[id] || 0), 0)
    for (const id of memberIds) {
      memberAmounts[id] = id === funAdjustment.targetMemberId ? totalAmount : 0
    }
    return
  }

  if (funAdjustment.type === "remainder_roulette") {
    const unit = 100
    let carriedAmount = 0

    for (const id of eligibleMemberIds) {
      if (id === funAdjustment.targetMemberId) continue
      const currentAmount = memberAmounts[id] || 0
      if (currentAmount <= 0) continue
      const roundedAmount = Math.floor(currentAmount / unit) * unit
      memberAmounts[id] = roundedAmount
      carriedAmount += currentAmount - roundedAmount
    }

    memberAmounts[funAdjustment.targetMemberId] =
      (memberAmounts[funAdjustment.targetMemberId] || 0) + carriedAmount
    return
  }

  applyMemberDiscount(
    memberAmounts,
    eligibleMemberIds,
    funAdjustment.targetMemberId,
    funAdjustment.amount || 500,
  )
}
