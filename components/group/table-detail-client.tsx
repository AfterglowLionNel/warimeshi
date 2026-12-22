"use client"
import { useRef } from "react"
import { MemberList } from "./detail/member-list"
import { OrderEntry, type DisplayOrder } from "./detail/order-entry"
import { OrderEditor } from "./detail/order-editor"
import { BrandMark } from "@/components/layout/brand-mark"
import { eventLabel } from "@/lib/utils/event-label"
import { AiOrderLauncher } from "./ai-order-launcher"
import "./table.css"

import { billingSettings, calculateBill } from "@/lib/utils/billing"
import { TableSettings } from "./detail/table-settings"
import { InviteMembers } from "./detail/invite-members"
import { MenuOrderPad } from "./menu-order-pad"
import { ViewSwitch, type GroupView } from "./detail/view-switch"
import { AddOrderDialog } from "./detail/add-order-dialog"
import { TotalCard } from "./detail/total-card"
import { sharedOrderSource } from "@/lib/utils/shared-order"

import { useRouter } from "next/navigation"

import type React from "react"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import type { Order, TableMember } from "@/lib/types/group"
import type { TableView } from "@/lib/services/table-view"
import { useTableEvents } from "@/lib/hooks/use-table-events"
import { TableCheckout } from "./table-checkout"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  ArrowLeft,
  ArrowUpDown,
  List,
  Plus,
  Search,
  Settings,
  Share2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { getGuestToken } from "@/lib/guest/guest-session"


type SortField = "display_name" | "unit_price" | "quantity" | "created_at"
type SortDirection = "asc" | "desc"

const ITEMS_PER_PAGE = 10
const MEMBER_COLORS = ["#e0f2fe", "#fef9c3", "#ede9fe", "#dcfce7", "#f1f5f9", "#ffe4e6", "#dbeafe", "#fee2e2"]

function getApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {}
  const guestToken = getGuestToken()
  if (guestToken) {
    headers["X-Guest-Token"] = guestToken
  }
  return headers
}

export function TableDetailClient({ initial, password }: { initial: TableView; password: string | null }) {
  const router = useRouter()
  const [snapshot, setSnapshot] = useState(initial)
  const { members, guest: isGuestUser } = snapshot
  const currentMembership = members.find(member => member.id === snapshot.memberId)!
  const currentUserId = currentMembership.user_id!
  const table = useMemo(() => ({ ...snapshot.table, invite_password: password }), [snapshot.table, password])
  const isTableOwner = table.owner_user_id === currentUserId
  const orders = useMemo(() => {
    const byId = new Map(members.map(member => [member.id, member]))
    return snapshot.orders.map(order => ({ ...order, member: byId.get(order.member_id) }))
  }, [members, snapshot.orders])
  const billing = useMemo(() => billingSettings(table.billing_settings), [table.billing_settings])
  const billingVersion = table.billing_version ?? 0
  const [payeeNote, setPayeeNote] = useState(table.payee_note)
  const [recordToken, setRecordToken] = useState(table.record_token)
  const [menuRefresh, setMenuRefresh] = useState(0)
  // リデザイン用 UI 状態
  const [inviteOpen, setInviteOpen] = useState(false)
  const [addOrderOpen, setAddOrderOpen] = useState(false)

  const [filterMember, setFilterMember] = useState<string>("__all__")
  const [searchQuery, setSearchQuery] = useState("")
  const [sortField, setSortField] = useState<SortField>("created_at")
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc")
  const [currentPage, setCurrentPage] = useState(1)

  const [editing, setEditing] = useState<DisplayOrder | null>(null)
  const [syncFailed, setSyncFailed] = useState(false)
  const syncCounter = useRef(0)

  // 表示の切り替え（注文 / メニュー / お会計）。戻るボタンで戻れるよう、ハッシュに持つ。
  const [interactive, setInteractive] = useState(false)
  const [view, setView] = useState<GroupView>("orders")
  const [cartCount, setCartCount] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showOrderFilters, setShowOrderFilters] = useState(false)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const viewKey = `wm-view:${table.id}`
  useEffect(() => {
    const fromHash = (): GroupView | null => window.location.hash === "#checkout" ? "checkout" : window.location.hash === "#menu" ? "menu" : null
    // ハッシュが無いときは、この会計で最後に開いていた表示に戻す。
    let remembered: GroupView = "orders"
    try { const saved = sessionStorage.getItem(viewKey); if (saved === "menu" || saved === "checkout") remembered = saved } catch { /* 覚えていなくても動く */ }
    setInteractive(true)
    setView(fromHash() ?? (window.location.hash ? "orders" : remembered))
    const sync = () => setView(fromHash() ?? "orders")
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [viewKey])
  const goToView = useCallback((next: GroupView) => {
    if (typeof window === "undefined") return
    const newHash = next === "orders" ? "" : `#${next}`
    window.history.pushState(null, "", window.location.pathname + window.location.search + newHash)
    try { sessionStorage.setItem(viewKey, next) } catch { /* 覚えていなくても動く */ }
    setEditing(null)
    setView(next)
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
  }, [viewKey])

  // Guest member state
  const [showGuestForm, setShowGuestForm] = useState(false)
  const [guestName, setGuestName] = useState("")
  const [isAddingGuest, setIsAddingGuest] = useState(false)

  // Payment refresh trigger
  const [paymentRefresh, setPaymentRefresh] = useState(0)
  const memberColorMap = useMemo(() => {
    const sortedMembers = [...members].sort((a, b) => a.id.localeCompare(b.id))
    return sortedMembers.reduce<Record<string, string>>((acc, member, idx) => {
      acc[member.id] = MEMBER_COLORS[idx % MEMBER_COLORS.length]
      return acc
    }, {})
  }, [members])

  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => { pending.current?.abort() }, [])

  const fetchUpdates = useCallback(async () => {
    pending.current?.abort()
    const request = ++syncCounter.current
    const controller = new AbortController()
    pending.current = controller
    try {
      const result = await fetch(`/api/tables/${table.id}/view`, {
        headers: getApiHeaders(), cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      })
      if (request !== syncCounter.current) return
      if ([401, 403, 404].includes(result.status)) {
        setSyncFailed(true)
        router.refresh()
        return
      }
      if (!result.ok) throw new Error("同期失敗")
      const next = await result.json() as TableView
      if (request !== syncCounter.current) return
      if (!next.members?.some(m => m.id === next.memberId) || !next.orders || next.table.id !== table.id) {
        throw new Error("同期失敗")
      }
      if (next.table.invite_token !== table.invite_token) {
        router.replace(`/group/table/${encodeURIComponent(next.table.invite_token)}${window.location.hash}`)
        return
      }
      if (next.table.owner_user_id !== table.owner_user_id || next.table.is_archived !== table.is_archived ||
          next.memberId !== currentMembership.id || next.guest !== isGuestUser) {
        router.refresh()
        return
      }
      setSnapshot(next)
      setPayeeNote(next.table.payee_note)
      setRecordToken(next.table.record_token)
      setSyncFailed(false)
    } catch {
      if (!controller.signal.aborted && request === syncCounter.current) setSyncFailed(true)
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }, [table.id, table.owner_user_id, table.is_archived, table.invite_token, currentMembership.id, isGuestUser, router])

  const { disconnected } = useTableEvents({
    tableId: table.id,
    onEvent: useCallback(() => {
      setPaymentRefresh(v => v + 1)
      setMenuRefresh(v => v + 1)
      void fetchUpdates()
    }, [fetchUpdates]),
  })

  const addOrderButtonRef = useRef<HTMLButtonElement>(null)
  const inviteButtonRef = useRef<HTMLElement | null>(null)
  const refreshOrders = async () => {
    setEditing(null)
    setPaymentRefresh(value => value + 1)
    await fetchUpdates()
  }

  const processedOrders = useMemo(() => {
    let result = [...orders]

    if (filterMember !== "__all__") {
      result = result.filter((o) => o.member_id === filterMember)
    }

    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      result = result.filter(
        (o) => o.item_name?.toLowerCase().includes(query) || o.member?.display_name.toLowerCase().includes(query),
      )
    }

    result.sort((a, b) => {
      let comparison = 0
      switch (sortField) {
        case "display_name":
          comparison = (a.member?.display_name || "").localeCompare(b.member?.display_name || "", "ja")
          break
        case "unit_price":
          comparison = a.unit_price - b.unit_price
          break
        case "quantity":
          comparison = a.quantity - b.quantity
          break
        case "created_at":
        default:
          comparison = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      }
      return sortDirection === "asc" ? comparison : -comparison
    })

    return result
  }, [orders, filterMember, searchQuery, sortField, sortDirection])

  const displayOrders = useMemo((): DisplayOrder[] => {
    const groups = new Map<string, (Order & { member?: TableMember })[]>()
    // A search may match just one participant. Keep the full shared dish for display and writes.
    for (const order of orders) {
      if (order.shared_group_id) {
        const existing = groups.get(order.shared_group_id) || []
        existing.push(order)
        groups.set(order.shared_group_id, existing)
      }
    }

    const result: DisplayOrder[] = []

    // Add grouped orders (use first occurrence position)
    const seen = new Set<string>()
    for (const order of processedOrders) {
      if (order.shared_group_id) {
        if (seen.has(order.shared_group_id)) continue
        seen.add(order.shared_group_id)
        const groupOrders = groups.get(order.shared_group_id)!
        const totalAmount = groupOrders.reduce((sum, o) => sum + o.line_total, 0)
        result.push({
          key: order.shared_group_id,
          orders: groupOrders,
          memberNames: groupOrders.map((o) => o.member?.display_name || "不明"),
          itemName: groupOrders[0]?.item_name || null,
          totalAmount,
          isGrouped: true,
          source: sharedOrderSource(groupOrders),
        })
      } else {
        result.push({
          key: order.id,
          orders: [order],
          memberNames: [order.member?.display_name || "不明"],
          itemName: order.item_name,
          totalAmount: order.line_total,
          isGrouped: false,
          source: null,
        })
      }
    }

    return result
  }, [processedOrders, orders])

  const totalPages = Math.max(1, Math.ceil(displayOrders.length / ITEMS_PER_PAGE))
  const paginatedDisplayOrders = displayOrders.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  )

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!guestName.trim()) {
      toast.error("名前を入力してください")
      return
    }

    setIsAddingGuest(true)
    try {
      const res = await fetch("/api/table-members", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          tableId: table.id,
          displayName: guestName.trim(),
          isGuest: true,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "名前を追加できませんでした。")
      }

      setGuestName("")
      setShowGuestForm(false)
      toast.success("ゲストメンバーを追加しました")

      setPaymentRefresh(v => v + 1)
      await fetchUpdates()
    } catch (error) {
      console.error("Error adding guest:", error)
      const message = error instanceof Error ? error.message : "ゲストの追加に失敗しました"
      toast.error(message)
    } finally {
      setIsAddingGuest(false)
    }
  }

  const totals = useMemo(() => {
    const orderCount = new Set(orders.map(order => order.shared_group_id || order.id)).size
    const orderSubtotal = orders.reduce((sum, o) => sum + o.line_total, 0)
    const bill = calculateBill(orderSubtotal, billing)
    const totalAmount = bill.totalAmount

    const byMember = members.map((member) => {
      const memberOrders = orders.filter((o) => o.member_id === member.id)
      return {
        member,
        quantity: memberOrders.reduce((sum, o) => sum + o.quantity, 0),
        amount: memberOrders.reduce((sum, o) => sum + o.line_total, 0),
        count: memberOrders.length,
      }
    })

    return { orderCount, totalAmount, byMember, orderSubtotal, bill }
  }, [orders, members, billing])

  const filterActive = !!searchQuery || filterMember !== "__all__"
  return (
    <>
      <header className="table-header">
        <div className="site-width">
          <Link href="/group" className="plain-action"><ArrowLeft size={17} aria-hidden />テーブル一覧</Link>
          <Link href="/" className="table-brand" aria-label="warimeshi ホーム"><BrandMark size={29} /></Link>
          <div className="table-tools">
            {!table.is_archived && <button type="button" className="action-link" disabled={!interactive} onClick={e => {
              inviteButtonRef.current = e.currentTarget
              setInviteOpen(true)
            }}><Share2 size={16} aria-hidden />招待</button>}
            <button ref={settingsButtonRef} disabled={!interactive} className="plain-action" type="button" aria-label="設定" onClick={() => setSettingsOpen(true)}>
              <Settings size={20} aria-hidden /></button>
          </div>
        </div>
      </header>
      <main className="work-width table-page" data-view={view} aria-busy={!interactive}>
        <div className="table-title">
          <h1>{table.name}</h1>
          <div className="note flex flex-wrap gap-x-3">
            <span>{eventLabel(table.event_date)}</span>
            <span>{members.length}人</span>
            {currentMembership.is_master && <span>幹事</span>}
            {table.is_archived && <span>アーカイブ済み</span>}
            {disconnected && !syncFailed && <span role="status">再接続中</span>}
          </div>
        </div>
        <div className="table-view">
          <ViewSwitch view={view} onChange={goToView} cartCount={cartCount} />
          <div id="wm-menu-who-slot" hidden={view !== "menu"} />
        </div>
        {syncFailed && <p role="alert" className="form-error">
          最新の注文を取得できませんでした。表示は前回取得した内容です。
          <button type="button" className="action-link" onClick={() => void fetchUpdates()}>再読み込み</button>
        </p>}
        <div className="table-work">
          {view === "menu" && <TotalCard bill={totals.bill} count={totals.orderCount} compact />}

        {table.is_archived
          ? view === "menu" && <p className="rounded-[14px] border border-dashed border-[var(--wm-line-strong)] px-4 py-6 text-sm text-[var(--wm-ink-2)]">アーカイブ済みの会計には注文を足せません。</p>
          : <div hidden={view !== "menu"}><MenuOrderPad tableId={table.id} tableName={table.name} eventDate={table.event_date} guest={isGuestUser} userId={currentUserId} currentMemberId={currentMembership.id} members={members} billing={billing} billingVersion={billingVersion} refreshTrigger={menuRefresh} active={view === "menu"} whoSlotId="wm-menu-who-slot" onOrderSaved={() => { void fetchUpdates(); setPaymentRefresh(v => v + 1) }} onCartCountChange={setCartCount} onGoToOrders={() => goToView("orders")} /></div>}
        {view === "orders" && (<>
        <section className="table-actions" aria-label="注文の追加と参加者">
          <TotalCard bill={totals.bill} count={totals.orderCount} />
          {!table.is_archived && <div className="order-dock"><div className="quick-order">
            <button ref={addOrderButtonRef} disabled={!interactive} type="button" className="main-action" onClick={() => setAddOrderOpen(true)}>
              <Plus size={19} />注文を追加
            </button>
            <AiOrderLauncher table={table.name} date={table.event_date} guest={isGuestUser} />
          </div></div>}
          <MemberList entries={totals.byMember} current={currentMembership.id} readOnly={table.is_archived}
            extras={totals.bill.taxMode === "excluded" || totals.bill.coverSubtotal > 0}
            onAdd={() => setShowGuestForm(true)} />

          {showGuestForm && (
            <form onSubmit={handleAddGuest} className="grid gap-2 py-3">
              <label htmlFor="guest-name" className="font-semibold">名前だけで参加者を追加</label>
              <div className="flex gap-2">
                <input id="guest-name" autoFocus maxLength={50} className="straight-input" value={guestName}
                  onChange={e => setGuestName(e.target.value)} />
                <button type="submit" className="outline-action shrink-0" disabled={isAddingGuest || !guestName.trim()}>追加</button>
                <button type="button" className="plain-action min-w-11" aria-label="入力を閉じる"
                  onClick={() => { setShowGuestForm(false); setGuestName("") }}>
                  <X size={18} />
                </button>
              </div>
            </form>
          )}
        </section>

        <section aria-labelledby="orders-heading" className="ledger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="orders-heading" className="title-2">注文一覧
              {filterActive && <span className="note ml-2 font-normal">{displayOrders.length}件</span>}
            </h2>
            {orders.length > 0 && <button type="button" aria-expanded={showOrderFilters}
              onClick={() => setShowOrderFilters(v => !v)} className={filterActive ? "action-link" : "plain-action"}>
              <List size={16} />{filterActive ? "絞り込み中" : "絞り込み・並べ替え"}
            </button>}
          </div>
          {orders.length === 0 ? (
            <p className="note py-5 fine-rule">まだ注文がありません。</p>
          ) : (<>
            {showOrderFilters && (
              <div className="mb-3 space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  value={filterMember}
                  onValueChange={(v) => {
                    setFilterMember(v)
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger aria-label="注文した人で絞り込む" className="w-full min-h-11 sm:w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">全員</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.display_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    aria-label="品名・参加者を検索" placeholder="品名・参加者を検索"
                    className="pl-9"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      setCurrentPage(1)
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">並べ替え</span>
                <Select
                  value={sortField}
                  onValueChange={(v) => {
                    setSortField(v as SortField)
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger aria-label="並べ替えの基準" className="w-32 min-h-11 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="display_name">名前順</SelectItem>
                    <SelectItem value="created_at">登録順</SelectItem>
                    <SelectItem value="unit_price">金額</SelectItem>
                    <SelectItem value="quantity">数量</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 text-sm"
                  onClick={() => setSortDirection((d) => (d === "asc" ? "desc" : "asc"))}
                >
                  <ArrowUpDown className="h-3 w-3 mr-1" />
                  {sortDirection === "asc" ? "昇順" : "降順"}
                </Button>
                {filterActive && <button type="button" className="action-link" onClick={() => {
                  setFilterMember("__all__"); setSearchQuery(""); setCurrentPage(1)
                }}>解除</button>}
              </div>
              </div>
            )}
            {paginatedDisplayOrders.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                {searchQuery || filterMember !== "__all__" ? "該当する注文はありません" : "注文はありません"}
              </p>
            ) : (
              <ul className="order-list">
                {paginatedDisplayOrders.map(entry => <li key={entry.key}>
                  {editing?.key === entry.key ?
                    <OrderEditor entry={editing} tableId={table.id} members={members}
                      onCancel={() => setEditing(null)} onSaved={refreshOrders} /> :
                    <OrderEntry entry={entry} readOnly={table.is_archived} onEdit={() => setEditing(entry)} />}
                </li>)}
              </ul>
            )}

            {/* ページの切り替え */}
            {totalPages > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="min-w-[72px]"
                >
                  ← 前へ
                </Button>
                <span className="wm-num text-[13px] font-semibold text-[var(--wm-ink-2)]">
                  {currentPage} / {totalPages}
                  <span className="ml-1.5 text-[11px] font-normal text-[var(--wm-ink-3)]">
                    ({displayOrders.length}件)
                  </span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="min-w-[72px]"
                >
                  次へ →
                </Button>
              </div>
            )}
          </>)}
        </section>
        </>)}

        <TableCheckout active={view === "checkout"} table={table} currentUserId={currentUserId}
          currentMemberId={currentMembership.id} members={members} orders={orders} memberColorMap={memberColorMap}
          totalAmount={totals.totalAmount} hasItems={orders.length > 0 || totals.bill.coverSubtotal > 0}
          payeeNote={payeeNote} recordToken={recordToken} setPayeeNote={setPayeeNote} setRecordToken={setRecordToken}
          syncFailed={syncFailed} paymentRefresh={paymentRefresh}
          refresh={() => { setPaymentRefresh(value => value + 1); void fetchUpdates() }} />
      </div>

      <AddOrderDialog
        open={addOrderOpen}
        onOpenChange={setAddOrderOpen}
        tableId={table.id}
        userId={currentUserId}
        currentMemberId={currentMembership.id}
        members={members}
        recent={orders}
        taxMode={billing.taxMode}
        billingVersion={billingVersion}
        returnFocusRef={addOrderButtonRef}
        onSaved={refreshOrders}
      />

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md" onCloseAutoFocus={event => {
          if (inviteButtonRef.current?.isConnected) { event.preventDefault(); inviteButtonRef.current.focus() }
        }}>
          <DialogHeader className="text-left">
            <DialogTitle>メンバーを招待</DialogTitle>
            <DialogDescription>{table.name}</DialogDescription>
          </DialogHeader>
          {inviteOpen && <InviteMembers table={table} owner={isTableOwner} />}
        </DialogContent>
      </Dialog>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="sm:max-w-md" onCloseAutoFocus={event => {
          if (settingsButtonRef.current?.isConnected) { event.preventDefault(); settingsButtonRef.current.focus() }
        }}>
          <DialogHeader className="text-left">
            <DialogTitle>設定</DialogTitle>
            <DialogDescription className="sr-only">テーブル情報、参加の受付、税とお通し、メンバー</DialogDescription>
          </DialogHeader>
          <TableSettings table={table} members={members} currentUserId={currentUserId} bill={totals.bill} billing={billing}
            refresh={() => { void fetchUpdates(); setPaymentRefresh(v => v + 1) }} />
        </DialogContent>
      </Dialog>
    </main>
    </>
  )
}
