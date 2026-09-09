"use client"

import type React from "react"
import { useState, useMemo, useEffect, useRef } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useSoloSession } from "@/lib/hooks/use-solo-session"
import { formatCurrency } from "@/lib/utils/format"
import { searchKey } from "@/lib/utils/search"
import type { SoloOrder, SortField, SortDirection } from "@/lib/types/solo"
import type { SoloOrderChanges } from "@/lib/utils/solo-order"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  ArrowLeft,
  Plus,
  Trash2,
  ArrowUpDown,
  History,
  Search,
  Loader2,
  MoreHorizontal,
  Calculator,
  Pencil,
} from "lucide-react"

const ITEMS_PER_PAGE = 10

type Tab = "orders" | "split" | "memo"

export default function SoloSessionPage() {
  const params = useParams()
  const sessionId = params.sessionId as string
  const { session, isLoading, storageError, reload, addOrder, updateOrder, deleteOrder, clearAllOrders, updateMemo } = useSoloSession(sessionId)

  const [tab, setTab] = useState<Tab>("orders")

  // form
  const [addOrderOpen, setAddOrderOpen] = useState(false)
  const [editingOrder, setEditingOrder] = useState<SoloOrder | null>(null)
  const orderReturnFocus = useRef<HTMLButtonElement | null>(null)
  const addOrderButton = useRef<HTMLButtonElement>(null)
  const orderEditButtons = useRef(new Map<string, HTMLButtonElement>())
  const [itemName, setItemName] = useState("")
  const [unitPrice, setUnitPrice] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)
  const submitBusy = useRef(false)

  // filter / sort
  const [searchQuery, setSearchQuery] = useState("")
  const [sortField, setSortField] = useState<SortField>("createdAt")
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc")
  const [currentPage, setCurrentPage] = useState(1)

  // split
  const [splitCount, setSplitCount] = useState("4")

  const [memoDraft, setMemoDraft] = useState("")
  const [memoStatus, setMemoStatus] = useState<"idle" | "saving" | "saved">("idle")
  const storedMemo = session?.memo
  useEffect(() => { setMemoDraft(storedMemo ?? "") }, [storedMemo])
  const saveMemoDraft = (value: string) => {
    setMemoDraft(value)
    setMemoStatus(updateMemo(value) ? "saved" : "idle")
  }

  // clear confirm
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)

  const orderPrice = Number(unitPrice)
  const orderQuantity = Number(quantity)
  const orderNumbersValid = /^\d+$/.test(unitPrice.trim()) && /^\d+$/.test(quantity.trim()) && Number.isInteger(orderPrice) && orderPrice >= 0 && orderPrice <= 10_000_000 && Number.isInteger(orderQuantity) && orderQuantity >= 1 && orderQuantity <= 10000 && orderPrice * orderQuantity <= 100_000_000

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitBusy.current) return
    const price = orderPrice
    const qty = orderQuantity
    if (!orderNumbersValid) {
      setOrderError("単価は0〜1,000万円、数量は1〜10,000の整数、1品の合計は1億円以内で入力してください。")
      return
    }
    submitBusy.current = true
    setIsSubmitting(true)
    setOrderError(null)
    try {
      const values = { itemName: itemName.trim(), unitPrice: price, quantity: qty }
      if (editingOrder) {
        const updates: SoloOrderChanges = {}
        if (values.itemName !== editingOrder.itemName) updates.itemName = values.itemName
        if (price !== editingOrder.unitPrice) updates.unitPrice = price
        if (qty !== editingOrder.quantity) updates.quantity = qty
        if (!await updateOrder(editingOrder.id, updates, editingOrder)) return
      } else if (!await addOrder(values)) return
      setItemName("")
      setUnitPrice("")
      setQuantity("1")
      setAddOrderOpen(false)
    } finally { submitBusy.current = false; setIsSubmitting(false) }
  }

  const processedOrders = useMemo(() => {
    if (!session) return []
    let orders = [...session.orders]
    if (searchQuery) {
      const q = searchKey(searchQuery)
      orders = orders.filter((o) => searchKey(o.itemName).includes(q))
    }
    orders.sort((a, b) => {
      let c = 0
      switch (sortField) {
        case "itemName":
          c = a.itemName.localeCompare(b.itemName, "ja")
          break
        case "unitPrice":
          c = a.unitPrice - b.unitPrice
          break
        case "quantity":
          c = a.quantity - b.quantity
          break
        case "createdAt":
        default:
          c = a.createdAt - b.createdAt
      }
      return sortDirection === "asc" ? c : -c
    })
    return orders
  }, [session, searchQuery, sortField, sortDirection])

  const totalPages = Math.ceil(processedOrders.length / ITEMS_PER_PAGE)
  const visiblePage = Math.min(currentPage, Math.max(1, totalPages))
  const paginatedOrders = processedOrders.slice(
    (visiblePage - 1) * ITEMS_PER_PAGE,
    visiblePage * ITEMS_PER_PAGE,
  )

  const totals = useMemo(() => {
    if (!session) return { quantity: 0, amount: 0, count: 0 }
    const t = session.orders.reduce(
      (acc, o) => ({ quantity: acc.quantity + o.quantity, amount: acc.amount + o.lineTotal }),
      { quantity: 0, amount: 0 },
    )
    return { ...t, count: session.orders.length }
  }, [session])

  const splitValid = /^\d+$/.test(splitCount.trim()) && Number.isInteger(Number(splitCount)) && Number(splitCount) >= 1 && Number(splitCount) <= 99
  const splitN = splitValid ? Number(splitCount) : null
  const splitAmount = splitN === null ? null : Math.floor(totals.amount / splitN)
  const splitRemainder = splitN === null ? 0 : totals.amount % splitN

  const dateLabel = useMemo(() => {
    if (!session) return ""
    const d = new Date(session.createdAt)
    const days = ["日", "月", "火", "水", "木", "金", "土"]
    return `${d.getMonth() + 1}/${d.getDate()} (${days[d.getDay()]}) の記録`
  }, [session])

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <main className="min-h-screen bg-background pb-36">
      <div className="mx-auto w-full max-w-md px-4 pt-5">
        {storageError && <div role="alert" className="mb-4 space-y-2 text-sm text-destructive"><p>{storageError}</p><Button variant="outline" onClick={reload}>再読み込み</Button></div>}
        {/* header */}
        <div className="flex items-center gap-2">
          <Link
            href="/solo"
            aria-label="戻る"
            className="-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-foreground hover:bg-[var(--wm-surface)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex-1">
            <div className="text-[12px] text-[var(--wm-ink-3)]">ソロモード · 自動保存</div>
            <h1 className="mt-0.5 text-[18px] font-semibold leading-tight">{dateLabel || "注文の記録"}</h1>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                aria-label="メニュー"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--wm-ink-2)] hover:bg-[var(--wm-surface)]"
              >
                <MoreHorizontal className="h-5 w-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href="/solo/history">
                  <History className="mr-2 h-4 w-4" />
                  履歴を見る
                </Link>
              </DropdownMenuItem>
              {totals.count > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => setConfirmClearOpen(true)}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    全削除
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* dark total card */}
        <div className="mt-4 rounded-2xl p-5" style={{ background: "var(--wm-ink)", color: "#fff" }}>
          <div className="text-[11px] font-semibold tracking-[.1em] opacity-60">合計金額</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[13px] opacity-70">¥</span>
            <span className="wm-num min-w-0 break-words text-[clamp(1.5rem,9vw,2.375rem)] font-bold leading-none tracking-tight">
              {totals.amount.toLocaleString()}
            </span>
          </div>
          <div className="mt-3.5 flex items-center gap-4 text-[12px] opacity-80">
            <span>
              <span className="wm-num font-semibold">{totals.count}</span> 品
            </span>
            <span>
              <span className="wm-num font-semibold">{totals.quantity}</span> 個
            </span>
            <span className="ml-auto inline-flex items-center gap-1">
              <Calculator className="h-3 w-3" />
              {splitN === null ? "人数を確認" : `${splitN}人で割り勘`}
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between rounded-[10px] bg-white/[0.06] p-3">
            {splitAmount === null ? <span className="text-sm">人数を1〜99の整数で入力してください。</span> : <>
              <span className="text-[12px] opacity-70">1人あたり</span>
              <span className="wm-num text-[22px] font-bold">¥{splitAmount.toLocaleString()}{splitRemainder > 0 && <span className="block text-sm font-normal">うち{splitRemainder}人は +1円</span>}</span>
            </>}
          </div>
        </div>

        {/* tabs */}
        <div className="mt-4">
          <div className="wm-tabs">
            <button
              className={`wm-tab ${tab === "orders" ? "is-active" : ""}`}
              onClick={() => setTab("orders")}
              aria-pressed={tab === "orders"}
            >
              注文 ({totals.count})
            </button>
            <button
              className={`wm-tab ${tab === "split" ? "is-active" : ""}`}
              onClick={() => setTab("split")}
              aria-pressed={tab === "split"}
            >
              割り勘
            </button>
            <button
              className={`wm-tab ${tab === "memo" ? "is-active" : ""}`}
              onClick={() => setTab("memo")}
              aria-pressed={tab === "memo"}
            >
              メモ
            </button>
          </div>
        </div>

        {/* tab content */}
        {tab === "orders" && (
          <div className="mt-3">
            {/* sort/search row (compact) */}
            {totals.count > 0 && (
              <div className="mb-2 flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--wm-ink-3)]" />
                  <Input aria-label="注文を検索"
                    placeholder="検索"
                    className="h-9 pl-8 text-[13px]"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      setCurrentPage(1)
                    }}
                  />
                </div>
                <Select
                  value={sortField}
                  onValueChange={(v) => {
                    setSortField(v as SortField)
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger aria-label="注文の並び順" className="h-9 w-[110px] text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="createdAt">登録順</SelectItem>
                    <SelectItem value="itemName">商品名</SelectItem>
                    <SelectItem value="unitPrice">金額</SelectItem>
                    <SelectItem value="quantity">数量</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 bg-card"
                  onClick={() => setSortDirection((d) => (d === "asc" ? "desc" : "asc"))}
                  aria-label={sortDirection === "asc" ? "昇順" : "降順"}
                >
                  <ArrowUpDown className="h-4 w-4" />
                </Button>
              </div>
            )}

            {paginatedOrders.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[var(--wm-line-strong)] bg-[var(--wm-surface)]/40 px-4 py-10 text-center">
                <div className="text-[14px] font-medium text-foreground">
                  {searchQuery ? "検索結果がありません" : "まだ注文がありません"}
                </div>
                <div className="mt-1 text-[12px] text-[var(--wm-ink-3)]">
                  {searchQuery ? "商品名の一部で検索するか、検索を解除してください" : "右下の「+ 注文を追加」から登録できます"}
                </div>
                {searchQuery && <Button type="button" variant="outline" className="mt-3" onClick={() => { setSearchQuery(""); setCurrentPage(1) }}>検索を解除</Button>}
              </div>
            ) : (
              <div className="overflow-hidden rounded-[14px] border border-[var(--wm-line)] bg-card">
                {paginatedOrders.map((order, i) => (
                  <div
                    key={order.id}
                    className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 min-[480px]:grid-cols-[minmax(0,1fr)_auto_auto] ${i ? "border-t border-[var(--wm-line)]" : ""}`}
                  >
                    <button
                      type="button"
                      ref={(element) => {
                        if (element) orderEditButtons.current.set(order.id, element)
                        else orderEditButtons.current.delete(order.id)
                      }}
                      className="col-start-1 row-start-1 min-w-0 rounded-lg py-1 text-left hover:bg-[var(--wm-surface)]"
                      aria-label={`${order.itemName || "名称未入力の注文"}を編集`}
                      aria-describedby={`solo-order-details-${order.id}`}
                      onClick={(event) => {
                        orderReturnFocus.current = event.currentTarget
                        setEditingOrder(order)
                        setItemName(order.itemName)
                        setUnitPrice(String(order.unitPrice))
                        setQuantity(String(order.quantity))
                        setOrderError(null)
                        setAddOrderOpen(true)
                      }}
                    >
                      <div className="flex items-start gap-1.5 text-[14.5px] font-medium">
                        <span className="min-w-0 break-words">
                          {order.itemName || <span className="text-[var(--wm-ink-3)]">(名称なし)</span>}
                        </span>
                        <Pencil className="mt-1 h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </div>
                      <div id={`solo-order-details-${order.id}`} className="wm-num mt-0.5 text-[12px] text-[var(--wm-ink-3)]">
                        ¥{order.unitPrice.toLocaleString()} × {order.quantity}
                      </div>
                    </button>
                    <span className="wm-num col-start-1 row-start-2 min-w-0 break-words text-[14px] font-semibold min-[480px]:col-start-2 min-[480px]:row-start-1 min-[480px]:text-right">
                      {formatCurrency(order.lineTotal)}
                    </span>
                    <button
                      className="col-start-2 row-start-1 row-span-2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--wm-ink-3)] transition hover:bg-[var(--wm-surface)] hover:text-destructive min-[480px]:col-start-3 min-[480px]:row-span-1"
                      onClick={async (event) => {
                        const trigger = event.currentTarget
                        const nextId = paginatedOrders[i + 1]?.id ?? paginatedOrders[i - 1]?.id
                        if (!await deleteOrder(order.id)) return
                        requestAnimationFrame(() => {
                          if (document.activeElement !== document.body && document.activeElement !== trigger) return
                          const next = nextId ? orderEditButtons.current.get(nextId) : undefined
                          const target = next ?? orderEditButtons.current.values().next().value ?? addOrderButton.current
                          target?.focus()
                        })
                      }}
                      aria-label={`${order.itemName || "名称未入力の注文"}を削除`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-card"
                  disabled={visiblePage === 1}
                  onClick={() => setCurrentPage(Math.max(1, visiblePage - 1))}
                >
                  前へ
                </Button>
                <span className="wm-num text-[13px] text-[var(--wm-ink-2)]">
                  {visiblePage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-card"
                  disabled={visiblePage === totalPages}
                  onClick={() => setCurrentPage(Math.min(totalPages, visiblePage + 1))}
                >
                  次へ
                </Button>
              </div>
            )}
          </div>
        )}

        {tab === "split" && (
          <div className="mt-3 wm-card p-5">
            <label htmlFor="splitCount" className="text-[12px] font-semibold text-[var(--wm-ink-2)]">
              人数
            </label>
            <div className="mt-2 flex items-center gap-3">
              <Input
                id="splitCount"
                aria-invalid={!splitValid}
                aria-describedby={!splitValid ? "solo-split-error" : undefined}
                type="text"
                inputMode="numeric"
                className="wm-num h-11 w-28 text-center text-lg font-semibold"
                value={splitCount}
                onChange={(e) => setSplitCount(e.target.value)}
              />
              <span className="text-[var(--wm-ink-2)]">人で割る</span>
            </div>
            {splitAmount !== null ? <div className="mt-4 rounded-[12px] bg-[var(--wm-accent-soft)] p-4">
              <div className="text-[11px] font-semibold text-[var(--wm-accent-pressed)]">
                1人あたり
              </div>
              <div className="wm-num mt-1 text-[28px] font-bold text-[var(--wm-accent-pressed)]">
                {formatCurrency(splitAmount)}{splitRemainder > 0 && <span className="block text-sm font-normal">うち{splitRemainder}人は +1円</span>}
              </div>
            </div> : <p id="solo-split-error" role="alert" className="mt-3 text-sm text-destructive">人数は1〜99の整数で入力してください。</p>}
            <div className="mt-3 grid grid-cols-2 gap-3 text-[13px]">
              <div className="rounded-[10px] bg-[var(--wm-surface)] p-3">
                <div className="text-[11px] text-[var(--wm-ink-3)]">合計</div>
                <div className="wm-num mt-0.5 font-semibold">{formatCurrency(totals.amount)}</div>
              </div>
              <div className="rounded-[10px] bg-[var(--wm-surface)] p-3">
                <div className="text-[11px] text-[var(--wm-ink-3)]">注文数</div>
                <div className="wm-num mt-0.5 font-semibold">{totals.count} 品 / {totals.quantity} 個</div>
              </div>
            </div>
          </div>
        )}

        {tab === "memo" && (
          <div className="mt-3">
            <div className="wm-card p-4">
              <div className="mb-2 flex items-center justify-between">
                <label htmlFor="memo" className="text-[12px] font-semibold text-[var(--wm-ink-2)]">
                  メモ
                </label>
                <span
                  className={`text-[11px] transition-opacity ${
                    memoStatus === "idle" ? "opacity-0" : "opacity-100"
                  }`}
                  style={{ color: memoStatus === "saved" ? "var(--wm-success)" : "var(--wm-ink-3)" }}
                  aria-live="polite"
                >
                  {memoStatus === "saving" && "保存中…"}
                  {memoStatus === "saved" && "✓ 保存しました"}
                </span>
              </div>
              <textarea
                id="memo"
                value={memoDraft}
                onChange={(e) => saveMemoDraft(e.target.value)}
                placeholder="お店の名前、参加メンバー、合意した割り勘ルールなどを自由に記録できます"
                rows={10}
                className="w-full resize-none rounded-[10px] border border-[var(--wm-line)] bg-card px-3 py-2.5 text-[14px] leading-relaxed text-foreground outline-none transition focus:border-[var(--wm-ink)] focus:ring-2 focus:ring-[var(--wm-accent-soft)]"
              />
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--wm-ink-3)]">
                <span>自動保存 · 端末内のみに保存</span>
                <span className="wm-num">{memoDraft.length} 文字</span>
              </div>
            </div>

            {/* よく使うテンプレ */}
            <div className="mt-3 wm-card p-4">
              <div className="mb-2 text-[11px] font-bold tracking-[.08em] text-[var(--wm-ink-3)]">
                定型文を挿入
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "お店", text: "お店：" },
                  { label: "日時", text: "日時：" },
                  { label: "参加者", text: "参加者：" },
                  { label: "幹事", text: "幹事：" },
                  { label: "支払い方法", text: "支払い方法：" },
                ].map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => {
                      const prefix = memoDraft.length === 0 || memoDraft.endsWith("\n") ? "" : "\n"
                      saveMemoDraft(memoDraft + prefix + t.text)
                    }}
                    className="rounded-full border border-[var(--wm-line-strong)] bg-card px-3 py-1 text-[12px] font-medium text-[var(--wm-ink-2)] transition hover:bg-[var(--wm-surface)]"
                  >
                    + {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* フローティング「+ 注文を追加」CTA (注文タブのみ表示) */}
      {tab === "orders" && (
        <button
          ref={addOrderButton}
          type="button"
          onClick={(event) => {
            orderReturnFocus.current = event.currentTarget
            if (editingOrder) { setItemName(""); setUnitPrice(""); setQuantity("1") }
            setEditingOrder(null)
            setOrderError(null)
            setAddOrderOpen(true)
          }}
          aria-label="注文を追加"
          className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+84px)] z-50 inline-flex items-center gap-1.5 rounded-full bg-[var(--wm-accent)] px-5 py-3.5 text-[14px] font-semibold text-white transition hover:bg-[var(--wm-accent-pressed)] active:scale-95 md:bottom-6"
          style={{ boxShadow: "0 8px 22px rgba(200, 85, 61, 0.32)" }}
        >
          <Plus className="h-4 w-4" />
          注文を追加
        </button>
      )}

      {/* 注文追加 Dialog */}
      <Dialog open={addOrderOpen} onOpenChange={setAddOrderOpen}>
        <DialogContent className="max-w-md" onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = orderReturnFocus.current
          if (target?.isConnected) target.focus()
          else addOrderButton.current?.focus()
        }}>
          <DialogHeader>
            <DialogTitle>{editingOrder ? "注文を編集" : "注文を追加"}</DialogTitle>
            <DialogDescription>{editingOrder ? "商品名・金額・数量を変更して保存します。" : "商品名・金額・数量を入力"}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} noValidate className="space-y-3">
            {(orderError || storageError) && <p id="solo-order-error" role="alert" className="text-sm text-destructive">{orderError || storageError}</p>}
            <div>
              <Label className="text-sm">商品名（任意）</Label>
              <Input aria-label="商品名"
                placeholder="例: ビール"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm">金額 *</Label>
                <Input aria-label="単価（円）"
                  type="text"
                  placeholder="500"
                  required
                  aria-invalid={Boolean(orderError)}
                  aria-describedby={orderError || storageError ? "solo-order-error" : undefined}
                  inputMode="numeric"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                />
              </div>
              <div>
                <Label className="text-sm">数量</Label>
                <Input aria-label="数量"
                  type="text"
                  aria-invalid={Boolean(orderError)}
                  aria-describedby={orderError || storageError ? "solo-order-error" : undefined}
                  inputMode="numeric"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
            </div>
            {orderNumbersValid && (
              <p className="wm-num text-xs text-muted-foreground">
                小計: {formatCurrency(orderPrice * orderQuantity)}
              </p>
            )}
            <Button disabled={isSubmitting} type="submit" className="w-full">
              {editingOrder ? <Pencil className="mr-1 h-4 w-4" /> : <Plus className="mr-1 h-4 w-4" />}
              {isSubmitting ? "保存中…" : editingOrder ? "変更を保存" : "追加"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>全ての注文を削除しますか？</AlertDialogTitle>
            <AlertDialogDescription>
              この操作は取り消せません。全ての注文データが削除されます。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>キャンセル</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                clearAllOrders()
                setConfirmClearOpen(false)
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              削除する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
