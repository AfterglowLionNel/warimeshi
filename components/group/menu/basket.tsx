import type { TableMember } from "@/lib/types/group"
import { formatYen } from "@/lib/utils/format"
import type { MenuCart } from "./use-menu-cart"

/** 商品の一覧の横に出す、選んだ商品の内訳。 */
export function Basket({
  groups,
  colors,
}: {
  groups: MenuCart["groups"]
  colors: Record<string, string>
}) {
  return (
    <div className="basket">
      <h3 className="title-2">選んだ商品</h3>
      {!groups.length && <p className="note">注文する人を選び、商品の「＋」で数量を増やします。</p>}
      {groups.length > 0 && (
        <div className="basket-items" tabIndex={0} aria-label="登録前の内訳" role="region">
          {groups.map(({ key, people, lines }) => (
            <div className="basket-person" key={key}>
              <PeopleHeading people={people} colors={colors} />
              {lines.map(({ item, qty }) => (
                <div key={item.id} className="basket-item">
                  <span>
                    {item.name} × {qty}
                  </span>
                  <strong>{formatYen(item.unitPrice * qty)}</strong>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function PeopleHeading({
  people,
  colors,
}: {
  people: TableMember[]
  colors: Record<string, string>
}) {
  return (
    <h4>
      {people.map(({ id, display_name }) => (
        <span key={id} className="member-ink" style={{ backgroundColor: colors[id] }}>
          <bdi>{display_name}</bdi>
        </span>
      ))}
      {people.length > 1 && <span className="note">でシェア</span>}
    </h4>
  )
}
