import { describe, expect, it } from "vitest"
import { readCalculatorInput } from "../lib/utils/calc-input"

describe("calculator entry from the home form", () => {
  it("starts empty when no form values are supplied", () => {
    expect(readCalculatorInput({})).toEqual({ amount: "", personCount: 2, error: null })
  })

  it.each([
    ["3200", "3", "3200", 3],
    ["0", "1", "0", 1],
    ["99999999", "30", "99999999", 30],
    ["003200", "03", "3200", 3],
  ])("preserves valid input %s / %s", (amount, people, expectedAmount, personCount) => {
    expect(readCalculatorInput({ amount, people })).toEqual({
      amount: expectedAmount,
      personCount,
      error: null,
    })
  })

  it.each([
    { amount: "3200", people: "0" },
    { amount: "3200", people: "31" },
    { amount: "3200", people: "2.5" },
    { amount: "-1", people: "2" },
    { amount: "1.5", people: "2" },
    { amount: "1e3", people: "2" },
    { amount: "100000000", people: "2" },
    { amount: "3200" },
    { people: "3" },
    { amount: ["3200", "6400"], people: "2" },
    { amount: "3200", people: ["2", "3"] },
  ])("does not silently calculate with invalid or ambiguous input: %j", query => {
    const initial = readCalculatorInput(query)
    expect(initial.amount).toBe("")
    expect(initial.error).toBeTruthy()
  })
})
