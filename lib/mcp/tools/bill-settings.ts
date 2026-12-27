import { z } from "zod"
import { db } from "@/lib/db"
import { billInputs } from "@/lib/services/bill-inputs"
import {
  billingSettings,
  billingSettingsSchema,
  calculateBill,
  type BillingSettings,
} from "@/lib/utils/billing"
import { getTable, updateTable } from "@/lib/services/tables"
import { checkConfirmCode, issueConfirmCode } from "../confirm"
import { fail, ok, read, READ_ONLY, serviceFail, type ToolContext } from "./context"
import { billingInput, uuid } from "./inputs"
import { billView, tableRow } from "./bill-view"

// 税・お通し・テーブルチャージの変更（プレビューと確定）。

const settingsInput = billingInput.extend({
  billId: uuid,
  taxRate: billingInput.shape.taxRate.unwrap().optional(),
  coverUnitPrice: billingInput.shape.coverUnitPrice
    .unwrap()
    .optional()
    .describe("Per-person お通し in yen. Omit to keep, 0 to remove."),
  chargeUnitPrice: billingInput.shape.chargeUnitPrice
    .unwrap()
    .optional()
    .describe("Per-person テーブルチャージ in yen. Omit to keep, 0 to remove."),
})

// Omitting a price in an update must not silently remove an existing fee.
function changedBilling(
  args: z.infer<typeof settingsInput>,
  row: Awaited<ReturnType<typeof tableRow>>,
) {
  const current = billingSettings(row.billingSettings)
  return {
    taxMode: args.taxMode,
    taxRate: args.taxRate ?? current.taxRate,
    chargeUnitPrice: args.chargeUnitPrice ?? current.chargeUnitPrice,
    coverUnitPrice: args.coverUnitPrice ?? current.coverUnitPrice,
  }
}

export function registerPreviewBillSettings({ server, actor, run }: ToolContext) {
  server.registerTool(
    "preview_bill_settings",
    {
      title: "税・お通し・チャージの変更をプレビュー",
      description:
        "Organizer only. Show how the bill total changes if the price mode (tax included/excluded), tax rate, お通し or table charge changes. Set both per-person prices, reusing the current value for each unchanged fee. Never ask for a headcount. Leave a fee out to keep its current price. Send 0 to remove it. Returns confirmCode for update_bill_settings. Not allowed while any payment is marked paid.",
      inputSchema: settingsInput,
      annotations: { ...READ_ONLY, title: "税・お通し・チャージの変更をプレビュー" },
    },
    async args =>
      run("preview_bill_settings", args.billId, async () => {
        const row = await tableRow(args.billId)
        const t = await read(await getTable(actor.userId, args.billId))
        if (!t.ok || !row) return serviceFail(t)
        if (row.ownerUserId !== actor.userId)
          return fail("税・お通し・チャージの設定は幹事だけが変えられます。", "owner_only")
        const next = billingSettingsSchema.safeParse(changedBilling(args, row))
        if (!next.success) return fail("1人あたりの金額を確認してください。", "invalid")
        const inputs = await billInputs(db, args.billId)
        const before = calculateBill(inputs.orderSubtotal, row.billingSettings, inputs.memberCount)
        const after = calculateBill(inputs.orderSubtotal, next.data, inputs.memberCount)
        return ok(
          {
            billId: args.billId,
            before: billView(before),
            after: billView(after),
            confirmCode: issueConfirmCode({
              kind: "settings",
              grantId: actor.grantId,
              tableId: args.billId,
              input: args,
              state: `billing:${row.billingVersion}:${inputs.memberCount}:${inputs.orderSubtotal}`,
            }),
          },
          "変更前後の合計を利用者に見せ、了承を得てから update_bill_settings を呼んでください。",
        )
      }),
  )
}

export function registerUpdateBillSettings({ server, actor, run }: ToolContext) {
  server.registerTool(
    "update_bill_settings",
    {
      title: "税・お通し・チャージを変える",
      description:
        "Organizer only. Apply the settings previewed by preview_bill_settings. Pass the same input plus confirmCode.",
      inputSchema: settingsInput.extend({ confirmCode: z.string().min(10).max(100) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "税・お通し・チャージを変える",
      },
    },
    async ({ confirmCode, ...args }) =>
      run("update_bill_settings", args.billId, async () => {
        const row = await tableRow(args.billId)
        if (!row) return fail("会計が見つかりません。", "not_found")
        const inputs = await billInputs(db, args.billId)
        const check = checkConfirmCode(confirmCode, {
          kind: "settings",
          grantId: actor.grantId,
          tableId: args.billId,
          input: args,
          state: `billing:${row.billingVersion}:${inputs.memberCount}:${inputs.orderSubtotal}`,
        })
        if (!check.ok)
          return fail(
            "プレビューのあとに人数・注文額・設定が変わったか、期限が切れました。preview_bill_settings からやり直してください。",
            "stale_preview",
          )
        const r = await read(
          await updateTable(actor.userId, args.billId, {
            billingSettings: changedBilling(args, row),
            expectedBillingVersion: row.billingVersion,
            expectedBill: inputs,
          }),
        )
        if (!r.ok) return serviceFail(r)
        const bill = calculateBill(
          inputs.orderSubtotal,
          r.data.billing_settings as BillingSettings,
          inputs.memberCount,
        )
        return ok(
          { billId: args.billId, totals: billView(bill) },
          "税・お通し・チャージの設定を変えました。精算済みなら preview_settlement からやり直してください。",
        )
      }),
  )
}
