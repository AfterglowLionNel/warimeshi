"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { QrCode, Camera, X } from "lucide-react"
import { useQrScanner } from "@/lib/hooks/use-qr-scanner"

function inviteToken(value: string) {
  const text = value.trim()
  if (/^[a-zA-Z0-9_-]{6,128}$/.test(text)) return text
  return text.match(
    /^(?:https?:\/\/[^/?#\s]+)?\/group\/(?:join|table)\/([a-zA-Z0-9_-]{6,128})\/?(?:[?#].*)?$/i,
  )?.[1]
}

export function JoinSection({ className = "outline-action" }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState("")
  const [error, setError] = useState("")
  const router = useRouter()
  const { isScanning, videoRef, canvasRef, stopCamera, startCamera, cameraLoading, cameraError } =
    useQrScanner(join)
  function join(input: string) {
    const token = inviteToken(input)
    if (!token) {
      setError("招待リンクか招待コードを確かめてください。")
      return false
    }
    stopCamera()
    setOpen(false)
    router.push(`/group/join/${token}`)
    return true
  }

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next)
        setValue("")
        setError("")
        if (!next) stopCamera()
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className={className}>
          <QrCode size={19} aria-hidden />
          招待から参加
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>招待から参加</DialogTitle>
          <DialogDescription>
            QRコードを読み取るか、届いたリンクを貼り付けてください。
          </DialogDescription>
        </DialogHeader>
        {isScanning ? (
          <div className="relative">
            <video
              ref={videoRef}
              aria-label="招待のQRコードを読み取ります"
              className="w-full aspect-square object-cover rounded-lg bg-black"
              autoPlay
              playsInline
              muted
            />
            <canvas ref={canvasRef} hidden />
            <button
              type="button"
              className="outline-action absolute top-2 right-2"
              onClick={stopCamera}
            >
              <X size={18} />
              カメラを閉じる
            </button>
          </div>
        ) : cameraLoading ? (
          <button type="button" className="outline-action" onClick={stopCamera}>
            カメラの起動を中止
          </button>
        ) : (
          <button
            type="button"
            className="outline-action"
            onClick={() => {
              setError("")
              void startCamera()
            }}
          >
            <Camera size={20} aria-hidden />
            QRコードを読み取る
          </button>
        )}
        {cameraError && (
          <p role="status" className="form-error">
            {cameraError}
          </p>
        )}
        <form
          className="grid gap-3 pt-4 fine-rule"
          onSubmit={e => {
            e.preventDefault()
            join(value)
          }}
        >
          <label htmlFor="invite" className="font-semibold">
            招待リンク・招待コード
          </label>
          <input
            id="invite"
            className="straight-input"
            autoCapitalize="off"
            spellCheck={false}
            aria-describedby="invite-error"
            aria-invalid={!!error}
            value={value}
            onChange={e => {
              setValue(e.target.value)
              setError("")
            }}
          />
          <p id="invite-error" className="form-error" role="alert">
            {error}
          </p>
          <button type="submit" className="main-action" disabled={!value.trim()}>
            招待を開く
          </button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
