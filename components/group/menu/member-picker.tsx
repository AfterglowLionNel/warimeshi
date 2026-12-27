import { Check } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import type { TableMember } from "@/lib/types/group"
import type { MenuCart } from "./use-menu-cart"

/** だれの注文かを選ぶ帯。 */
export function MemberPicker({
  cart: { chosen, share, pickMember, changeShare },
  members,
  colors,
}: {
  cart: MenuCart
  members: TableMember[]
  colors: Record<string, string>
}) {
  const label = share ? "シェアする人" : "注文する人"
  return (
    <div className="menu-people" data-share={share}>
      <span className="choose-who" aria-hidden>
        {label}
      </span>
      <div role="group" aria-label={label} className="menu-choices">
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
        <Switch checked={share} onCheckedChange={changeShare} />
        シェア
      </label>
      {share && (
        <span className="menu-hint note" role="status">
          {chosen.length < 2 ? "2人以上選んでください。" : `${chosen.length}人で分けます。`}
        </span>
      )}
    </div>
  )
}
