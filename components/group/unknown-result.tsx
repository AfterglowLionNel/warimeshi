import { ConfirmAction } from "@/components/layout/controls"

/** 送った内容が登録されたか分からないときの案内と、送り直さずに入力を消す操作。 */
export function UnknownResult({
  explained,
  label,
  title,
  detail,
  action,
  disabled,
  onDiscard,
}: {
  /** 分からない理由を、エラーとしてすでに出しているか。 */
  explained: boolean
  label: string
  title: string
  detail: string
  action: string
  disabled: boolean
  onDiscard: () => void
}) {
  return (
    <>
      {!explained && (
        <p role="status" className="note">
          前の送信結果を確認できませんでした。同じ内容で再送できます。
        </p>
      )}
      <ConfirmAction title={title} detail={detail} action={action} onConfirm={onDiscard}>
        <button className="action-link" type="button" disabled={disabled}>
          {label}
        </button>
      </ConfirmAction>
    </>
  )
}
