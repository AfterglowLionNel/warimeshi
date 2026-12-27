"use client"
import { useRef } from "react"
import { MemberList } from "./detail/member-list"
import { OrderEntry } from "./detail/order-entry"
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
import {
  filterOrders,
  groupOrderLines,
  type DisplayOrder,
  type OrderSort,
} from "@/lib/utils/order-ledger"

import { useRouter } from "next/navigation"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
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
import { ArrowLeft, Plus, Search, Settings, Share2, X } from "lucide-react"
import { getGuestToken } from "@/lib/guest/guest-session"

type SortDirection = "asc" | "desc"

const ITEMS_PER_PAGE = 10
const MEMBER_COLORS = [
  "#dcebf4",
  "#fce8c3",
  "#d6eee4",
  "#f8dfdf",
  "#e9e1f5",
  "#e6edcc",
  "#fae0cc",
  "#e0e5f9",
]
const SORTS = [
  ["created_at", "desc", "新しい順"],
  ["created_at", "asc", "古い順"],
  ["amount", "desc", "金額が高い順"],
  ["amount", "asc", "金額が低い順"],
  ["quantity", "desc", "数量が多い順"],
  ["quantity", "asc", "数量が少ない順"],
  ["display_name", "asc", "名前順"],
  ["display_name", "desc", "名前の逆順"],
] as const

function getApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {}
  const guestToken = getGuestToken()
  if (guestToken) {
    headers["X-Guest-Token"] = guestToken
  }
  return headers
}

export function TableDetailClient({
  initial,
  password,
}: {
  initial: TableView
  password: string | null
}) {
  const router = useRouter()
  const [snapshot, setSnapshot] = useState(initial)
  const { members, guest: isGuestUser } = snapshot
  const currentMembership = members.find(member => member.id === snapshot.memberId)!
  const currentUserId = currentMembership.user_id!
  // A refresh never contains credentials. Hide any stale code while the owner render catches up.
  const currentPassword = initial.table.updated_at === snapshot.table.updated_at ? password : null
  const table = useMemo(
    () => ({ ...snapshot.table, invite_password: currentPassword }),
    [snapshot.table, currentPassword],
  )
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

  const [memberFilter, setMemberFilter] = useState<string | null>(null)
  const selectedMember = members.find(m => m.id === memberFilter)
  const filterMember = selectedMember?.id ?? null
  const ledgerRef = useRef<HTMLElement>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [sortField, setSortField] = useState<OrderSort>("created_at")
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc")
  const [currentPage, setCurrentPage] = useState(1)

  const editButtonRef = useRef<HTMLButtonElement | null>(null)
  const [editing, setEditing] = useState<DisplayOrder | null>(null)
  const [syncFailed, setSyncFailed] = useState(false)
  const syncCounter = useRef(0)

  // 表示の切り替え（注文 / メニュー / お会計）。戻るボタンで戻れるよう、ハッシュに持つ。
  const [interactive, setInteractive] = useState(false)
  const [view, setView] = useState<GroupView>("orders")
  const [cartCount, setCartCount] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const viewKey = `wm-view:${table.id}`
  useEffect(() => {
    const fromHash = (): GroupView | null =>
      window.location.hash === "#checkout"
        ? "checkout"
        : window.location.hash === "#menu"
          ? "menu"
          : null
    // ハッシュが無いときは、この会計で最後に開いていた表示に戻す。
    let remembered: GroupView = "orders"
    try {
      const saved = sessionStorage.getItem(viewKey)
      if (saved === "menu" || saved === "checkout") remembered = saved
    } catch {
      /* 覚えていなくても動く */
    }
    setInteractive(true)
    setView(fromHash() ?? (window.location.hash ? "orders" : remembered))
    const sync = () => setView(fromHash() ?? "orders")
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [viewKey])
  const goToView = useCallback(
    (next: GroupView) => {
      if (typeof window === "undefined") return
      const newHash = next === "orders" ? "" : `#${next}`
      window.history.pushState(
        null,
        "",
        window.location.pathname + window.location.search + newHash,
      )
      try {
        sessionStorage.setItem(viewKey, next)
      } catch {
        /* 覚えていなくても動く */
      }
      setEditing(null)
      setView(next)
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
    },
    [viewKey],
  )

  // Payment refresh trigger
  const [paymentRefresh, setPaymentRefresh] = useState(0)
  const memberColorMap = useMemo(() => {
    // The API supplies members in join order. New arrivals keep earlier colors intact.
    return members.reduce<Record<string, string>>((acc, member, idx) => {
      acc[member.id] = MEMBER_COLORS[idx % MEMBER_COLORS.length]
      return acc
    }, {})
  }, [members])

  const pending = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      pending.current?.abort()
    },
    [],
  )

  const fetchUpdates = useCallback(async () => {
    pending.current?.abort()
    const request = ++syncCounter.current
    const controller = new AbortController()
    pending.current = controller
    try {
      const result = await fetch(`/api/tables/${table.id}/view`, {
        headers: getApiHeaders(),
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      })
      if (request !== syncCounter.current) return
      if ([401, 403, 404].includes(result.status)) {
        setSyncFailed(true)
        router.refresh()
        return
      }
      if (!result.ok) throw new Error("同期失敗")
      const next = (await result.json()) as TableView
      if (request !== syncCounter.current) return
      if (
        !next.members?.some(m => m.id === next.memberId) ||
        !next.orders ||
        next.table.id !== table.id
      ) {
        throw new Error("同期失敗")
      }
      if (next.table.invite_token !== table.invite_token) {
        router.replace(
          `/group/table/${encodeURIComponent(next.table.invite_token)}${window.location.hash}`,
        )
        return
      }
      if (
        next.table.owner_user_id !== table.owner_user_id ||
        next.table.is_archived !== table.is_archived ||
        next.memberId !== currentMembership.id ||
        next.guest !== isGuestUser
      ) {
        router.refresh()
        return
      }
      if (
        next.table.owner_user_id === currentUserId &&
        next.table.has_invite_password &&
        next.table.updated_at !== initial.table.updated_at
      )
        router.refresh()
      setSnapshot(next)
      setPayeeNote(next.table.payee_note)
      setRecordToken(next.table.record_token)
      setSyncFailed(false)
    } catch {
      if (!controller.signal.aborted && request === syncCounter.current) setSyncFailed(true)
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }, [
    table.id,
    table.owner_user_id,
    table.is_archived,
    table.invite_token,
    currentMembership.id,
    currentUserId,
    initial.table.updated_at,
    isGuestUser,
    router,
  ])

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
  function openInvite(button: HTMLButtonElement) {
    inviteButtonRef.current = button
    setInviteOpen(true)
  }
  const refreshOrders = async () => {
    setEditing(null)
    setPaymentRefresh(value => value + 1)
    await fetchUpdates()
  }

  const groupedOrders = useMemo(() => groupOrderLines(orders), [orders])
  const displayOrders = useMemo(
    () => filterOrders(groupedOrders, filterMember, searchQuery, sortField, sortDirection),
    [groupedOrders, filterMember, searchQuery, sortField, sortDirection],
  )

  const changeFilter = (memberId: string | null, query = "") => {
    setMemberFilter(memberId)
    setSearchQuery(query)
    setCurrentPage(1)
  }

  function focusOrders() {
    ledgerRef.current?.focus({ preventScroll: true })
    ledgerRef.current?.scrollIntoView({ block: "start" })
  }

  const totalPages = Math.max(1, Math.ceil(displayOrders.length / ITEMS_PER_PAGE))
  const paginatedDisplayOrders = displayOrders.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  )

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  const totals = useMemo(() => {
    const orderSubtotal = orders.reduce((sum, o) => sum + o.line_total, 0)
    const bill = calculateBill(orderSubtotal, billing, members.length)
    const totalAmount = bill.totalAmount

    const byMember = members.map(member => {
      const memberOrders = orders.filter(o => o.member_id === member.id)
      return {
        member,
        amount: memberOrders.reduce((sum, o) => sum + o.line_total, 0),
        count: memberOrders.length,
      }
    })

    return { totalAmount, byMember, bill }
  }, [orders, members, billing])

  const filterActive = !!searchQuery.trim() || !!filterMember
  return (
    <>
      <header className="table-header">
        <div className="site-width">
          <Link href="/group" className="plain-action">
            <ArrowLeft size={17} aria-hidden />
            テーブル一覧
          </Link>
          <Link href="/" className="table-brand" aria-label="warimeshi ホーム">
            <BrandMark size={29} />
          </Link>
          <div className="table-tools">
            {!table.is_archived && (
              <button
                type="button"
                className="action-link"
                disabled={!interactive}
                aria-haspopup="dialog"
                onClick={e => openInvite(e.currentTarget)}
              >
                <Share2 size={16} aria-hidden />
                招待
              </button>
            )}
            <button
              ref={settingsButtonRef}
              disabled={!interactive}
              className="plain-action"
              type="button"
              aria-label="設定"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={20} aria-hidden />
            </button>
          </div>
        </div>
      </header>
      <main className="work-width table-page" data-view={view} aria-busy={!interactive}>
        <div className={table.name.length > 22 ? "table-bar long-title" : "table-bar"}>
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
        </div>
        {syncFailed && (
          <p role="alert" className="form-error">
            最新の注文を取得できませんでした。表示は前回取得した内容です。
            <button type="button" className="action-link" onClick={() => void fetchUpdates()}>
              再読み込み
            </button>
          </p>
        )}
        <div className="table-work">
          {table.is_archived && view === "menu" && (
            <TotalCard
              bill={totals.bill}
              count={groupedOrders.length}
              people={members.length}
              compact
            />
          )}

          {table.is_archived ? (
            view === "menu" && (
              <p className="rounded-[14px] border border-dashed border-[var(--wm-line-strong)] px-4 py-6 text-sm text-[var(--wm-ink-2)]">
                アーカイブ済みの会計には注文を足せません。
              </p>
            )
          ) : (
            <div hidden={view !== "menu"}>
              <MenuOrderPad
                registered={totals.bill.totalAmount}
                colors={memberColorMap}
                tableId={table.id}
                tableName={table.name}
                eventDate={table.event_date}
                guest={isGuestUser}
                userId={currentUserId}
                currentMemberId={currentMembership.id}
                members={members}
                billing={billing}
                billingVersion={billingVersion}
                refreshTrigger={menuRefresh}
                active={view === "menu"}
                whoSlotId="wm-menu-who-slot"
                onOrderSaved={() => {
                  void fetchUpdates()
                  setPaymentRefresh(v => v + 1)
                }}
                onCartCountChange={setCartCount}
                onGoToOrders={() => {
                  changeFilter(null)
                  goToView("orders")
                }}
              />
            </div>
          )}
          {view === "orders" && (
            <>
              <section className="table-actions" aria-label="注文の追加と参加者">
                <TotalCard
                  bill={totals.bill}
                  count={groupedOrders.length}
                  people={members.length}
                  onJump={focusOrders}
                />
                <MemberList
                  entries={totals.byMember}
                  current={currentMembership.id}
                  readOnly={table.is_archived}
                  colors={memberColorMap}
                  selected={filterMember}
                  onSelect={id => {
                    changeFilter(id, searchQuery)
                    const top = ledgerRef.current?.getBoundingClientRect().top
                    if (top != null && (top < 48 || top > window.innerHeight - 220)) focusOrders()
                  }}
                  extras={
                    totals.bill.taxMode === "excluded" ||
                    totals.bill.coverSubtotal > 0 ||
                    totals.bill.chargeSubtotal > 0
                  }
                  onAdd={openInvite}
                />
                {!table.is_archived && (
                  <div className="order-dock">
                    <div className="quick-order">
                      <button
                        ref={addOrderButtonRef}
                        disabled={!interactive}
                        type="button"
                        className="main-action"
                        onClick={() => setAddOrderOpen(true)}
                      >
                        <Plus size={19} />
                        注文を追加
                      </button>
                      <AiOrderLauncher
                        table={table.name}
                        date={table.event_date}
                        guest={isGuestUser}
                      />
                    </div>
                  </div>
                )}
              </section>

              <section
                id="order-results"
                aria-labelledby="orders-heading"
                className="ledger"
                ref={ledgerRef}
                data-large={
                  paginatedDisplayOrders.some(entry => entry.totalAmount >= 1000000) || undefined
                }
                tabIndex={-1}
              >
                <div className="ledger-heading">
                  <h2 id="orders-heading" className="title-2">
                    注文一覧
                  </h2>
                  {orders.length > 0 && (
                    <div className="order-filters" id="order-filters">
                      <label className="order-search">
                        <Search size={17} aria-hidden />
                        <input
                          type="search"
                          className="straight-input"
                          aria-label="品名・参加者を検索"
                          placeholder="品名・参加者を検索"
                          value={searchQuery}
                          onChange={e => changeFilter(filterMember, e.target.value)}
                        />
                      </label>
                      <select
                        className="straight-input order-member"
                        value={filterMember || ""}
                        aria-label="注文した人で絞り込む"
                        onChange={e => changeFilter(e.target.value || null, searchQuery)}
                      >
                        <option value="">注文者全員</option>
                        {members.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.display_name}
                          </option>
                        ))}
                      </select>
                      <select
                        className="straight-input order-sort"
                        aria-label="並べ替えの基準"
                        value={SORTS.findIndex(
                          ([field, direction]) =>
                            field === sortField && direction === sortDirection,
                        )}
                        onChange={e => {
                          const [field, direction] = SORTS[Number(e.target.value)]
                          setSortField(field)
                          setSortDirection(direction)
                          setCurrentPage(1)
                        }}
                      >
                        {SORTS.map(([, , title], i) => (
                          <option key={title} value={i}>
                            {title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                <div className="filter-result" role="status">
                  {filterActive && (
                    <>
                      <span>
                        {selectedMember && (
                          <>
                            <bdi>{selectedMember.display_name}</bdi>の注文{" "}
                          </>
                        )}
                        {searchQuery.trim() && (
                          <>
                            「<bdi>{searchQuery.trim()}</bdi>」
                          </>
                        )}
                        {displayOrders.length}件
                      </span>
                      <button
                        className="action-link"
                        type="button"
                        onClick={() => {
                          changeFilter(null)
                          ledgerRef.current?.focus()
                        }}
                      >
                        <X size={16} aria-hidden />
                        絞り込みを解除
                      </button>
                    </>
                  )}
                </div>
                {orders.length === 0 ? (
                  <p className="note py-5 fine-rule">まだ注文がありません。</p>
                ) : (
                  <>
                    {paginatedDisplayOrders.length === 0 ? (
                      <p className="text-center text-muted-foreground py-8">
                        該当する注文はありません
                      </p>
                    ) : (
                      <table className="order-grid order-list" aria-labelledby="orders-heading">
                        <thead>
                          <tr>
                            <th scope="col" className="order-person">
                              <span className="person-short">名前</span>
                              <span className="person-full">注文した人</span>
                            </th>
                            <th scope="col" className="order-info">
                              品名
                            </th>
                            <th scope="col" className="order-unit">
                              単価
                            </th>
                            <th scope="col" className="order-quantity">
                              数量
                            </th>
                            <th scope="col" className="order-price">
                              金額
                            </th>
                            {!table.is_archived && (
                              <th scope="col" className="order-command">
                                編集
                              </th>
                            )}
                          </tr>
                        </thead>
                        {paginatedDisplayOrders.map(entry => (
                          <OrderEntry
                            key={entry.key}
                            entry={entry}
                            readOnly={table.is_archived}
                            colors={memberColorMap}
                            selected={filterMember}
                            onEdit={button => {
                              editButtonRef.current = button
                              setEditing(entry)
                            }}
                          />
                        ))}
                      </table>
                    )}

                    {/* ページの切り替え */}
                    {totalPages > 1 && (
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={currentPage === 1}
                          onClick={() => {
                            setCurrentPage(p => Math.max(1, p - 1))
                            focusOrders()
                          }}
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
                          onClick={() => {
                            setCurrentPage(p => Math.min(totalPages, p + 1))
                            focusOrders()
                          }}
                          className="min-w-[72px]"
                        >
                          次へ →
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </section>
            </>
          )}

          <TableCheckout
            active={view === "checkout"}
            table={table}
            currentUserId={currentUserId}
            currentMemberId={currentMembership.id}
            members={members}
            orders={orders}
            memberColorMap={memberColorMap}
            bill={totals.bill}
            billing={billing}
            onInvite={openInvite}
            onOrder={() => goToView("orders")}
            hasItems={
              orders.length > 0 || totals.bill.coverSubtotal > 0 || totals.bill.chargeSubtotal > 0
            }
            payeeNote={payeeNote}
            recordToken={recordToken}
            setPayeeNote={setPayeeNote}
            setRecordToken={setRecordToken}
            syncFailed={syncFailed}
            paymentRefresh={paymentRefresh}
            refresh={() => {
              setPaymentRefresh(value => value + 1)
              void fetchUpdates()
            }}
          />
        </div>

        {editing && view === "orders" && !table.is_archived && (
          <OrderEditor
            entry={editing}
            tableId={table.id}
            members={members}
            onCancel={() => setEditing(null)}
            onSaved={refreshOrders}
            returnFocus={() => {
              const button = editButtonRef.current
              if (button?.isConnected) button.focus({ preventScroll: true })
              else ledgerRef.current?.focus({ preventScroll: true })
            }}
          />
        )}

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
          onSaved={async () => {
            changeFilter(null)
            await refreshOrders()
          }}
        />

        <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
          <DialogContent
            className="sm:max-w-md"
            onCloseAutoFocus={event => {
              if (inviteButtonRef.current?.isConnected) {
                event.preventDefault()
                inviteButtonRef.current.focus()
              }
            }}
          >
            <DialogHeader className="text-left">
              <DialogTitle>参加者を追加</DialogTitle>
              <DialogDescription>{table.name}</DialogDescription>
            </DialogHeader>
            {inviteOpen && (
              <InviteMembers
                table={table}
                owner={isTableOwner}
                onAdded={() => {
                  setInviteOpen(false)
                  setPaymentRefresh(v => v + 1)
                  void fetchUpdates()
                }}
              />
            )}
          </DialogContent>
        </Dialog>
        <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
          <DialogContent
            className="sm:max-w-md"
            onCloseAutoFocus={event => {
              if (settingsButtonRef.current?.isConnected) {
                event.preventDefault()
                settingsButtonRef.current.focus()
              }
            }}
          >
            <DialogHeader className="text-left">
              <DialogTitle>設定</DialogTitle>
              <DialogDescription className="sr-only">
                テーブル情報、参加の受付、税・お通し・チャージ、メンバー
              </DialogDescription>
            </DialogHeader>
            <TableSettings
              table={table}
              members={members}
              currentUserId={currentUserId}
              bill={totals.bill}
              billing={billing}
              refresh={() => {
                void fetchUpdates()
                setPaymentRefresh(v => v + 1)
              }}
            />
          </DialogContent>
        </Dialog>
      </main>
    </>
  )
}
