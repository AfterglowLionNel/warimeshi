import { DetailDialog } from "@/components/layout/detail-dialog"
import { TaxiAmountsBar } from "./taxi-amounts-bar"
import { formatYen } from "@/lib/utils/format"
import { ConfirmAction, CopyAction, Yen } from "@/components/layout/controls"
import { taxiGroups, taxiText } from "@/lib/utils/share-amounts"
import type { TaxiDraft, taxiPayload } from "./taxi-draft"
import type { useTaxiRecord } from "./use-taxi-record"

interface ResultProps {
  draft: TaxiDraft
  calculation: ReturnType<typeof taxiPayload>
  table?: { name: string; archived: boolean }
  record: ReturnType<typeof useTaxiRecord>
  hint: string
  onPayee: (payee: TaxiDraft["payee"]) => void
}

export function TaxiResults({ draft, calculation, table, record, hint, onPayee }: ResultProps) {
  const result = calculation?.result
  const payerName = draft.payee?.name ?? ""
  const groups = result ? taxiGroups(result) : []
  const choices = groups.flatMap((group, i) =>
    group.lines.map(({ amount }) => {
      const label = group.label + "（" + formatYen(amount) + "）"
      const namedStop = result?.mode === "segments" && result.segments[i].name.trim()
      return {
        id: JSON.stringify([i, group.label, amount, group.count]),
        label,
        amount,
        option: namedStop ? `${i + 1}か所目・${formatYen(amount)}\u3000${group.label}` : label,
      }
    }),
  )
  const selected = choices.find(item => item.id === draft.payee?.id)
  const vehicle = draft.estimate && draft.vehicle === "daiko" ? "運転代行" : "タクシー"
  const people = result?.mode === "segments" ? result.totalPassengers : result?.personCount
  const { reading, saving, message, revision, latestTotal, conflict } = record
  const matches = calculation && record.saved === JSON.stringify(calculation.payload)
  const canSave = !reading && !saving && revision !== undefined && !!calculation && !matches
  const save = (
    <button
      className="outline-action w-full"
      type="button"
      disabled={!canSave}
      onClick={conflict ? undefined : () => void record.save(calculation)}
    >
      {saving ? "保存中…" : matches ? "保存済み" : "この計算を保存"}
    </button>
  )

  return (
    <section
      className="calculation-summary"
      id="taxi-receipt"
      tabIndex={-1}
      aria-label="タクシーの割り勘結果"
    >
      {result && <TaxiAmountsBar groups={groups} estimate={draft.estimate} />}
      <div className="receipt">
        <div className="receipt-row">
          <h2 className="font-semibold">{draft.estimate ? "1人あたりの概算" : "1人あたり"}</h2>
          {result && <span>合計 {result.totalFare.toLocaleString("ja-JP")}円</span>}
        </div>
        <div className="receipt-line" role="status" aria-live="polite" aria-atomic="true">
          {result ? (
            <>
              {groups.map((group, index) => (
                <div key={index} className="taxi-share">
                  <div>
                    <strong>{group.label}</strong>
                    {group.count > 1 && (
                      <span className="note whitespace-nowrap">（{group.count}人）</span>
                    )}
                  </div>
                  <div className="taxi-prices">
                    {group.lines.map(line => (
                      <div key={line.amount}>
                        {group.lines.length > 1 && <span>{line.count}人は</span>}
                        <Yen amount={line.amount} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <p className="note mt-3">
                {people}人乗車
                {result.mode !== "total" &&
                  ` ${result.totalDistance.toLocaleString("ja-JP", { maximumFractionDigits: 4 })}km`}
                {draft.estimate && ` ${vehicle}の概算`}
              </p>
            </>
          ) : (
            <p className="note">{hint}</p>
          )}
        </div>
        {result?.mode === "segments" && (
          <DetailDialog label="計算の内訳">
            {result.equalSurcharge > 0 && (
              <p className="note mb-2">
                {draft.estimate ? "迎車料金" : "追加料金"}の
                {result.equalSurcharge.toLocaleString("ja-JP")}円は{people}人で均等に分けました。
              </p>
            )}
            <p className="note">
              {result.splitMethod === "distance"
                ? "この記録は、保存時の乗車距離の割合で分けています。"
                : "区間ごとの運賃を、その区間に乗っていた人数で分けました。"}
            </p>
            {draft.start && <p className="note">出発地 {draft.start}</p>}
            <ul className="segment-totals">
              {result.segments.map((segment, i) => (
                <li key={segment.id} className="receipt-row">
                  <span>{segment.name.trim() || `${i + 1}か所目`}</span>
                  <span>
                    {result.splitMethod === "distance"
                      ? `出発から${segment.distanceFromStart.toLocaleString("ja-JP", { maximumFractionDigits: 4 })}km × ${segment.dropCount}人`
                      : `${segment.distanceKm}km 約${segment.segmentFare.toLocaleString("ja-JP")}円 ÷ ${segment.riderCount}人`}
                  </span>
                </li>
              ))}
            </ul>
          </DetailDialog>
        )}
      </div>
      {result && people && people > 1 && (
        <div className="taxi-payee">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <label className="font-semibold" htmlFor="taxi-paid">
              立て替えた人
            </label>
            <select
              className="straight-input"
              id="taxi-paid"
              value={selected?.id ?? ""}
              onChange={e => {
                onPayee(e.target.value ? { id: e.target.value, name: "" } : undefined)
              }}
            >
              <option value="">指定しない</option>
              {choices.map(choice => (
                <option value={choice.id} key={choice.id}>
                  {choice.option}
                </option>
              ))}
            </select>
          </div>
          {selected && (
            <>
              <label className="line-note" htmlFor="taxi-payee">
                共有文に載せる名前（任意）
              </label>
              <input
                className="straight-input my-1"
                id="taxi-payee"
                value={payerName}
                maxLength={50}
                onChange={e => onPayee({ id: selected.id, name: e.target.value })}
              />
              <p className="receipt-row mt-2">
                <span>{payerName.trim() || "立て替えた人"}が受け取る額</span>
                <strong>{formatYen(result.totalFare - selected.amount)}</strong>
              </p>
              <p className="line-note">
                ほかの{people - 1}人が、自分の分をそれぞれ返します。
                {table && "立て替えた人は、テーブルの記録には残りません。"}
              </p>
            </>
          )}
        </div>
      )}
      <CopyAction
        text={
          result
            ? taxiText(
                result,
                draft.estimate,
                vehicle,
                selected && { ...selected, name: payerName.trim() },
              )
            : ""
        }
      />
      {table && (
        <div className="fine-rule pt-4 grid gap-2">
          <h2 className="font-semibold">{table.name}のタクシー代</h2>
          <p className="note" role="status">
            {reading
              ? "保存状態を確認中…"
              : saving
                ? "保存中…"
                : matches
                  ? message || "この計算は保存済みです。"
                  : message === "テーブルに保存しました。" ||
                      message === "保存済みの計算を読み込みました。"
                    ? "変更した内容は未保存です。"
                    : message}
          </p>
          {latestTotal !== null && !matches && (
            <p className="note">前回の合計 {latestTotal.toLocaleString("ja-JP")}円</p>
          )}
          {revision === undefined && !reading && (
            <button
              type="button"
              className="action-link"
              onClick={() => void record.read(false, conflict)}
            >
              保存状態を再確認
            </button>
          )}
          {table.archived ? (
            <p>アーカイブ済みのため保存できません。</p>
          ) : conflict ? (
            <ConfirmAction
              title="今の計算を保存しますか？"
              detail="参加者が最後に保存した計算に代わって、この計算がテーブルに表示されます。"
              action="保存する"
              onConfirm={() => void record.save(calculation)}
            >
              {save}
            </ConfirmAction>
          ) : (
            save
          )}
          {revision && !matches && (
            <ConfirmAction
              title="保存済みの計算を読み込みますか？"
              detail="今の入力を、テーブルに保存された最新の内容に置き換えます。"
              action="読み込む"
              onConfirm={() => void record.read(true)}
            >
              <button className="action-link" type="button" disabled={reading || saving}>
                保存済みの計算を読み込む
              </button>
            </ConfirmAction>
          )}
        </div>
      )}
    </section>
  )
}
