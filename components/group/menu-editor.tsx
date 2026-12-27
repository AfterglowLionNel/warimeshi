"use client"

import { normalizeNumber } from "@/components/layout/controls"

import { useEffect, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MENU_CATEGORY_MAX, menuItemInputSchema, type MenuItem } from "@/lib/menu/types"
import { finishOperation, menuHeaders, operationId } from "@/lib/menu/client"
import { formatCurrency } from "@/lib/utils/format"

type Draft = { id: string; name: string; price: string; category: string }

/** メニューの商品を足す・直す・消す。注文の入力（タッチ注文）とは分けて、畳んだ中に置く。 */
export function MenuEditor({
  tableId,
  userId,
  items,
  categories,
  taxMode,
  billingVersion,
  onChanged,
}: {
  tableId: string
  userId: string
  items: MenuItem[]
  categories: string[]
  taxMode: "included" | "excluded"
  billingVersion: number
  onChanged: () => void | Promise<void>
}) {
  const listId = useId()
  const priceLabel = taxMode === "excluded" ? "税抜" : "税込"
  const emptyDraft = (category = ""): Draft => ({
    id: crypto.randomUUID(),
    name: "",
    price: "",
    category,
  })
  const [drafts, setDrafts] = useState<Draft[]>(() => [emptyDraft()])
  const [draftBillingVersion, setDraftBillingVersion] = useState(billingVersion)
  const [editing, setEditing] = useState<
    (MenuItem & { price: string; categoryText: string }) | null
  >(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const running = useRef(false)
  const saveKey = `wm-menu-save:${tableId}:${userId}`
  const dirty = drafts.some(row => row.name.trim() || row.price.trim())

  useEffect(() => {
    if (!dirty && !busy) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty, busy])

  const patchDraft = (id: string, patch: Partial<Draft>) =>
    setDrafts(rows => rows.map(row => (row.id === id ? { ...row, ...patch } : row)))
  const failText = (e: unknown, fallback: string) =>
    e instanceof Error && e.name === "Error" ? e.message : fallback

  async function saveDrafts() {
    if (running.current) return
    setError("")
    setMessage("")
    try {
      if (draftBillingVersion !== billingVersion)
        throw new Error("税の設定が変更されています。最新の税区分で単価を確認してください。")
      const filled = drafts.filter(row => row.name.trim() || row.price.trim())
      if (!filled.length || filled.some(row => !row.name.trim() || !row.price.trim()))
        throw new Error("商品名と単価を入力してください。不要な行は除外できます。")
      const payload = {
        billingVersion,
        items: filled.map(row =>
          menuItemInputSchema.parse({
            name: row.name,
            unitPrice: /^\d+$/.test(row.price) ? Number(row.price) : NaN,
            ...(row.category.trim() ? { category: row.category } : {}),
          }),
        ),
      }
      running.current = true
      setBusy(true)
      const requestId = await operationId(saveKey, payload)
      const response = await fetch(`/api/tables/${tableId}/menu`, {
        method: "POST",
        headers: menuHeaders(),
        body: JSON.stringify({ ...payload, requestId }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを保存できませんでした。")
      finishOperation(saveKey)
      // 続けて同じ区分の商品を足しやすいよう、最後の区分を残す。
      setDrafts([emptyDraft(filled[filled.length - 1].category)])
      setMessage(`${filled.length}品をメニューに保存しました。`)
      await onChanged()
    } catch (e) {
      setError(
        failText(
          e,
          "商品名と整数円の単価を確認してください。通信に失敗した場合は同じ内容で再試行できます。",
        ),
      )
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  async function saveEdit(remove: boolean) {
    if (!editing || running.current) return
    setError("")
    setMessage("")
    try {
      const payload = remove
        ? { id: editing.id, version: editing.version }
        : {
            id: editing.id,
            version: editing.version,
            billingVersion,
            ...menuItemInputSchema.parse({
              name: editing.name,
              unitPrice: /^\d+$/.test(editing.price) ? Number(editing.price) : NaN,
              category: editing.categoryText.trim() || null,
            }),
          }
      running.current = true
      setBusy(true)
      const response = await fetch(`/api/tables/${tableId}/menu`, {
        method: remove ? "DELETE" : "PATCH",
        headers: menuHeaders(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを変更できませんでした。")
      setEditing(null)
      setDeleteConfirm(false)
      setMessage(
        remove
          ? "メニューから商品を削除しました。記録済みの注文は残ります。"
          : "メニューを変更しました。記録済みの注文金額は変わりません。",
      )
      await onChanged()
    } catch (e) {
      setError(
        failText(
          e,
          "商品名と整数円の単価を確認してください。保存結果が不明な場合は最新のメニューを確認してください。",
        ),
      )
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5" aria-busy={busy}>
      <datalist id={listId}>
        {categories.map(name => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p role="status" className="text-sm">
        {message}
      </p>

      <section className="space-y-3">
        <h3 className="font-semibold">商品を追加（{priceLabel}の単価）</h3>
        {draftBillingVersion !== billingVersion && (
          <div role="alert" className="space-y-2 text-sm">
            <p>税の設定が変わりました。全商品の単価を確認してください。</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDraftBillingVersion(billingVersion)}
            >
              確認した
            </Button>
          </div>
        )}
        {drafts.map((row, index) => (
          <fieldset disabled={busy} key={row.id} className="space-y-2 border-b pb-4">
            <legend className="sr-only">商品{index + 1}</legend>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 basis-40 space-y-1">
                <span className="text-sm">商品名</span>
                <Input
                  maxLength={200}
                  value={row.name}
                  onChange={e => patchDraft(row.id, { name: e.target.value })}
                  className="h-11 text-base"
                />
              </label>
              <label className="w-28 space-y-1">
                <span className="text-sm">単価（円）</span>
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  value={row.price}
                  onChange={e => patchDraft(row.id, { price: normalizeNumber(e.target.value) })}
                  className="h-11 text-base"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 space-y-1">
                <span className="text-sm">区分（任意。例: 飲み物）</span>
                <Input
                  list={listId}
                  maxLength={MENU_CATEGORY_MAX}
                  value={row.category}
                  onChange={e => patchDraft(row.id, { category: e.target.value })}
                  className="h-11 text-base"
                />
              </label>
              {drafts.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  aria-label={`商品${index + 1}を除外`}
                  onClick={() => setDrafts(rows => rows.filter(value => value.id !== row.id))}
                >
                  除外
                </Button>
              )}
            </div>
            {items.some(
              item =>
                item.name.trim() === row.name.trim() &&
                item.unitPrice === Number(row.price) &&
                row.price !== "",
            ) && (
              <p className="text-sm">
                同じ名前・単価の商品が登録されています。重複が不要なら除外してください。
              </p>
            )}
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy || drafts.length >= 300}
            onClick={() => {
              if (!dirty) setDraftBillingVersion(billingVersion)
              setDrafts(rows => [...rows, emptyDraft(rows[rows.length - 1]?.category ?? "")])
            }}
          >
            もう1品追加
          </Button>
          <Button
            type="button"
            className="min-h-11 flex-1"
            disabled={busy || !dirty || draftBillingVersion !== billingVersion}
            onClick={saveDrafts}
          >
            メニューに保存
          </Button>
        </div>
      </section>

      {items.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">登録済みの商品（{items.length}品）</h3>
          <p className="text-sm text-muted-foreground">
            直しても、記録済みの注文の金額は変わりません。
          </p>
          <ul className="divide-y rounded-lg border">
            {items.map(item => (
              <li key={item.id} className="px-3 py-2">
                {editing?.id === item.id ? (
                  <form
                    className="space-y-3 py-1"
                    onSubmit={e => {
                      e.preventDefault()
                      void saveEdit(false)
                    }}
                  >
                    <label className="block space-y-1">
                      <span className="text-sm">商品名</span>
                      <Input
                        disabled={busy}
                        required
                        maxLength={200}
                        value={editing.name}
                        onChange={e => setEditing({ ...editing, name: e.target.value })}
                        className="h-11 text-base"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <label className="w-28 space-y-1">
                        <span className="text-sm">単価（円・{priceLabel}）</span>
                        <Input
                          disabled={busy}
                          required
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="off"
                          value={editing.price}
                          onChange={e =>
                            setEditing({ ...editing, price: normalizeNumber(e.target.value) })
                          }
                          className="h-11 text-base"
                        />
                      </label>
                      <label className="min-w-0 flex-1 space-y-1">
                        <span className="text-sm">区分（任意）</span>
                        <Input
                          disabled={busy}
                          list={listId}
                          maxLength={MENU_CATEGORY_MAX}
                          value={editing.categoryText}
                          onChange={e => setEditing({ ...editing, categoryText: e.target.value })}
                          className="h-11 text-base"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" className="min-h-11" disabled={busy}>
                        変更を保存
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={busy}
                        onClick={() => {
                          setEditing(null)
                          setDeleteConfirm(false)
                          setError("")
                        }}
                      >
                        閉じる
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11"
                        disabled={busy}
                        onClick={() => setDeleteConfirm(true)}
                      >
                        商品を削除
                      </Button>
                    </div>
                    {deleteConfirm && (
                      <div className="space-y-2 text-sm">
                        <p>メニューからこの商品を削除します。</p>
                        <Button
                          type="button"
                          variant="destructive"
                          className="min-h-11"
                          disabled={busy}
                          onClick={() => saveEdit(true)}
                        >
                          削除する
                        </Button>
                      </div>
                    )}
                  </form>
                ) : (
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-[14px] font-medium">{item.name}</div>
                      <div className="wm-meta mt-0.5">
                        {item.category || "区分なし"} · {formatCurrency(item.unitPrice)}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 shrink-0"
                      disabled={busy}
                      onClick={() => {
                        setEditing({
                          ...item,
                          price: String(item.unitPrice),
                          categoryText: item.category ?? "",
                        })
                        setDeleteConfirm(false)
                        setError("")
                      }}
                    >
                      編集
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
