import type { Metadata } from "next"
import Link from "next/link"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { getRecordByToken, RECORD_PAGE_READY } from "@/lib/services/record"
import { clientKey, rateLimit } from "@/lib/security/rate-limit"
import { formatEventDate } from "@/lib/utils/format-settlement"
import { payeeNoteParts } from "@/lib/utils/payee-note"

// 会計の記録。リンクを知っている人がログインなしで見返すためのページで、読み取りだけ。
// リンクは推測できない文字列で、幹事がいつでも止められる。検索エンジンには載せない。
export const dynamic = "force-dynamic"
export const metadata: Metadata = {
  // LINE などに出る見出しには、会計名や参加者の名前を入れない。
  title: "会計の記録",
  description: "warimeshi で記録した会計の内訳です。",
  alternates: { canonical: null },
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
  openGraph: { title: "会計の記録 | warimeshi", description: "注文の内訳と各自の金額を確認できます。" },
}

const yen = (amount: number) => `¥${amount.toLocaleString("ja-JP")}`

export default async function RecordPage({ params }: { params: Promise<{ token: string }> }) {
  if (!RECORD_PAGE_READY) notFound()
  const { token } = await params
  const limit = await rateLimit(clientKey(new Request("http://record.local/", { headers: await headers() }), "record-view"), { windowSec: 60, max: 60 })
  if (!limit.allowed) {
    return <main className="mx-auto max-w-md px-4 py-10"><h1 className="text-lg font-bold">少し待ってから開き直してください</h1><p className="mt-2 text-sm text-muted-foreground">短い時間に何度も開かれたため、表示を止めています。</p></main>
  }
  const record = await getRecordByToken(token)
  if (!record) notFound()

  const bill = record.bill
  const settled = record.settlement !== "none"
  const priceNote = [bill.taxMode === "excluded" ? "税抜" : null, bill.coverCount > 0 ? "お通しは別" : null].filter(Boolean).join("・")
  const members = [...record.members].sort((a, b) => Number(b.isPayer) - Number(a.isPayer))
  const payee = payeeNoteParts(record.payeeNote)
  const multiPayer = record.payers.length > 1
  const paidAmount = new Map(record.payers.map(p => [p.name, p.amount]))

  return (
    <main className="min-h-screen bg-background pb-8">
      <header className="border-b border-[var(--wm-line)]">
        <div className="mx-auto w-full max-w-md px-4 py-3.5">
          <p className="text-[12px] text-[var(--wm-ink-3)]">会計の記録</p>
          <h1 className="mt-1 break-words text-[20px] font-bold leading-snug tracking-tight">{record.name}</h1>
          <p className="mt-0.5 text-[12px] text-[var(--wm-ink-3)]">{formatEventDate(record.eventDate)} · {record.members.length}人</p>
        </div>
      </header>

      <div className="mx-auto w-full max-w-md space-y-5 px-4 pt-4">
        <section aria-label="合計" className="rounded-2xl p-5" style={{ background: "var(--wm-ink)", color: "#fff" }}>
          <div className="text-[11px] font-semibold tracking-[.1em] opacity-60">合計</div>
          <div className="wm-num mt-1 text-[30px] font-bold leading-none tracking-tight">{yen(bill.totalAmount)}</div>
          {(bill.taxMode === "excluded" || bill.coverSubtotal > 0) && (
            <div className="wm-num mt-2.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11.5px] opacity-75">
              <span>注文 {yen(bill.orderSubtotal)}</span>
              {bill.coverSubtotal > 0 && <span>＋ お通し {bill.coverCount}人 {yen(bill.coverSubtotal)}</span>}
              {bill.taxMode === "excluded" && <span>＋ 消費税{bill.taxRate}％ {yen(bill.taxAmount)}</span>}
            </div>
          )}
        </section>

        {record.settlement === "stale" && (
          <p role="status" className="rounded-[12px] border border-[var(--wm-line-strong)] bg-card px-3.5 py-3 text-[13px] leading-relaxed">
            精算のあとに注文か参加者が変わっています。下の「各自の金額」は前回の精算のものです。幹事が会計を更新すると、ここも新しくなります。
          </p>
        )}

        <section aria-labelledby="record-amounts" className="space-y-2.5">
          <h2 id="record-amounts" className="wm-h3 text-[14px] font-semibold">各自の金額</h2>
          {settled ? (
            <>
              <ul className="overflow-hidden rounded-[14px] border border-[var(--wm-line)] bg-card">
                {members.map((member, index) => (
                  <li key={`${member.name}-${index}`} className={`flex items-center gap-3 px-3.5 py-3 ${index ? "border-t border-[var(--wm-line)]" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-[14.5px] font-medium">{member.name}</div>
                      <div className="wm-meta mt-0.5">
                        {multiPayer
                          ? [member.isPayer ? `店に払った額 ${yen(paidAmount.get(member.name) ?? 0)}` : null, member.paid === null ? null : member.paid ? "送金済み" : "まだ送っていません"].filter(Boolean).join(" · ") || "送金なし"
                          : member.isPayer ? "会計した人（受け取る人）" : member.amount === 0 ? "支払いなし" : member.paid ? "支払い済み" : "まだ払っていません"}
                      </div>
                    </div>
                    <span className="wm-num text-[16px] font-bold">{yen(member.amount ?? 0)}</span>
                  </li>
                ))}
              </ul>
              {!multiPayer && record.payerName && <p className="text-[13px] text-[var(--wm-ink-2)]">{record.payerName} さんに、それぞれの金額を送ります。</p>}
              {multiPayer && (
                <div className="space-y-1.5">
                  <h3 className="text-[13px] font-semibold text-[var(--wm-ink-2)]">送金</h3>
                  <ul className="overflow-hidden rounded-[14px] border border-[var(--wm-line)] bg-card">
                    {record.transfers.map((transfer, index) => (
                      <li key={index} className={`flex items-center gap-3 px-3.5 py-2.5 ${index ? "border-t border-[var(--wm-line)]" : ""}`}>
                        <span className="min-w-0 flex-1 break-words text-[14px]">{transfer.from} → {transfer.to}<span className="ml-1.5 text-[12px] text-[var(--wm-ink-3)]">{transfer.isPaid ? "済み" : "まだ"}</span></span>
                        <span className="wm-num shrink-0 text-[14px] font-medium">{yen(transfer.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {payee.length > 0 && (
                <div className="rounded-[12px] border border-[var(--wm-line)] bg-card px-3.5 py-3">
                  <div className="text-[12px] font-semibold text-[var(--wm-ink-3)]">受け取り先</div>
                  <p className="mt-1 whitespace-pre-wrap break-all text-[14px]">
                    {payee.map((part, i) => part.href
                      ? <a key={i} href={part.href} rel="noopener noreferrer nofollow" target="_blank" className="font-medium underline underline-offset-4">{part.text}</a>
                      : <span key={i}>{part.text}</span>)}
                  </p>
                </div>
              )}
              {record.adjustments.length > 0 && <p className="text-[13px] text-[var(--wm-ink-2)]">調整: {record.adjustments.join(" / ")}</p>}
            </>
          ) : (
            <p className="rounded-[12px] border border-dashed border-[var(--wm-line-strong)] px-3.5 py-3 text-[13px] text-[var(--wm-ink-2)]">まだ精算していません。幹事が会計を確定すると、各自の金額がここに出ます。</p>
          )}
        </section>

        <section aria-labelledby="record-orders" className="space-y-2.5">
          <h2 id="record-orders" className="wm-h3 text-[14px] font-semibold">
            注文の内訳
            {priceNote && <span className="ml-1.5 text-[11px] font-normal text-[var(--wm-ink-3)]">（{priceNote}）</span>}
          </h2>
          {members.map((member, index) => (
            <div key={`${member.name}-${index}`} className="overflow-hidden rounded-[14px] border border-[var(--wm-line)] bg-card">
              <div className="flex items-baseline justify-between gap-3 border-b border-[var(--wm-line)] bg-[var(--wm-surface)]/60 px-3.5 py-2">
                <h3 className="min-w-0 break-words text-[13.5px] font-semibold">{member.name}</h3>
                <span className="wm-num shrink-0 text-[12.5px] text-[var(--wm-ink-2)]">小計 {yen(member.orderSubtotal)}</span>
              </div>
              {member.orders.length === 0 ? (
                <p className="px-3.5 py-2.5 text-[13px] text-[var(--wm-ink-3)]">注文なし</p>
              ) : (
                <ul>
                  {member.orders.map((order, i) => (
                    <li key={i} className={`flex items-baseline gap-3 px-3.5 py-2 ${i ? "border-t border-[var(--wm-line)]" : ""}`}>
                      <span className="min-w-0 flex-1 break-words text-[14px]">
                        {order.itemName || "名称なし"}
                        {order.sharedWith ? <span className="ml-1.5 text-[12px] text-[var(--wm-ink-3)]">{order.sharedWith}人でシェア</span> : order.quantity > 1 ? <span className="wm-num ml-1.5 text-[12px] text-[var(--wm-ink-3)]">×{order.quantity}</span> : null}
                      </span>
                      <span className="wm-num shrink-0 text-[14px] font-medium">{yen(order.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {priceNote && <p className="text-[12px] text-[var(--wm-ink-3)]">内訳の金額は注文そのままの額です。{bill.taxMode === "excluded" ? "消費税" : ""}{bill.taxMode === "excluded" && bill.coverCount > 0 ? "と" : ""}{bill.coverCount > 0 ? "お通し" : ""}は「各自の金額」に含まれます。</p>}
        </section>

        <p className="pt-2 text-center text-[12px] text-[var(--wm-ink-3)]">
          <Link href="/" className="underline underline-offset-4">warimeshi</Link> で記録した会計です。このページは見るだけで、変更はできません。
        </p>
      </div>
    </main>
  )
}
