"use client"

import { AiOrderLauncher } from "./ai-order-launcher"

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Check, Minus, Pencil, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { finishOperation, menuHeaders, operationId } from "@/lib/menu/client"
import { groupMenuByCategory, type MenuItem } from "@/lib/menu/types"
import type { TableMember } from "@/lib/types/group"
import type { BillingSettings } from "@/lib/utils/billing"
import { formatYen } from "@/lib/utils/format"
import { allocateYen, orderTotal } from "@/lib/utils/money"
import { MenuEditor } from "./menu-editor"

// だれの注文か（1人、またはシェアする複数人）と商品の組で1行。
type CartLine = { itemId: string; memberIds: string[]; qty: number }
type Saved = { cart: CartLine[]; who: string[]; share: boolean }
const MAX_LINES = 50
const MAX_QTY = 99
// 商品がこの数を超えたら、名前で探す欄を出す。
const SEARCH_FROM = 12
const lineKey = (memberIds: readonly string[]) => [...memberIds].sort().join(",")

function readSaved(key: string): Saved | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) || "null") as Partial<Saved> | null
    if (!raw || !Array.isArray(raw.cart)) return null
    const cart = raw.cart
      .filter(
        (l): l is CartLine =>
          !!l &&
          typeof l.itemId === "string" &&
          Array.isArray(l.memberIds) &&
          l.memberIds.every(id => typeof id === "string") &&
          Number.isInteger(l.qty) &&
          l.qty > 0 &&
          l.qty <= MAX_QTY,
      )
      .slice(0, MAX_LINES)
    return {
      cart,
      who: Array.isArray(raw.who)
        ? raw.who.filter((id): id is string => typeof id === "string")
        : [],
      share: raw.share === true,
    }
  } catch {
    return null
  }
}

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
  const storeKey = `wm-menu-cart:${tableId}:${userId}`
  const orderKey = `wm-menu-order:${tableId}:${userId}`
  const priceLabel = billing.taxMode === "excluded" ? "税抜" : "税込"
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [who, setWho] = useState<string[]>([currentMemberId])
  const [share, setShare] = useState(false)
  const [cart, setCart] = useState<CartLine[]>([])
  const [restored, setRestored] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const running = useRef(false)
  const reviewButton = useRef<HTMLButtonElement>(null)

  const reload = useCallback(async () => {
    try {
      const response = await fetch(`/api/tables/${tableId}/menu`, {
        headers: menuHeaders(),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを取得できません。")
      setItems(result.items)
      setLoadError("")
    } catch (e) {
      setLoadError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "メニューを取得できません。再試行してください。",
      )
    } finally {
      setLoading(false)
    }
  }, [tableId])
  useEffect(() => {
    void reload()
  }, [reload, refreshTrigger])

  useEffect(() => {
    const saved = readSaved(storeKey)
    if (saved) {
      setCart(saved.cart)
      setShare(saved.share)
      if (saved.who.length) setWho(saved.who)
    }
    setRestored(true)
  }, [storeKey])
  useEffect(() => {
    if (!restored) return
    try {
      if (cart.length)
        sessionStorage.setItem(storeKey, JSON.stringify({ cart, who, share } satisfies Saved))
      else sessionStorage.removeItem(storeKey)
    } catch {
      /* 保存できない環境では、画面を開いている間だけ保持する */
    }
  }, [restored, storeKey, cart, who, share])

  const memberIds = useMemo(() => members.map(m => m.id), [members])
  const nameOf = useCallback(
    (id: string) => members.find(m => m.id === id)?.display_name ?? "不明",
    [members],
  )
  const byId = useMemo(() => new Map(items.map(item => [item.id, item])), [items])
  // 外された参加者と、メニューから消えた商品の行は数えない。
  const liveCart = useMemo(
    () =>
      cart.filter(
        line => byId.has(line.itemId) && line.memberIds.every(id => memberIds.includes(id)),
      ),
    [cart, byId, memberIds],
  )
  const chosen = useMemo(() => {
    const valid = who.filter(id => memberIds.includes(id))
    if (share) return valid
    return valid.length ? [valid[0]] : memberIds.includes(currentMemberId) ? [currentMemberId] : []
  }, [who, share, memberIds, currentMemberId])
  const canAdd = share ? chosen.length >= 2 : chosen.length === 1
  const selection = lineKey(chosen)
  const count = liveCart.reduce((sum, line) => sum + line.qty, 0)
  const subtotal = liveCart.reduce(
    (sum, line) => sum + byId.get(line.itemId)!.unitPrice * line.qty,
    0,
  )
  useEffect(() => {
    onCartCountChange(count)
  }, [count, onCartCountChange])

  const groups = useMemo(() => {
    const q = query.normalize("NFKC").toLowerCase().trim()
    return groupMenuByCategory(
      q ? items.filter(item => item.name.normalize("NFKC").toLowerCase().includes(q)) : items,
    )
  }, [items, query])
  const categoryNames = useMemo(
    () =>
      groupMenuByCategory(items)
        .map(group => group.category)
        .filter((name): name is string => !!name),
    [items],
  )

  const change = (itemId: string, ids: readonly string[], delta: number) => {
    setMessage("")
    setError("")
    setCart(lines => {
      const key = lineKey(ids)
      const index = lines.findIndex(
        line => line.itemId === itemId && lineKey(line.memberIds) === key,
      )
      if (index < 0) {
        if (delta <= 0) return lines
        if (lines.length >= MAX_LINES) {
          setError(`一度に登録できるのは${MAX_LINES}行までです。先に登録してから続けてください。`)
          return lines
        }
        return [...lines, { itemId, memberIds: [...ids], qty: 1 }]
      }
      const qty = Math.min(MAX_QTY, lines[index].qty + delta)
      return qty <= 0
        ? lines.filter((_, i) => i !== index)
        : lines.map((line, i) => (i === index ? { ...line, qty } : line))
    })
  }

  const pickMember = (id: string) => {
    if (!share) {
      setWho([id])
      return
    }
    setWho(chosen.includes(id) ? chosen.filter(value => value !== id) : [...chosen, id])
  }

  async function submit() {
    if (running.current || !liveCart.length) return
    setError("")
    setMessage("")
    try {
      const orders = liveCart.map(line => {
        const item = byId.get(line.itemId)!
        orderTotal(item.unitPrice, line.qty)
        return {
          table_id: tableId,
          menu_item_id: item.id,
          menu_version: item.version,
          billing_version: billingVersion,
          item_name: item.name,
          unit_price: item.unitPrice,
          member_id: line.memberIds[0],
          ...(line.memberIds.length > 1 ? { member_ids: line.memberIds } : {}),
          quantity: line.qty,
        }
      })
      running.current = true
      setBusy(true)
      const requestId = await operationId(orderKey, orders)
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: menuHeaders(),
        body: JSON.stringify({ requestId, orders }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        // 版が合わないときは、最新のメニューを読み直す。次は新しい内容として送る。
        if (response.status >= 400 && response.status < 500) finishOperation(orderKey)
        if (response.status === 409) void reload()
        throw new Error(result.error || "注文を保存できませんでした。")
      }
      finishOperation(orderKey)
      setCart([])
      setReviewOpen(false)
      setMessage(`${count}品を注文に登録しました。`)
      await onOrderSaved()
    } catch (e) {
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "保存結果を確認できません。入力は残しています。同じ内容でもう一度登録できます。",
      )
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const stepper = (item: MenuItem, ids: readonly string[], qty: number, enabled: boolean) => (
    <div className="flex shrink-0 items-center gap-1">
      {qty > 0 && (
        <>
          <button
            type="button"
            aria-label={`${item.name}を1つ減らす`}
            onClick={() => change(item.id, ids, -1)}
            className="inline-flex size-11 items-center justify-center rounded-full border border-[var(--wm-line-strong)] bg-card text-[var(--wm-ink-2)] active:bg-[var(--wm-surface)]"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span
            className="wm-num min-w-7 text-center text-[16px] font-bold"
            aria-label={`${qty}個`}
          >
            {qty}
          </span>
        </>
      )}
      <button
        type="button"
        disabled={!enabled || qty >= MAX_QTY}
        aria-label={`${item.name}を1つ増やす`}
        onClick={() => change(item.id, ids, 1)}
        className={`inline-flex size-11 items-center justify-center rounded-full transition-colors disabled:opacity-40 ${qty > 0 ? "bg-[var(--wm-accent)] text-white active:bg-[var(--wm-accent-pressed)]" : "border border-[var(--wm-line-strong)] bg-card text-[var(--wm-accent-pressed)] active:bg-[var(--wm-accent-soft)]"}`}
      >
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  )

  // だれの注文かを選ぶ帯。画面の上の固定の帯（whoSlotId）に入れ、メニューを下まで送っても変えられるようにする。
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setSlot(active && whoSlotId ? document.getElementById(whoSlotId) : null)
  }, [active, whoSlotId, items.length])
  const whoBar = (
    <div className="menu-people" data-share={share}>
      <span className="choose-who" aria-hidden>
        {share ? "シェアする人" : "注文する人"}
      </span>
      <div role="group" aria-label={share ? "シェアする人" : "注文する人"} className="menu-choices">
        {members.map(member => {
          const selected = chosen.includes(member.id)
          return (
            <button
              key={member.id}
              type="button"
              aria-pressed={selected}
              onClick={() => pickMember(member.id)}
              style={{ backgroundColor: selected ? colors[member.id] : undefined }}
            >
              {selected && <Check size={16} aria-hidden />}
              <bdi>{member.display_name}</bdi>
            </button>
          )
        })}
      </div>
      {!share && (
        <select
          className="straight-input menu-choose-one"
          value={chosen[0] || ""}
          aria-label="注文する人"
          onChange={e => pickMember(e.target.value)}
        >
          {members.map(m => (
            <option key={m.id} value={m.id}>
              {m.display_name}
            </option>
          ))}
        </select>
      )}
      <label className="menu-share">
        <Switch
          checked={share}
          onCheckedChange={value => {
            setShare(value)
            if (!value) setWho([chosen[0] || currentMemberId])
          }}
        />
        シェア
      </label>
      {share && (
        <span className="menu-hint note" role="status">
          {chosen.length < 2 ? "2人以上選んでください。" : `${chosen.length}人で分けます。`}
        </span>
      )}
    </div>
  )

  // 確認の画面では、だれの注文かごとにまとめる。
  const reviewGroups = useMemo(() => {
    const map = new Map<string, CartLine[]>()
    for (const line of liveCart) {
      const key = lineKey(line.memberIds)
      map.set(key, [...(map.get(key) ?? []), line])
    }
    return [...map.values()]
  }, [liveCart])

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
            {slot ? createPortal(whoBar, slot) : whoBar}

            {(categoryNames.length > 1 || items.length > SEARCH_FROM) && (
              <div className="catalog-tools">
                {categoryNames.length > 1 && !query.trim() && (
                  <nav aria-label="メニューの区分">
                    <div className="flex gap-1.5">
                      {groupMenuByCategory(items).map((group, index) => (
                        <button
                          key={group.category ?? "__rest"}
                          type="button"
                          onClick={() =>
                            document.getElementById(`${headingId}-cat-${index}`)?.scrollIntoView({
                              block: "start",
                              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                                .matches
                                ? "auto"
                                : "smooth",
                            })
                          }
                          className="plain-action"
                        >
                          {group.category ?? "その他"}
                        </button>
                      ))}
                    </div>
                  </nav>
                )}
                {items.length > SEARCH_FROM && (
                  <Input
                    type="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="商品名で探す"
                    aria-label="商品名で探す"
                    className="h-11 text-base"
                  />
                )}
              </div>
            )}

            {groups.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                一致する商品がありません。
              </p>
            )}
            {groups.map((group, index) => (
              <section
                key={group.category ?? "__rest"}
                id={query.trim() ? undefined : `${headingId}-cat-${index}`}
                className="catalog-group"
              >
                <h3 className="receipt-row">
                  <span>{group.category ?? "その他"}</span>
                  <span className="note font-normal">{group.items.length}品</span>
                </h3>
                <ul>
                  {group.items.map(item => {
                    const qty =
                      liveCart.find(
                        line => line.itemId === item.id && lineKey(line.memberIds) === selection,
                      )?.qty ?? 0
                    return (
                      <li key={item.id} className="catalog-item">
                        <div className="catalog-product">
                          <strong>{item.name}</strong>
                          <span>{formatYen(item.unitPrice)}</span>
                        </div>
                        {stepper(item, chosen, qty, canAdd)}
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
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
                <MenuEditor
                  tableId={tableId}
                  userId={userId}
                  items={items}
                  categories={categoryNames}
                  taxMode={billing.taxMode}
                  billingVersion={billingVersion}
                  onChanged={reload}
                />
              </DialogContent>
            </Dialog>
          </div>
        )}
      </div>
      <section className="menu-cart" aria-label="メニューからの注文">
        <div className="registered-total receipt-row">
          <span>登録済みの合計</span>
          <strong>{formatYen(registered)}</strong>
        </div>
        {!!items.length && (
          <div className="basket">
            <h3 className="title-2">選んだ商品</h3>
            {!reviewGroups.length && (
              <p className="note">注文する人を選び、商品の「＋」で数量を増やします。</p>
            )}
            {reviewGroups.length > 0 && (
              <div className="basket-items" tabIndex={0} aria-label="登録前の内訳" role="region">
                {reviewGroups.map(lines => {
                  const ids = lines[0].memberIds
                  return (
                    <div className="basket-person" key={lineKey(ids)}>
                      <h4>
                        {ids.map(id => (
                          <span
                            key={id}
                            className="member-ink"
                            style={{ backgroundColor: colors[id] }}
                          >
                            <bdi>{nameOf(id)}</bdi>
                          </span>
                        ))}
                        {ids.length > 1 && <span className="note">でシェア</span>}
                      </h4>
                      {lines.map(line => {
                        const item = byId.get(line.itemId)!
                        return (
                          <div key={line.itemId} className="basket-item">
                            <span>
                              {item.name} × {line.qty}
                            </span>
                            <strong>{formatYen(item.unitPrice * line.qty)}</strong>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
        {count > 0 && active && (
          <div className="menu-review">
            <button
              ref={reviewButton}
              className="main-action"
              type="button"
              onClick={() => {
                setError("")
                setReviewOpen(true)
              }}
            >
              <span>
                {count}品 {formatYen(subtotal)}
                <small>（{priceLabel}）</small>
              </span>
              <span>確認して登録</span>
            </button>
          </div>
        )}
      </section>

      <Dialog
        open={reviewOpen}
        onOpenChange={open => {
          if (!busy) setReviewOpen(open)
        }}
      >
        <DialogContent
          className="flex max-h-[calc(100dvh-1rem)] max-w-md flex-col gap-0 overflow-hidden p-0"
          onCloseAutoFocus={event => {
            if (reviewButton.current?.isConnected) {
              event.preventDefault()
              reviewButton.current.focus()
            }
          }}
        >
          <DialogHeader className="border-b px-5 py-4 pr-12 text-left">
            <DialogTitle>注文の確認</DialogTitle>
            <DialogDescription>
              だれの・何を・いくつかを確かめて登録します。金額は{priceLabel}です。
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {reviewGroups.map(lines => {
              const ids = lines[0].memberIds
              return (
                <section key={lineKey(ids)} className="space-y-1.5">
                  <h3 className="text-[13px] font-semibold text-[var(--wm-ink-2)]">
                    {ids.length > 1 ? `${ids.map(nameOf).join("・")} でシェア` : nameOf(ids[0])}
                  </h3>
                  <ul className="overflow-hidden rounded-[12px] border border-[var(--wm-line)]">
                    {lines.map((line, i) => {
                      const item = byId.get(line.itemId)!
                      const total = item.unitPrice * line.qty
                      const shares =
                        ids.length > 1
                          ? allocateYen(
                              total,
                              ids.map(() => 1),
                            )
                          : null
                      return (
                        <li
                          key={line.itemId}
                          className={`flex items-center gap-3 px-3 py-2 ${i ? "border-t border-[var(--wm-line)]" : ""}`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="break-words text-[14px] font-medium leading-snug">
                              {item.name}
                            </div>
                            <div className="wm-num mt-0.5 text-[12.5px] text-[var(--wm-ink-3)]">
                              {formatYen(total)}
                              {shares && (
                                <>
                                  （1人{" "}
                                  {shares[0] === shares[shares.length - 1]
                                    ? formatYen(shares[0])
                                    : `${formatYen(shares[shares.length - 1])}〜${formatYen(shares[0])}`}
                                  ）
                                </>
                              )}
                            </div>
                          </div>
                          {stepper(item, ids, line.qty, true)}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
            {reviewGroups.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                選んだ商品はありません。
              </p>
            )}
          </div>
          <div className="space-y-2 border-t px-5 py-3">
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex items-baseline justify-between text-[14px]">
              <span>
                {count}品の小計（{priceLabel}）
              </span>
              <span className="wm-num text-[18px] font-bold">{formatYen(subtotal)}</span>
            </div>
            <Button
              type="button"
              className="min-h-12 w-full text-[15px]"
              disabled={busy || count === 0}
              onClick={submit}
            >
              {busy ? "登録中…" : "注文を登録"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
