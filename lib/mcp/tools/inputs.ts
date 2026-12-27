import { z } from "zod"

// 複数のツールで使う入力の型。

export const uuid = z.string().uuid()

// ほかの会計の招待リンクなどを書き込ませないよう、利用者が入力する文字列に URL を含めない。
export const noUrl = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(v => !/(https?:\/\/|www\.)/i.test(v), "URL は含められません")

export const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD で指定してください")

export const billingInput = z
  .object({
    taxMode: z
      .enum(["included", "excluded"])
      .describe(
        "included = prices include tax, excluded = add tax once to the sum of orders and per-person fees",
      ),
    taxRate: z.union([z.literal(8), z.literal(10)]).default(10),
    coverUnitPrice: z
      .number()
      .int()
      .min(0)
      .max(10_000_000)
      .default(0)
      .describe(
        "お通し per participant in yen. Include late arrivals automatically. Zero disables it.",
      ),
    chargeUnitPrice: z
      .number()
      .int()
      .min(0)
      .max(10_000_000)
      .default(0)
      .describe(
        "テーブルチャージ per participant in yen. Include late arrivals automatically. Zero disables it.",
      ),
  })
  .strict()
