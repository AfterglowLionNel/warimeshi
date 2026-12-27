"use client"

import { normalizeNumber } from "@/components/layout/controls"

import { useEffect, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MENU_CATEGORY_MAX, menuItemInputSchema, type MenuItem } from "@/lib/menu/types"
import { useSendOnce } from "@/lib/hooks/use-send-once"
import { menuHeaders } from "@/lib/menu/client"
import { formatCurrency } from "@/lib/utils/format"
import { UnknownResult } from "./unknown-result"

type Draft = { id: string; name: string; price: string; category: string }

const emptyDraft = (category = ""): Draft => ({
  id: crypto.randomUUID(),
  name: "",
  price: "",
  category,
})

/** 登録されたか分からないまま閉じた商品。送った内容と、画面に出す入力。 */
function readUnfinished(key: string): { sent: string; drafts: Draft[] } | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) || "null")
    return typeof raw?.sent === "string" && Array.isArray(raw.drafts) ? raw : null
  } catch {
    return null
  }
}

/** 商品の入力を読み取る。登録できない値なら、直し方を例外で伝える。 */
function parseItem(name: string, price: string, category: string) {
  const item = menuItemInputSchema.safeParse({
    name,
    unitPrice: /^\d+$/.test(price) ? Number(price) : NaN,
    category: category.trim() || null,
  })
  if (!item.success)
    throw new Error("商品名を入力し、単価は0〜10,000,000円の整数で入力してください。")
  return item.data
}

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
  const saveKey = `wm-menu-save:${tableId}:${userId}`
  const [unfinished] = useState(() => readUnfinished(saveKey))
  const [drafts, setDrafts] = useState<Draft[]>(() => unfinished?.drafts ?? [emptyDraft()])
  const [draftBillingVersion, setDraftBillingVersion] = useState(billingVersion)
  const [editing, setEditing] = useState<
    (MenuItem & { price: string; categoryText: string }) | null
  >(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [changing, setChanging] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const running = useRef(false)
  const {
    send,
    sent,
    setSent,
    busy: adding,
    uncertain,
  } = useSendOnce(
    {
      url: `/api/tables/${tableId}/menu`,
      refused: "メニューを保存できませんでした。",
      unknown: "メニューを保存できたか確認できませんでした。同じ内容で再送できます。",
    },
    unfinished?.sent,
  )
  const busy = adding || changing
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

  useEffect(() => {
    try {
      if (sent) sessionStorage.setItem(saveKey, JSON.stringify({ sent, drafts }))
      else sessionStorage.removeItem(saveKey)
    } catch {
      /* 保存できない環境では、画面を開いている間だけ控える */
    }
  }, [saveKey, sent, drafts])

  const patchDraft = (id: string, patch: Partial<Draft>) =>
    setDrafts(rows => rows.map(row => (row.id === id ? { ...row, ...patch } : row)))
  const failText = (e: unknown, fallback: string) =>
    e instanceof Error && e.name === "Error" ? e.message : fallback

  function readDrafts() {
    if (draftBillingVersion !== billingVersion)
      throw new Error("税の設定が変更されています。最新の税区分で単価を確認してください。")
    const filled = drafts.filter(row => row.name.trim() || row.price.trim())
    if (!filled.length || filled.some(row => !row.name.trim() || !row.price.trim()))
      throw new Error("商品名と単価を入力してください。不要な行は除外できます。")
    return filled.map(row => parseItem(row.name, row.price, row.category))
  }

  async function saveDrafts() {
    if (busy) return
    setError("")
    setMessage("")
    let items: ReturnType<typeof readDrafts> = []
    try {
      // 送り直すのは前に送った内容なので、今の入力は確かめない。
      if (!sent) items = readDrafts()
    } catch (e) {
      setError((e as Error).message)
      return
    }
    const result = await send(() => ({ billingVersion, items }))
    if (!result) return
    if (!result.saved) {
      setError(result.error)
      return
    }
    try {
      // 保存の途中で閉じると、上の控えの処理はもう動かない。
      sessionStorage.removeItem(saveKey)
    } catch {
      /* 上と同じ */
    }
    const filled = drafts.filter(row => row.name.trim() || row.price.trim())
    // 続けて同じ区分の商品を足しやすいよう、最後の区分を残す。
    setDrafts([emptyDraft(filled.at(-1)?.category)])
    setMessage(`${filled.length}品をメニューに保存しました。`)
    await onChanged()
  }

  async function saveEdit(remove: boolean) {
    if (!editing || adding || running.current) return
    setError("")
    setMessage("")
    try {
      const payload = remove
        ? { id: editing.id, version: editing.version }
        : {
            id: editing.id,
            version: editing.version,
            billingVersion,
            ...parseItem(editing.name, editing.price, editing.categoryText),
          }
      running.current = true
      setChanging(true)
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
      setError(failText(e, "変更できたか確認できませんでした。登録済みの商品を確認してください。"))
    } finally {
      running.current = false
      setChanging(false)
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
        {!uncertain && draftBillingVersion !== billingVersion && (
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
          <fieldset disabled={busy || uncertain} key={row.id} className="space-y-2 border-b pb-4">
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
            {!uncertain &&
              items.some(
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
        {uncertain && (
          <UnknownResult
            explained={!!error}
            label="入力を消して商品を確認"
            title="入力した商品を消しますか？"
            detail="保存済みの商品は消えません。登録済みの商品を確認してから、足りない商品を入力してください。"
            action="入力を消す"
            disabled={busy}
            onDiscard={() => {
              setSent(undefined)
              setDrafts([emptyDraft()])
              setDraftBillingVersion(billingVersion)
              setError("")
              void onChanged()
            }}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy || uncertain || drafts.length >= 300}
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
            disabled={busy || (!uncertain && (!dirty || draftBillingVersion !== billingVersion))}
            onClick={saveDrafts}
          >
            {uncertain ? "同じ内容で再送" : "メニューに保存"}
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
