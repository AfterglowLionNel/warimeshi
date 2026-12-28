import { QRCodeSVG } from "qrcode.react"
import { lineFriendUrl } from "@/lib/line-friend"
import "./line-friend.css"

/** 公式LINEアカウントを友だちに追加するボタン。パソコンでは、スマホで読み取るQRコードも出す。 */
export function LineFriend() {
  return (
    <div className="line-friend">
      <a className="line-add" href={lineFriendUrl} target="_blank" rel="noreferrer">
        友だちに追加
      </a>
      <div className="line-qr">
        <QRCodeSVG
          value={lineFriendUrl}
          size={104}
          level="M"
          marginSize={3}
          role="img"
          aria-label="友だち追加のQRコード"
        />
        <span>スマホで読み取る</span>
      </div>
    </div>
  )
}
