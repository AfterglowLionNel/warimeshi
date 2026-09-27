"use client"

import Image from "next/image"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { menuItemInputSchema, type MenuExtraction, type MenuImage, type MenuItem } from "@/lib/menu/types"
import { finishOperation, menuHeaders, operationId, prepareMenuImages } from "@/lib/menu/client"
import type { BillingSettings } from "@/lib/utils/billing"
import type { TableMember } from "@/lib/types/group"
import { MenuOrderRow } from "./menu-order-row"

type Draft = { id: string; name: string; price: string; note: string; needsReview: boolean; confirmed: boolean }

export function MenuWorkspace({ tableId, userId, members, billing, billingVersion, refreshTrigger, onOrderSaved }: {
  tableId: string; userId: string; members: TableMember[]; billing: BillingSettings; billingVersion: number; refreshTrigger: number; onOrderSaved: () => void
}) {
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [provider, setProvider] = useState({ name: "画像読み取り", configured: false })
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [importOpen, setImportOpen] = useState(false)
  const [images, setImages] = useState<MenuImage[]>([])
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [draftBillingVersion, setDraftBillingVersion] = useState(billingVersion)
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const [editing, setEditing] = useState<(MenuItem & { price: string; billingVersion: number }) | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const readKey = `wm-menu-read:${tableId}:${userId}`
  const saveKey = `wm-menu-save:${tableId}:${userId}`
  const importRef = useRef<HTMLDivElement>(null)

  const reload = useCallback(async () => {
    try {
      const response = await fetch(`/api/tables/${tableId}/menu`, { headers: menuHeaders(), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを取得できません。")
      setItems(result.items); setProvider(result.provider); setLoadError("")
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

  async function selectImages(files: File[]) {
    if (running.current) return
    running.current = true; setBusy(true); setError(""); setMessage("")
    try { setImages(await prepareMenuImages(files)); setDrafts([]); setDraftBillingVersion(billingVersion) }
    catch (e) { setImages([]); setError(e instanceof Error && e.name === "Error" ? e.message : "画像を開けませんでした。JPEG・PNG・WebPで選び直してください。") }
    finally { running.current = false; setBusy(false) }
  }

  async function readImages() {
    if (running.current || !images.length) return
    running.current = true; setBusy(true); setError(""); setMessage("")
    try {
      const payload = { images, billingVersion }
      const requestId = await operationId(readKey, payload)
      const response = await fetch(`/api/tables/${tableId}/menu/read`, { method: "POST", headers: menuHeaders(), body: JSON.stringify({ ...payload, requestId }), signal: AbortSignal.timeout(200_000) })
      const result = await response.json()
      if (!response.ok) { if (result.retryable) finishOperation(readKey); throw new Error(result.error || "画像を読み取れませんでした。") }
      const extraction = result as MenuExtraction & { billingVersion: number }
      setDraftBillingVersion(extraction.billingVersion)
      setDrafts(extraction.items.map(item => ({ id: crypto.randomUUID(), name: item.name, price: item.unitPrice == null ? "" : String(item.unitPrice), note: item.note,
        needsReview: item.taxMode !== billing.taxMode || !!item.note, confirmed: false,
      })))
      setMessage(extraction.items.length ? "読み取った商品名・単価を確認して、メニューに保存してください。" : "商品を読み取れませんでした。画像を選び直すか、商品を手入力してください。")
    } catch (e) { setError(e instanceof Error && e.name === "Error" ? e.message : "読み取り結果を確認できません。同じ画像で再試行すると、完了済みの結果を確認できます。") }
    finally { running.current = false; setBusy(false) }
  }

  async function saveDrafts() {
    if (running.current) return
    setError(""); setMessage("")
    try {
      if (draftBillingVersion !== billingVersion) throw new Error("税の設定が変更されています。最新の税区分で単価を確認してください。")
      if (!drafts.length || drafts.some(row => !row.price.trim() || row.needsReview && !row.confirmed)) throw new Error("価格を入力し、「単価と税区分を確認した」にチェックしてください。不要な商品は除外できます。")
      const payload = { billingVersion, items: drafts.map(row => menuItemInputSchema.parse({ name: row.name, unitPrice: Number(row.price) })) }
      running.current = true; setBusy(true)
      const requestId = await operationId(saveKey, payload)
      const response = await fetch(`/api/tables/${tableId}/menu`, { method: "POST", headers: menuHeaders(), body: JSON.stringify({ ...payload, requestId }), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを保存できませんでした。")
      finishOperation(saveKey); finishOperation(readKey)
      setDrafts([]); setImages([]); setImportOpen(false); setMessage("メニューを保存しました。名前と数量を選んで注文できます。")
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
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="menu-heading" className="text-lg font-semibold">メニューから注文</h2><Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => { setImportOpen(value => !value); setEditing(null); setError(""); if (!drafts.length) setDraftBillingVersion(billingVersion) }}>{importOpen ? "メニュー一覧へ" : "メニュー画像を追加"}</Button></div>
    <p className="text-sm text-muted-foreground">商品ごとに注文した人と数量を選びます。金額は{billing.taxMode === "excluded" ? "税抜" : "税込"}で表示しています。</p>
    {loadError && <div role="alert" className="text-sm"><p>{loadError}</p><Button type="button" variant="outline" className="min-h-11" onClick={reload}>メニューを再取得</Button></div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <p role="status" className="text-sm">{message}</p>
    {importOpen && <div ref={importRef} className="space-y-5 border-y py-5" aria-busy={busy}>
      <div className="space-y-2"><label htmlFor="menu-images" className="block font-medium">メニューの画像（3枚まで）</label><input id="menu-images" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} className="min-h-12 w-full min-w-0 text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:bg-background file:px-3" onChange={e => { if (e.target.files?.length) void selectImages(Array.from(e.target.files)) }} />
        <p className="text-sm text-muted-foreground">JPEG・PNG・WebP。画像は{provider.name}へ送信して読み取ります。元画像はこのアプリに保存しません。</p>
        {!provider.configured && <p className="text-sm">画像読み取りは準備中です。「商品を手入力」からメニューを作成できます。</p>}
      </div>
      {!!images.length && <div className="flex gap-2 overflow-x-auto">{images.map((image, index) => <a key={index} href={`data:${image.mimeType};base64,${image.dataBase64}`} target="_blank" rel="noreferrer" aria-label={`選択した画像${index + 1}を表示`}><Image unoptimized src={`data:${image.mimeType};base64,${image.dataBase64}`} alt={`選択したメニュー画像${index + 1}`} width={144} height={112} className="h-28 w-36 shrink-0 rounded object-contain" /></a>)}</div>}
      <div className="flex flex-wrap gap-2"><Button type="button" className="min-h-11" disabled={busy || !images.length || !provider.configured} onClick={readImages}>{busy ? "処理中…" : "画像を読み取る"}</Button><Button type="button" variant="outline" className="min-h-11" disabled={busy || drafts.length >= 300} onClick={() => { if (!drafts.length) setDraftBillingVersion(billingVersion); setDrafts(rows => [...rows, { id: crypto.randomUUID(), name: "", price: "", note: "", needsReview: false, confirmed: true }]) }}>商品を手入力</Button></div>
      {drafts.length > 0 && <div className="space-y-4">
        <h3 className="font-semibold">読み取り内容を確認（{billing.taxMode === "excluded" ? "税抜" : "税込"}の単価）</h3>
        {draftBillingVersion !== billingVersion && <div role="alert" className="space-y-2 text-sm"><p>税の設定が変わりました。全商品の価格を確認してください。</p><Button type="button" variant="outline" onClick={() => { setDraftBillingVersion(billingVersion); setDrafts(rows => rows.map(row => ({ ...row, needsReview: true, confirmed: false }))) }}>最新の税区分で確認する</Button></div>}
        {drafts.map((row, index) => <fieldset disabled={busy} key={row.id} className="space-y-2 border-b pb-4"><legend className="sr-only">商品{index + 1}</legend>
          <div className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 basis-40 space-y-1"><span className="text-sm">商品名</span><Input maxLength={200} value={row.name} onChange={e => patchDraft(row.id, { name: e.target.value })} className="h-11 text-base" /></label><label className="w-28 space-y-1"><span className="text-sm">単価（円）</span><Input type="number" inputMode="numeric" min={0} max={10000000} step={1} value={row.price} onChange={e => patchDraft(row.id, { price: e.target.value })} className="h-11 text-base" /></label><Button type="button" variant="ghost" className="min-h-11" aria-label={`商品${index + 1}を除外`} onClick={() => setDrafts(rows => rows.filter(value => value.id !== row.id))}>除外</Button></div>
          {row.note && <p className="text-sm">{row.note}</p>}
          {items.some(item => item.name.trim() === row.name.trim() && item.unitPrice === Number(row.price)) && <p className="text-sm">同じ名前・単価の商品が登録されています。重複が不要なら除外してください。</p>}
          {row.needsReview && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={row.confirmed} onChange={e => patchDraft(row.id, { confirmed: e.target.checked })} className="size-5 shrink-0 accent-primary" />単価と税区分を確認した</label>}
        </fieldset>)}
        <Button type="button" className="min-h-11 w-full" disabled={busy || draftBillingVersion !== billingVersion} onClick={saveDrafts}>確認した{drafts.length}品をメニューに保存</Button>
      </div>}
    </div>}
    {editing && <form className="space-y-3 border-y py-4" onSubmit={e => { e.preventDefault(); void editItem(false) }}>
      <h3 className="font-semibold">共有メニューを編集</h3><p className="text-sm text-muted-foreground">次の注文から新しい単価を使います。記録済みの注文は変わりません。</p>
      <label className="block space-y-1"><span>商品名</span><Input disabled={busy} required maxLength={200} value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></label>
      <label className="block space-y-1"><span>単価（円・{billing.taxMode === "excluded" ? "税抜" : "税込"}）</span><Input disabled={busy} required type="number" min={0} max={10000000} step={1} inputMode="numeric" value={editing.price} onChange={e => setEditing({ ...editing, price: e.target.value })} /></label>
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>変更を保存</Button><Button type="button" variant="outline" disabled={busy} onClick={() => { setEditing(null); setDeleteConfirm(false); setError("") }}>閉じる</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setDeleteConfirm(true)}>商品を削除</Button></div>
      {deleteConfirm && <div className="space-y-2 text-sm"><p>共有メニューからこの商品を削除します。</p><Button type="button" variant="destructive" disabled={busy} onClick={() => editItem(true)}>削除する</Button></div>}
    </form>}
    {loading ? <p role="status" className="text-sm">メニューを読み込んでいます…</p> : items.length === 0 ? <p className="py-3 text-sm">メニュー画像を追加すると、商品名や単価を毎回入力せず注文を記録できます。</p> : <>
      <label className="block space-y-1"><span className="text-sm">商品を探す</span><Input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} placeholder="商品名で検索" className="h-11 text-base" /></label>
      {visible.length === 0 && <p className="text-sm">一致する商品がありません。</p>}
      {visible.map(item => <MenuOrderRow key={item.id} item={item} tableId={tableId} userId={userId} members={members} billingVersion={billingVersion} taxMode={billing.taxMode} onSaved={() => { onOrderSaved(); void reload() }} onEdit={value => { setEditing({ ...value, price: String(value.unitPrice), billingVersion }); setDeleteConfirm(false); setError("") }} />)}
      {pages > 1 && <nav className="flex items-center justify-between" aria-label="メニューのページ"><Button type="button" variant="outline" className="min-h-11" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>前へ</Button><span className="text-sm">{currentPage} / {pages}</span><Button type="button" variant="outline" className="min-h-11" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>次へ</Button></nav>}
    </>}
  </section>
}
