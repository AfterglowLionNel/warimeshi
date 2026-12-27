import { z } from "zod"
import { db } from "@/lib/db"
import { participantCount } from "@/lib/services/bill-inputs"
import { calculateBill } from "@/lib/utils/billing"
import { createOrders } from "@/lib/services/orders"
import { listMenu } from "@/lib/services/menu"
import { siteOrigin } from "@/lib/oauth/config"
import { checkPadToken, issuePadToken } from "../confirm"
import { ORDER_PAD_HTML } from "../widget/order-pad.generated"
import { audit } from "../audit"
import {
  fail,
  ok,
  read,
  READ_ONLY,
  requestIdFromKey,
  serviceFail,
  type ToolContext,
} from "./context"
import { uuid } from "./inputs"
import {
  activeMenu,
  activeOrderSubtotal,
  billView,
  loadMembers,
  memberView,
  menuView,
  tableRow,
} from "./bill-view"

// AI アプリの中に出す注文の画面（MCP Apps）。HTML は scripts/build-widget.mjs が1つの文字列にまとめる。

export const ORDER_PAD_URI = "ui://warimeshi/order-pad.html"

const MCP_APP_MIME = "text/html;profile=mcp-app"

const PAD_TOKEN_META = "warimeshi/padToken"

// 注文の画面。外部への通信先は宣言しない（通信はすべてツールの呼び出しを通す）。
export function registerOrderPad({ server }: ToolContext) {
  server.registerResource(
    "order-pad",
    ORDER_PAD_URI,
    {
      title: "warimeshi 注文の画面",
      description: "メニューから、だれが・何を・いくつを選んで注文する画面",
      mimeType: MCP_APP_MIME,
    },
    async () => ({
      contents: [
        {
          uri: ORDER_PAD_URI,
          mimeType: MCP_APP_MIME,
          text: ORDER_PAD_HTML,
          _meta: {
            ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } },
          },
        },
      ],
    }),
  )
}

export function registerOpenOrderPad({ server, actor, run }: ToolContext) {
  server.registerTool(
    "open_order_pad",
    {
      title: "注文の画面を出す",
      description: [
        "Show an interactive order pad for a bill: the saved menu grouped by category, with − / + steppers, a picker for who the order is for (any member of the bill), and a share switch. The user taps items and presses 注文を登録 in the pad; the pad saves the orders itself, so do not also register them.",
        "Use it when the user wants to enter orders by tapping instead of typing, typically right after save_menu. If the bill has no menu yet, save one first (save_menu) or ask for a photo of the menu.",
        "If the host cannot show the pad, tell the user to open orderPageUrl in the browser, or take the order in chat with prepare_orders / commit_orders (menuItemId from this result).",
      ].join(" "),
      inputSchema: z.object({ billId: uuid }),
      annotations: { ...READ_ONLY, title: "注文の画面を出す" },
      _meta: {
        ui: { resourceUri: ORDER_PAD_URI, visibility: ["model", "app"] },
        "ui/resourceUri": ORDER_PAD_URI,
      },
    },
    async ({ billId }) =>
      run("open_order_pad", billId, async () => {
        const t = await read(await listMenu(actor.userId, billId))
        if (!t.ok) return serviceFail(t)
        const row = await tableRow(billId)
        const members = await loadMembers(billId)
        const items = await activeMenu(billId)
        const self = members.find(m => m.userId === actor.userId)
        const result = ok(
          {
            billId,
            billName: row.name,
            priceMode: row.billingSettings?.taxMode === "excluded" ? "税抜" : "税込",
            selfMemberId: self?.id ?? null,
            members: members.map(m => memberView(m, actor, row.ownerUserId)),
            itemCount: items.length,
            categories: menuView(items),
            orderPageUrl: `${siteOrigin()}/group/table/${row.inviteToken}#menu`,
          },
          items.length
            ? "注文の画面を出しました。利用者が画面で商品を選び「注文を登録」を押すと登録されます。画面が出ない場合は、orderPageUrl をブラウザーで開いてもらうか、チャットで注文を聞いて prepare_orders を使ってください。"
            : "この会計にはメニューがまだありません。save_menu で保存してから、もう一度呼んでください。",
        )
        // 合い札は画面だけに渡す。結果の本文（AI が読む部分）には入れない。
        return { ...result, _meta: { [PAD_TOKEN_META]: issuePadToken(actor.grantId, billId) } }
      }),
  )
}

export function registerSubmitPadOrders({ server, actor, run }: ToolContext) {
  server.registerTool(
    "submit_pad_orders",
    {
      title: "注文の画面からの登録",
      description:
        "Called by the order pad UI when the user presses 注文を登録. Not for the model: to register orders from chat, use prepare_orders and commit_orders.",
      inputSchema: z.object({
        billId: uuid,
        padToken: z.string().min(10).max(120),
        batchId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
        lines: z
          .array(
            z.object({
              menuItemId: uuid,
              quantity: z.number().int().min(1).max(99),
              memberIds: z.array(uuid).min(1).max(100),
            }),
          )
          .min(1)
          .max(50),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        title: "注文の画面からの登録",
      },
      _meta: {
        ui: { resourceUri: ORDER_PAD_URI, visibility: ["app"] },
        "ui/resourceUri": ORDER_PAD_URI,
      },
    },
    async args =>
      run("submit_pad_orders", args.billId, async () => {
        // 1回目の送信なら、登録していないと言い切れる失敗に付ける。画面は、これがあれば数量を変えて送れるようにする。
        const notSaved = { saved: 0 }
        const check = checkPadToken(args.padToken, actor.grantId, args.billId)
        if (!check.ok)
          return fail(
            "注文の画面の期限が切れたか、この会計の画面ではありません。もう一度画面を出してください。",
            "expired_pad",
            notSaved,
          )
        const row = await tableRow(args.billId)
        if (!row) return fail("会計が見つかりません。", "not_found", notSaved)
        const menu = new Map((await activeMenu(args.billId)).map(item => [item.id, item]))
        const orders = []
        for (const line of args.lines) {
          // 品名と単価は、保存してあるメニューのものだけを使う。
          const item = menu.get(line.menuItemId)
          if (!item) return fail("メニューが変わりました。", "stale_menu", notSaved)
          const ids = [...new Set(line.memberIds)]
          orders.push({
            table_id: args.billId,
            member_id: ids[0],
            ...(ids.length > 1 ? { member_ids: ids, is_shared: true } : {}),
            item_name: item.name,
            unit_price: item.unitPrice,
            quantity: line.quantity,
            menu_item_id: item.id,
            menu_version: item.version,
            billing_version: row.billingVersion,
          })
        }
        // 同じ画面からの同じ送信（batchId）は、何度届いても1回分だけ保存する。
        const r = await read(
          await createOrders(actor.userId, {
            requestId: requestIdFromKey(actor.grantId, "pad", `${check.nonce}:${args.batchId}`),
            orders,
          }),
        )
        if (!r.ok) {
          const extra = r.status < 500 ? notSaved : {}
          return r.status === 409
            ? fail(
                String(r.data.error ?? "メニューか税の設定が変わりました。"),
                "stale_menu",
                extra,
              )
            : serviceFail(r, extra)
        }
        const saved = (r.data.data as { id: string }[]) ?? []
        await audit(
          actor,
          "submit_pad_orders:saved",
          r.data.replayed ? "replayed" : "saved",
          args.billId,
          saved.map(o => o.id),
        )
        return ok(
          {
            billId: args.billId,
            saved: saved.length,
            replayed: !!r.data.replayed,
            billAfter: billView(
              calculateBill(
                await activeOrderSubtotal(args.billId),
                row.billingSettings,
                await participantCount(db, args.billId),
              ),
            ),
          },
          "注文を登録しました。",
        )
      }),
  )
}
