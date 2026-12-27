"use client"

import { useState } from "react"
import Link from "next/link"
import type { Bill, BillingSettings } from "@/lib/utils/billing"
import { BillBreakdown } from "./bill-breakdown"
import { BillingEditor } from "./billing-editor"
import { ChevronRight, Pencil } from "lucide-react"
import { TaxiArt } from "@/components/layout/illustrations"
import type { Table, TableMember, Order } from "@/lib/types/group"
import { formatYen } from "@/lib/utils/format"
import { ConfirmActions } from "./checkout/confirm-actions"
import { RecordDialog } from "./checkout/record-dialog"
import { SplitSettings } from "./checkout/split-settings"
import { useCheckoutDraft } from "./checkout/use-checkout-draft"
import { usePayeeNote } from "./checkout/use-payee-note"
import { settlementRequest, useSettlementConfirm } from "./checkout/use-settlement-confirm"
import { PaymentTracker } from "./payment-tracker"
import type { Settlement } from "./use-settlement"

interface CheckoutProps {
  active: boolean
  table: Table
  currentUserId: string
  currentMemberId: string
  members: TableMember[]
  orders: Order[]
  memberColorMap: Record<string, string>
  bill: Bill
  billing: BillingSettings
  onOrder: () => void
  onInvite: (button: HTMLButtonElement) => void
  hasItems: boolean
  payeeNote: string | null
  recordToken: string | null
  setPayeeNote: (value: string | null) => void
  setRecordToken: (value: string | null) => void
  syncFailed: boolean
  paymentRefresh: number
  refresh: () => void
}

export function TableCheckout({
  active,
  table,
  currentUserId,
  currentMemberId,
  members,
  orders,
  memberColorMap,
  bill,
  billing,
  onInvite,
  onOrder,
  hasItems,
  payeeNote,
  recordToken,
  setPayeeNote,
  setRecordToken,
  syncFailed,
  paymentRefresh,
  refresh,
}: CheckoutProps) {
  const isTableOwner = table.owner_user_id === currentUserId
  const canSettle = (isTableOwner || !table.owner_user_id) && !table.is_archived
  const [editing, setEditing] = useState(false)
  const [adjusting, setAdjusting] = useState(false)
  const { draft, settlement, settingsLoaded } = useCheckoutDraft({
    tableId: table.id,
    active,
    paymentRefresh,
    members,
    currentMemberId,
    totalAmount: bill.totalAmount,
  })
  const payee = usePayeeNote(table.id, payeeNote, setPayeeNote)

  const { saved, changed, failed, loading } = settlement
  const hasSettlement = !!saved?.payerId
  const showDraft =
    canSettle &&
    (!hasSettlement || editing || draft.dirty || !!saved?.needsRecalculation || changed)
  const readyToSplit = hasItems && members.length >= 2
  const { paid } = draft
  const valid =
    readyToSplit &&
    (!draft.multiPayer || (!!paid.entries.length && !paid.invalid && paid.remaining === 0))
  const canPreview =
    active &&
    settingsLoaded &&
    showDraft &&
    valid &&
    !syncFailed &&
    !changed &&
    !draft.roulette.spinningAdjustmentType
  const confirmation = useSettlementConfirm({
    request: canPreview ? settlementRequest(table.id, draft) : null,
    saved,
    paymentRefresh,
    members,
    totalAmount: bill.totalAmount,
    onSaved: () => {
      draft.markSaved()
      setEditing(false)
      settlement.reload()
    },
    refresh,
  })
  const recordUrl =
    recordToken && typeof window !== "undefined"
      ? `${window.location.origin}/record/${recordToken}`
      : null

  if (!active) return null
  const closed = hasSettlement && !showDraft && !saved.needsRecalculation
  const receipt = closed ? saved.bill : bill
  return (
    <>
      <div className="payment-panel" id="payments-panel">
        {failed ? (
          <p role="alert">
            会計を取得できませんでした。
            <button className="action-link" onClick={refresh}>
              再試行
            </button>
          </p>
        ) : loading ? (
          <p role="status" className="note">
            会計を確認中…
          </p>
        ) : (
          saved &&
          (showDraft && !readyToSplit ? (
            <NothingToSplit
              needsMembers={members.length < 2}
              onInvite={onInvite}
              onOrder={onOrder}
            />
          ) : (
            <PaymentTracker
              settlement={saved}
              preview={confirmation.preview}
              showDraft={showDraft}
              shareBlocked={syncFailed}
              weighted={draft.splitMode === "weighted"}
              weights={draft.memberWeights}
              exemptId={draft.exemptMemberId}
              setWeight={(id, weight) =>
                draft.setMemberWeights(prev => ({ ...prev, [id]: weight }))
              }
              readOnly={table.is_archived || syncFailed || confirmation.saving}
              isOwner={isTableOwner}
              currentUserId={currentUserId}
              tableName={table.name}
              eventDate={table.event_date}
              currentMemberId={currentMemberId}
              memberColorMap={memberColorMap}
              members={members}
              orders={orders}
              canSettle={canSettle}
              payeeNote={payeeNote}
              recordUrl={recordUrl}
              refresh={refresh}
            />
          ))
        )}
      </div>
      <section
        className="split-settings"
        id="split-settings"
        aria-label="お会計"
        data-draft={showDraft}
      >
        <div className="checkout-total">
          <div className="receipt-row">
            <h2 className="font-semibold">
              {closed ? "確定した合計" : "お会計"}
              <small>{members.length}人</small>
            </h2>
            {isTableOwner && !table.is_archived && !closed && (
              <BillingEditor
                compact
                tableId={table.id}
                version={table.billing_version ?? 0}
                value={billing}
                orderSubtotal={bill.orderSubtotal}
                memberCount={members.length}
                onSaved={refresh}
              />
            )}
          </div>
          <strong className="yen">
            {receipt.totalAmount.toLocaleString("ja-JP")}
            <small>円</small>
          </strong>
          {(receipt.coverSubtotal > 0 ||
            receipt.chargeSubtotal > 0 ||
            receipt.taxMode === "excluded") && <BillBreakdown bill={receipt} hideTotal />}
        </div>

        {showDraft && saved?.needsRecalculation && (
          <p role="status" className="line-note">
            前回の確定額は{formatYen(saved.totalAmount)}です。変更後の負担額を確認してください。
          </p>
        )}
        {showDraft && readyToSplit && (
          <SplitSettings
            draft={draft}
            members={members}
            currentMemberId={currentMemberId}
            totalAmount={bill.totalAmount}
            locked={!settingsLoaded || confirmation.saving || changed}
            adjusting={adjusting}
            setAdjusting={setAdjusting}
          />
        )}
        {showDraft && settingsLoaded && (
          <ConfirmActions
            confirmation={confirmation}
            valid={valid}
            editing={editing}
            dirty={draft.dirty}
            changed={changed}
            hasSettlement={hasSettlement}
            onCancel={() => {
              settlement.reset()
              setEditing(false)
            }}
            refresh={refresh}
          />
        )}

        {closed && (
          <SavedSummary
            saved={saved}
            canSettle={canSettle}
            onEdit={() => {
              setEditing(true)
              requestAnimationFrame(() => document.getElementById("payer")?.focus())
            }}
          />
        )}
        {!canSettle && !table.is_archived && !hasSettlement && (
          <p className="note">幹事が会計を確定すると、自分の支払いを確認できます。</p>
        )}

        {(isTableOwner || recordUrl) && (
          <RecordDialog
            table={table}
            isTableOwner={isTableOwner}
            payee={payee}
            recordUrl={recordUrl}
            setRecordToken={setRecordToken}
          />
        )}
        <Link href={`/group/table/${table.invite_token}/taxi`} className="checkout-taxi fine-rule">
          <TaxiArt />
          <strong>タクシー代を記録</strong>
          <ChevronRight size={17} aria-hidden />
        </Link>
      </section>
    </>
  )
}

function NothingToSplit({
  needsMembers,
  onInvite,
  onOrder,
}: {
  needsMembers: boolean
  onInvite: (button: HTMLButtonElement) => void
  onOrder: () => void
}) {
  return (
    <div className="checkout-empty">
      <h2 className="title-2">
        {needsMembers ? "参加者を招待しましょう" : "まだ注文がありません"}
      </h2>
      {needsMembers ? (
        <button type="button" className="outline-action" onClick={e => onInvite(e.currentTarget)}>
          参加者を追加
        </button>
      ) : (
        <button type="button" className="outline-action" onClick={onOrder}>
          注文画面へ
        </button>
      )}
    </div>
  )
}

function SavedSummary({
  saved,
  canSettle,
  onEdit,
}: {
  saved: Settlement
  canSettle: boolean
  onEdit: () => void
}) {
  return (
    <div className="saved-summary">
      <div className="receipt-row">
        <span>割り方</span>
        <strong>{saved.splitMode === "weighted" ? "差をつける" : "均等割り"}</strong>
      </div>
      {saved.payers.map(p => (
        <div className="receipt-row" key={p.memberId}>
          <span>
            <bdi>{p.name}</bdi>の立替額
          </span>
          <strong>{formatYen(p.amount)}</strong>
        </div>
      ))}
      {canSettle && (
        <button type="button" className="outline-action w-full" onClick={onEdit}>
          <Pencil size={15} aria-hidden />
          割り方を変更
        </button>
      )}
    </div>
  )
}
