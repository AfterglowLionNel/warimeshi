import { SlidersHorizontal, X } from "lucide-react"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import type { TableMember } from "@/lib/types/group"
import type { RouletteAdjustmentType } from "../use-fun-adjustment-roulette"
import { describeAdjustment } from "./draft-rules"
import type { CheckoutDraft } from "./use-checkout-draft"

const DRAWS = [
  { kind: "remainder_roulette", title: "端数を1人に", hint: "100円未満を抽選", minCandidates: 2 },
  { kind: "lucky_discount", title: "1人だけ500円引き", hint: "割引する人を抽選", minCandidates: 2 },
  { kind: "full_burden_roulette", title: "1人が全額負担", hint: "払う人を抽選", minCandidates: 1 },
] as const

const DRAWING_LABELS: Record<RouletteAdjustmentType, string> = {
  remainder_roulette: "端数だけルーレット",
  lucky_discount: "1人だけ500円引き",
  full_burden_roulette: "全額負担ルーレット",
}

type Props = { draft: CheckoutDraft; members: TableMember[] }

export function AdjustmentDialog({
  draft,
  members,
  locked,
  open,
  setOpen,
}: Props & { locked: boolean; open: boolean; setOpen: (open: boolean) => void }) {
  const { exemptMemberId, setExemptMemberId, funAdjustment, setFunAdjustment, roulette } = draft
  const drawing = roulette.spinningAdjustmentType
  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next) roulette.cancelRoulette()
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className="plain-action adjustment-button">
          <SlidersHorizontal size={16} aria-hidden />
          免除・割引・ルーレット
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle>免除・割引・ルーレット</DialogTitle>
          <DialogDescription>選んだ内容で、各自の負担額を計算し直します。</DialogDescription>
        </DialogHeader>
        <fieldset className="min-w-0" disabled={locked}>
          <div className="flex gap-2 flex-wrap justify-between items-center">
            <label htmlFor="exempt">支払いを0円にする人</label>
            <select
              className="straight-input"
              id="exempt"
              value={exemptMemberId ?? ""}
              onChange={e => setExemptMemberId(e.target.value || null)}
            >
              <option value="">指定しない</option>
              {members.map(member => (
                <option key={member.id} value={member.id}>
                  {member.display_name}
                </option>
              ))}
            </select>
          </div>
          <AdjustmentChoices draft={draft} members={members} />
          {funAdjustment.type !== "none" && (
            <button
              type="button"
              className="plain-action"
              disabled={!!drawing}
              onClick={() => setFunAdjustment({ type: "none" })}
            >
              <X size={16} />
              割引や抽選を解除
            </button>
          )}
          <AdjustmentStatus draft={draft} members={members} />
        </fieldset>
        <DialogClose asChild>
          <button type="button" className="outline-action" disabled={!!drawing}>
            負担額を確認
          </button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  )
}

function AdjustmentChoices({ draft, members }: Props) {
  const { funAdjustment, setFunAdjustment, mainPayer, exemptMemberId, roulette } = draft
  const drawing = !!roulette.spinningAdjustmentType
  const candidates = roulette.rouletteCandidates
  return (
    <div className="fun-actions">
      {DRAWS.map(({ kind, title, hint, minCandidates }) => (
        <button
          key={kind}
          type="button"
          aria-pressed={funAdjustment.type === kind}
          disabled={drawing || candidates.length < minCandidates}
          onClick={() => roulette.runRandomFunAdjustment(kind)}
        >
          <strong>{title}</strong>
          <span>{hint}</span>
        </button>
      ))}
      <button
        type="button"
        aria-pressed={funAdjustment.type === "organizer_bonus"}
        disabled={
          drawing ||
          !mainPayer ||
          mainPayer === exemptMemberId ||
          !candidates.some(m => m.id !== mainPayer)
        }
        onClick={() =>
          setFunAdjustment({ type: "organizer_bonus", targetMemberId: mainPayer, amount: 500 })
        }
      >
        <strong>立替者を500円引き</strong>
        <span>{members.find(m => m.id === mainPayer)?.display_name}</span>
      </button>
    </div>
  )
}

/** 抽選の途中と結果。同じ role="status" の文字を差し替え、読み上げソフトに結果を伝える。 */
function AdjustmentStatus({ draft: { funAdjustment, roulette }, members }: Props) {
  if (roulette.spinningAdjustmentType)
    return (
      <div className="mt-2">
        <p role="status">{DRAWING_LABELS[roulette.spinningAdjustmentType]}を抽選中</p>
        <p className="font-bold text-xl my-2" aria-hidden>
          {members.find(m => m.id === roulette.roulettePreviewMemberId)?.display_name}
        </p>
        <div className="flex flex-wrap gap-x-5">
          <button type="button" className="action-link" onClick={roulette.finishRoulette}>
            すぐに結果を見る
          </button>
          <button type="button" className="plain-action" onClick={roulette.cancelRoulette}>
            抽選をやめる
          </button>
        </div>
      </div>
    )

  const summary = describeAdjustment(funAdjustment, members)
  if (!summary) return null
  const { type } = funAdjustment
  return (
    <div className="flex flex-wrap gap-x-3 justify-between items-center">
      <p className="font-semibold" role="status">
        {summary}
      </p>
      {type !== "organizer_bonus" && type !== "none" && (
        <button
          type="button"
          className="action-link"
          onClick={() => roulette.runRandomFunAdjustment(type)}
        >
          もう一度抽選
        </button>
      )}
    </div>
  )
}
