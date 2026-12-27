import "server-only"
import { NextResponse } from "next/server"
import { z } from "zod"
import { and, desc, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { tables, taxiRecords, tableMembers } from "@/lib/db/schema"
import { tableWrite } from "@/lib/db/table-write"
import { calculateTaxi, taxiCalculationSchema } from "@/lib/utils/taxi-calculation"

// Web のタクシーの API と MCP のツールが同じ保存・読み出しを使うための処理。

// baseRevision: 画面が読み込んだときの最新の記録。省くと、ほかの人の更新を確かめずに新しい記録として足す（MCP 用）。
export const taxiSaveSchema = taxiCalculationSchema.extend({
  tableId: z.string().uuid(),
  baseRevision: z.string().uuid().nullable().optional(),
  vehicleType: z.enum(["taxi", "daiko"]),
})

/** タクシーの割り勘を会計に保存する。記録は足すだけで、いちばん新しいものを表示する。 */
export async function saveTaxiRecord(userId: string, data: z.infer<typeof taxiSaveSchema>) {
  const result = calculateTaxi(data)
  if (!result)
    return NextResponse.json(
      { error: "金額・距離・人数・料金設定を確認してください" },
      { status: 400 },
    )

  return tableWrite(
    data.tableId,
    "payment:updated",
    async db => {
      const [isMember] = await db
        .select({ id: tableMembers.id })
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, data.tableId), eq(tableMembers.userId, userId)))
        .limit(1)
      if (!isMember) {
        return NextResponse.json({ error: "このテーブルのメンバーではありません" }, { status: 403 })
      }

      const [table] = await db
        .select({ isArchived: tables.isArchived })
        .from(tables)
        .where(eq(tables.id, data.tableId))
        .limit(1)
      if (table?.isArchived)
        return NextResponse.json(
          { error: "アーカイブ済みのテーブルは編集できません" },
          { status: 403 },
        )

      if (data.baseRevision !== undefined) {
        const [latest] = await db
          .select({ id: taxiRecords.id })
          .from(taxiRecords)
          .where(eq(taxiRecords.tableId, data.tableId))
          .orderBy(desc(taxiRecords.createdAt))
          .limit(1)
        if ((latest?.id ?? null) !== data.baseRevision)
          return NextResponse.json(
            {
              error:
                "別の参加者が計算を更新しています。入力は保持しています。保存済みの内容を確認してから再試行してください。",
            },
            { status: 409 },
          )
      }
      try {
        const [inserted] = await db
          .insert(taxiRecords)
          .values({
            tableId: data.tableId,
            createdByUserId: userId,
            vehicleType: data.vehicleType,
            mode: data.mode,
            settings: data.settings,
            input: data.input,
            result,
          })
          .returning()
        return NextResponse.json({ success: true, data: inserted })
      } catch {
        console.error("Taxi record creation failed")
        return NextResponse.json(
          { error: "タクシーの割り勘を保存できませんでした。もう一度お試しください。" },
          { status: 400 },
        )
      }
    },
    userId,
  )
}

/** 会計に保存してある、いちばん新しいタクシーの割り勘。無ければ data は null。 */
export async function getTaxiRecord(userId: string, tableId: string) {
  const [member] = await db
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1)
  if (!member) {
    return NextResponse.json({ error: "このテーブルのメンバーではありません" }, { status: 403 })
  }

  const [table] = await db
    .select({ isArchived: tables.isArchived, ownerUserId: tables.ownerUserId })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1)
  if (table?.isArchived && table.ownerUserId !== userId)
    return NextResponse.json({ error: "このテーブルはアーカイブされています" }, { status: 403 })

  try {
    const [data] = await db
      .select()
      .from(taxiRecords)
      .where(eq(taxiRecords.tableId, tableId))
      .orderBy(desc(taxiRecords.createdAt))
      .limit(1)
    // 画面は保存した入力から計算し直す。AI 連携でも同じ金額になるように、ここでも計算し直す。
    return NextResponse.json({
      data: data ? { ...data, result: calculateTaxi(data) ?? data.result } : null,
    })
  } catch {
    console.error("Taxi records fetch failed")
    return NextResponse.json(
      { error: "タクシーの割り勘を読み込めませんでした。もう一度お試しください。" },
      { status: 400 },
    )
  }
}
