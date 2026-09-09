"use client"

import { QRCodeSVG } from "qrcode.react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { QrCode } from "lucide-react"

interface InviteQRCodeProps {
  inviteUrl: string
  tableName: string
}

export function InviteQRCode({ inviteUrl, tableName }: InviteQRCodeProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" aria-label="招待QRコードを表示">
          <QrCode className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>QRコードで招待</DialogTitle>
          <DialogDescription>
            このQRコードをスキャンして「{tableName}」に参加できます
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-center py-3">
          <div className="max-w-full rounded-lg bg-white p-3">
            <QRCodeSVG
              role="img"
              aria-label="この会計に参加するためのQRコード"
              className="h-auto w-full max-w-[200px]"
              value={inviteUrl}
              size={200}
              level="H"
              includeMargin={true}
            />
          </div>
        </div>
        <p className="text-center text-sm text-muted-foreground">
          カメラアプリやQRコードリーダーでスキャンしてください
        </p>
        <a href={inviteUrl} className="text-center text-sm font-semibold text-primary underline underline-offset-4">招待リンクを開く</a>
      </DialogContent>
    </Dialog>
  )
}
