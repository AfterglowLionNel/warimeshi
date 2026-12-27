import { z } from "zod"
import { and, desc, eq, gt, isNotNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { mcpAuditLog, tableMembers } from "@/lib/db/schema"
import {
  billingSettings,
  billingSettingsSchema,
  calculateBill,
  DEFAULT_BILLING,
  type BillingSettings,
} from "@/lib/utils/billing"
import { createTable, getTable, listTables, setArchived, updateTable } from "@/lib/services/tables"
import { RECORD_PAGE_READY } from "@/lib/services/record"
import { siteOrigin } from "@/lib/oauth/config"
import {
  fail,
  ok,
  read,
  READ_ONLY,
  requestIdFromKey,
  serviceFail,
  type ToolContext,
} from "./context"
import { billingInput, noUrl, uuid, ymd } from "./inputs"
import {
  activeMenu,
  activeOrderSubtotal,
  billView,
  loadMembers,
  memberView,
  tableRow,
} from "./bill-view"

// 会計の一覧と詳細、作成、会計名と日付、参加の締め切り、アーカイブ。

function normalize(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, "")
}

function todayInJapan() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date())
}

// 監査ログから、この利用者が直近 14 日に AI 経由で操作した会計を新しい順に出す（選択の状態は保存しない）。
async function recentlyUsedBills(userId: string) {
  const rows = await db
    .select({ tableId: mcpAuditLog.tableId })
    .from(mcpAuditLog)
    .where(
      and(
        eq(mcpAuditLog.userId, userId),
        isNotNull(mcpAuditLog.tableId),
        gt(mcpAuditLog.createdAt, new Date(Date.now() - 14 * 86400000)),
      ),
    )
    .orderBy(desc(mcpAuditLog.createdAt))
    .limit(200)
  return [...new Set(rows.map(r => r.tableId as string))].slice(0, 5)
}

export function registerListBills({ server, actor, run }: ToolContext) {
  server.registerTool(
    "list_bills",
    {
      title: "会計の一覧・検索",
      description:
        "List the caller's bills (group tables), newest event first. Filter by part of the name, an exact date, a date range and the caller's role. Bills recently used through this connector come first with recentlyUsed=true. 'today' is the current date in Japan, for turning words like 今日 or 昨日 into dates. When more than one bill matches, show the candidates (name, date, members, total) and ask the user which one to use; never pick one by guessing.",
      inputSchema: z.object({
        query: z.string().trim().max(100).optional().describe("part of the bill name, e.g. '金曜'"),
        eventDate: ymd.optional(),
        dateFrom: ymd.optional(),
        dateTo: ymd.optional(),
        role: z.enum(["any", "organizer"]).default("any"),
        includeArchived: z.boolean().default(false),
        limit: z.number().int().min(1).max(50).default(20),
      }),
      annotations: { ...READ_ONLY, title: "会計の一覧・検索" },
    },
    async args =>
      run("list_bills", null, async () => {
        const r = await read(await listTables(actor.userId))
        if (!r.ok) return serviceFail(r)
        const all = (r.data.tables as Record<string, unknown>[]) ?? []
        const q = args.query ? normalize(args.query) : null
        const recent = await recentlyUsedBills(actor.userId)
        const filtered = all
          .filter(t => args.includeArchived || !t.is_archived)
          .filter(t => !q || normalize(String(t.name)).includes(q))
          .filter(t => !args.eventDate || t.event_date === args.eventDate)
          .filter(t => !args.dateFrom || String(t.event_date) >= args.dateFrom)
          .filter(t => !args.dateTo || String(t.event_date) <= args.dateTo)
          .filter(t => args.role === "any" || t.is_owner)
        const rank = (t: Record<string, unknown>) => {
          const i = recent.indexOf(String(t.id))
          return i < 0 ? Number.MAX_SAFE_INTEGER : i
        }
        const bills = [...filtered]
          .sort((a, b) => rank(a) - rank(b))
          .slice(0, args.limit)
          .map(t => ({
            billId: t.id,
            name: t.name,
            eventDate: t.event_date,
            memberCount: t.member_count,
            orderCount: t.order_count,
            totalAmount: t.total_amount,
            isOrganizer: t.is_owner,
            isLocked: t.is_locked,
            isArchived: t.is_archived,
            recentlyUsed: recent.includes(String(t.id)),
          }))
        const narrowed = !!(
          args.query ||
          args.eventDate ||
          args.dateFrom ||
          args.dateTo ||
          args.role !== "any"
        )
        return ok(
          {
            today: todayInJapan(),
            bills,
            matched: filtered.length,
            needsChoice: bills.length > 1 && narrowed,
          },
          bills.length === 0
            ? "該当する会計はありません。条件を変えるか、create_bill で作るかを利用者に尋ねてください。"
            : bills.length > 1
              ? "候補が複数あります。会計名と日付を示して利用者に選んでもらってください。"
              : "会計名と日付を利用者に伝えてから進めてください。",
        )
      }),
  )
}

export function registerGetBill({ server, actor, run }: ToolContext) {
  server.registerTool(
    "get_bill",
    {
      title: "会計の詳細と参加者",
      description:
        "Get one bill: name, date, tax and cover-charge settings, billingVersion, members (memberId, displayName, isSelf, isOrganizer, isProxy = name-only member) and the current total breakdown. Any member of the bill may add, change or delete anyone's orders; settling and bill settings are organizer only.",
      inputSchema: z.object({ billId: uuid }),
      annotations: { ...READ_ONLY, title: "会計の詳細と参加者" },
    },
    async ({ billId }) =>
      run("get_bill", billId, async () => {
        const t = await read(await getTable(actor.userId, billId))
        if (!t.ok) return serviceFail(t)
        const row = await tableRow(billId)
        const members = await loadMembers(billId)
        const bill = calculateBill(
          await activeOrderSubtotal(billId),
          row.billingSettings,
          members.length,
        )
        return ok({
          billId,
          name: row.name,
          eventDate: t.data.event_date,
          isOrganizer: row.ownerUserId === actor.userId,
          isLocked: row.isLocked,
          isArchived: row.isArchived,
          billing: billingSettings(row.billingSettings),
          billingVersion: row.billingVersion,
          members: members.map(m => memberView(m, actor, row.ownerUserId)),
          totals: billView(bill),
          menuItemCount: (await activeMenu(billId)).length,
          payeeNote: row.payeeNote ?? null,
          recordUrl:
            RECORD_PAGE_READY && row.recordToken
              ? `${siteOrigin()}/record/${row.recordToken}`
              : null,
        })
      }),
  )
}

export function registerCreateBill({ server, actor, run }: ToolContext) {
  server.registerTool(
    "create_bill",
    {
      title: "会計を作る",
      description:
        "Create a new bill (group table). The caller is the organizer unless ownerMember is set. Pass a fresh idempotencyKey per user request; retrying with the same key does not create a duplicate. To start with the same people as an earlier bill (e.g. an after-party), pass copyMembersFromBillId: their names are copied as name-only members. To make someone else the organizer, pass ownerMember = a member of a bill the caller takes part in who has their own account (isProxy=false in get_bill); that person becomes the organizer under the same name, the bill appears in their list, and the caller joins as a regular member. Only the organizer can settle or delete the bill, so confirm the person with the user first.",
      inputSchema: z.object({
        name: noUrl(100),
        eventDate: ymd,
        displayName: noUrl(50).optional().describe("caller's name shown in this bill"),
        billing: billingInput.optional(),
        copyMembersFromBillId: uuid
          .optional()
          .describe("a bill the caller takes part in; its other members are added by name"),
        ownerMember: z
          .object({ billId: uuid, memberId: uuid })
          .optional()
          .describe(
            "make this person the organizer instead of the caller: memberId of a member with an account, in a bill (billId) the caller takes part in",
          ),
        idempotencyKey: z.string().min(8).max(100),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        title: "会計を作る",
      },
    },
    async args =>
      run("create_bill", null, async () => {
        const requestId = requestIdFromKey(actor.grantId, "create", args.idempotencyKey)
        const [u] = await db
          .select({ name: tableMembers.displayName })
          .from(tableMembers)
          .where(eq(tableMembers.userId, actor.userId))
          .limit(1)
        const billing: BillingSettings = billingSettingsSchema.parse(
          args.billing ?? DEFAULT_BILLING,
        )
        const r = await read(
          await createTable(actor.userId, false, {
            tableName: args.name,
            eventDate: args.eventDate,
            displayName: args.displayName ?? u?.name ?? (args.ownerMember ? "参加者" : "幹事"),
            usePassword: false,
            billingSettings: billing,
            requestId,
            ...(args.copyMembersFromBillId
              ? { copyMembersFromTableId: args.copyMembersFromBillId }
              : {}),
            ...(args.ownerMember
              ? {
                  ownerMember: {
                    tableId: args.ownerMember.billId,
                    memberId: args.ownerMember.memberId,
                  },
                }
              : {}),
          }),
        )
        if (!r.ok) return serviceFail(r)
        const created = await tableRow(String(r.data.tableId))
        const isOrganizer = created?.ownerUserId === actor.userId
        const organizer = isOrganizer
          ? null
          : ((await loadMembers(String(r.data.tableId))).find(
              m => m.userId === created?.ownerUserId,
            )?.displayName ?? null)
        return ok(
          {
            billId: r.data.tableId,
            replayed: !!r.data.replayed,
            copiedMembers: r.data.copiedMembers ?? 0,
            isOrganizer,
            organizer,
            inviteUrl: `${siteOrigin()}/group/join/${r.data.inviteToken}`,
          },
          isOrganizer
            ? "会計を作りました。"
            : `会計を作りました。幹事は ${organizer ?? "指定した人"} さんです。精算の確定や削除は幹事だけができます。`,
        )
      }),
  )
}

export function registerUpdateBillInfo({ server, actor, run }: ToolContext) {
  server.registerTool(
    "update_bill_info",
    {
      title: "会計名・日付を変える",
      description:
        "Organizer only. Change a bill's name or event date. Amounts, orders and the settlement are not affected.",
      inputSchema: z.object({
        billId: uuid,
        name: noUrl(100).optional(),
        eventDate: ymd.optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "会計名・日付を変える",
      },
    },
    async ({ billId, name, eventDate }) =>
      run("update_bill_info", billId, async () => {
        if (name === undefined && eventDate === undefined)
          return fail("会計名（name）か日付（eventDate）を指定してください。", "invalid")
        const row = await tableRow(billId)
        const t = await read(await getTable(actor.userId, billId))
        if (!t.ok || !row) return serviceFail(t)
        if (row.ownerUserId !== actor.userId)
          return fail("会計名と日付は幹事だけが変えられます。", "owner_only")
        const r = await read(
          await updateTable(actor.userId, billId, {
            ...(name !== undefined ? { name } : {}),
            ...(eventDate !== undefined ? { eventDate } : {}),
          }),
        )
        if (!r.ok) return serviceFail(r)
        return ok(
          {
            billId,
            name: r.data.name,
            eventDate: r.data.event_date,
            before: { name: row.name, eventDate: t.data.event_date },
          },
          "会計の名前・日付を変えました。",
        )
      }),
  )
}

export function registerSetJoinLock({ server, actor, run }: ToolContext) {
  server.registerTool(
    "set_join_lock",
    {
      title: "参加を締め切る・再開する",
      description:
        "Organizer only. Close or reopen joining. While closed, the invite link lets nobody new in and only the organizer can add name-only members; people already in the bill can still add orders. Reopening also moves the automatic closing time to 12 hours from now.",
      inputSchema: z.object({ billId: uuid, locked: z.boolean() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "参加を締め切る・再開する",
      },
    },
    async ({ billId, locked }) =>
      run("set_join_lock", billId, async () => {
        const row = await tableRow(billId)
        const t = await read(await getTable(actor.userId, billId))
        if (!t.ok || !row) return serviceFail(t)
        if (row.ownerUserId !== actor.userId)
          return fail("参加の締め切りは幹事だけが変えられます。", "owner_only")
        const r = await read(await updateTable(actor.userId, billId, { isLocked: locked }))
        if (!r.ok) return serviceFail(r)
        return ok(
          { billId, isLocked: !!r.data.isLocked, autoLockAt: r.data.autoLockAt ?? null },
          locked ? "参加を締め切りました。" : "参加の受け付けを再開しました。",
        )
      }),
  )
}

export function registerArchiveBill({ server, actor, run }: ToolContext) {
  server.registerTool(
    "archive_bill",
    {
      title: "会計をアーカイブする・戻す",
      description:
        "Organizer only. Archive a finished bill, or bring it back (find archived bills with list_bills includeArchived=true). An archived bill cannot be changed by anyone, and only the organizer can still see it: the other members lose access until it is restored. Nothing is deleted. Tell the user this and confirm before archiving.",
      inputSchema: z.object({ billId: uuid, archived: z.boolean() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "会計をアーカイブする・戻す",
      },
    },
    async ({ billId, archived }) =>
      run("archive_bill", billId, async () => {
        const r = await read(await setArchived(actor.userId, billId, archived))
        if (!r.ok) return serviceFail(r)
        return ok(
          { billId, isArchived: !!r.data.is_archived },
          archived ? "会計をアーカイブしました。幹事だけが見られます。" : "会計を元に戻しました。",
        )
      }),
  )
}
