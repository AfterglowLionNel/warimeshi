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
        <Button variant="outline" aria-label="招待QRコードを表示" className="min-h-12 px-1">
          <QrCode className="h-4 w-4" aria-hidden />QRコード
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>QRコードで招待</DialogTitle>
          <DialogDescription>
            このQRコードをスキャンして「{tableName}」に参加できます
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-center">
          <div className="bg-white p-4 rounded-lg">
            <QRCodeSVG
              value={inviteUrl}
              size={200}
              level="H"
              className="max-w-full h-auto"
              marginSize={4}
            />
          </div>
        </div>

      </DialogContent>
    </Dialog>
  )
}
