import "server-only"
import { and, eq, isNull, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { oauthGrants, orders, tableMembers, tables, users } from "@/lib/db/schema"
import { siteOrigin } from "@/lib/oauth/config"
import { rateLimit } from "@/lib/security/rate-limit"
import { deleteTable, getTable, listTables } from "@/lib/services/tables"
import { getRecordForLinkedTable, getRecordForMember } from "@/lib/services/record"
import { getSettlement, setPaymentPaid } from "@/lib/services/settlement"
import { joinOrAddMember } from "@/lib/services/members"
import { mergeSummary } from "@/lib/services/account-merge"
import { decodeAction, type LineAction } from "./actions"
import { lineAudit } from "./audit"
import {
  getMessageContent,
  getProfile,
  replyMessages,
  showLoading,
  type LineMessage,
} from "./client"
import { lineAllowed, liffUrl } from "./config"
import {
  checkConfirmCode,
  createLineUser,
  findUserByLine,
  issueLinkToken,
  linkLineToUser,
  mergeLineAccountInto,
  parseConfirmCode,
  type LineMember,
} from "./identity"
import { IMAGE_MAX_PER_USER, saveLineImage } from "./images"
import {
  billListCard,
  deleteConfirmCard,
  photoPickMessage,
  photoReceivedCard,
  groupBindCard,
  introMessage,
  inviteMessages,
  linkCard,
  moreCard,
  linkConfirmCard,
  noBillCard,
  ordersCard,
  plain,
  settlementCard,
  welcomeCard,
  type BillLinks,
  type SettlementView,
} from "./messages"
import {
  consumeUploadWindow,
  ensureCurrentTable,
  firstDelivery,
  groupTableId,
  linkGroup,
  openUploadWindow,
  setCurrentTable,
  unlinkGroup,
  uploadWindowOpen,
} from "./state"

// LINE の Webhook で届いた出来事を処理する。返事はすべて返信（通数に数えない）。
// 会計の読み書きは Web・AI アプリと同じ lib/services を通し、権限は利用者ごとに確かめる。

type Source =
  | { type: "user"; userId: string }
  | { type: "group"; groupId: string; userId?: string }
  | { type: "room"; roomId: string; userId?: string }
export type LineEvent = {
  type: string
  webhookEventId: string
  replyToken?: string
  source: Source
  message?: {
    id: string
    type: string
    text?: string
    mention?: { mentionees?: { isSelf?: boolean }[] }
    imageSet?: { id: string; index: number; total: number }
  }
  postback?: { data: string }
}

const GROUP_CALLS = new Set(["わりめし", "割りめし", "割り飯", "割飯", "warimeshi"])

async function read(res: Response) {
  return {
    ok: res.ok,
    status: res.status,
    data: (await res.json().catch(() => ({}))) as Record<string, unknown>,
  }
}

function sitePath(path: string) {
  return liffUrl(path) ?? `${siteOrigin()}${path}`
}

async function tableRow(tableId: string) {
  const [row] = await db.select().from(tables).where(eq(tables.id, tableId)).limit(1)
  return row ?? null
}

function billLinks(inviteToken: string): BillLinks {
  const page = `/group/table/${inviteToken}`
  return {
    order: sitePath(`${page}#menu`),
    web: sitePath(page),
    settleWeb: sitePath(`${page}#checkout`),
  }
}

function imagesEnabled() {
  return process.env.LINE_IMAGES_ENABLED === "1"
}

export async function handleLineEvent(event: LineEvent) {
  if (!event.webhookEventId || !(await firstDelivery(event.webhookEventId))) return
  const reply = async (messages: LineMessage[]) => {
    if (!event.replyToken || messages.length === 0) return
    try {
      await replyMessages(event.replyToken, messages)
    } catch (error) {
      console.error("LINE reply failed", {
        type: error instanceof Error ? error.message.slice(0, 80) : "UnknownError",
      })
    }
  }
  try {
    if (event.source.type === "user") await handleUserEvent(event, event.source.userId, reply)
    else if (event.source.type === "group")
      await handleGroupEvent(event, event.source.groupId, event.source.userId, reply)
  } catch (error) {
    console.error("LINE event failed", {
      type: error instanceof Error ? error.name : "UnknownError",
      event: event.type,
    })
    await reply([plain("処理中に問題が起きました。少し待ってからやり直してください。")])
  }
}

type Reply = (messages: LineMessage[]) => Promise<void>

async function guard(lineUserId: string, member: LineMember | null, reply: Reply) {
  if (!lineAllowed(lineUserId, member?.id ?? null)) {
    await reply([
      plain(`warimeshi の LINE は準備中です。今はサイトをお使いください。\n${siteOrigin()}`),
    ])
    return false
  }
  const limit = await rateLimit(`line:${lineUserId}`, { windowSec: 60, max: 60 })
  if (!limit.allowed) {
    await reply([plain("操作が多すぎます。少し待ってからやり直してください。")])
    return false
  }
  return true
}

// ---------- 1対1のトーク ----------

async function handleUserEvent(event: LineEvent, lineUserId: string, reply: Reply) {
  if (event.type === "unfollow") return
  let member = await findUserByLine(lineUserId)
  if (!(await guard(lineUserId, member, reply))) return
  const action =
    event.type === "postback" && event.postback ? decodeAction(event.postback.data) : null

  // サイトとつなぐ確認。はじめての人（アカウントがない人）からも受け取る。
  const sentCode =
    event.type === "message" && event.message?.type === "text"
      ? parseConfirmCode(event.message.text ?? "")
      : null
  if (sentCode) return reply(await askLinkConfirm(member, lineUserId, sentCode))
  if (action?.a === "confirm") return reply(await confirmLink(lineUserId, action.c))

  if (!member) {
    if (action?.a === "start") {
      const profile = await getProfile(lineUserId)
      member = await createLineUser(lineUserId, profile.displayName)
      await lineAudit(member.id, "start", "ok")
      return reply([
        plain(
          `${member.name ?? "あなた"}さんのアカウントを作りました。下のメニューからテーブルを作るか、招待リンクから参加してください。`,
        ),
        await homeMessage(member.id),
      ])
    }
    if (action?.a === "link")
      return reply([
        linkCard(`${siteOrigin()}/line/link?t=${encodeURIComponent(issueLinkToken(lineUserId))}`),
      ])
    return reply([
      ...(event.type === "follow" ? [introMessage(`${siteOrigin()}/guide`)] : []),
      welcomeCard(),
    ])
  }

  if (event.type === "follow")
    return reply([introMessage(`${siteOrigin()}/guide`), await homeMessage(member.id)])
  if (event.type === "message" && event.message?.type === "image")
    return reply(
      await receiveImage(
        member,
        event.message.id,
        await ensureCurrentTable(member.id),
        event.message.imageSet,
      ),
    )
  if (event.type === "message") {
    await showLoading(lineUserId)
    return reply([await homeMessage(member.id)])
  }
  if (event.type !== "postback") return
  if (!action) return reply([await homeMessage(member.id)])
  await reply(await userAction({ ...member, lineUserId }, action))
}

async function userAction(
  member: LineMember & { lineUserId: string },
  action: LineAction,
): Promise<LineMessage[]> {
  const userId = member.id
  switch (action.a) {
    case "home":
      return [await homeMessage(userId)]
    case "start":
      return [plain("この LINE はもう使えるようになっています。"), await homeMessage(userId)]
    case "link":
      return [
        linkCard(
          `${siteOrigin()}/line/link?t=${encodeURIComponent(issueLinkToken(member.lineUserId))}`,
          true,
        ),
      ]
    case "switch":
      return [await billList(userId)]
    case "select": {
      const t = await read(await getTable(userId, action.t))
      if (!t.ok)
        return [
          plain("そのテーブルは開けません。参加しているか確かめてください。"),
          await billList(userId),
        ]
      await setCurrentTable(userId, action.t)
      await lineAudit(userId, "select", "ok", action.t)
      return [await ordersMessage(userId, action.t)]
    }
    case "orders": {
      const tableId = action.t ?? (await ensureCurrentTable(userId))
      return [
        tableId ? await ordersMessage(userId, tableId) : noBillCard(sitePath("/group/create")),
      ]
    }
    case "settle": {
      const tableId = action.t ?? (await ensureCurrentTable(userId))
      return [
        tableId
          ? await settlementMessage(userId, tableId, false)
          : noBillCard(sitePath("/group/create")),
      ]
    }
    case "paid": {
      const r = await read(await setPaymentPaid(userId, action.p, action.v === "1", action.t))
      await lineAudit(userId, "paid", r.ok ? "ok" : String(r.status), action.t)
      if (!r.ok)
        return [
          plain(
            typeof r.data.error === "string"
              ? r.data.error
              : "支払いの状態を変えられませんでした。",
          ),
          await settlementMessage(userId, action.t, false),
        ]
      return [await settlementMessage(userId, action.t, false)]
    }
    case "delete": {
      const row = await tableRow(action.t)
      if (!row || row.ownerUserId !== userId)
        return [plain("テーブルを削除できるのは幹事だけです。")]
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(orders)
        .where(and(eq(orders.tableId, row.id), isNull(orders.deletedAt)))
      return [
        deleteConfirmCard(
          row.id,
          row.name,
          row.eventDate.toISOString().slice(0, 10),
          Number(count),
        ),
      ]
    }
    case "deleteok": {
      const row = await tableRow(action.t)
      const r = await read(await deleteTable(userId, action.t))
      await lineAudit(userId, "delete", r.ok ? "ok" : String(r.status), action.t)
      if (!r.ok)
        return [
          plain(
            typeof r.data.error === "string" ? r.data.error : "テーブルを削除できませんでした。",
          ),
        ]
      return [plain(`「${row?.name ?? "テーブル"}」を削除しました。`), await billList(userId)]
    }
    case "invite": {
      const tableId = await ensureCurrentTable(userId)
      if (!tableId) return [noBillCard(sitePath("/group/create"))]
      const t = await read(await getTable(userId, tableId))
      if (!t.ok) return [plain("テーブルを開けませんでした。")]
      if (t.data.is_locked)
        return [
          plain(
            "このテーブルは参加を締め切っています。招待するには、幹事が参加の受け付けを再開してください。",
          ),
        ]
      await lineAudit(userId, "invite", "ok", tableId)
      return inviteMessages(
        String(t.data.name),
        `${siteOrigin()}/group/join/${String(t.data.invite_token)}`,
        !!t.data.has_invite_password,
        liffUrl(`/liff/invite?t=${tableId}`),
      )
    }
    case "photo":
      return [photoPickMessage()]
    case "more":
      return [moreCard({ settings: `${siteOrigin()}/guide#photo`, help: `${siteOrigin()}/guide` })]
    default:
      return [await homeMessage(userId)]
  }
}

const EXPIRED_CODE =
  "この文は使えません。期限（10分）が切れたか、別の LINE あてのものです。「テーブルを表示」からやり直してください。"

async function askLinkConfirm(
  member: LineMember | null,
  lineUserId: string,
  code: string,
): Promise<LineMessage[]> {
  const userId = checkConfirmCode(code, lineUserId)
  const [user] = userId ? await db.select().from(users).where(eq(users.id, userId)).limit(1) : []
  if (!user || user.isGuestUser) return [plain(EXPIRED_CODE)]
  if (member?.id === user.id)
    return [
      plain("サイトのテーブルは、この LINE にもう表示されています。"),
      await homeMessage(user.id),
    ]
  const moving = member ? (await mergeSummary(member.id)).tableCount : 0
  return [linkConfirmCard(user.nickname || user.name || user.email || "名前なし", code, moving)]
}

/** 確認のボタン。ここで初めて、LINE とサイトのアカウントを結び付ける。 */
async function confirmLink(lineUserId: string, code: string): Promise<LineMessage[]> {
  const userId = checkConfirmCode(code, lineUserId)
  if (!userId) return [plain(EXPIRED_CODE)]
  let result: { ok: true; recalc: boolean } | { ok: false; reason: string }
  const linked = await linkLineToUser(userId, lineUserId)
  if (linked.ok) result = { ok: true, recalc: false }
  else if (linked.reason === "other_account") {
    const merged = await mergeLineAccountInto(userId, lineUserId)
    result = merged.ok ? { ok: true, recalc: merged.recalculationRequired.length > 0 } : merged
  } else result = linked
  await lineAudit(
    userId,
    linked.ok || linked.reason !== "other_account" ? "link" : "merge",
    result.ok ? "ok" : result.reason,
  )
  if (!result.ok) {
    const why =
      result.reason === "settled_conflict"
        ? "同じテーブルに両方のアカウントで参加していて、支払い済みかアーカイブの記録があります。データは変えていません。"
        : result.reason === "has_other_line"
          ? "このアカウントのテーブルは、別の LINE に表示しています。"
          : "ログインせずに作ったテーブルは、LINE に表示できません。"
    return [plain(why)]
  }
  return [
    plain(
      result.recalc
        ? "サイトのテーブルを表示しました。両方のアカウントが参加していたテーブルは、幹事が精算をやり直してください。"
        : "サイトのテーブルを表示しました。",
    ),
    await homeMessage(userId),
  ]
}

async function homeMessage(userId: string) {
  const tableId = await ensureCurrentTable(userId)
  return tableId ? ordersMessage(userId, tableId) : noBillCard(sitePath("/group/create"))
}

async function ordersMessage(userId: string, tableId: string) {
  const record = await getRecordForMember(userId, tableId)
  const row = record ? await tableRow(tableId) : null
  if (!record || !row) {
    await setCurrentTable(userId, null)
    return noBillCard(sitePath("/group/create"))
  }
  await lineAudit(userId, "orders", "ok", tableId)
  return ordersCard(tableId, record, billLinks(row.inviteToken))
}

async function billList(userId: string) {
  const r = await read(await listTables(userId))
  const current = await ensureCurrentTable(userId)
  const rows = ((r.data.tables as Record<string, unknown>[]) ?? []).filter(t => !t.is_archived)
  const cur = rows.find(t => t.id === current)
  return billListCard(
    rows.map(t => ({
      id: String(t.id),
      name: String(t.name),
      eventDate: String(t.event_date),
      total: Number(t.total_amount),
      current: t.id === current,
    })),
    {
      create: sitePath("/group/create"),
      edit: cur ? sitePath(`/group/table/${String(cur.invite_token)}`) : null,
    },
    cur ? { id: String(cur.id), name: String(cur.name), isOwner: !!cur.is_owner } : null,
  )
}

/** 精算の状態。グループでは、会計をつないだ幹事から見た内容を出し、ボタンを押した人の権限は押したときに確かめる。 */
async function settlementMessage(userId: string, tableId: string, groupMode: boolean) {
  const row = await tableRow(tableId)
  if (!row) return plain("テーブルが見つかりません。")
  const reader = groupMode ? row.ownerUserId : userId
  if (!reader) return plain("このテーブルには幹事がいないため、精算を出せません。")
  const r = await read(await getSettlement(reader, tableId))
  if (!r.ok) return plain("精算を開けませんでした。テーブルに参加しているか確かめてください。")
  const members = await db.select().from(tableMembers).where(eq(tableMembers.tableId, tableId))
  const mine = new Set(
    members
      .filter(m => m.userId === userId || (m.userId === null && m.addedByUserId === userId))
      .map(m => m.id),
  )
  const isOwner = row.ownerUserId === userId
  const payments =
    (r.data.data as {
      id: string
      fromMemberId: string
      toMemberId: string
      fromName: string
      toName: string
      amount: number
      isPaid: boolean
    }[]) ?? []
  const view: SettlementView = {
    status: !r.data.payerId ? "none" : r.data.needsRecalculation ? "stale" : "confirmed",
    payers: ((r.data.payers as { name: string; amount: number }[]) ?? []).map(p => ({
      name: p.name,
      amount: p.amount,
    })),
    transfers: payments.map(p => ({
      paymentId: p.id,
      from: p.fromName,
      to: p.toName,
      amount: p.amount,
      isPaid: p.isPaid,
      canToggle: groupMode || isOwner || mine.has(p.fromMemberId) || mine.has(p.toMemberId),
    })),
    payeeNote: row.payeeNote ?? null,
    totalAmount: Number(r.data.totalAmount ?? 0),
  }
  if (!groupMode) await lineAudit(userId, "settle", "ok", tableId)
  return settlementCard(tableId, row.name, view, billLinks(row.inviteToken))
}

async function hasAiConnection(userId: string) {
  const [grant] = await db
    .select({ id: oauthGrants.id })
    .from(oauthGrants)
    .where(and(eq(oauthGrants.userId, userId), isNull(oauthGrants.revokedAt)))
    .limit(1)
  return !!grant
}

async function receiveImage(
  member: LineMember,
  messageId: string,
  tableId: string | null,
  imageSet?: { id: string; index: number; total: number },
): Promise<LineMessage[]> {
  if (!imagesEnabled()) return [plain("写真の受け取りは準備中です。")]
  const content = await getMessageContent(messageId)
  const saved = await saveLineImage(member.id, tableId, content.data)
  await lineAudit(member.id, "image", saved.ok ? "ok" : saved.reason, tableId)
  // まとめて選んだ写真は1枚ずつ届く。最後の1枚が届いたときだけ返事をする。
  const last = !imageSet || imageSet.index >= imageSet.total
  if (!saved.ok) {
    if (saved.reason === "limit")
      return last
        ? [
            plain(
              `預かれる写真は${IMAGE_MAX_PER_USER}枚までです。ChatGPT か Claude で登録を済ませると、空きができます。`,
            ),
          ]
        : []
    return [
      plain(
        "受け取れなかった写真があります。写真の形式か大きさを確かめて、もう一度送ってください。",
      ),
    ]
  }
  if (!last) return []
  // AI アプリを、頼みの文が入った状態で開く。LINE のボタンの URL は1000文字までなので、文は短くする。
  const prompt =
    imageSet && imageSet.total > 1
      ? "warimeshiのLINEの写真をすべて読んで登録して"
      : `warimeshiのLINEの写真（${saved.id}）を読んで登録して`
  return [
    photoReceivedCard(
      imageSet?.total ?? 1,
      saved.count,
      IMAGE_MAX_PER_USER,
      {
        chatgpt: `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`,
        claude: `https://claude.ai/new?q=${encodeURIComponent(prompt)}`,
        settings: `${siteOrigin()}/guide#photo`,
      },
      await hasAiConnection(member.id),
    ),
  ]
}

// ---------- グループ ----------

function isCall(event: LineEvent) {
  const text = (event.message?.text ?? "").normalize("NFKC").trim().toLowerCase()
  return GROUP_CALLS.has(text) || !!event.message?.mention?.mentionees?.some(m => m.isSelf)
}

async function handleGroupEvent(
  event: LineEvent,
  groupId: string,
  lineUserId: string | undefined,
  reply: Reply,
) {
  if (event.type === "leave") return unlinkGroup(groupId)
  if (event.type === "join")
    return reply([
      plain(
        "warimeshi を追加しました。「わりめし」と送ると、注文と精算のカードを出します。このグループで使うテーブルは幹事が選びます。幹事は先に warimeshi を友だちに追加してください。",
      ),
    ])
  if (event.type === "message" && event.message?.type === "text" && !isCall(event)) return
  if (event.type === "message" && event.message?.type !== "text" && event.message?.type !== "image")
    return
  if (event.type !== "message" && event.type !== "postback") return
  if (!lineUserId) return
  let member = await findUserByLine(lineUserId)
  // 画像は「レシートを登録」を押した人のものだけを受け取る。ほかの写真には反応しない。
  if (event.type === "message" && event.message?.type === "image") {
    if (
      !member ||
      !(await uploadWindowOpen(member.id, groupId)) ||
      !(await consumeUploadWindow(member.id, groupId))
    )
      return
    if (!(await guard(lineUserId, member, reply))) return
    return reply(await receiveImage(member, event.message.id, await groupTableId(groupId)))
  }
  if (!(await guard(lineUserId, member, reply))) return
  const action =
    event.type === "postback" && event.postback ? decodeAction(event.postback.data) : null
  const tableId = await groupTableId(groupId)

  if (!action || action.a === "home" || action.a === "orders")
    return reply([await groupHome(groupId, tableId, member)])

  switch (action.a) {
    case "gbind": {
      if (!member)
        return reply([plain("テーブルを選ぶには、先に warimeshi を友だちに追加してください。")])
      const row = await tableRow(action.t)
      if (!row || row.ownerUserId !== member.id || row.isArchived)
        return reply([
          plain("このグループで使うテーブルを選べるのは、そのテーブルの幹事だけです。"),
        ])
      await linkGroup(groupId, action.t, member.id)
      await lineAudit(member.id, "gbind", "ok", action.t)
      return reply([
        plain(
          `このグループで「${row.name}」を使います。参加する人はカードの「参加する」を押してください。`,
        ),
        await groupHome(groupId, action.t, member),
      ])
    }
    case "gunbind": {
      const row = tableId ? await tableRow(tableId) : null
      if (!member || !row || row.ownerUserId !== member.id)
        return reply([plain("このテーブルを使うのをやめられるのは、幹事だけです。")])
      await unlinkGroup(groupId)
      await lineAudit(member.id, "gunbind", "ok", tableId)
      return reply([
        plain(`このグループで「${row.name}」を使うのをやめました。テーブルは消えていません。`),
      ])
    }
    case "gjoin": {
      const row = tableId ? await tableRow(tableId) : null
      if (!row) return reply([await groupHome(groupId, null, member)])
      const profile = await getProfile(lineUserId, groupId)
      member ??= await createLineUser(lineUserId, profile.displayName)
      const name = (profile.displayName ?? member.name ?? "参加者").slice(0, 50)
      const r = await read(
        await joinOrAddMember(
          member.id,
          false,
          { tableId: row.id, inviteToken: row.inviteToken, displayName: name, isGuest: false },
          { viaLinkedGroup: true },
        ),
      )
      await lineAudit(member.id, "gjoin", r.ok ? "ok" : String(r.status), row.id)
      if (r.ok && r.data.memberId)
        return reply([plain(`${name}さんは、すでに「${row.name}」に参加しています。`)])
      if (r.ok)
        return reply([
          plain(`${name}さんが「${row.name}」に参加しました。注文は「注文する」から入れられます。`),
        ])
      return reply([
        plain(typeof r.data.error === "string" ? r.data.error : "参加できませんでした。"),
      ])
    }
    case "gupload": {
      if (!imagesEnabled()) return reply([plain("写真の受け取りは準備中です。")])
      const profile = await getProfile(lineUserId, groupId)
      member ??= await createLineUser(lineUserId, profile.displayName)
      await openUploadWindow(member.id, groupId)
      return reply([
        plain(
          `${profile.displayName ?? member.name ?? "あなた"}さん、5分以内にレシートかメニューの写真を1枚、このグループに送ってください。預かった写真は、あなたが ChatGPT か Claude で登録するときに使います。`,
        ),
      ])
    }
    case "settle": {
      if (!tableId) return reply([await groupHome(groupId, null, member)])
      return reply([await settlementMessage(member?.id ?? "", tableId, true)])
    }
    case "paid": {
      if (!member || action.t !== tableId)
        return reply([plain("支払いの状態を変えるには、テーブルに参加している必要があります。")])
      const r = await read(await setPaymentPaid(member.id, action.p, action.v === "1", action.t))
      await lineAudit(member.id, "paid", r.ok ? "ok" : String(r.status), action.t)
      return reply([
        ...(r.ok
          ? []
          : [
              plain(
                typeof r.data.error === "string"
                  ? r.data.error
                  : "支払いの状態を変えられませんでした。",
              ),
            ]),
        await settlementMessage(member.id, action.t, true),
      ])
    }
    default:
      return reply([await groupHome(groupId, tableId, member)])
  }
}

async function groupHome(
  groupId: string,
  tableId: string | null,
  member: LineMember | null,
): Promise<LineMessage> {
  if (tableId) {
    const record = await getRecordForLinkedTable(tableId)
    const row = record ? await tableRow(tableId) : null
    if (record && row)
      return ordersCard(tableId, record, billLinks(row.inviteToken), new Date(), { group: true })
    await unlinkGroup(groupId)
  }
  if (!member)
    return plain(
      "このグループで使うテーブルが、まだ決まっていません。幹事が warimeshi を友だちに追加してから、もう一度「わりめし」と送ってください。",
    )
  const r = await read(await listTables(member.id))
  const owned = ((r.data.tables as Record<string, unknown>[]) ?? []).filter(
    t => t.is_owner && !t.is_archived,
  )
  return groupBindCard(
    owned.map(t => ({
      id: String(t.id),
      name: String(t.name),
      eventDate: String(t.event_date),
      total: Number(t.total_amount),
      current: false,
    })),
    sitePath("/group/create"),
  )
}

export const _test = { isCall }
