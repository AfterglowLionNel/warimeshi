import { allocateYen } from "./money"
import { applyFunAdjustment, type FunAdjustment, WEIGHT_MULTIPLIERS } from "./bill-adjustments"
import { CALC_AMOUNT_MAX, CALC_PERSON_MAX, CALC_PERSON_MIN } from "./calc-input"
import { formatYen } from "./format"
import { yenGroups } from "./share-amounts"

export type Weight = keyof typeof WEIGHT_MULTIPLIERS
export type Participant = { name: string; weight: Weight }

export function quickSplit(
  total: number,
  people: Participant[],
  weighted: boolean,
  adjustment: FunAdjustment = { type: "none" },
) {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    total > CALC_AMOUNT_MAX ||
    people.length < CALC_PERSON_MIN ||
    people.length > CALC_PERSON_MAX
  )
    throw new RangeError("合計金額と人数を確認してください。")

  const count = people.length
  const ids = people.map((_, index) => String(index))
  const shares = allocateYen(
    total,
    people.map(p => (weighted ? WEIGHT_MULTIPLIERS[p.weight] : 1)),
  )
  const amounts: Record<string, number> = Object.fromEntries(ids.map((id, i) => [id, shares[i]]))
  const adjusted =
    count > 1 &&
    adjustment.type !== "none" &&
    !!adjustment.targetMemberId &&
    ids.includes(adjustment.targetMemberId)
  if (adjusted) applyFunAdjustment(amounts, ids, adjustment, null)

  const rows = people.map((person, index) => ({
    name: person.name.trim() || `${index + 1}人目`,
    amount: amounts[index],
    target: adjusted && adjustment.targetMemberId === ids[index],
  }))
  const grouped = !weighted && !adjusted && !people.some(person => person.name.trim())
  const groups = grouped ? yenGroups(Math.floor(total / count), count, total % count) : []
  const winner = rows.findIndex(row => row.target)
  let note = ""
  if (winner >= 0) {
    const person = rows[winner].name
    if (adjustment.type === "full_burden_roulette") note = person + "が全額負担"
    else if (adjustment.type === "remainder_roulette") note = person + "が100円未満の端数を負担"
    else note = `${person}は${formatYen(shares[winner] - amounts[winner])}引き`
  }
  const lines = groups.length
    ? groups.map(group => `${formatYen(group.amount)} × ${group.count}人`)
    : rows.map(row => `${row.name}\u3000${formatYen(row.amount)}`)
  return {
    rows,
    groups,
    note,
    text: [`合計${formatYen(total)}（${count}人）`, note, ...lines].filter(Boolean).join("\n"),
  }
}
