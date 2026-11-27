"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { menuItemInputSchema, type MenuItem } from "@/lib/menu/types"
import { finishOperation, menuHeaders, operationId } from "@/lib/menu/client"
import type { BillingSettings } from "@/lib/utils/billing"
import type { TableMember } from "@/lib/types/group"
import { MenuOrderRow } from "./menu-order-row"

type Draft = { id: string; name: string; price: string }
const emptyDraft = (): Draft => ({ id: crypto.randomUUID(), name: "", price: "" })

export function MenuWorkspace({ tableId, userId, members, billing, billingVersion, refreshTrigger, onOrderSaved }: {
  tableId: string; userId: string; members: TableMember[]; billing: BillingSettings; billingVersion: number; refreshTrigger: number; onOrderSaved: () => void
}) {
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [importOpen, setImportOpen] = useState(false)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [draftBillingVersion, setDraftBillingVersion] = useState(billingVersion)
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const [editing, setEditing] = useState<(MenuItem & { price: string; billingVersion: number }) | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const saveKey = `wm-menu-save:${tableId}:${userId}`
  const importRef = useRef<HTMLDivElement>(null)

  const reload = useCallback(async () => {
    try {
      const response = await fetch(`/api/tables/${tableId}/menu`, { headers: menuHeaders(), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを取得できません。")
      setItems(result.items); setLoadError("")
    } catch (e) { setLoadError(e instanceof Error && e.name === "Error" ? e.message : "メニューを取得できません。再試行してください。") }
    finally { setLoading(false) }
  }, [tableId])
  useEffect(() => { void reload() }, [reload, refreshTrigger])
  useEffect(() => {
    if (!drafts.length && !busy) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [drafts.length, busy])

  async function saveDrafts() {
    if (running.current) return
    setError(""); setMessage("")
    try {
      if (draftBillingVersion !== billingVersion) throw new Error("税の設定が変更されています。最新の税区分で単価を確認してください。")
      if (!drafts.length || drafts.some(row => !row.name.trim() || !row.price.trim())) throw new Error("商品名と単価を入力してください。不要な行は除外できます。")
      const payload = { billingVersion, items: drafts.map(row => menuItemInputSchema.parse({ name: row.name, unitPrice: Number(row.price) })) }
      running.current = true; setBusy(true)
      const requestId = await operationId(saveKey, payload)
      const response = await fetch(`/api/tables/${tableId}/menu`, { method: "POST", headers: menuHeaders(), body: JSON.stringify({ ...payload, requestId }), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを保存できませんでした。")
      finishOperation(saveKey)
      setDrafts([]); setImportOpen(false); setMessage("メニューを保存しました。名前と数量を選んで注文できます。")
      await reload()
    } catch (e) { setError(e instanceof Error && e.name === "Error" ? e.message : "商品名と整数円の単価を確認してください。通信に失敗した場合は同じ内容で再試行できます。") }
    finally { running.current = false; setBusy(false) }
  }

  async function editItem(remove: boolean) {
    if (!editing || running.current) return
    setError("")
    try {
      const payload = remove ? { id: editing.id, version: editing.version } : { id: editing.id, version: editing.version, billingVersion: editing.billingVersion, ...menuItemInputSchema.parse({ name: editing.name, unitPrice: editing.price.trim() ? Number(editing.price) : NaN }) }
      running.current = true; setBusy(true)
      const response = await fetch(`/api/tables/${tableId}/menu`, { method: remove ? "DELETE" : "PATCH", headers: menuHeaders(), body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを変更できませんでした。")
      setEditing(null); setDeleteConfirm(false); setMessage(remove ? "メニューから商品を削除しました。記録済みの注文は残ります。" : "メニューを変更しました。記録済みの注文金額は変わりません。")
      await reload()
    } catch (e) { setError(e instanceof Error && e.name === "Error" ? e.message : "商品名と整数円の単価を確認してください。保存結果が不明な場合は最新のメニューを確認してください。") }
    finally { running.current = false; setBusy(false) }
  }

  const matches = items.filter(item => item.name.normalize("NFKC").toLowerCase().includes(query.normalize("NFKC").toLowerCase()))
  const pages = Math.max(1, Math.ceil(matches.length / 10))
  const currentPage = Math.min(page, pages)
  const visible = matches.slice((currentPage - 1) * 10, currentPage * 10)
  const patchDraft = (id: string, patch: Partial<Draft>) => setDrafts(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row))

  return <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="menu-heading">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="menu-heading" className="text-lg font-semibold">メニューから注文</h2><Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => { setImportOpen(value => !value); setEditing(null); setError(""); if (!drafts.length) { setDraftBillingVersion(billingVersion); setDrafts([emptyDraft()]) } }}>{importOpen ? "メニュー一覧へ" : "商品を追加"}</Button></div>
    <p className="text-sm text-muted-foreground">商品ごとに注文した人と数量を選びます。金額は{billing.taxMode === "excluded" ? "税抜" : "税込"}で表示しています。</p>
    {loadError && <div role="alert" className="text-sm"><p>{loadError}</p><Button type="button" variant="outline" className="min-h-11" onClick={reload}>メニューを再取得</Button></div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <p role="status" className="text-sm">{message}</p>
    {importOpen && <div ref={importRef} className="space-y-4 border-y py-5" aria-busy={busy}>
      <h3 className="font-semibold">追加する商品（{billing.taxMode === "excluded" ? "税抜" : "税込"}の単価）</h3>
      {draftBillingVersion !== billingVersion && <div role="alert" className="space-y-2 text-sm"><p>税の設定が変わりました。全商品の単価を確認してください。</p><Button type="button" variant="outline" onClick={() => setDraftBillingVersion(billingVersion)}>確認した</Button></div>}
      {drafts.map((row, index) => <fieldset disabled={busy} key={row.id} className="space-y-2 border-b pb-4"><legend className="sr-only">商品{index + 1}</legend>
        <div className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 basis-40 space-y-1"><span className="text-sm">商品名</span><Input maxLength={200} value={row.name} onChange={e => patchDraft(row.id, { name: e.target.value })} className="h-11 text-base" /></label><label className="w-28 space-y-1"><span className="text-sm">単価（円）</span><Input type="number" inputMode="numeric" min={0} max={10000000} step={1} value={row.price} onChange={e => patchDraft(row.id, { price: e.target.value })} className="h-11 text-base" /></label><Button type="button" variant="ghost" className="min-h-11" aria-label={`商品${index + 1}を除外`} onClick={() => setDrafts(rows => rows.filter(value => value.id !== row.id))}>除外</Button></div>
        {items.some(item => item.name.trim() === row.name.trim() && item.unitPrice === Number(row.price)) && <p className="text-sm">同じ名前・単価の商品が登録されています。重複が不要なら除外してください。</p>}
      </fieldset>)}
      <Button type="button" variant="outline" className="min-h-11" disabled={busy || drafts.length >= 300} onClick={() => { if (!drafts.length) setDraftBillingVersion(billingVersion); setDrafts(rows => [...rows, emptyDraft()]) }}>もう1品追加</Button>
      {drafts.length > 0 && <Button type="button" className="min-h-11 w-full" disabled={busy || draftBillingVersion !== billingVersion} onClick={saveDrafts}>{drafts.length}品をメニューに保存</Button>}
    </div>}
    {editing && <form className="space-y-3 border-y py-4" onSubmit={e => { e.preventDefault(); void editItem(false) }}>
      <h3 className="font-semibold">共有メニューを編集</h3><p className="text-sm text-muted-foreground">次の注文から新しい単価を使います。記録済みの注文は変わりません。</p>
      <label className="block space-y-1"><span>商品名</span><Input disabled={busy} required maxLength={200} value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></label>
      <label className="block space-y-1"><span>単価（円・{billing.taxMode === "excluded" ? "税抜" : "税込"}）</span><Input disabled={busy} required type="number" min={0} max={10000000} step={1} inputMode="numeric" value={editing.price} onChange={e => setEditing({ ...editing, price: e.target.value })} /></label>
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>変更を保存</Button><Button type="button" variant="outline" disabled={busy} onClick={() => { setEditing(null); setDeleteConfirm(false); setError("") }}>閉じる</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setDeleteConfirm(true)}>商品を削除</Button></div>
      {deleteConfirm && <div className="space-y-2 text-sm"><p>共有メニューからこの商品を削除します。</p><Button type="button" variant="destructive" disabled={busy} onClick={() => editItem(true)}>削除する</Button></div>}
    </form>}
    {loading ? <p role="status" className="text-sm">メニューを読み込んでいます…</p> : items.length === 0 ? <p className="py-3 text-sm">「商品を追加」でメニューを登録すると、商品名や単価を毎回入力せずに注文を記録できます。</p> : <>
      <label className="block space-y-1"><span className="text-sm">商品を探す</span><Input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} placeholder="商品名で検索" className="h-11 text-base" /></label>
      {visible.length === 0 && <p className="text-sm">一致する商品がありません。</p>}
      {visible.map(item => <MenuOrderRow key={item.id} item={item} tableId={tableId} userId={userId} members={members} billingVersion={billingVersion} taxMode={billing.taxMode} onSaved={() => { onOrderSaved(); void reload() }} onEdit={value => { setEditing({ ...value, price: String(value.unitPrice), billingVersion }); setDeleteConfirm(false); setError("") }} />)}
      {pages > 1 && <nav className="flex items-center justify-between" aria-label="メニューのページ"><Button type="button" variant="outline" className="min-h-11" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>前へ</Button><span className="text-sm">{currentPage} / {pages}</span><Button type="button" variant="outline" className="min-h-11" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>次へ</Button></nav>}
    </>}
  </section>
}
