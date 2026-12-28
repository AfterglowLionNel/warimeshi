import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * 注文のダイアログの中で、縦に送れる入力欄。
 * 入力を止めている間は、枠に Tab で止まれるようにする。止まれないと、キーボードでは下まで送れない。
 * ダイアログの部品も、止めた入力欄へフォーカスを戻そうとして失敗し、「閉じる」から先へ進めなくなる。
 */
export function OrderFields({
  disabled,
  className,
  children,
}: {
  disabled: boolean
  className: string
  children: ReactNode
}) {
  return (
    <div
      role="region"
      aria-label="注文の内容"
      // また入力できるようになっても、枠に止まっていた人のフォーカスを失わせないように、-1 にして残す。
      tabIndex={disabled ? 0 : -1}
      className={cn("order-fields min-h-0 flex-1 overflow-y-auto px-5", className)}
    >
      <fieldset disabled={disabled} className="space-y-4">
        {children}
      </fieldset>
    </div>
  )
}
