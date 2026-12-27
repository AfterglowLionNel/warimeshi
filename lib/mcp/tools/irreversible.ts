import { z } from "zod"
import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders, payments, users } from "@/lib/db/schema"
import { calculateBill } from "@/lib/utils/billing"
import { deleteTable, getTable, transferOwnership } from "@/lib/services/tables"
import type { Actor } from "@/lib/oauth/server"
import { checkConfirmCode, issueConfirmCode } from "../confirm"
import { fail, ok, read, READ_ONLY, serviceFail, type ToolContext } from "./context"
import { uuid } from "./inputs"
import { loadMembers, tableRow } from "./bill-view"

// 元に戻せない操作。幹事の交代と会計の削除は、プレビューの確認コードがないと進めない。

// 幹事の交代の確認コードは、今の幹事と渡す相手に結び付ける。
async function transferPreview(actor: Actor, billId: string, newOwnerMemberId: string) {
  const row = await tableRow(billId)
  const t = await read(await getTable(actor.userId, billId))
  if (!t.ok || !row) return { error: serviceFail(t) }
  if (row.ownerUserId !== actor.userId)
    return { error: fail("幹事の交代は、今の幹事だけができます。", "owner_only") }
  const members = await loadMembers(billId)
  const target = members.find(m => m.id === newOwnerMemberId)
  if (!target)
    return {
      error: fail(
        "その参加者はこの会計にいません。get_bill で memberId を確かめてください。",
        "unknown_member",
      ),
    }
  if (!target.userId)
    return {
      error: fail(
        "名前だけの参加者は幹事にできません。本人が招待リンクから warimeshi に参加している必要があります。",
        "owner_needs_account",
      ),
    }
  if (target.userId === actor.userId)
    return { error: fail("すでにこの会計の幹事です。", "already_owner") }
  const [account] = await db
    .select({ isGuestUser: users.isGuestUser })
    .from(users)
    .where(eq(users.id, target.userId))
  return {
    row,
    target,
    self: members.find(m => m.userId === actor.userId),
    isGuestAccount: !!account?.isGuestUser,
    state: `owner:${row.ownerUserId}|to:${target.userId}`,
  }
}

export function registerPreviewTransferOwnership({ server, actor, run }: ToolContext) {
  server.registerTool(
    "preview_transfer_ownership",
    {
      title: "幹事の交代をプレビュー",
      description:
        "Organizer only. Check handing the organizer role of a bill to another member before doing it. The new organizer must be a member with their own account (isProxy=false in get_bill), not a name-only member. Afterwards only the new organizer can settle, change tax and per-person fees, rename, lock, archive or delete the bill, or hand the role back; the caller stays in the bill as a regular member. Show the result to the user, get an explicit yes, then call transfer_ownership with the same input and the confirmCode.",
      inputSchema: z.object({ billId: uuid, newOwnerMemberId: uuid }),
      annotations: { ...READ_ONLY, title: "幹事の交代をプレビュー" },
    },
    async args =>
      run("preview_transfer_ownership", args.billId, async () => {
        const p = await transferPreview(actor, args.billId, args.newOwnerMemberId)
        if ("error" in p) return p.error!
        return ok(
          {
            billId: args.billId,
            billName: p.row.name,
            currentOrganizer: p.self?.displayName ?? null,
            newOrganizer: p.target.displayName,
            newOrganizerIsGuestAccount: p.isGuestAccount,
            afterTransfer: [
              "精算の確定、税・お通し・チャージ、会計名と日付、締め切り、アーカイブ、削除ができるのは新しい幹事だけになります。",
              "あなたは参加者として残り、注文の追加や変更は今までどおりできます。",
              "幹事を戻せるのは新しい幹事だけです。",
            ],
            ...(p.isGuestAccount
              ? {
                  warning:
                    "この人はログインせずに参加しています。その人が端末のデータを消すと、会計を操作できる幹事がいなくなります。",
                }
              : {}),
            confirmCode: issueConfirmCode({
              kind: "transfer",
              grantId: actor.grantId,
              tableId: args.billId,
              input: args,
              state: p.state,
            }),
          },
          "この内容を利用者に見せ、はっきりした了承を得てから transfer_ownership を呼んでください。",
        )
      }),
  )
}

export function registerTransferOwnership({ server, actor, run }: ToolContext) {
  server.registerTool(
    "transfer_ownership",
    {
      title: "幹事を交代する",
      description:
        "Organizer only. Hand the organizer role to the member previewed by preview_transfer_ownership. Pass the same input plus confirmCode. It cannot be undone by the caller: only the new organizer can hand the role back.",
      inputSchema: z.object({
        billId: uuid,
        newOwnerMemberId: uuid,
        confirmCode: z.string().min(10).max(100),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
        title: "幹事を交代する",
      },
    },
    async ({ confirmCode, ...args }) =>
      run("transfer_ownership", args.billId, async () => {
        const p = await transferPreview(actor, args.billId, args.newOwnerMemberId)
        if ("error" in p) return p.error!
        const check = checkConfirmCode(confirmCode, {
          kind: "transfer",
          grantId: actor.grantId,
          tableId: args.billId,
          input: args,
          state: p.state,
        })
        if (!check.ok)
          return fail(
            "確認コードの期限が切れたか、プレビューのあとに幹事が変わりました。preview_transfer_ownership からやり直してください。",
            "stale_preview",
          )
        const r = await read(
          await transferOwnership(actor.userId, args.billId, args.newOwnerMemberId),
        )
        if (!r.ok) return serviceFail(r)
        return ok(
          {
            billId: args.billId,
            billName: p.row.name,
            organizer: r.data.newOwnerName,
            isOrganizer: false,
          },
          `幹事を ${String(r.data.newOwnerName)} さんに替えました。`,
        )
      }),
  )
}

// 削除の確認コードは、プレビューしたときの中身（参加者・注文・支払い済みの数と金額）に結び付ける。
async function deletePreview(actor: Actor, billId: string) {
  const row = await tableRow(billId)
  const t = await read(await getTable(actor.userId, billId))
  if (!t.ok || !row) return { error: serviceFail(t) }
  if (row.ownerUserId !== actor.userId)
    return { error: fail("会計を消せるのは幹事だけです。", "owner_only") }
  const members = await loadMembers(billId)
  const active = await db
    .select({ total: orders.lineTotal })
    .from(orders)
    .where(and(eq(orders.tableId, billId), isNull(orders.deletedAt)))
  const paid = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(eq(payments.tableId, billId), eq(payments.isPaid, true)))
  const subtotal = active.reduce((sum, o) => sum + o.total, 0)
  return {
    row,
    eventDate: String(t.data.event_date),
    memberCount: members.length,
    orderCount: active.length,
    totalAmount: calculateBill(subtotal, row.billingSettings, members.length).totalAmount,
    paidPayments: paid.length,
    state: `members:${members.length}|orders:${active.length}:${subtotal}|paid:${paid.length}`,
  }
}

export function registerPreviewDeleteBill({ server, actor, run }: ToolContext) {
  server.registerTool(
    "preview_delete_bill",
    {
      title: "会計の削除をプレビュー",
      description:
        "Organizer only. Show what deleting a bill would remove, before doing it. Deleting removes the bill for every member together with its orders, menu, settlement, payment records, taxi split and record page, and it cannot be undone. If the user only wants a finished bill out of the way, suggest archive_bill instead (it can be restored). Show the result to the user, get an explicit yes, then call delete_bill with the confirmCode.",
      inputSchema: z.object({ billId: uuid }),
      annotations: { ...READ_ONLY, title: "会計の削除をプレビュー" },
    },
    async ({ billId }) =>
      run("preview_delete_bill", billId, async () => {
        const p = await deletePreview(actor, billId)
        if ("error" in p) return p.error!
        return ok(
          {
            billId,
            name: p.row.name,
            eventDate: p.eventDate,
            memberCount: p.memberCount,
            orderCount: p.orderCount,
            totalAmount: p.totalAmount,
            paidPayments: p.paidPayments,
            isArchived: p.row.isArchived,
            recordShared: !!p.row.recordToken,
            warning:
              "消すと、参加者全員の画面からこの会計が無くなり、注文・精算・支払いの記録も消えます。元に戻せません。",
            confirmCode: issueConfirmCode({
              kind: "delete",
              grantId: actor.grantId,
              tableId: billId,
              input: { billId },
              state: p.state,
            }),
          },
          "会計名・日付・件数を利用者に見せ、はっきりした了承を得てから delete_bill を呼んでください。",
        )
      }),
  )
}

export function registerDeleteBill({ server, actor, run }: ToolContext) {
  server.registerTool(
    "delete_bill",
    {
      title: "会計を消す",
      description:
        "Organizer only. Permanently delete the bill previewed by preview_delete_bill. Pass the confirmCode. Everything in the bill is removed for all members and cannot be restored.",
      inputSchema: z.object({ billId: uuid, confirmCode: z.string().min(10).max(100) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
        title: "会計を消す",
      },
    },
    async ({ billId, confirmCode }) =>
      run("delete_bill", billId, async () => {
        const p = await deletePreview(actor, billId)
        if ("error" in p) return p.error!
        const check = checkConfirmCode(confirmCode, {
          kind: "delete",
          grantId: actor.grantId,
          tableId: billId,
          input: { billId },
          state: p.state,
        })
        if (!check.ok)
          return fail(
            "確認コードの期限が切れたか、プレビューのあとに会計の中身が変わりました。preview_delete_bill からやり直してください。",
            "stale_preview",
          )
        const r = await read(await deleteTable(actor.userId, billId))
        if (!r.ok) return serviceFail(r)
        return ok(
          {
            billId,
            deleted: true,
            name: p.row.name,
            eventDate: p.eventDate,
            orderCount: p.orderCount,
          },
          "会計を消しました。",
        )
      }),
  )
}
