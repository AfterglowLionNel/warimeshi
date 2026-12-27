import { useState } from "react"
import { ChevronRight, ExternalLink, Link2 } from "lucide-react"
import { toast } from "sonner"
import { CopyAction } from "@/components/layout/controls"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { menuHeaders } from "@/lib/menu/client"
import type { Table } from "@/lib/types/group"
import { saveErrorMessage } from "./save-error-message"
import type { PayeeNote } from "./use-payee-note"

/** 受け取り先の入力と、記録を見返せるリンクの設定。 */
export function RecordDialog({
  table,
  isTableOwner,
  payee,
  recordUrl,
  setRecordToken,
}: {
  table: Table
  isTableOwner: boolean
  payee: PayeeNote
  recordUrl: string | null
  setRecordToken: (value: string | null) => void
}) {
  async function changeRecordSharing(enabled: boolean) {
    try {
      const res = await fetch(`/api/tables/${table.id}/record`, {
        method: "POST",
        headers: menuHeaders(),
        body: JSON.stringify({ enabled }),
        signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "記録のリンクを変更できませんでした")
      setRecordToken(data.record_token ?? null)
      toast.success(
        data.record_token
          ? "見返せるリンクを付けました"
          : "リンクを止めました。以前のリンクは開けません",
      )
    } catch (error) {
      toast.error(saveErrorMessage(error))
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="checkout-secondary">
          <Link2 size={18} aria-hidden />
          <span>{isTableOwner ? "受け取り先・記録の共有" : "記録のリンク"}</span>
          <ChevronRight size={16} aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle>記録の共有</DialogTitle>
          <DialogDescription>{table.name}</DialogDescription>
        </DialogHeader>
        {isTableOwner && !table.is_archived && <PayeeNoteField payee={payee} />}
        <RecordSharing url={recordUrl} onChange={isTableOwner ? changeRecordSharing : undefined} />
      </DialogContent>
    </Dialog>
  )
}

function PayeeNoteField({ payee }: { payee: PayeeNote }) {
  return (
    <div className="pt-2">
      <label htmlFor="payee-note" className="font-semibold">
        受け取り先（任意）
      </label>
      <div className="flex gap-2 mt-2">
        <input
          id="payee-note"
          placeholder="振込先や送金先のID"
          maxLength={200}
          value={payee.value}
          disabled={payee.saving}
          onChange={e => payee.setValue(e.target.value)}
          className="straight-input"
        />
        <button
          type="button"
          className="outline-action shrink-0"
          disabled={payee.saving || payee.value.trim() === (payee.saved ?? "")}
          onClick={() => payee.save(payee.value)}
        >
          保存
        </button>
      </div>
      {!payee.value && !payee.saved && payee.previous && (
        <button
          type="button"
          className="action-link"
          onClick={() => payee.setValue(payee.previous)}
        >
          前回の受け取り先を使う
        </button>
      )}
      <p className="line-note">保存すると、共有文と記録ページに表示されます。</p>
    </div>
  )
}

function RecordSharing({
  url,
  onChange,
}: {
  url: string | null
  onChange?: (enabled: boolean) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  if (!url && !onChange) return null
  return (
    <section aria-label="記録のリンク" className="record-settings fine-rule">
      <div className="flex items-center justify-between min-h-11 gap-2">
        <h3 className="font-semibold">記録のリンク</h3>
        {onChange && (
          <Switch
            aria-label="記録のリンクを有効にする"
            checked={!!url}
            disabled={busy}
            onCheckedChange={async value => {
              if (busy) return
              setBusy(true)
              try {
                await onChange(value)
              } finally {
                setBusy(false)
              }
            }}
          />
        )}
      </div>
      <p className="note">
        {url ? "リンクを知っている人は" : "有効にすると、リンクを知っている人は"}
        ログインせずに注文・負担額・受け取り先を確認できます。
      </p>
      {url && (
        <div className="flex flex-wrap items-start justify-between gap-x-3">
          <CopyAction text={url} label="リンクをコピー" className="action-link" />
          <a href={url} className="plain-action" target="_blank" rel="noreferrer">
            記録を見る
            <ExternalLink size={16} aria-hidden />
          </a>
        </div>
      )}
    </section>
  )
}
