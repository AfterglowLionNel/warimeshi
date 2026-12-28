"use client"

import { AiOrderLauncher } from "./ai-order-launcher"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { groupMenuByCategory, type MenuItem } from "@/lib/menu/types"
import type { TableMember } from "@/lib/types/group"
import type { BillingSettings } from "@/lib/utils/billing"
import { formatYen } from "@/lib/utils/format"
import { MenuEditor } from "./menu-editor"
import { Basket } from "./menu/basket"
import { MAX_LINES } from "./menu/cart"
import { MemberPicker } from "./menu/member-picker"
import { MenuCatalog } from "./menu/menu-catalog"
import { ReviewDialog } from "./menu/review-dialog"
import { useCartSubmit } from "./menu/use-cart-submit"
import { useMenuCart } from "./menu/use-menu-cart"
import { useTableMenu } from "./menu/use-table-menu"

/** メニューから、だれが・何を・いくつを選んで注文する（居酒屋のスマホ注文と同じ流れ）。 */
export function MenuOrderPad({
  tableId,
  tableName,
  eventDate,
  guest,
  userId,
  currentMemberId,
  members,
  registered,
  colors,
  billing,
  billingVersion,
  refreshTrigger,
  active,
  whoSlotId,
  onOrderSaved,
  onCartCountChange,
  onGoToOrders,
}: {
  tableId: string
  tableName: string
  eventDate?: string | null
  guest: boolean
  userId: string
  currentMemberId: string
  members: TableMember[]
  registered: number
  colors: Record<string, string>
  billing: BillingSettings
  billingVersion: number
  refreshTrigger: number
  active: boolean
  // 「だれの注文」の帯を入れる要素の id。無ければ、その場に出す。
  whoSlotId?: string
  onOrderSaved: () => void | Promise<void>
  onCartCountChange: (count: number) => void
  onGoToOrders: () => void
}) {
  const headingId = useId()
  const priceLabel = billing.taxMode === "excluded" ? "税抜" : "税込"
  const [reviewOpen, setReviewOpen] = useState(false)
  const [query, setQuery] = useState("")
  const reviewButton = useRef<HTMLButtonElement>(null)

  const { items, loading, loadError, reload } = useTableMenu(tableId, refreshTrigger)
  const cart = useMenuCart({
    storageKey: `wm-menu-cart:${tableId}:${userId}`,
    items,
    members,
    currentMemberId,
  })
  const { busy, uncertain, error, setError, message, setMessage, submit } = useCartSubmit({
    tableId,
    billingVersion,
    cart,
    reloadMenu: reload,
    onSaved: () => {
      setReviewOpen(false)
      return onOrderSaved()
    },
  })
  useEffect(() => {
    onCartCountChange(cart.count)
  }, [cart.count, onCartCountChange])

  const openReview = () => {
    setError("")
    setReviewOpen(true)
  }
  const handleQuantityChange = (itemId: string, memberIds: readonly string[], delta: number) => {
    // 前に送った分が登録されたか分からない間は変えず、送り直すか選び直すかを確認の画面で選んでもらう。
    if (uncertain) return openReview()
    setMessage("")
    const changed = cart.change(itemId, memberIds, delta)
    setError(
      changed ? "" : `一度に登録できるのは${MAX_LINES}行までです。先に登録してから続けてください。`,
    )
  }

  // だれの注文かを選ぶ帯。画面の上の固定の帯（whoSlotId）に入れ、メニューを下まで送っても変えられるようにする。
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setSlot(active && whoSlotId ? document.getElementById(whoSlotId) : null)
  }, [active, whoSlotId, items.length])
  const memberPicker = <MemberPicker cart={cart} members={members} colors={colors} />

  return (
    <section className="menu-pad" aria-labelledby={headingId}>
      <div className="menu-catalog">
        <h2 id={headingId} className="sr-only">
          メニューから注文
        </h2>
        {loadError && (
          <div role="alert" className="space-y-2 text-sm">
            <p>{loadError}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={reload}>
              メニューを再取得
            </Button>
          </div>
        )}
        <p
          role="status"
          className={
            message
              ? "rounded-[12px] border border-[var(--wm-line)] bg-card px-3.5 py-2.5 text-sm"
              : "sr-only"
          }
        >
          {message}
          {message && (
            <>
              {" "}
              <button
                type="button"
                className="font-semibold text-[var(--wm-accent-pressed)] underline underline-offset-4"
                onClick={onGoToOrders}
              >
                注文一覧を見る
              </button>
            </>
          )}
        </p>
        {error && !reviewOpen && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {loading ? (
          <p role="status" className="py-6 text-center text-sm text-muted-foreground">
            メニューを読み込んでいます…
          </p>
        ) : items.length === 0 ? (
          <div className="menu-start">
            <h3 className="title-2">メニューを作る</h3>
            <p className="mt-2">
              AIに店名と支店名を伝えて調べてもらうか、メニューの写真を送ります。保存すると、みんながボタンで品物を選べます。
            </p>
          </div>
        ) : (
          <>
            {slot ? createPortal(memberPicker, slot) : memberPicker}
            <MenuCatalog
              items={items}
              idPrefix={headingId}
              query={query}
              setQuery={setQuery}
              cart={cart}
              onChange={handleQuantityChange}
            />
            <p className="note">
              金額は{priceLabel}です。
              {billing.taxMode === "excluded" ? "消費税は合計に加わります。" : ""}
            </p>
          </>
        )}

        {!loading && (
          <div className="flex flex-wrap items-center gap-3">
            <AiOrderLauncher
              table={tableName}
              date={eventDate}
              guest={guest}
              menu
              className={items.length ? "action-link" : "outline-action"}
            />
            <EditMenuDialog
              tableId={tableId}
              userId={userId}
              items={items}
              taxMode={billing.taxMode}
              billingVersion={billingVersion}
              onChanged={reload}
            />
          </div>
        )}
      </div>
      <section className="menu-cart" aria-label="メニューからの注文">
        <div className="registered-total receipt-row">
          <span>登録済みの合計</span>
          <strong>{formatYen(registered)}</strong>
        </div>
        {!!items.length && <Basket groups={cart.groups} colors={colors} />}
        {cart.count > 0 && active && (
          <div className="menu-review">
            <button ref={reviewButton} className="main-action" type="button" onClick={openReview}>
              <span>
                {cart.count}品 {formatYen(cart.subtotal)}
                <small>（{priceLabel}）</small>
              </span>
              <span>確認して登録</span>
            </button>
          </div>
        )}
      </section>

      <ReviewDialog
        open={reviewOpen}
        setOpen={setReviewOpen}
        cart={cart}
        priceLabel={priceLabel}
        busy={busy}
        uncertain={uncertain}
        error={error}
        onChange={handleQuantityChange}
        onSubmit={submit}
        onDiscard={() => {
          cart.clear()
          setError("")
          setReviewOpen(false)
          // 前の分が登録されたかを一覧で確かめられるように、最新の注文を読み直す。
          void onOrderSaved()
          onGoToOrders()
        }}
        returnFocusRef={reviewButton}
      />
    </section>
  )
}

function EditMenuDialog({
  items,
  ...editor
}: {
  tableId: string
  userId: string
  items: MenuItem[]
  taxMode: BillingSettings["taxMode"]
  billingVersion: number
  onChanged: () => Promise<void>
}) {
  const categories = useMemo(
    () => groupMenuByCategory(items).flatMap(group => group.category ?? []),
    [items],
  )
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="plain-action">
          <Pencil size={16} aria-hidden />
          {items.length ? "メニューを編集" : "手入力で作る"}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader className="pr-7 text-left">
          <DialogTitle>メニューを編集</DialogTitle>
          <DialogDescription>保存した商品はテーブルの参加者が選べます。</DialogDescription>
        </DialogHeader>
        <MenuEditor items={items} categories={categories} {...editor} />
      </DialogContent>
    </Dialog>
  )
}
