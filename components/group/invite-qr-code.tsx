"use client"

import { QRCodeSVG } from "qrcode.react"

export function InviteQRCode({ inviteUrl, tableName }: { inviteUrl: string; tableName: string }) {
  return (
    <QRCodeSVG
      value={inviteUrl}
      size={184}
      level="M"
      marginSize={4}
      role="img"
      aria-label={`「${tableName}」に参加するQRコード`}
      className="mx-auto max-w-full h-auto rounded-lg border"
    />
  )
}
