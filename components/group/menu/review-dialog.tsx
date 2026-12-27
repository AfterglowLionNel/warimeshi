import type { RefObject } from "react"
import { ConfirmAction } from "@/components/layout/controls"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { TableMember } from "@/lib/types/group"
import { formatYen } from "@/lib/utils/format"
import { allocateYen } from "@/lib/utils/money"
import { focusOpener } from "../focus-opener"
import { QuantityStepper } from "./quantity-stepper"
import type { MenuCart } from "./use-menu-cart"

/** 登録する前の確認。だれの・何を・いくつかを見て、ここでも数量を直せる。前の送信の結果が分からなければ、再送か選び直しを選ぶ。 */
export function ReviewDialog({
  open,
  setOpen,
  cart,
  priceLabel,
  busy,
  uncertain,
  error,
  onChange,
  onSubmit,
  onDiscard,
  returnFocusRef,
}: {
  open: boolean
  setOpen: (open: boolean) => void
  cart: MenuCart
  priceLabel: string
  busy: boolean
  uncertain: boolean
  error: string
  onChange: (itemId: string, memberIds: readonly string[], delta: number) => void
  onSubmit: () => void
  onDiscard: () => void
  returnFocusRef: RefObject<HTMLButtonElement | null>
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!busy) setOpen(next)
      }}
    >
      <DialogContent
        className="flex max-h-[calc(100dvh-1rem)] max-w-md flex-col gap-0 overflow-hidden p-0"
        onCloseAutoFocus={event => focusOpener(event, returnFocusRef)}
      >
        <DialogHeader className="border-b px-5 py-4 pr-12 text-left">
          <DialogTitle>注文の確認</DialogTitle>
          <DialogDescription>
            だれの・何を・いくつかを確かめて登録します。金額は{priceLabel}です。
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {/* 登録の途中や、結果が分からない間に変えた数量は送られないので、変えられないようにする。 */}
          <fieldset disabled={busy || uncertain} className="space-y-4">
            {cart.groups.map(({ key, people, lines }) => (
              <section key={key} className="space-y-1.5">
                <h3 className="text-[13px] font-semibold text-[var(--wm-ink-2)]">
                  {peopleLabel(people)}
                </h3>
                <ul className="overflow-hidden rounded-[12px] border border-[var(--wm-line)]">
                  {lines.map(({ item, memberIds, qty }, i) => (
                    <li
                      key={item.id}
                      className={`flex items-center gap-3 px-3 py-2 ${i ? "border-t border-[var(--wm-line)]" : ""}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="break-words text-[14px] font-medium leading-snug">
                          {item.name}
                        </div>
                        <div className="wm-num mt-0.5 text-[12.5px] text-[var(--wm-ink-3)]">
                          {formatYen(item.unitPrice * qty)}
                          {people.length > 1 && (
                            <>（1人 {shareRange(item.unitPrice * qty, people.length)}）</>
                          )}
                        </div>
                      </div>
                      <QuantityStepper
                        name={item.name}
                        qty={qty}
                        onChange={delta => onChange(item.id, memberIds, delta)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {cart.groups.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                選んだ商品はありません。
              </p>
            )}
          </fieldset>
        </div>
        <div className="space-y-2 border-t px-5 py-3">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {uncertain && (
            <>
              {!error && (
                <p role="status" className="note">
                  前の送信結果を確認できませんでした。同じ内容で再送できます。
                </p>
              )}
              <ConfirmAction
                title="選んだ商品を消しますか？"
                detail="登録済みの注文は消えません。一覧を確認してから、足りない商品を選び直してください。"
                action="選んだ商品を消す"
                onConfirm={onDiscard}
              >
                <button className="action-link" type="button" disabled={busy}>
                  選んだ商品を消して一覧を確認
                </button>
              </ConfirmAction>
            </>
          )}
          <div className="flex items-baseline justify-between text-[14px]">
            <span>
              {cart.count}品の小計（{priceLabel}）
            </span>
            <span className="wm-num text-[18px] font-bold">{formatYen(cart.subtotal)}</span>
          </div>
          <Button
            type="button"
            className="min-h-12 w-full text-[15px]"
            disabled={busy || (cart.count === 0 && !uncertain)}
            onClick={onSubmit}
          >
            {submitLabel(busy, uncertain)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function submitLabel(busy: boolean, uncertain: boolean) {
  if (busy) return "登録中…"
  return uncertain ? "同じ内容で再送" : "注文を登録"
}

function peopleLabel(people: TableMember[]) {
  if (people.length > 1) return `${people.map(m => m.display_name).join("・")} でシェア`
  return people[0]?.display_name ?? "不明"
}

/** 1人あたりの額。割り切れないときは、少ない人の額〜多い人の額にする。 */
function shareRange(total: number, people: number) {
  const shares = allocateYen(total, Array<number>(people).fill(1))
  const [most, least] = [shares[0], shares[shares.length - 1]]
  return least === most ? formatYen(most) : `${formatYen(least)}〜${formatYen(most)}`
}
