import { UserPlus } from "lucide-react"
import type { TableMember } from "@/lib/types/group"
import { formatYen } from "@/lib/utils/format"

export function MemberList({ entries, current, onAdd, readOnly, extras }: {
  entries: { member: TableMember; amount: number }[]
  current: string
  onAdd: () => void
  readOnly: boolean
  extras: boolean
}) {
  return <div className="members-line">
    <div className="flex flex-wrap items-center gap-2 justify-between">
      <h2 className="font-semibold">各自の注文額</h2>
      {!readOnly && <button className="action-link" type="button" onClick={onAdd}><UserPlus size={16} aria-hidden />名前で追加</button>}
    </div>
    <ul id="member-amounts">
      {entries.map(({ member, amount }) => <li key={member.id}>
        <span>{member.display_name}{member.id === current && <small>あなた</small>}</span>
        <strong>{formatYen(amount)}</strong>
      </li>)}
    </ul>
    {extras && <p className="line-note">お通しと別途加算する消費税は含みません。</p>}
  </div>
}
