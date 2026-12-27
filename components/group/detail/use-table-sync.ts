import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { getGuestToken } from "@/lib/guest/guest-session"
import { useTableEvents } from "@/lib/hooks/use-table-events"
import type { TableView } from "@/lib/services/table-view"

/** テーブルの最新の内容。ほかの参加者の操作が届くたびに読み直す。 */
export function useTableSync(initial: TableView) {
  const router = useRouter()
  const [snapshot, setSnapshot] = useState(initial)
  const [payeeNote, setPayeeNote] = useState(initial.table.payee_note)
  const [recordToken, setRecordToken] = useState(initial.table.record_token)
  const [syncFailed, setSyncFailed] = useState(false)
  // 数を増やすと、精算とメニューの部品がそれぞれの内容を読み直す。
  const [paymentRefresh, setPaymentRefresh] = useState(0)
  const [menuRefresh, setMenuRefresh] = useState(0)
  const { table } = snapshot
  const currentMember = snapshot.members.find(member => member.id === snapshot.memberId)!

  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  /** 前の読み直しが終わっていなければ中断し、新しい返事だけを使う。 */
  async function reload() {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    try {
      const next = await fetchTableView(table.id, controller.signal)
      if (controller.signal.aborted) return
      if (!next) {
        // 閲覧できなくなった理由は、サーバーが返す画面で示す。
        setSyncFailed(true)
        router.refresh()
        return
      }
      if (next.table.invite_token !== table.invite_token) {
        const token = encodeURIComponent(next.table.invite_token)
        router.replace(`/group/table/${token}${window.location.hash}`)
        return
      }
      if (accessChanged(snapshot, next)) {
        router.refresh()
        return
      }
      // 招待パスワードはこの返事に含まれない。変わった可能性があれば、幹事の画面を読み直す。
      if (
        next.table.owner_user_id === currentMember.user_id &&
        next.table.has_invite_password &&
        next.table.updated_at !== initial.table.updated_at
      )
        router.refresh()
      setSnapshot(next)
      setPayeeNote(next.table.payee_note)
      setRecordToken(next.table.record_token)
      setSyncFailed(false)
    } catch {
      if (!controller.signal.aborted) setSyncFailed(true)
    }
  }

  /** この画面で何かを変えたあとに呼ぶ。精算も読み直す。 */
  function refresh() {
    setPaymentRefresh(count => count + 1)
    return reload()
  }

  const { disconnected } = useTableEvents({
    tableId: table.id,
    onEvent: () => {
      setMenuRefresh(count => count + 1)
      void refresh()
    },
  })

  return {
    snapshot,
    currentMember,
    payeeNote,
    setPayeeNote,
    recordToken,
    setRecordToken,
    paymentRefresh,
    menuRefresh,
    syncFailed,
    disconnected,
    reload,
    refresh,
  }
}

/** 閲覧できなくなっていれば null を返し、それ以外の失敗は例外にする。 */
async function fetchTableView(tableId: string, signal: AbortSignal): Promise<TableView | null> {
  const guestToken = getGuestToken()
  const response = await fetch(`/api/tables/${tableId}/view`, {
    headers: guestToken ? { "X-Guest-Token": guestToken } : {},
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  })
  if ([401, 403, 404].includes(response.status)) return null
  if (!response.ok) throw new Error("同期失敗")
  const view = (await response.json()) as TableView
  const complete = view.orders && view.members?.some(member => member.id === view.memberId)
  if (!complete || view.table.id !== tableId) throw new Error("同期失敗")
  return view
}

/** 幹事、アーカイブ、自分の参加のしかたのどれかが変わると、できる操作も変わる。 */
function accessChanged(before: TableView, after: TableView) {
  return (
    after.table.owner_user_id !== before.table.owner_user_id ||
    after.table.is_archived !== before.table.is_archived ||
    after.memberId !== before.memberId ||
    after.guest !== before.guest
  )
}
