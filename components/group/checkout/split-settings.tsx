import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { normalizeNumber } from "@/components/layout/controls"
import type { TableMember } from "@/lib/types/group"
import { formatYen } from "@/lib/utils/format"
import { AdjustmentDialog } from "./adjustment-dialog"
import { describeAdjustment } from "./draft-rules"
import type { CheckoutDraft } from "./use-checkout-draft"

const SPLIT_MODES = [
  { mode: "equal", label: "均等に割る" },
  { mode: "weighted", label: "差をつける" },
] as const

/** 確定する前の、割り勘の設定。 */
export function SplitSettings({
  draft,
  members,
  currentMemberId,
  totalAmount,
  locked,
  adjusting,
  setAdjusting,
}: {
  draft: CheckoutDraft
  members: TableMember[]
  currentMemberId: string
  totalAmount: number
  locked: boolean
  adjusting: boolean
  setAdjusting: (open: boolean) => void
}) {
  const exempt = members.find(member => member.id === draft.exemptMemberId)
  const adjustment = describeAdjustment(draft.funAdjustment, members)
  return (
    <fieldset className="checkout-fields" disabled={locked}>
      <legend className="sr-only">割り勘の設定</legend>
      <PayerSelect draft={draft} members={members} currentMemberId={currentMemberId} />
      {draft.multiPayer && (
        <PaidAmountFields draft={draft} members={members} totalAmount={totalAmount} />
      )}

      <div className="text-tabs" role="group" aria-label="割り方">
        {SPLIT_MODES.map(({ mode, label }) => (
          <button
            key={mode}
            type="button"
            aria-pressed={draft.splitMode === mode}
            onClick={() => draft.setSplitMode(mode)}
          >
            {label}
          </button>
        ))}
      </div>
      <AdjustmentDialog
        draft={draft}
        members={members}
        locked={locked}
        open={adjusting}
        setOpen={setAdjusting}
      />
      {(exempt || adjustment) && (
        <p className="line-note">
          {[exempt && exempt.display_name + "は支払い0円", adjustment].filter(Boolean).join(" ・ ")}
        </p>
      )}
    </fieldset>
  )
}

function PayerSelect({
  draft,
  members,
  currentMemberId,
}: {
  draft: CheckoutDraft
  members: TableMember[]
  currentMemberId: string
}) {
  return (
    <div className="payer-line">
      <label htmlFor="payer">立て替えた人</label>
      <select
        className="straight-input"
        id="payer"
        value={draft.multiPayer ? "multiple" : draft.payerId}
        onChange={e => {
          const id = e.target.value
          draft.setMultiPayer(id === "multiple")
          if (id !== "multiple") draft.setPayerId(id)
        }}
      >
        {members.map(m => (
          <option key={m.id} value={m.id}>
            {m.display_name}
            {m.id === currentMemberId ? "（自分）" : ""}
          </option>
        ))}
        <option value="multiple">複数人で立て替え</option>
      </select>
    </div>
  )
}

function PaidAmountFields({
  draft,
  members,
  totalAmount,
}: {
  draft: CheckoutDraft
  members: TableMember[]
  totalAmount: number
}) {
  const { total, remaining, invalid } = draft.paid
  return (
    <div className="space-y-2">
      <p className="note">立て替えた人だけ、店に払った額を入力してください。</p>
      {members.map(m => (
        <div key={m.id} className="flex items-center gap-2">
          <Label htmlFor={`paid-${m.id}`} className="min-w-0 flex-1 text-base">
            {m.display_name}
          </Label>
          <Input
            id={`paid-${m.id}`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={10}
            autoComplete="off"
            placeholder="0"
            value={draft.paidAmounts[m.id] ?? ""}
            onChange={e => {
              const next = normalizeNumber(e.target.value)
              draft.setPaidAmounts(prev => ({ ...prev, [m.id]: next }))
            }}
            className="h-11 w-32 text-right text-base"
          />
          <span className="text-sm text-muted-foreground">円</span>
        </div>
      ))}
      {invalid && (
        <p className="form-error" role="alert">
          立て替えた額を0円以上の整数で入力してください。
        </p>
      )}
      <p
        role="status"
        className={`text-sm ${remaining === 0 ? "text-muted-foreground" : "text-destructive"}`}
      >
        <span className="whitespace-nowrap">入力 {formatYen(total)}</span> /{" "}
        <span className="whitespace-nowrap">会計 {formatYen(totalAmount)}</span>
        {remaining > 0 && `（あと ${formatYen(remaining)}）`}
        {remaining < 0 && `（${formatYen(-remaining)} 多い）`}
      </p>
    </div>
  )
}
