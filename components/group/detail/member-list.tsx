import { Check, ListFilter, UserPlus } from "lucide-react"
import type { TableMember } from "@/lib/types/group"
import { formatYen } from "@/lib/utils/format"

export function MemberList({ entries, current, onAdd, readOnly, extras, colors, selected, onSelect }: {
  entries: { member: TableMember; amount: number; count: number }[]
  current: string
  onAdd: () => void
  readOnly: boolean
  extras: boolean
  colors: Record<string, string>
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  return <div className="members-line">
    <div className="members-heading">
      <h2 className="font-semibold">各自の注文額</h2>
      {!readOnly && <button className="action-link" type="button" onClick={onAdd}><UserPlus size={16} aria-hidden />名前で追加</button>}
    </div>
    <ul id="member-amounts">
      {entries.map(({ member, amount, count }) => {
        const active = selected === member.id
        return <li key={member.id}>
          <button type="button" aria-pressed={active} aria-controls="order-results"
            title={active ? "絞り込みを解除" : member.display_name + "の注文で絞り込む"}
            onClick={() => onSelect(active ? null : member.id)}>
            <span className="member-ink" style={{ backgroundColor: colors[member.id] }}>
              {active && <Check size={14} aria-hidden />}<bdi>{member.display_name}</bdi>
            </span>
            {member.id === current && <small>自分</small>}
            <span className="member-count"><ListFilter size={15} aria-hidden />{count}件</span>
            <strong>{formatYen(amount)}</strong>
            <span className="sr-only">{active ? "の絞り込みを解除" : "の注文で絞り込む"}</span>
          </button>
        </li>
      })}
    </ul>
    {extras && <p className="line-note">お通しと別途加算する消費税は含みません。</p>}
  </div>
}
