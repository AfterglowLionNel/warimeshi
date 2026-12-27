"use client"

import { useMemo, useRef, useState } from "react"
import { Plus } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { TableView } from "@/lib/services/table-view"
import { eventLabel } from "@/lib/utils/event-label"
import type { DisplayOrder } from "@/lib/utils/order-ledger"
import { AiOrderLauncher } from "./ai-order-launcher"
import { AddOrderDialog } from "./detail/add-order-dialog"
import { InviteMembers } from "./detail/invite-members"
import { MemberList } from "./detail/member-list"
import { OrderEditor } from "./detail/order-editor"
import { OrderLedger } from "./detail/order-ledger"
import { TableHeader } from "./detail/table-header"
import { TableSettings } from "./detail/table-settings"
import { summarizeTable } from "./detail/table-summary"
import { TotalCard } from "./detail/total-card"
import { useGroupView } from "./detail/use-group-view"
import { useOrderList } from "./detail/use-order-list"
import { useTableSync } from "./detail/use-table-sync"
import { ViewSwitch, type GroupView } from "./detail/view-switch"
import { focusOpener } from "./focus-opener"
import { MenuOrderPad } from "./menu-order-pad"
import { TableCheckout } from "./table-checkout"
import "./table.css"

const WHO_SLOT_ID = "wm-menu-who-slot"

export function TableDetailClient({
  initial,
  password,
}: {
  initial: TableView
  password: string | null
}) {
  const { view, interactive, goToView } = useGroupView(initial.table.id)
  const sync = useTableSync(initial)
  const { snapshot, currentMember, syncFailed, refresh } = sync
  const { members, guest } = snapshot
  const userId = currentMember.user_id!
  const { orders, billing, bill, memberAmounts, memberColors } = useMemo(
    () => summarizeTable(snapshot),
    [snapshot],
  )
  const list = useOrderList(orders, members)
  // A refresh never contains credentials. Hide any stale code while the owner render catches up.
  const currentPassword = initial.table.updated_at === snapshot.table.updated_at ? password : null
  const table = useMemo(
    () => ({ ...snapshot.table, invite_password: currentPassword }),
    [snapshot.table, currentPassword],
  )
  const readOnly = table.is_archived
  const billingVersion = table.billing_version ?? 0
  const hasFees = bill.coverSubtotal > 0 || bill.chargeSubtotal > 0

  const [cartCount, setCartCount] = useState(0)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [addOrderOpen, setAddOrderOpen] = useState(false)
  const [editing, setEditing] = useState<DisplayOrder | null>(null)
  const inviteButtonRef = useRef<HTMLButtonElement>(null)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const addOrderButtonRef = useRef<HTMLButtonElement>(null)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const ledgerRef = useRef<HTMLElement>(null)

  function openView(next: GroupView) {
    setEditing(null)
    goToView(next)
  }
  function openInvite(button: HTMLButtonElement) {
    inviteButtonRef.current = button
    setInviteOpen(true)
  }
  function openEditor(entry: DisplayOrder, button: HTMLButtonElement) {
    editButtonRef.current = button
    setEditing(entry)
  }
  async function refreshOrders() {
    setEditing(null)
    await refresh()
  }
  function goToLedger() {
    ledgerRef.current?.focus({ preventScroll: true })
    ledgerRef.current?.scrollIntoView({ block: "start" })
  }
  function selectMember(memberId: string | null) {
    list.changeFilter(memberId, list.query)
    const top = ledgerRef.current?.getBoundingClientRect().top
    if (top != null && (top < 48 || top > window.innerHeight - 220)) goToLedger()
  }

  return (
    <>
      <TableHeader
        readOnly={readOnly}
        disabled={!interactive}
        onInvite={openInvite}
        onSettings={() => setSettingsOpen(true)}
        settingsButtonRef={settingsButtonRef}
      />
      <main className="work-width table-page" data-view={view} aria-busy={!interactive}>
        <div className={table.name.length > 22 ? "table-bar long-title" : "table-bar"}>
          <div className="table-title">
            <h1>{table.name}</h1>
            <div className="note flex flex-wrap gap-x-3">
              <span>{eventLabel(table.event_date)}</span>
              <span>{members.length}人</span>
              {currentMember.is_master && <span>幹事</span>}
              {readOnly && <span>アーカイブ済み</span>}
              {sync.disconnected && !syncFailed && <span role="status">再接続中</span>}
            </div>
          </div>
          <div className="table-view">
            <ViewSwitch view={view} onChange={openView} cartCount={cartCount} />
            <div id={WHO_SLOT_ID} hidden={view !== "menu"} />
          </div>
        </div>
        {syncFailed && (
          <p role="alert" className="form-error">
            最新の注文を取得できませんでした。表示は前回取得した内容です。
            <button type="button" className="action-link" onClick={() => void sync.reload()}>
              再読み込み
            </button>
          </p>
        )}
        <div className="table-work">
          {readOnly ? (
            view === "menu" && (
              <>
                <TotalCard bill={bill} count={list.count} people={members.length} compact />
                <p className="rounded-[14px] border border-dashed border-[var(--wm-line-strong)] px-4 py-6 text-sm text-[var(--wm-ink-2)]">
                  アーカイブ済みの会計には注文を足せません。
                </p>
              </>
            )
          ) : (
            <div hidden={view !== "menu"}>
              <MenuOrderPad
                registered={bill.totalAmount}
                colors={memberColors}
                tableId={table.id}
                tableName={table.name}
                eventDate={table.event_date}
                guest={guest}
                userId={userId}
                currentMemberId={currentMember.id}
                members={members}
                billing={billing}
                billingVersion={billingVersion}
                refreshTrigger={sync.menuRefresh}
                active={view === "menu"}
                whoSlotId={WHO_SLOT_ID}
                onOrderSaved={() => void refresh()}
                onCartCountChange={setCartCount}
                onGoToOrders={() => {
                  list.changeFilter(null)
                  openView("orders")
                }}
              />
            </div>
          )}
          {view === "orders" && (
            <>
              <section className="table-actions" aria-label="注文の追加と参加者">
                <TotalCard
                  bill={bill}
                  count={list.count}
                  people={members.length}
                  onJump={goToLedger}
                />
                <MemberList
                  entries={memberAmounts}
                  current={currentMember.id}
                  readOnly={readOnly}
                  colors={memberColors}
                  selected={list.memberId}
                  onSelect={selectMember}
                  extras={bill.taxMode === "excluded" || hasFees}
                  onAdd={openInvite}
                />
                {!readOnly && (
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
                      <AiOrderLauncher table={table.name} date={table.event_date} guest={guest} />
                    </div>
                  </div>
                )}
              </section>
              <OrderLedger
                list={list}
                members={members}
                colors={memberColors}
                readOnly={readOnly}
                ledgerRef={ledgerRef}
                onEdit={openEditor}
                onMovePage={goToLedger}
              />
            </>
          )}

          <TableCheckout
            active={view === "checkout"}
            table={table}
            currentUserId={userId}
            currentMemberId={currentMember.id}
            members={members}
            orders={orders}
            memberColorMap={memberColors}
            bill={bill}
            billing={billing}
            onInvite={openInvite}
            onOrder={() => openView("orders")}
            hasItems={orders.length > 0 || hasFees}
            payeeNote={sync.payeeNote}
            recordToken={sync.recordToken}
            setPayeeNote={sync.setPayeeNote}
            setRecordToken={sync.setRecordToken}
            syncFailed={syncFailed}
            paymentRefresh={sync.paymentRefresh}
            refresh={() => void refresh()}
          />
        </div>

        {editing && view === "orders" && !readOnly && (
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
          userId={userId}
          currentMemberId={currentMember.id}
          members={members}
          recent={orders}
          taxMode={billing.taxMode}
          billingVersion={billingVersion}
          returnFocusRef={addOrderButtonRef}
          onSaved={async () => {
            list.changeFilter(null)
            await refreshOrders()
          }}
        />
        <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
          <DialogContent
            className="sm:max-w-md"
            onCloseAutoFocus={event => focusOpener(event, inviteButtonRef)}
          >
            <DialogHeader className="text-left">
              <DialogTitle>参加者を追加</DialogTitle>
              <DialogDescription>{table.name}</DialogDescription>
            </DialogHeader>
            {inviteOpen && (
              <InviteMembers
                table={table}
                owner={table.owner_user_id === userId}
                onAdded={() => {
                  setInviteOpen(false)
                  void refresh()
                }}
              />
            )}
          </DialogContent>
        </Dialog>
        <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
          <DialogContent
            className="sm:max-w-md"
            onCloseAutoFocus={event => focusOpener(event, settingsButtonRef)}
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
              currentUserId={userId}
              bill={bill}
              billing={billing}
              refresh={() => void refresh()}
            />
          </DialogContent>
        </Dialog>
      </main>
    </>
  )
}
