"use client"

import { useId, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { QrCode, Link2, Camera, X, Loader2 } from "lucide-react"
import { useQrScanner } from "@/lib/hooks/use-qr-scanner"

export function JoinSection() {
  const [isOpen, setIsOpen] = useState(false)
  const [inviteInput, setInviteInput] = useState("")
  const [isProcessing, setIsProcessing] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const inviteErrorId = useId()
  const inviteInputRef = useRef<HTMLInputElement>(null)
  const scanButtonRef = useRef<HTMLButtonElement>(null)
  const router = useRouter()

  const extractToken = (input: string): string | null => {
    const trimmed = input.trim()

    // Handle full URLs like https://warimeshi.com/group/join/TOKEN or /group/join/TOKEN
    const urlMatch = trimmed.match(/\/group\/join\/([a-zA-Z0-9_-]+)/)
    if (urlMatch) {
      return urlMatch[1]
    }

    // Handle table URLs like /group/table/TOKEN
    const tableMatch = trimmed.match(/\/group\/table\/([a-zA-Z0-9_-]+)/)
    if (tableMatch) {
      return tableMatch[1]
    }

    // If it looks like just a token (alphanumeric, hyphens, underscores)
    if (/^[a-zA-Z0-9_-]+$/.test(trimmed) && trimmed.length > 5) {
      return trimmed
    }

    return null
  }

  const handleJoin = () => {
    const token = extractToken(inviteInput)
    if (!token) {
      setInviteError("招待リンクまたはコードを確認してください。招待した人から届いた内容を、そのまま貼り付けてください。")
      inviteInputRef.current?.focus()
      return
    }

    stopCamera()
    setIsProcessing(true)
    setIsOpen(false)
    router.push(`/group/join/${token}`)
  }

  const { videoRef, canvasRef, isScanning, cameraLoading, cameraError, startCamera, stopCamera } = useQrScanner(value => {
    const token = extractToken(value)
    if (!token) return false
    setIsOpen(false)
    router.push(`/group/join/${token}`)
    return true
  })

  const handleDialogChange = (open: boolean) => {
    setIsOpen(open)
    setIsProcessing(false)
    setInviteError(null)
    if (!open) {
      stopCamera()
      setInviteInput("")
    }
  }

  return (
    <div className="container mx-auto px-4 pb-8">
      <div className="max-w-md mx-auto">
        <Dialog open={isOpen} onOpenChange={handleDialogChange}>
          <DialogTrigger asChild>
            <button className="w-full flex items-center justify-center gap-2 py-3 px-4 text-sm text-muted-foreground hover:text-foreground border border-dashed border-muted-foreground/30 hover:border-muted-foreground/50 rounded-xl transition-colors">
              <QrCode className="h-4 w-4" />
              <span>招待リンク・QRコードで参加</span>
            </button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>テーブルに参加</DialogTitle>
              <DialogDescription>招待リンク・コードを入力するか、カメラでQRコードを読み取ります。</DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              {/* QR Scanner */}
              {cameraError && <p role="alert" className="text-sm text-destructive">{cameraError}</p>}
              {(isScanning || cameraLoading) ? (
                <div className="relative">
                      <video
                    ref={videoRef}
                    className="w-full aspect-square object-cover rounded-lg bg-black"
                    autoPlay
                    playsInline
                    muted
                  />
                  <canvas ref={canvasRef} className="hidden" />
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute top-2 right-2"
                    onClick={() => {
                      stopCamera()
                      requestAnimationFrame(() => scanButtonRef.current?.focus())
                    }}
                    aria-label="カメラを停止"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-48 h-48 border-2 border-primary rounded-lg" />
                  </div>
                  <p className="text-xs text-center text-muted-foreground mt-2">
                    {cameraLoading ? "カメラの許可を確認しています。中止するには停止ボタンを押してください。" : "QRコードを枠内に合わせてください"}
                  </p>
                </div>
              ) : (
                <Button
                  ref={scanButtonRef}
                  variant="outline"
                  className="w-full h-24 flex-col gap-2"
                  onClick={startCamera}
                >
                  <Camera className="h-6 w-6" />
                  <span>QRコードをスキャン</span>
                </Button>
              )}

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-2 text-muted-foreground">または</span>
                </div>
              </div>

              {/* URL/Code Input */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">招待リンク・コードを入力</span>
                </div>
                <Input aria-label="招待リンクまたはコード"
                  ref={inviteInputRef}
                  aria-invalid={Boolean(inviteError)}
                  aria-describedby={inviteError ? inviteErrorId : undefined}
                  placeholder="https://... または招待コード"
                  value={inviteInput}
                  onChange={(e) => { setInviteInput(e.target.value); setInviteError(null) }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                      e.preventDefault()
                      handleJoin()
                    }
                  }}
                />
                {inviteError && <p id={inviteErrorId} role="alert" className="text-sm text-destructive">{inviteError}</p>}
                <Button
                  className="w-full"
                  onClick={handleJoin}
                  disabled={!inviteInput.trim() || isProcessing}
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      移動中...
                    </>
                  ) : (
                    "参加する"
                  )}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
