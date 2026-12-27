export const CALC_AMOUNT_MAX = 99_999_999
export const CALC_PERSON_MIN = 1
export const CALC_PERSON_MAX = 30

type Query = Record<string, string | string[] | undefined>

export function readCalculatorInput(query: Query) {
  const empty = { amount: "", personCount: 2, error: null as string | null }
  if (query.amount === undefined && query.people === undefined) return empty

  const { amount, people } = query
  if (
    typeof amount !== "string" ||
    !/^\d+$/.test(amount) ||
    typeof people !== "string" ||
    !/^\d+$/.test(people) ||
    !Number.isSafeInteger(Number(amount)) ||
    Number(amount) > CALC_AMOUNT_MAX ||
    !Number.isSafeInteger(Number(people)) ||
    Number(people) < CALC_PERSON_MIN ||
    Number(people) > CALC_PERSON_MAX
  ) {
    return {
      ...empty,
      error:
        "リンクの金額または人数を読み込めませんでした。金額は0〜99,999,999円、人数は1〜30人の整数で入力してください。",
    }
  }

  return { amount: String(Number(amount)), personCount: Number(people), error: null }
}
