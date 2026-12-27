import type { RefObject } from "react"
import { Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { TableMember } from "@/lib/types/group"
import type { DisplayOrder } from "@/lib/utils/order-ledger"
import { OrderEntry } from "./order-entry"
import { ORDER_SORTS, type OrderList } from "./use-order-list"

export function OrderLedger({
  list,
  members,
  colors,
  readOnly,
  ledgerRef,
  onEdit,
  onMovePage,
}: {
  list: OrderList
  members: TableMember[]
  colors: Record<string, string>
  readOnly: boolean
  ledgerRef: RefObject<HTMLElement | null>
  onEdit: (entry: DisplayOrder, button: HTMLButtonElement) => void
  onMovePage: () => void
}) {
  return (
    <section
      id="order-results"
      aria-labelledby="orders-heading"
      className="ledger"
      ref={ledgerRef}
      data-large={list.shown.some(entry => entry.totalAmount >= 1000000) || undefined}
      tabIndex={-1}
    >
      <div className="ledger-heading">
        <h2 id="orders-heading" className="title-2">
          注文一覧
        </h2>
        {list.count > 0 && <OrderFilters list={list} members={members} />}
      </div>
      <FilterResult
        list={list}
        onClear={() => {
          list.changeFilter(null)
          ledgerRef.current?.focus()
        }}
      />
      {list.count === 0 ? (
        <p className="note py-5 fine-rule">まだ注文がありません。</p>
      ) : (
        <>
          {list.shown.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">該当する注文はありません</p>
          ) : (
            <table className="order-grid order-list" aria-labelledby="orders-heading">
              <OrderListHead readOnly={readOnly} />
              {list.shown.map(entry => (
                <OrderEntry
                  key={entry.key}
                  entry={entry}
                  readOnly={readOnly}
                  colors={colors}
                  selected={list.memberId}
                  onEdit={button => onEdit(entry, button)}
                />
              ))}
            </table>
          )}
          {list.totalPages > 1 && <Pager list={list} onMove={onMovePage} />}
        </>
      )}
    </section>
  )
}

function OrderFilters({ list, members }: { list: OrderList; members: TableMember[] }) {
  return (
    <div className="order-filters" id="order-filters">
      <label className="order-search">
        <Search size={17} aria-hidden />
        <input
          type="search"
          className="straight-input"
          aria-label="品名・参加者を検索"
          placeholder="品名・参加者を検索"
          value={list.query}
          onChange={e => list.changeFilter(list.memberId, e.target.value)}
        />
      </label>
      <select
        className="straight-input order-member"
        value={list.memberId || ""}
        aria-label="注文した人で絞り込む"
        onChange={e => list.changeFilter(e.target.value || null, list.query)}
      >
        <option value="">注文者全員</option>
        {members.map(m => (
          <option key={m.id} value={m.id}>
            {m.display_name}
          </option>
        ))}
      </select>
      <select
        className="straight-input order-sort"
        aria-label="並べ替えの基準"
        value={list.sortIndex}
        onChange={e => list.changeSort(Number(e.target.value))}
      >
        {ORDER_SORTS.map(({ label }, index) => (
          <option key={label} value={index}>
            {label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** 絞り込んだ結果の件数。変わるたびに読み上げられるように、絞り込んでいないときも枠を残す。 */
function FilterResult({ list, onClear }: { list: OrderList; onClear: () => void }) {
  const { selectedMember } = list
  const query = list.query.trim()
  return (
    <div className="filter-result" role="status">
      {(selectedMember || query) && (
        <>
          <span>
            {selectedMember && (
              <>
                <bdi>{selectedMember.display_name}</bdi>の注文{" "}
              </>
            )}
            {query && (
              <>
                「<bdi>{query}</bdi>」
              </>
            )}
            {list.matchedCount}件
          </span>
          <button className="action-link" type="button" onClick={onClear}>
            <X size={16} aria-hidden />
            絞り込みを解除
          </button>
        </>
      )}
    </div>
  )
}

function OrderListHead({ readOnly }: { readOnly: boolean }) {
  return (
    <thead>
      <tr>
        <th scope="col" className="order-person">
          <span className="person-short">名前</span>
          <span className="person-full">注文した人</span>
        </th>
        <th scope="col" className="order-info">
          品名
        </th>
        <th scope="col" className="order-unit">
          単価
        </th>
        <th scope="col" className="order-quantity">
          数量
        </th>
        <th scope="col" className="order-price">
          金額
        </th>
        {!readOnly && (
          <th scope="col" className="order-command">
            編集
          </th>
        )}
      </tr>
    </thead>
  )
}

function Pager({ list, onMove }: { list: OrderList; onMove: () => void }) {
  const { page, totalPages, matchedCount } = list
  const move = (delta: 1 | -1) => {
    list.movePage(delta)
    onMove()
  }
  return (
    <div className="mt-3 flex items-center justify-between gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={page === 1}
        onClick={() => move(-1)}
        className="min-w-[72px]"
      >
        ← 前へ
      </Button>
      <span className="wm-num text-[13px] font-semibold text-[var(--wm-ink-2)]">
        {page} / {totalPages}
        <span className="ml-1.5 text-[11px] font-normal text-[var(--wm-ink-3)]">
          ({matchedCount}件)
        </span>
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={page === totalPages}
        onClick={() => move(1)}
        className="min-w-[72px]"
      >
        次へ →
      </Button>
    </div>
  )
}
