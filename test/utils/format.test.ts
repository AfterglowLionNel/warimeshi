import { describe, it, expect } from "vitest";
import { formatCurrency } from "@/lib/utils/format";

describe("formatCurrency", () => {
  it("正常な金額を ¥ + カンマ区切りで返す", () => {
    expect(formatCurrency(0)).toBe("¥0");
    expect(formatCurrency(100)).toBe("¥100");
    expect(formatCurrency(1000)).toBe("¥1,000");
    expect(formatCurrency(1234567)).toBe("¥1,234,567");
  });

  it("負の金額も扱える", () => {
    expect(formatCurrency(-500)).toBe("¥-500");
    expect(formatCurrency(-1234)).toBe("¥-1,234");
  });

  it("null / undefined / NaN は ¥0 を返す", () => {
    expect(formatCurrency(null)).toBe("¥0");
    expect(formatCurrency(undefined)).toBe("¥0");
    expect(formatCurrency(Number.NaN)).toBe("¥0");
  });

  it("小数は toLocaleString に従う", () => {
    expect(formatCurrency(0.5)).toBe("¥0.5");
  });
});
