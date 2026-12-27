import { feeLines } from "@/lib/utils/billing"
import type { Metadata } from "next"
import { SiteHeader } from "@/components/layout/site-header"
import { TicketArt } from "@/components/layout/illustrations"
import { formatYen as yen } from "@/lib/utils/format"
import "./record.css"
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
  openGraph: {
    title: "会計の記録 | warimeshi",
    description: "注文の内訳と各自の金額を確認できます。",
  },
}

export default async function RecordPage({ params }: { params: Promise<{ token: string }> }) {
  if (!RECORD_PAGE_READY) notFound()
  const { token } = await params
  const limit = await rateLimit(
    clientKey(new Request("http://record.local/", { headers: await headers() }), "record-view"),
    { windowSec: 60, max: 60 },
  )
  if (!limit.allowed) {
    return (
      <main className="mx-auto max-w-md px-4 py-10">
        <h1 className="text-lg font-bold">少し待ってから開き直してください</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          短い時間に何度も開かれたため、表示を止めています。
        </p>
      </main>
    )
  }
  const record = await getRecordByToken(token)
  if (!record) notFound()

  const bill = record.bill
  const confirmed = record.settlement === "confirmed"
  const stale = record.settlement === "stale"
  const payee = payeeNoteParts(record.payeeNote)
  const received = record.transfers.filter(payment => payment.isPaid).length

  return (
    <>
      <SiteHeader minimal />
      <main className="work-width record-page">
        <div className="page-heading">
          <div>
            <p className="note mb-1">会計の記録</p>
            <h1>{record.name}</h1>
            <p className="line-note">
              {formatEventDate(record.eventDate)} ・ {record.members.length}人
            </p>
          </div>
          <TicketArt />
        </div>
        <div className="record-sheet">
          <div className="min-w-0 space-y-6">
            <section aria-label="合計" className="receipt">
              <div className="receipt-row">
                <h2 className="font-semibold">{confirmed ? "合計" : "現在の合計"}</h2>
                <strong className="yen">
                  {bill.totalAmount.toLocaleString("ja-JP")}
                  <small>円</small>
                </strong>
              </div>
              {(feeLines(bill).length > 0 || bill.taxMode === "excluded") && (
                <div className="receipt-line space-y-1">
                  <p className="receipt-row">
                    <span>注文</span>
                    <span>{yen(bill.orderSubtotal)}</span>
                  </p>
                  {feeLines(bill).map(fee => (
                    <p key={fee.name} className="receipt-row">
                      <span>
                        {fee.name} {fee.count}人分
                      </span>
                      <span>{yen(fee.subtotal)}</span>
                    </p>
                  ))}
                  {bill.taxMode === "excluded" && (
                    <p className="receipt-row">
                      <span>消費税 {bill.taxRate}％</span>
                      <span>{yen(bill.taxAmount)}</span>
                    </p>
                  )}
                </div>
              )}
            </section>
            {stale && (
              <p role="status" className="form-error">
                会計の確定後に内容が変わりました。幹事が会計を更新するまで、支払いはお待ちください。
              </p>
            )}
            {record.settlement === "none" && (
              <p className="note">
                まだ会計が確定していません。確定すると、ここに各自の負担額と支払い先が表示されます。
              </p>
            )}
            {confirmed && (
              <section aria-labelledby="record-transfers">
                <div className="receipt-row mb-2">
                  <h2 id="record-transfers" className="title-2">
                    みんなの支払い
                  </h2>
                  {record.transfers.length > 0 && (
                    <span className="note">
                      {received} / {record.transfers.length}件 支払い済み
                    </span>
                  )}
                </div>
                {record.transfers.length ? (
                  <ul>
                    {record.transfers.map((transfer, i) => (
                      <li className="record-line" key={i}>
                        <div>
                          <div>
                            {transfer.from} → {transfer.to}
                          </div>
                          <span
                            className={
                              transfer.isPaid ? "note" : "font-medium text-primary text-sm"
                            }
                          >
                            {transfer.isPaid ? "支払い済み" : "未払い"}
                          </span>
                        </div>
                        <strong>{yen(transfer.amount)}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="note">参加者どうしの支払いはありません。</p>
                )}
                {payee.length > 0 && (
                  <div className="mt-3">
                    <h3 className="font-semibold">受け取り先</h3>
                    <p className="whitespace-pre-wrap break-all">
                      {payee.map((part, i) =>
                        part.href ? (
                          <a
                            key={i}
                            href={part.href}
                            rel="noopener noreferrer nofollow"
                            target="_blank"
                            className="action-link underline"
                          >
                            {part.text}
                          </a>
                        ) : (
                          <span key={i}>{part.text}</span>
                        ),
                      )}
                    </p>
                  </div>
                )}
              </section>
            )}
            {confirmed && (
              <section aria-labelledby="record-amounts">
                <h2 className="title-2 mb-2" id="record-amounts">
                  各自の負担
                </h2>
                <ul>
                  {record.members.map((member, index) => (
                    <li key={index} className="record-line">
                      <span>{member.name}</span>
                      <strong>{yen(member.amount ?? 0)}</strong>
                    </li>
                  ))}
                </ul>
                {record.adjustments.map((line, i) => (
                  <p className="line-note" key={i}>
                    {line}
                  </p>
                ))}
                {record.payers.length > 0 && (
                  <div className="mt-5">
                    <h3 className="font-semibold">お店に払った金額</h3>
                    {record.payers.map((payer, i) => (
                      <p key={i} className="receipt-row mt-1">
                        <span>{payer.name}</span>
                        <span>{yen(payer.amount)}</span>
                      </p>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
          <section className="min-w-0" aria-labelledby="record-orders">
            <h2 id="record-orders" className="title-2">
              注文の内訳
            </h2>
            {(bill.taxMode === "excluded" || feeLines(bill).length > 0) && (
              <p className="line-note">
                {bill.taxMode === "excluded" && "表示は税抜です。"}
                {feeLines(bill).length > 0 && "追加料金は合計に含まれます。"}
              </p>
            )}
            {record.members.map((member, index) => (
              <div key={index} className="mt-5">
                <h3 className="receipt-row font-bold mb-2">
                  <span>{member.name}</span>
                  <span>{yen(member.orderSubtotal)}</span>
                </h3>
                {member.orders.length === 0 ? (
                  <p className="line-note">注文なし</p>
                ) : (
                  <ul>
                    {member.orders.map((order, i) => (
                      <li key={i} className="record-line">
                        <span>
                          {order.itemName || "品名なし"}
                          {order.sharedWith ? (
                            <span className="note ml-2">{order.sharedWith}人でシェア</span>
                          ) : (
                            order.quantity > 1 && (
                              <span className="note ml-2">× {order.quantity}</span>
                            )
                          )}
                        </span>
                        <span>{yen(order.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        </div>
        <p className="fine-rule pt-4 mt-8 note">
          この記録は閲覧専用です。幹事が共有を止めると、リンクは開けなくなります。
        </p>
      </main>
    </>
  )
}
