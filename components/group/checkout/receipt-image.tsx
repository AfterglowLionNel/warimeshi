import type { CSSProperties, ReactNode, Ref } from "react"
import type { Bill } from "@/lib/utils/billing"
import { formatYen } from "@/lib/utils/format"
import {
  breakdownHeading,
  formatEventDate,
  type SettlementBreakdownMember,
  type SettlementEntry,
  type SettlementMemberSummary,
} from "@/lib/utils/format-settlement"
import { BillBreakdown } from "../bill-breakdown"

const LINE = "1px solid #E7E5DF"
const DASHED_LINE = "1px dashed #D6D2C8"

type Colored = { color?: string }

export interface ReceiptContent {
  bill?: Bill | null
  tableName: string
  eventDate?: string | null
  entries: SettlementEntry[]
  totalAmount?: number
  payerName?: string | null
  adjustmentSummary?: string | null
  memberSummaries: (SettlementMemberSummary & Colored)[]
  breakdowns: (SettlementBreakdownMember & Colored)[]
  payeeNote?: string | null
}

/** 共有する画像のもとになる明細。画面の外に置き、画面の幅と関係なく 720px で組む。 */
export function ReceiptImage({
  ref,
  adjustmentSummary,
  breakdowns,
  entries,
  memberSummaries,
  payeeNote,
  ...summary
}: ReceiptContent & { ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      style={{
        width: 720,
        background: "#FAFAF7",
        color: "#1A1A1A",
        padding: 28,
        fontFamily: '"Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif',
      }}
    >
      <div style={{ borderRadius: 18, background: "#FFFFFF", border: LINE, overflow: "hidden" }}>
        <ReceiptHeader {...summary} />
        <div style={{ padding: 24 }}>
          <MemberAmounts members={memberSummaries} />
          {entries.length > 0 && <Payments entries={entries} payerName={summary.payerName} />}
          {adjustmentSummary && (
            <div
              style={{
                marginTop: 18,
                borderRadius: 12,
                border: "1px dashed #D89380",
                background: "#FFF4F0",
                color: "#A93E2A",
                padding: 12,
                fontSize: 13,
                fontWeight: 700,
                lineHeight: 1.55,
              }}
            >
              {adjustmentSummary}
            </div>
          )}
          {payeeNote?.trim() && (
            <div
              style={{
                marginTop: 16,
                border: LINE,
                borderRadius: 12,
                padding: "10px 12px",
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: "#6B635C" }}>受け取り先</div>
              <div style={{ marginTop: 4, fontSize: 15, wordBreak: "break-all" }}>
                {payeeNote.trim()}
              </div>
            </div>
          )}
          {breakdowns.length > 0 && (
            <OrderBreakdowns title={breakdownHeading(summary.bill)} breakdowns={breakdowns} />
          )}
          <div style={{ marginTop: 16, color: "#9A9892", fontSize: 11, textAlign: "right" }}>
            warimeshiで計算しました
          </div>
        </div>
      </div>
    </div>
  )
}

function ReceiptHeader({
  bill,
  tableName,
  eventDate,
  totalAmount,
  payerName,
}: Pick<ReceiptContent, "bill" | "tableName" | "eventDate" | "totalAmount" | "payerName">) {
  const eventDateLabel = formatEventDate(eventDate)
  return (
    <div style={{ background: "#1A1A1A", color: "#FFFFFF", padding: 24 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Raw img is required by html2canvas when exporting the off-screen receipt. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icon-light-32x32.png"
            alt=""
            width={32}
            height={32}
            style={{ width: 32, height: 32, borderRadius: 8, background: "#FFFFFF" }}
          />
          <div>
            <div style={{ fontSize: 13, opacity: 0.72 }}>warimeshi</div>
            <div style={{ marginTop: 2, fontSize: 16, fontWeight: 700 }}>割り勘結果</div>
          </div>
        </div>
        {eventDateLabel && (
          <div style={{ fontSize: 13, fontWeight: 700, opacity: 0.86, textAlign: "right" }}>
            {eventDateLabel}
          </div>
        )}
      </div>
      <div style={{ marginTop: 18, fontSize: 28, fontWeight: 700, lineHeight: 1.25 }}>
        {tableName}
      </div>
      <div
        style={{
          marginTop: 16,
          display: "grid",
          gridTemplateColumns: payerName ? "1fr 1fr" : "1fr",
          gap: 12,
        }}
      >
        <div style={{ borderRadius: 12, background: "rgba(255,255,255,0.1)", padding: 12 }}>
          <div style={{ fontSize: 12, opacity: 0.62 }}>合計</div>
          <div style={{ marginTop: 4, fontSize: 24, fontWeight: 700 }}>
            {formatYen(totalAmount ?? 0)}
          </div>
          {bill && (
            <div
              style={{
                marginTop: 12,
                color: "#303238",
                backgroundColor: "#FFFBF5",
                padding: 12,
              }}
            >
              <BillBreakdown bill={bill} />
            </div>
          )}
        </div>
        {payerName && (
          <div style={{ borderRadius: 12, background: "rgba(255,255,255,0.1)", padding: 12 }}>
            <div style={{ fontSize: 12, opacity: 0.62 }}>会計する人</div>
            <div style={{ marginTop: 4, fontSize: 18, fontWeight: 700 }}>{payerName}</div>
          </div>
        )}
      </div>
    </div>
  )
}

function Card({
  title,
  style,
  children,
}: {
  title: string
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <div style={{ ...style, border: LINE, borderRadius: 14, overflow: "hidden" }}>
      <div
        style={{
          background: "#F2F1EC",
          padding: "9px 12px",
          fontSize: 15,
          fontWeight: 700,
        }}
      >
        {title}
      </div>
      {children}
    </div>
  )
}

function MemberDot({ color }: Colored) {
  return (
    <span
      style={{
        width: 12,
        height: 12,
        borderRadius: 999,
        background: color || "#D9D6CE",
        border: "1px solid rgba(0,0,0,0.08)",
        flexShrink: 0,
      }}
    />
  )
}

function MemberAmounts({ members }: { members: ReceiptContent["memberSummaries"] }) {
  return (
    <Card title="各自の金額">
      <div style={{ padding: "0 12px" }}>
        {members.map((member, index) => (
          <div
            key={`${member.memberName}-${index}`}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 150px",
              alignItems: "center",
              gap: 12,
              borderBottom: index === members.length - 1 ? "0" : DASHED_LINE,
              padding: "12px 0",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <MemberDot color={member.color} />
              <span style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>
                {member.memberName}
                {member.isPayer ? "（会計する人）" : ""}
              </span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, textAlign: "right" }}>
              {formatYen(member.amount)}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function Payments({ entries, payerName }: Pick<ReceiptContent, "entries" | "payerName">) {
  return (
    <Card title="支払い" style={{ marginTop: 18 }}>
      <div style={{ padding: "0 12px" }}>
        {entries.map((entry, index) => (
          <div
            key={`${entry.memberName}-${index}`}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 120px",
              alignItems: "center",
              gap: 12,
              borderBottom: index === entries.length - 1 ? "0" : DASHED_LINE,
              padding: "11px 0",
              fontSize: 13,
            }}
          >
            <span style={{ overflowWrap: "anywhere" }}>
              {entry.isPaid ? "支払い済み  " : "未払い  "}
              {entry.memberName}
              {payerName ? ` → ${payerName}` : ""}
            </span>
            <strong style={{ fontSize: 15, textAlign: "right" }}>{formatYen(entry.amount)}</strong>
          </div>
        ))}
      </div>
    </Card>
  )
}

function OrderBreakdowns({
  title,
  breakdowns,
}: { title: string } & Pick<ReceiptContent, "breakdowns">) {
  return (
    <Card title={title} style={{ marginTop: 18 }}>
      <div style={{ display: "grid", gap: 0 }}>
        {breakdowns.map((member, memberIndex) => (
          <div
            key={`${member.memberName}-${memberIndex}`}
            style={{
              borderBottom: memberIndex === breakdowns.length - 1 ? "0" : LINE,
              padding: "0 12px 8px",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 130px",
                alignItems: "center",
                gap: 12,
                padding: "11px 0 8px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <MemberDot color={member.color} />
                <span style={{ fontSize: 14, fontWeight: 800, overflowWrap: "anywhere" }}>
                  {member.memberName}
                </span>
              </div>
              <strong style={{ fontSize: 15, textAlign: "right" }}>
                {formatYen(member.totalAmount)}
              </strong>
            </div>
            <OrderedItems member={member} />
          </div>
        ))}
      </div>
    </Card>
  )
}

function OrderedItems({ member }: { member: SettlementBreakdownMember }) {
  return member.items.length === 0 ? (
    <div style={{ color: "#9A9892", fontSize: 12, padding: "2px 0 6px 20px" }}>注文なし</div>
  ) : (
    <div style={{ borderTop: DASHED_LINE }}>
      {member.items.map((item, index) => (
        <div
          key={`${member.memberName}-${item.itemName}-${index}`}
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 110px",
            gap: 10,
            borderBottom: index === member.items.length - 1 ? "0" : DASHED_LINE,
            padding: "8px 0 8px 20px",
            fontSize: 12,
          }}
        >
          <span style={{ overflowWrap: "anywhere" }}>
            {item.itemName}
            {item.quantity > 1 ? ` x${item.quantity}` : ""}
          </span>
          <strong style={{ textAlign: "right" }}>{formatYen(item.amount)}</strong>
        </div>
      ))}
    </div>
  )
}
