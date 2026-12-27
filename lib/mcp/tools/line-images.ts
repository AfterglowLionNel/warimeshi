import { z } from "zod"
import { deleteLineImage, getLineImage, listLineImages } from "@/lib/line/images"
import { notifyPhotoRegistered } from "@/lib/line/notify"
import { fail, ok, READ_ONLY, type ToolContext } from "./context"
import { uuid } from "./inputs"
import { tableRow } from "./bill-view"

// LINE の公式アカウントで預かった写真（メニューやレシート）。

export function registerListLineImages({ server, actor, run }: ToolContext) {
  server.registerTool(
    "list_line_images",
    {
      title: "LINE で預けた写真",
      description:
        "List the photos (menus, receipts) the user sent to the warimeshi LINE official account and that are waiting to be registered. Each has imageId, the bill it was sent for (billId, may be null) and when it expires (24 hours). Only the caller's own photos are listed. Read one with get_line_image.",
      inputSchema: z.object({}),
      annotations: { ...READ_ONLY, title: "LINE で預けた写真" },
    },
    async () =>
      run("list_line_images", null, async () => {
        const rows = await listLineImages(actor.userId)
        const names = new Map<string, string>()
        for (const r of rows)
          if (r.tableId && !names.has(r.tableId)) {
            const row = await tableRow(r.tableId)
            if (row) names.set(r.tableId, row.name)
          }
        return ok(
          {
            images: rows.map(r => ({
              imageId: r.id,
              billId: r.tableId,
              billName: r.tableId ? (names.get(r.tableId) ?? null) : null,
              receivedAt: r.createdAt.toISOString(),
              expiresAt: r.expiresAt.toISOString(),
            })),
          },
          rows.length
            ? "get_line_image で1枚ずつ読んでください。"
            : "LINE で預かっている写真はありません。LINE の warimeshi のトークに写真を送ってもらってください。",
        )
      }),
  )
}

export function registerGetLineImage({ server, actor, run }: ToolContext) {
  server.registerTool(
    "get_line_image",
    {
      title: "LINE で預けた写真を読む",
      description:
        "Return one photo the user sent on LINE (imageId from list_line_images) so you can read it. Read item names and prices from the picture itself; never guess unreadable prices. Then register with save_menu (a menu) or prepare_orders → commit_orders (a receipt), confirming the bill with the user, and call finish_line_image afterwards.",
      inputSchema: z.object({ imageId: uuid }),
      annotations: { ...READ_ONLY, title: "LINE で預けた写真を読む" },
    },
    async ({ imageId }) =>
      run("get_line_image", null, async () => {
        const image = await getLineImage(actor.userId, imageId)
        if (!image)
          return fail(
            "その写真はありません。期限（24時間）が切れたか、すでに消しました。list_line_images で確かめてください。",
            "not_found",
          )
        return {
          content: [
            {
              type: "text",
              text: `LINE で預かった写真です（imageId: ${image.id}${image.tableId ? `、送ったときの会計 billId: ${image.tableId}` : ""}）。写真に書かれている品名と金額を読み取ってください。`,
            },
            { type: "image", data: image.data, mimeType: image.mimeType },
          ],
        }
      }),
  )
}

export function registerFinishLineImage({ server, actor, run }: ToolContext) {
  server.registerTool(
    "finish_line_image",
    {
      title: "LINE で預けた写真を消す",
      description:
        "Call this right after the items from a LINE photo are registered: it deletes the photo and sends the result (the updated orders) to the user's LINE chat. Also use it when the user no longer needs the photo. Only the caller's own photos can be deleted.",
      inputSchema: z.object({ imageId: uuid }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "LINE で預けた写真を消す",
      },
    },
    async ({ imageId }) =>
      run("finish_line_image", null, async () => {
        const image = await getLineImage(actor.userId, imageId)
        const deleted = await deleteLineImage(actor.userId, imageId)
        // 登録の結果を、写真を送った LINE のトークに届ける。
        const notified = deleted
          ? await notifyPhotoRegistered(actor.userId, image?.tableId ?? null)
          : false
        return ok(
          { imageId, deleted, notifiedOnLine: notified },
          deleted
            ? notified
              ? "預かった写真を消し、LINE に結果を送りました。"
              : "預かった写真を消しました。"
            : "その写真はすでにありません。",
        )
      }),
  )
}
