"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import {
  ArrowLeft,
  ArrowUpDown,
  ChevronRight,
  Ellipsis,
  ListFilter,
  Plus,
  Undo2,
} from "lucide-react"
import { toast } from "sonner"
import { BrandMark } from "@/components/layout/brand-mark"
import { ConfirmAction, CopyAction, NumberField, Yen } from "@/components/layout/controls"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { useSoloSession } from "@/lib/hooks/use-solo-session"
import { formatYen } from "@/lib/utils/format"
import { yenGroups } from "@/lib/utils/share-amounts"
import type { SoloOrder, SortField } from "@/lib/types/solo"
import type { SoloOrderChanges } from "@/lib/utils/solo-order"
import { SoloOrderForm } from "./solo-order-form"

const tabs = [
  ["orders", "注文"],
  ["split", "割り勘"],
  ["memo", "メモ"],
] as const
const perPage = 10

export function SoloDetail({ sessionId }: { sessionId: string }) {
  const store = useSoloSession(sessionId)
  const { session, storageError, isLoading, reload } = store
  const [tab, select] = useState<(typeof tabs)[number][0]>("orders")
  const [edit, setEdit] = useState<SoloOrder | "new" | null>(null)
  const [deleted, setDeleted] = useState<SoloOrder | null>(null)
  const [settings, setSettings] = useState(false)
  const [name, setName] = useState("")
  const [prior, setPrior] = useState<{ name: string; orders: SoloOrder[] } | null>(null)
  const [search, setSearch] = useState("")
  const [by, setBy] = useState<SortField>("createdAt")
  const [ascending, setAscending] = useState(false)
  const [page, setPage] = useState(1)
  const [split, setSplit] = useState("4")
  const [memo, setMemo] = useState({ draft: "", status: "", base: "" })
  const actionFocus = useRef<HTMLElement | null>(null)
  const add = useRef<HTMLButtonElement>(null)
  const memoKey = "wm-solo-memo-draft:" + sessionId

  useEffect(() => {
    if (!session) return
    const base = session.memo ?? ""
    setMemo(prev => {
      if (prev.status === "failed") return prev
      return { base, draft: base, status: prev.base === base ? prev.status : "" }
    })
  }, [session])
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(memoKey) || "null")
      if (saved && typeof saved.draft === "string" && typeof saved.base === "string") {
        setMemo({ draft: saved.draft, base: saved.base, status: "failed" })
      }
    } catch {
      /* Keep in memory when storage is unavailable. */
    }
  }, [memoKey])

  if (isLoading || !session)
    return (
      <main className="reading-width">
        <h1 className="page-title">ソロ注文メモ</h1>
        {isLoading ? (
          <p role="status">読み込んでいます…</p>
        ) : (
          <>
            <p role="alert" className="mt-4">
              {storageError ||
                "このブラウザーに記録が見つかりません。記録を作ったブラウザーで履歴を開いてください。"}
            </p>
            <button type="button" className="action-link" onClick={reload}>
              読み直す
            </button>
            <Link className="outline-action mt-3 w-full" href="/solo/history">
              履歴を見る
            </Link>
          </>
        )}
      </main>
    )

  const total = session.orders.reduce((sum, row) => sum + row.lineTotal, 0)
  const normalized = search.trim().normalize("NFKC").toLowerCase()
  const matches = session.orders
    .filter(row =>
      (row.itemName || "品名なし").normalize("NFKC").toLowerCase().includes(normalized),
    )
    .sort(
      (a, b) =>
        (ascending ? 1 : -1) *
        (by === "itemName" ? a[by].localeCompare(b[by], "ja") : a[by] - b[by]),
    )
  const pages = Math.max(1, Math.ceil(matches.length / perPage))
  const current = Math.min(page, pages)
  const visible = matches.slice((current - 1) * perPage, current * perPage)
  const count = /^\d+$/.test(split) && Number(split) >= 1 && Number(split) <= 99 ? Number(split) : 0
  const groups = count ? yenGroups(Math.floor(total / count), count, total % count) : []
  const text = [
    session.name,
    `合計${formatYen(total)}（${count}人）`,
    ...groups.map(g => `${formatYen(g.amount)} × ${g.count}人`),
  ].join("\n")

  function saveMemo(draft: string) {
    const saved = store.updateMemo(draft, memo.base)
    setMemo({ draft, base: saved ? draft : memo.base, status: saved ? "saved" : "failed" })
    try {
      if (saved) sessionStorage.removeItem(memoKey)
      else sessionStorage.setItem(memoKey, JSON.stringify({ draft, base: memo.base }))
    } catch {
      /* The visible draft remains available. */
    }
  }
  function begin(target: SoloOrder | "new", trigger: HTMLElement) {
    toast.dismiss()
    actionFocus.current = trigger
    setEdit(target)
  }
  function close() {
    setEdit(null)
    if (storageError) reload()
    requestAnimationFrame(() => {
      if (actionFocus.current?.isConnected) actionFocus.current.focus()
      else add.current?.focus()
    })
  }
  async function save(order: Required<SoloOrderChanges>) {
    if (!edit) return false
    if (edit === "new") {
      if (!(await store.addOrder(order))) return false
      setPage(1)
      setSearch("")
      setBy("createdAt")
      setAscending(false)
      toast.success("注文を追加しました")
      return true
    }
    const changes: SoloOrderChanges = {}
    if (edit.itemName !== order.itemName) changes.itemName = order.itemName
    if (edit.quantity !== order.quantity) changes.quantity = order.quantity
    if (edit.unitPrice !== order.unitPrice) changes.unitPrice = order.unitPrice
    if (!Object.keys(changes).length) return true
    if (!(await store.updateOrder(edit.id, changes, edit))) return false
    toast.success("注文を変更しました")
    return true
  }
  async function remove(order: SoloOrder) {
    if (!(await store.deleteOrder(order))) return false
    setDeleted(order)
    return true
  }

  return (
    <>
      <header className="masthead">
        <div className="site-width solo-top">
          <Link className="plain-action" href="/solo/history">
            <ArrowLeft size={16} aria-hidden />
            履歴
          </Link>
          <Link href="/" aria-label="warimeshi ホーム" className="plain-action">
            <BrandMark size={30} />
          </Link>
          <Dialog
            open={settings}
            onOpenChange={value => {
              if (value) {
                setName(session.name)
                setPrior({ name: session.name, orders: session.orders })
              }
              if (!value && storageError) reload()
              setSettings(value)
            }}
          >
            <DialogTrigger asChild>
              <button type="button" className="plain-action w-11" aria-label="記録の設定">
                <Ellipsis />
              </button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogTitle>記録の設定</DialogTitle>
              <DialogDescription>注文とメモはこのブラウザーに保存されます。</DialogDescription>
              <form
                className="space-y-3"
                onSubmit={async e => {
                  e.preventDefault()
                  if (
                    prior &&
                    name.trim() &&
                    (await store.updateSessionName(name.trim(), prior.name))
                  )
                    setSettings(false)
                }}
              >
                <label className="block font-semibold">
                  記録の名前
                  <input
                    className="straight-input mt-1"
                    maxLength={100}
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="main-action w-full"
                  disabled={!name.trim() || name.trim() === session.name}
                >
                  名前を保存
                </button>
              </form>
              <ConfirmAction
                title="注文をすべて削除しますか？"
                action="すべて削除"
                detail="記録の名前とメモは残ります。削除した注文は元に戻せません。"
                onConfirm={async () => {
                  if (prior && (await store.clearAllOrders(prior.orders))) {
                    setDeleted(null)
                    setSettings(false)
                    select("orders")
                  }
                }}
              >
                <button type="button" className="action-link" disabled={!session.orders.length}>
                  注文をすべて削除
                </button>
              </ConfirmAction>
              {storageError && (
                <p role="alert" className="form-error">
                  {storageError}
                </p>
              )}
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <main className="work-width solo-detail">
        <div className="solo-title">
          <h1 className="page-title">{session.name}</h1>
          <div className="text-tabs my-4" role="group" aria-label="記録の表示">
            {tabs.map(([id, title]) => (
              <button key={id} type="button" onClick={() => select(id)} aria-pressed={tab === id}>
                {title}
              </button>
            ))}
          </div>
        </div>
        {storageError && !settings && !edit && (
          <div role="alert" className="form-error">
            {storageError}{" "}
            <button className="action-link" type="button" onClick={reload}>
              再読み込み
            </button>
          </div>
        )}
        {memo.status === "failed" && tab !== "memo" && (
          <button type="button" className="action-link" onClick={() => select("memo")}>
            未保存のメモを確認
          </button>
        )}

        <div className="solo-work" data-tab={tab}>
          <div className="solo-tools">
            {tab === "orders" ? (
              <>
                <div className="receipt" role="status">
                  <div className="receipt-row">
                    <span>注文 {session.orders.length}件</span>
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      合計 <Yen amount={total} />
                    </span>
                  </div>
                </div>
                <div className="solo-add">
                  <button
                    type="button"
                    ref={add}
                    className="main-action w-full"
                    onClick={e => begin("new", e.currentTarget)}
                  >
                    <Plus size={18} aria-hidden />
                    注文を追加
                  </button>
                </div>
              </>
            ) : tab === "split" ? (
              <section className="grid gap-5 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold" htmlFor="solo-split-count">
                    人数
                  </label>
                  <div className="w-32">
                    <NumberField
                      id="solo-split-count"
                      unit="人"
                      value={split}
                      onChange={setSplit}
                    />
                  </div>
                </div>
                {!count ? (
                  <p role="alert" className="form-error">
                    人数は1〜99人の整数で入力してください。
                  </p>
                ) : (
                  <div className="receipt" aria-live="polite">
                    <div className="receipt-row">
                      <h2 className="font-semibold">1人あたり</h2>
                      <span className="text-sm">
                        合計 {formatYen(total)} ・ {count}人
                      </span>
                    </div>
                    <div className="receipt-line">
                      {groups.map(group => (
                        <div
                          key={group.amount}
                          className="flex flex-wrap items-baseline justify-end gap-x-3"
                        >
                          <Yen amount={group.amount} />
                          {groups.length > 1 && <strong>× {group.count}人</strong>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <CopyAction disabled={!count} text={text} />
              </section>
            ) : (
              <section className="pt-2">
                <label htmlFor="solo-memo" className="font-semibold block mb-2">
                  メモ
                </label>
                <textarea
                  id="solo-memo"
                  value={memo.draft}
                  className="straight-input"
                  rows={7}
                  placeholder="お店の名前や参加した人など"
                  onChange={e => saveMemo(e.target.value)}
                />
                <div className="receipt-row note">
                  <span role="status">
                    {memo.status === "saved"
                      ? "保存しました"
                      : memo.status === "failed"
                        ? "まだ保存できていません"
                        : "このブラウザーに自動保存"}
                  </span>
                  <span>{memo.draft.length}文字</span>
                </div>
                {memo.status === "failed" && (
                  <div className="flex flex-wrap gap-x-4">
                    <button
                      type="button"
                      className="action-link"
                      onClick={() => saveMemo(memo.draft)}
                    >
                      保存を再試行
                    </button>
                    <CopyAction text={memo.draft} label="入力をコピー" className="plain-action" />
                    <ConfirmAction
                      title="保存済みのメモを開きますか？"
                      action="保存済みのメモを開く"
                      detail="この画面で未保存の入力は消えます。必要な場合は先にコピーしてください。"
                      onConfirm={() => {
                        try {
                          sessionStorage.removeItem(memoKey)
                        } catch {
                          /* optional draft */
                        }
                        reload()
                        setMemo({ draft: session.memo ?? "", base: session.memo ?? "", status: "" })
                      }}
                    >
                      <button className="plain-action" type="button">
                        保存済みのメモを確認
                      </button>
                    </ConfirmAction>
                  </div>
                )}
                <h2 className="font-semibold mt-6">定型文を挿入</h2>
                <div className="flex flex-wrap gap-2 mt-2">
                  {["お店", "日時", "参加者", "幹事", "支払い方法"].map(label => (
                    <button
                      key={label}
                      className="outline-action"
                      type="button"
                      onClick={() => saveMemo(memo.draft + (memo.draft ? "\n" : "") + label + "　")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
          <section className="solo-lines" aria-label="注文の一覧と編集">
            {deleted && (
              <div role="status" className="receipt-row">
                <span>{deleted.itemName || "注文"}を削除しました</span>
                <button
                  type="button"
                  className="action-link"
                  onClick={async () => {
                    if (await store.undoDelete(deleted)) {
                      setDeleted(null)
                      setSearch("")
                      setPage(1)
                    }
                  }}
                >
                  <Undo2 size={15} aria-hidden />
                  元に戻す
                </button>
              </div>
            )}
            <div className="receipt-row items-center mb-1">
              <h2 className="title-2">注文一覧</h2>
              {!!session.orders.length && (
                <Dialog>
                  <DialogTrigger asChild>
                    <button className="plain-action" type="button">
                      <ListFilter size={16} aria-hidden />
                      絞り込み・並べ替え
                    </button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-sm">
                    <DialogTitle className="pr-7">絞り込み・並べ替え</DialogTitle>
                    <DialogDescription>条件に合う注文は{matches.length}件です。</DialogDescription>
                    <div>
                      <input
                        type="search"
                        className="straight-input"
                        placeholder="品名で検索"
                        aria-label="品名で検索"
                        value={search}
                        onChange={e => {
                          setSearch(e.target.value)
                          setPage(1)
                        }}
                      />
                      <div className="mt-2 flex gap-3">
                        <select
                          aria-label="並べ替えの基準"
                          className="straight-input"
                          value={by}
                          onChange={e => {
                            setBy(e.target.value as SortField)
                            setPage(1)
                          }}
                        >
                          <option value="createdAt">登録順</option>
                          <option value="itemName">品名</option>
                          <option value="unitPrice">単価</option>
                          <option value="quantity">数量</option>
                        </select>
                        <button
                          type="button"
                          className="outline-action shrink-0"
                          onClick={() => {
                            setAscending(!ascending)
                            setPage(1)
                          }}
                        >
                          <ArrowUpDown size={16} aria-hidden />
                          {ascending ? "昇順" : "降順"}
                        </button>
                      </div>
                    </div>
                    <DialogClose asChild>
                      <button type="button" className="main-action">
                        一覧に戻る
                      </button>
                    </DialogClose>
                  </DialogContent>
                </Dialog>
              )}
            </div>
            {!!normalized && (
              <button
                type="button"
                className="action-link"
                onClick={() => {
                  setSearch("")
                  setPage(1)
                }}
              >
                「{search}」を解除（{matches.length}件）
              </button>
            )}
            {!visible.length && (
              <p className="note my-5">
                {normalized
                  ? "一致する注文がありません。"
                  : "「注文を追加」から、単価と数量を入力してください。"}
              </p>
            )}
            {!!visible.length && (
              <div className="solo-columns" aria-hidden="true">
                <span>品名</span>
                <span>単価 × 数量</span>
                <span>金額</span>
              </div>
            )}
            <ul>
              {visible.map(row => (
                <li key={row.id} className="fine-rule">
                  <button
                    type="button"
                    className="solo-entry w-full"
                    onClick={e => begin(row, e.currentTarget)}
                  >
                    <span className="solo-product">
                      <strong>{row.itemName || "品名なし"}</strong>
                      <span className="note ml-2">
                        {formatYen(row.unitPrice)} × {row.quantity}
                      </span>
                    </span>
                    <strong>{formatYen(row.lineTotal)}</strong>
                    <ChevronRight size={16} aria-hidden />
                    <span className="sr-only">注文を編集</span>
                  </button>
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <nav aria-label="注文のページ" className="flex items-center justify-between mt-4">
                <button
                  type="button"
                  className="outline-action"
                  disabled={current === 1}
                  onClick={() => setPage(current - 1)}
                >
                  前へ
                </button>
                <span>
                  {current} / {pages}
                </span>
                <button
                  type="button"
                  className="outline-action"
                  disabled={current === pages}
                  onClick={() => setPage(current + 1)}
                >
                  次へ
                </button>
              </nav>
            )}
          </section>
        </div>
        {edit && (
          <SoloOrderForm
            sessionId={sessionId}
            current={edit === "new" ? null : edit}
            onSave={save}
            onClose={close}
            onDelete={remove}
            error={storageError}
          />
        )}
      </main>
    </>
  )
}
