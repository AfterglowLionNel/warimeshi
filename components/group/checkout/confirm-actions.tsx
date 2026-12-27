import type { SettlementConfirm } from "./use-settlement-confirm"

/** 会計を確定するボタンと、確定できない理由。 */
export function ConfirmActions({
  confirmation: { error, pending, conflicts, outOfSync, ready, saving, confirm },
  valid,
  editing,
  dirty,
  changed,
  hasSettlement,
  onCancel,
  refresh,
}: {
  confirmation: SettlementConfirm
  valid: boolean
  editing: boolean
  dirty: boolean
  changed: boolean
  hasSettlement: boolean
  onCancel: () => void
  refresh: () => void
}) {
  const canCancel = editing || dirty || changed
  const cancelLabel = editing ? "キャンセル" : "変更を戻す"
  return (
    <>
      {changed && (
        <p className="form-error" role="alert">
          別の画面で割り方が変わりました。最新の会計を確認してください。
        </p>
      )}
      {(error || outOfSync) && (
        <p className="form-error" role="alert">
          {error || "注文や参加者が変わりました。"}
          <button className="action-link" onClick={refresh}>
            再読み込み
          </button>
        </p>
      )}
      {valid && (
        <div className="checkout-dock">
          <div className="confirm-row">
            {canCancel && (
              <button type="button" className="plain-action" disabled={saving} onClick={onCancel}>
                {changed ? "最新の設定を読む" : cancelLabel}
              </button>
            )}
            {conflicts ? (
              <button
                type="button"
                className="outline-action"
                onClick={() =>
                  document.querySelector(".payment-warning")?.scrollIntoView({ block: "center" })
                }
              >
                支払い済みの金額を確認
              </button>
            ) : (
              <button type="button" className="main-action" onClick={confirm} disabled={!ready}>
                {confirmLabel({ saving, pending, hasSettlement })}
              </button>
            )}
          </div>
        </div>
      )}
      {!valid && canCancel && (
        <button type="button" className="action-link" onClick={onCancel}>
          {cancelLabel}
        </button>
      )}
    </>
  )
}

function confirmLabel(state: { saving: boolean; pending: boolean; hasSettlement: boolean }) {
  if (state.saving) return "保存中…"
  if (state.pending) return "計算中…"
  return state.hasSettlement ? "変更を確定" : "会計を確定"
}
