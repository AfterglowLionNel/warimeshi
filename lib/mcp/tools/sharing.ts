import { z } from "zod"
import { EXPORT_SECTIONS, formatBillExport } from "@/lib/utils/export-bill"
import { getTable, PAYEE_NOTE_MAX, setRecordSharing, updateTable } from "@/lib/services/tables"
import { getRecordForMember } from "@/lib/services/record"
import { siteOrigin } from "@/lib/oauth/config"
import { fail, ok, read, READ_ONLY, serviceFail, type ToolContext } from "./context"
import { uuid } from "./inputs"

// 招待リンク、書き出し、受け取り先、記録の共有。

export function registerGetShareLink({ server, actor, run }: ToolContext) {
  server.registerTool(
    "get_share_link",
    {
      title: "招待リンク",
      description:
        "Get the invite link of a bill so the user can share it. The invite password is never returned.",
      inputSchema: z.object({ billId: uuid }),
      annotations: { ...READ_ONLY, title: "招待リンク" },
    },
    async ({ billId }) =>
      run("get_share_link", billId, async () => {
        const t = await read(await getTable(actor.userId, billId))
        if (!t.ok) return serviceFail(t)
        return ok({
          billId,
          inviteUrl: `${siteOrigin()}/group/join/${t.data.invite_token}`,
          expiresAt: t.data.invite_token_expires_at,
          hasPassword: t.data.has_invite_password,
          isLocked: t.data.is_locked,
        })
      }),
  )
}

export function registerExportBill({ server, actor, run }: ToolContext) {
  server.registerTool(
    "export_bill",
    {
      title: "会計を書き出す",
      description: [
        "Export a bill as ready-to-show text laid out as tables: the total and its breakdown, each person's order subtotal, amount and paid status, who sends how much to whom, the orders per person and the totals per item.",
        "Use it whenever the user asks to export, output, list or tabulate the orders or the settlement (出力・エクスポート・書き出し・一覧・表にして), or wants something to paste into LINE or notes.",
        "format=text (default) is plain text with aligned columns: show it exactly as returned, inside a code block so the columns stay aligned. format=markdown is Markdown with tables: output it as Markdown, not in a code block.",
        "Do not recalculate, reorder or reword the content. sections limits what is included; omit it to get everything.",
      ].join(" "),
      inputSchema: z.object({
        billId: uuid,
        format: z.enum(["text", "markdown"]).default("text"),
        sections: z
          .array(z.enum(EXPORT_SECTIONS))
          .min(1)
          .max(EXPORT_SECTIONS.length)
          .optional()
          .describe(
            "summary = total and breakdown; members = each person's order subtotal, amount and paid status; transfers = who sends how much to whom; orders_by_member = each person's orders; orders_by_item = totals per item",
          ),
      }),
      annotations: { ...READ_ONLY, title: "会計を書き出す" },
    },
    async args =>
      run("export_bill", args.billId, async () => {
        const record = await getRecordForMember(actor.userId, args.billId)
        if (!record)
          return fail(
            "会計が見つからないか、この会計に参加していません。list_bills で確かめてください。",
            "not_found",
          )
        const text = formatBillExport(record, { format: args.format, sections: args.sections })
        // 本文は書き出した文章だけにする。AI がそのまま示せるように、説明の行や JSON は混ぜない。
        return {
          content: [{ type: "text", text }],
          structuredContent: { billId: args.billId, format: args.format, text },
        }
      }),
  )
}

export function registerSetPayeeNote({ server, actor, run }: ToolContext) {
  server.registerTool(
    "set_payee_note",
    {
      title: "受け取り先を書く",
      description:
        "Organizer only. Set or clear the short note that tells members where to send money (e.g. a PayPay ID or bank account). It is shown in the settlement share text and on the record page, so anyone with the record link can read it. Pass an empty string to clear it.",
      inputSchema: z.object({ billId: uuid, payeeNote: z.string().trim().max(PAYEE_NOTE_MAX) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "受け取り先を書く",
      },
    },
    async ({ billId, payeeNote }) =>
      run("set_payee_note", billId, async () => {
        const r = await read(
          await updateTable(actor.userId, billId, { payeeNote: payeeNote || null }),
        )
        if (!r.ok) return serviceFail(r)
        return ok(
          { billId, payeeNote: r.data.payee_note ?? null },
          payeeNote ? "受け取り先を保存しました。" : "受け取り先を消しました。",
        )
      }),
  )
}

export function registerShareRecord({ server, actor, run }: ToolContext) {
  server.registerTool(
    "share_record",
    {
      title: "会計の記録を共有",
      description:
        "Organizer only. Turn the read-only record page of a bill on or off. The page shows who ordered what, each person's amount, paid status and the payee note, and opens without login for anyone who has the link, so tell the user that before enabling. Send the returned recordUrl to the group (e.g. on LINE). Turning it off makes the old link stop working; turning it on again issues a new link.",
      inputSchema: z.object({ billId: uuid, enabled: z.boolean() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "会計の記録を共有",
      },
    },
    async ({ billId, enabled }) =>
      run("share_record", billId, async () => {
        const r = await read(await setRecordSharing(actor.userId, billId, enabled))
        if (!r.ok) return serviceFail(r)
        return ok(
          {
            billId,
            shared: !!r.data.record_token,
            recordUrl: r.data.record_token ? `${siteOrigin()}/record/${r.data.record_token}` : null,
          },
          enabled
            ? "記録のリンクを共有中です。リンクを知っている人は誰でも開けます。"
            : "記録の共有を止めました。以前のリンクは開けません。",
        )
      }),
  )
}
