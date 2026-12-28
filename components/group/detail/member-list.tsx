import { Check, UserPlus } from "lucide-react"
import type { TableMember } from "@/lib/types/group"
import { formatYen } from "@/lib/utils/format"

export function MemberList({
  entries,
  current,
  onAdd,
  readOnly,
  extras,
  colors,
  selected,
  onSelect,
}: {
  entries: { member: TableMember; amount: number; count: number }[]
  current: string
  onAdd: (button: HTMLButtonElement) => void
  readOnly: boolean
  extras: boolean
  colors: Record<string, string>
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  return (
    <div className="members-line">
      <div className="members-heading">
        <h2 className="font-semibold" id="member-heading">
          各自の注文額
        </h2>
        {!readOnly && (
          <button
            className="action-link"
            type="button"
            aria-haspopup="dialog"
            onClick={e => onAdd(e.currentTarget)}
          >
            <UserPlus size={16} aria-hidden />
            参加者を追加
          </button>
        )}
      </div>
      <table
        id="member-amounts"
        className="order-grid"
        aria-labelledby="member-heading"
        data-wide={entries.some(({ amount }) => amount >= 100000) || undefined}
      >
        <thead>
          <tr>
            <th scope="col" className="member-name">
              名前
            </th>
            <th scope="col" className="member-count">
              件数
            </th>
            <th scope="col" className="member-amount">
              注文額
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map(({ member, amount, count }) => {
            const active = selected === member.id
            return (
              <tr
                key={member.id}
                data-selected={active || undefined}
                onClick={() => onSelect(active ? null : member.id)}
              >
                <th scope="row" className="member-name">
                  <button
                    type="button"
                    className="row-action"
                    aria-pressed={active}
                    aria-controls="order-results"
                    title={active ? "絞り込みを解除" : member.display_name + "の注文で絞り込む"}
                  >
                    <span className="member-ink" style={{ backgroundColor: colors[member.id] }}>
                      <bdi>{member.display_name}</bdi>
                    </span>
                    {member.id === current && <small>自分</small>}
                    {active && <Check size={15} aria-hidden />}
                    <span className="sr-only">
                      {active ? "の絞り込みを解除" : "の注文で絞り込む"}
                    </span>
                  </button>
                </th>
                <td className="member-count">{count}件</td>
                <td className="member-amount">{formatYen(amount)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {extras && <p className="line-note">お通し・チャージと、別途かかる消費税は含みません。</p>}
    </div>
  )
}
