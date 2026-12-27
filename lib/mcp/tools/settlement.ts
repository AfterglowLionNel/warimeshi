import { z } from "zod"
import { calculateBill } from "@/lib/utils/billing"
import { getSettlement, setPaymentPaid, settleTable } from "@/lib/services/settlement"
import { checkConfirmCode, issueConfirmCode } from "../confirm"
import { fail, has, ok, read, READ_ONLY, serviceFail, type ToolContext } from "./context"
import { uuid } from "./inputs"
import { billView, loadMembers, tableRow } from "./bill-view"

// 精算のプレビューと確定、支払いの状態。

const settlementInput = z.object({
  billId: uuid,
  payerMemberId: uuid
    .optional()
    .describe(
      "member who paid the restaurant and will receive money. Omit only when several people paid and you pass payers.",
    ),
  payers: z
    .array(z.object({ memberId: uuid, amount: z.number().int().min(1).max(100_000_000) }))
    .min(2)
    .max(100)
    .optional()
    .describe(
      "when two or more people paid the restaurant: who paid how much, in yen. The amounts must add up to the bill total. Pass either payerMemberId or payers, not both.",
    ),
  splitMode: z.enum(["equal", "weighted"]).default("equal"),
  weights: z
    .array(z.object({ memberId: uuid, weight: z.enum(["less", "normal", "more"]) }))
    .max(100)
    .default([])
    .describe(
      "weighted mode only: less=0.5, normal=1, more=1.5 for the food part; per-person fees are always equal",
    ),
  exemptMemberId: uuid
    .nullable()
    .optional()
    .describe("a member who pays 0 yen; others cover the amount"),
})

function settlementBody(args: z.infer<typeof settlementInput>) {
  if ((args.payerMemberId === undefined) === (args.payers === undefined)) return null
  const payerId =
    args.payerMemberId ?? [...args.payers!].sort((a, b) => b.amount - a.amount)[0].memberId
  return {
    tableId: args.billId,
    payerId,
    ...(args.payers ? { payers: args.payers } : {}),
    splitMode: args.splitMode,
    memberWeights: Object.fromEntries(args.weights.map(w => [w.memberId, w.weight])),
    exemptMemberId: args.exemptMemberId ?? null,
    funAdjustment: { type: "none" as const },
  }
}

const PAYER_INPUT_ERROR =
  "店に払った人を、payerMemberId（1人）か payers（2人以上と、それぞれの額）のどちらか一方で指定してください。"

export function registerGetSettlement({ server, actor, run }: ToolContext) {
  server.registerTool(
    "get_settlement",
    {
      title: "精算の状態",
      description:
        "Get the saved settlement of a bill: who pays whom (with paymentId for mark_paid), each member's amount, paid status, the payee note (where to send money), and whether it needs recalculation because orders changed.",
      inputSchema: z.object({ billId: uuid }),
      annotations: { ...READ_ONLY, title: "精算の状態" },
    },
    async ({ billId }) =>
      run("get_settlement", billId, async () => {
        const r = await read(await getSettlement(actor.userId, billId))
        if (!r.ok) return serviceFail(r)
        const members = await loadMembers(billId)
        const amounts = (r.data.memberAmounts as Record<string, number>) ?? {}
        const payments = (r.data.data as Record<string, unknown>[]) ?? []
        const row = await tableRow(billId)
        return ok({
          billId,
          status: !r.data.payerId
            ? "none"
            : r.data.needsRecalculation
              ? "needs_recalculation"
              : "confirmed",
          payer: r.data.payerName ?? null,
          payerMemberId: r.data.payerId ?? null,
          splitMode: r.data.splitMode,
          totalAmount: r.data.totalAmount,
          members: members.map(m => ({
            memberId: m.id,
            displayName: m.displayName,
            amount: amounts[m.id] ?? null,
          })),
          payers: (
            (r.data.payers as { memberId: string; amount: number; name: string }[]) ?? []
          ).map(p => ({ memberId: p.memberId, displayName: p.name, paid: p.amount })),
          payments: payments.map(p => ({
            paymentId: p.id,
            from: p.fromName,
            fromMemberId: p.fromMemberId,
            to: p.toName,
            amount: p.amount,
            isPaid: p.isPaid,
          })),
          payeeNote: row?.payeeNote ?? null,
        })
      }),
  )
}

export function registerPreviewSettlement({ server, actor, run }: ToolContext) {
  server.registerTool(
    "preview_settlement",
    {
      title: "精算のプレビュー",
      description:
        "Calculate a settlement without saving: each member's amount, the total, who sends how much to whom (transfers), and any conflict with payments already marked paid. One person paid the restaurant: pass payerMemberId. Several people paid: pass payers with each amount. Returns confirmCode when the caller is the organizer; pass the same input and confirmCode to confirm_settlement after the user agrees.",
      inputSchema: settlementInput,
      annotations: { ...READ_ONLY, title: "精算のプレビュー" },
    },
    async args =>
      run("preview_settlement", args.billId, async () => {
        const body = settlementBody(args)
        if (!body) return fail(PAYER_INPUT_ERROR, "invalid")
        const r = await read(await settleTable(actor.userId, body, { dryRun: true }))
        if (!r.ok) return serviceFail(r)
        const row = await tableRow(args.billId)
        const members = (r.data.members as { id: string; displayName: string }[]) ?? []
        const amounts = r.data.memberAmounts as Record<string, number>
        const conflicts = (r.data.paidConflicts as unknown[]) ?? []
        const canConfirm =
          row.ownerUserId === actor.userId &&
          has(actor, "settlement.write") &&
          conflicts.length === 0
        return ok({
          billId: args.billId,
          payer: r.data.payerName,
          splitMode: r.data.splitMode,
          totalAmount: r.data.totalAmount,
          bill: billView(r.data.bill as ReturnType<typeof calculateBill>),
          members: members.map(m => ({
            memberId: m.id,
            displayName: m.displayName,
            amount: amounts[m.id],
          })),
          payers: ((r.data.payers as { memberId: string; amount: number }[]) ?? []).map(p => ({
            memberId: p.memberId,
            displayName: members.find(m => m.id === p.memberId)?.displayName ?? null,
            paid: p.amount,
          })),
          transfers: (
            (r.data.transfers as { from: string; to: string; amount: number }[]) ?? []
          ).map(t => ({
            from: members.find(m => m.id === t.from)?.displayName ?? null,
            to: members.find(m => m.id === t.to)?.displayName ?? null,
            amount: t.amount,
          })),
          paidConflicts: conflicts,
          confirmCode: canConfirm
            ? issueConfirmCode({
                kind: "settlement",
                grantId: actor.grantId,
                tableId: args.billId,
                input: args,
                state: String(r.data.snapshot),
              })
            : null,
          note: canConfirm
            ? "内容を利用者に見せ、了承を得てから confirm_settlement を呼んでください。"
            : row.ownerUserId !== actor.userId
              ? "精算の確定は幹事だけができます。"
              : conflicts.length
                ? "支払い済みの記録と金額が変わるため確定できません。アプリで該当の支払いを未払いに戻してください。"
                : "精算を確定する権限がありません。",
        })
      }),
  )
}

export function registerConfirmSettlement({ server, actor, run }: ToolContext) {
  server.registerTool(
    "confirm_settlement",
    {
      title: "精算を確定",
      description:
        "Organizer only. Save the settlement previewed by preview_settlement. Pass exactly the same input plus confirmCode. Payments already marked paid are kept; if amounts for paid members would change, it is rejected.",
      inputSchema: settlementInput.extend({ confirmCode: z.string().min(10).max(100) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "精算を確定",
      },
    },
    async ({ confirmCode, ...args }) =>
      run("confirm_settlement", args.billId, async () => {
        const body = settlementBody(args)
        if (!body) return fail(PAYER_INPUT_ERROR, "invalid")
        const preview = await read(await settleTable(actor.userId, body, { dryRun: true }))
        if (!preview.ok) return serviceFail(preview)
        const check = checkConfirmCode(confirmCode, {
          kind: "settlement",
          grantId: actor.grantId,
          tableId: args.billId,
          input: args,
          state: String(preview.data.snapshot),
        })
        if (!check.ok)
          return fail(
            "プレビューのあとに注文・参加者・税の設定が変わったか、期限が切れました。preview_settlement からやり直してください。",
            "stale_preview",
          )
        const r = await read(
          await settleTable(actor.userId, body, {
            ownerOnly: true,
            expectedSnapshot: String(preview.data.snapshot),
          }),
        )
        if (!r.ok) return serviceFail(r)
        const members = await loadMembers(args.billId)
        const amounts = r.data.memberAmounts as Record<string, number>
        return ok(
          {
            billId: args.billId,
            payer: r.data.payerName,
            totalAmount: r.data.totalAmount,
            members: members.map(m => ({
              memberId: m.id,
              displayName: m.displayName,
              amount: amounts[m.id],
            })),
          },
          "精算を確定しました。",
        )
      }),
  )
}

export function registerMarkPaid({ server, actor, run }: ToolContext) {
  server.registerTool(
    "mark_paid",
    {
      title: "支払い済みにする",
      description:
        "Mark one payment of the saved settlement as paid or unpaid (paymentId from get_settlement). Allowed for the organizer, the person who pays, the person who receives, or whoever added a name-only member on either side. Refused if orders or members changed after the settlement; confirm it again first. Say who paid whom and how much when you report the result.",
      inputSchema: z.object({ billId: uuid, paymentId: uuid, paid: z.boolean() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        title: "支払い済みにする",
      },
    },
    async ({ billId, paymentId, paid }) =>
      run("mark_paid", billId, async () => {
        const r = await read(await setPaymentPaid(actor.userId, paymentId, paid, billId))
        if (!r.ok) return serviceFail(r)
        const saved = r.data.data as {
          fromMemberId: string
          toMemberId: string
          amount: number
          isPaid: boolean
          paidAt: string | null
        }
        const names = new Map((await loadMembers(billId)).map(m => [m.id, m.displayName]))
        return ok(
          {
            billId,
            paymentId,
            from: names.get(saved.fromMemberId) ?? null,
            to: names.get(saved.toMemberId) ?? null,
            amount: saved.amount,
            isPaid: saved.isPaid,
            paidAt: saved.paidAt,
          },
          paid ? "支払い済みにしました。" : "未払いに戻しました。",
        )
      }),
  )
}
