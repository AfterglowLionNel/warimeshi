import type { ReactNode } from "react"

/** だれがいくら支払うかを出す場所。会計を読み込めたら children を出す。 */
export function PaymentsPanel({
  failed,
  loading,
  onRetry,
  children,
}: {
  failed: boolean
  loading: boolean
  onRetry: () => void
  children: ReactNode
}) {
  if (failed)
    return (
      <p role="alert">
        会計を取得できませんでした。
        <button className="action-link" onClick={onRetry}>
          再試行
        </button>
      </p>
    )
  if (loading)
    return (
      <p role="status" className="note">
        会計を確認中…
      </p>
    )
  return children
}

/** 参加者か注文が足りず、まだ割り勘を計算できないときの案内。 */
export function NothingToSplit({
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
