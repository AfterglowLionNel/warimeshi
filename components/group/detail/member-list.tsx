import { UserPlus } from "lucide-react"
import { useState } from "react"
import type { TableMember } from "@/lib/types/group"

export function MemberList({ entries, current, onAdd, readOnly }: {
  entries: { member: TableMember; amount: number; count: number }[]
  current: string
  onAdd: () => void
  readOnly: boolean
}) {
  const [open, setOpen] = useState(false)
  return <div className="members-line fine-rule">
    <div className="flex flex-wrap items-center gap-2 justify-between">
      <button className="plain-action" type="button" aria-expanded={open} aria-controls="member-amounts"
        onClick={() => setOpen(v => !v)}>
        <span aria-hidden>{open ? "−" : "＋"}</span>参加者 {entries.length}人の注文額
      </button>
      {!readOnly && <button className="action-link" type="button" onClick={onAdd}><UserPlus size={16} />名前で追加</button>}
    </div>
    <ul hidden={!open} id="member-amounts" className="pb-3">
      {entries.map(({ member, amount, count }) => <li key={member.id} className="receipt-row py-2">
        <span>{member.display_name}{member.id === current ? "（自分）" : ""}{member.is_master && <span className="note ml-1">幹事</span>}</span>
        <span><span className="note mr-3">{count}品</span>{amount.toLocaleString("ja-JP")}円</span>
      </li>)}
      <li className="note">注文した品の小計です。お通しや別途加算する消費税は含みません。</li>
    </ul>
  </div>
}
