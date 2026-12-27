"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Archive, ArchiveRestore, EllipsisVertical, FileText, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { ConfirmAction } from "@/components/layout/controls"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { endGuestSession } from "@/lib/guest/guest-session"
import { menuHeaders } from "@/lib/menu/client"
import { formatYen } from "@/lib/utils/format"
import { formatEventDate } from "@/lib/utils/format-settlement"
import type { TableSummary } from "@/lib/services/tables"

export function EndGuest() {
  const [busy, setBusy] = useState(false)
  async function leave() {
    setBusy(true)
    try {
      await endGuestSession()
      window.location.replace("/group")
    } catch {
      toast.error("ゲストを終了できません。通信を確認して再試行してください。")
      setBusy(false)
    }
  }
  return (
    <ConfirmAction
      title="ゲストの利用を終了しますか？"
      detail="この端末から、ゲストで参加したテーブルを開けなくなります。残したい場合は先にログインし、設定で記録を引き継いでください。"
      action="ゲストを終了"
      onConfirm={() => void leave()}
    >
      <button type="button" className="plain-action" disabled={busy}>
        ゲストを終了
      </button>
    </ConfirmAction>
  )
}

function TableMenu({ table }: { table: TableSummary }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [open, setOpen] = useState(false)
  const [interactive, setInteractive] = useState(false)
  useEffect(() => {
    setInteractive(true)
  }, [])
  const archived = table.is_archived
  async function update(remove: boolean) {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      const res = await fetch(remove ? `/api/tables/${table.id}` : "/api/tables/archive", {
        method: remove ? "DELETE" : "POST",
        headers: menuHeaders(),
        body: remove ? undefined : JSON.stringify({ tableId: table.id, archive: !archived }),
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error || "変更できませんでした。テーブルの状態を確認してください。")
        return
      }
      setOpen(false)
      router.refresh()
      toast.success(
        remove ? "テーブルを削除しました" : archived ? "参加中に戻しました" : "アーカイブしました",
      )
    } catch {
      setError("結果を確認できませんでした。通信が戻ったらテーブル一覧を読み直してください。")
    } finally {
      setBusy(false)
    }
  }

  if (!table.is_owner && !table.record_token) return null
  return (
    <Dialog
      open={open}
      onOpenChange={value => {
        if (!busy) {
          setOpen(value)
          setError("")
        }
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          disabled={!interactive}
          className="plain-action w-11"
          aria-label={table.name + "のメニュー"}
        >
          <EllipsisVertical size={20} aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogTitle className="pr-8">{table.name}</DialogTitle>
        <DialogDescription>
          {formatEventDate(table.event_date)} ・ {table.member_count}人 ・{" "}
          {formatYen(table.total_amount)}
        </DialogDescription>
        {table.record_token && (
          <Link className="outline-action" href={`/record/${table.record_token}`}>
            <FileText size={17} aria-hidden />
            記録を見る
          </Link>
        )}
        {table.is_owner && (
          <>
            <button
              type="button"
              className="outline-action"
              disabled={busy}
              onClick={() => void update(false)}
            >
              {archived ? (
                <>
                  <ArchiveRestore size={17} aria-hidden />
                  アーカイブ解除
                </>
              ) : (
                <>
                  <Archive size={17} aria-hidden />
                  アーカイブ
                </>
              )}
            </button>
            {!archived && (
              <p className="note">
                アーカイブすると、テーブルは幹事だけが開けます。あとから解除できます。
              </p>
            )}
            {table.record_token && (
              <p className="note">
                アーカイブ後も、共有した記録のリンクは有効です。
                {table.is_owner && (
                  <Link
                    className="action-link"
                    href={`/group/table/${table.invite_token}#checkout`}
                  >
                    記録の共有設定へ
                  </Link>
                )}
              </p>
            )}
            <ConfirmAction
              title="テーブルを削除しますか？"
              action="削除する"
              detail={`「${table.name}」の注文・支払い・タクシーの記録も削除されます。この操作は元に戻せません。`}
              onConfirm={() => void update(true)}
            >
              <button type="button" className="action-link" disabled={busy}>
                <Trash2 size={16} aria-hidden />
                テーブルを削除
              </button>
            </ConfirmAction>
          </>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function GroupPageClient({ tables }: { tables: TableSummary[] }) {
  const [showArchive, setShowArchive] = useState(false)
  const [query, setQuery] = useState("")
  const active = tables.filter(t => !t.is_archived)
  const archive = tables.filter(t => t.is_archived)
  const shown = (showArchive ? archive : active).filter(table =>
    (table.name + table.event_date)
      .normalize("NFKC")
      .toLowerCase()
      .includes(query.trim().normalize("NFKC").toLowerCase()),
  )
  if (!tables.length) return null
  return (
    <section className="group-sessions" aria-label="参加したテーブル">
      <div className="text-tabs" role="group" aria-label="テーブルの状態">
        <button type="button" aria-pressed={!showArchive} onClick={() => setShowArchive(false)}>
          参加中（{active.length}）
        </button>
        <button type="button" aria-pressed={showArchive} onClick={() => setShowArchive(true)}>
          アーカイブ（{archive.length}）
        </button>
      </div>
      {(tables.length >= 6 || query) && (
        <input
          type="search"
          className="straight-input mt-4"
          aria-label="名前・日付で絞り込む"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="名前・日付で絞り込む"
        />
      )}
      {!shown.length && (
        <p className="note my-5" role="status">
          {query
            ? "条件に合うテーブルがありません。"
            : showArchive
              ? "アーカイブしたテーブルはありません。"
              : "参加中のテーブルはありません。"}
        </p>
      )}
      <ul>
        {shown.map(table => (
          <li key={table.id}>
            <Link className="session-link" href={`/group/table/${table.invite_token}`}>
              <div className="note">
                {formatEventDate(table.event_date)} ・ {table.member_count}人
                {table.is_owner && " ・ 幹事"}
              </div>
              <h2>{table.name}</h2>
              <div className="group-brief">
                <span className="note">
                  注文 {table.order_count}件{!showArchive && table.is_locked && " ・ 参加締切"}
                </span>
                <strong>{formatYen(table.total_amount)}</strong>
              </div>
            </Link>
            <TableMenu table={table} />
          </li>
        ))}
      </ul>
    </section>
  )
}
