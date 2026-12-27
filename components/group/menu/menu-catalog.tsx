import { useMemo } from "react"
import { Input } from "@/components/ui/input"
import { groupMenuByCategory, type MenuItem } from "@/lib/menu/types"
import { formatYen } from "@/lib/utils/format"
import { QuantityStepper } from "./quantity-stepper"
import type { MenuCart } from "./use-menu-cart"

// 商品がこの数を超えたら、名前で探す欄を出す。
const SEARCH_FROM = 12

const normalize = (text: string) => text.normalize("NFKC").toLowerCase()

/** 区分ごとの商品の一覧と、数量のボタン。 */
export function MenuCatalog({
  items,
  idPrefix,
  query,
  setQuery,
  cart,
  onChange,
}: {
  items: MenuItem[]
  idPrefix: string
  query: string
  setQuery: (value: string) => void
  cart: MenuCart
  onChange: (itemId: string, memberIds: readonly string[], delta: number) => void
}) {
  const searching = !!query.trim()
  const categories = useMemo(() => groupMenuByCategory(items), [items])
  const groups = useMemo(() => {
    const q = normalize(query).trim()
    return groupMenuByCategory(q ? items.filter(item => normalize(item.name).includes(q)) : items)
  }, [items, query])
  const hasCategories = categories.filter(group => group.category).length > 1
  return (
    <>
      {(hasCategories || items.length > SEARCH_FROM) && (
        <div className="catalog-tools">
          {hasCategories && !searching && (
            <nav aria-label="メニューの区分">
              <div className="flex gap-1.5">
                {categories.map((group, index) => (
                  <button
                    key={group.category ?? "__rest"}
                    type="button"
                    onClick={() => scrollToCategory(`${idPrefix}-cat-${index}`)}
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
        <p className="py-4 text-center text-sm text-muted-foreground">一致する商品がありません。</p>
      )}
      {groups.map((group, index) => (
        <section
          key={group.category ?? "__rest"}
          id={searching ? undefined : `${idPrefix}-cat-${index}`}
          className="catalog-group"
        >
          <h3 className="receipt-row">
            <span>{group.category ?? "その他"}</span>
            <span className="note font-normal">{group.items.length}品</span>
          </h3>
          <ul>
            {group.items.map(item => (
              <li key={item.id} className="catalog-item">
                <div className="catalog-product">
                  <strong>{item.name}</strong>
                  <span>{formatYen(item.unitPrice)}</span>
                </div>
                <QuantityStepper
                  name={item.name}
                  qty={cart.quantityOf(item.id)}
                  disabled={!cart.canAdd}
                  onChange={delta => onChange(item.id, cart.chosen, delta)}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

function scrollToCategory(id: string) {
  document.getElementById(id)?.scrollIntoView({
    block: "start",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  })
}
