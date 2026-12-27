"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

export type RouletteAdjustmentType =
  "remainder_roulette" | "lucky_discount" | "full_burden_roulette"

export type RouletteResult = {
  type: RouletteAdjustmentType
  targetMemberId: string
  amount?: number
}

// このフックが必要とする最小限のメンバー情報。
// グループモードの TableMember と /calc の Person 両方を受け付ける。
export type RouletteMemberLike = {
  id: string
  display_name: string
}

// Choose once, then reveal the same result whether animation runs or is skipped.
export function useFunAdjustmentRoulette<M extends RouletteMemberLike>({
  members,
  exemptMemberId,
  active = true,
  onResult,
}: {
  members: M[]
  exemptMemberId: string | null
  active?: boolean
  onResult: (result: RouletteResult) => void
}) {
  const [preview, setPreview] = useState<{ id: string; type: RouletteAdjustmentType } | null>(null)
  const target = useRef<RouletteResult | null>(null)
  const timer = useRef<number | null>(null)
  const result = useRef(onResult)
  useEffect(() => {
    result.current = onResult
  }, [onResult])
  const candidates = useMemo(
    () => members.filter(m => m.id !== exemptMemberId),
    [members, exemptMemberId],
  )
  const memberKey = candidates.map(m => m.id).join(":")
  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    target.current = null
  }, [])
  const cancel = useCallback(() => {
    stop()
    setPreview(null)
  }, [stop])
  const finish = useCallback(() => {
    const choice = target.current
    cancel()
    if (choice) result.current(choice)
  }, [cancel])

  const run = useCallback(
    (type: RouletteAdjustmentType) => {
      if (!active || target.current || !candidates.length) return
      const winner = Math.floor(Math.random() * candidates.length)
      target.current = {
        type,
        targetMemberId: candidates[winner].id,
        amount: type === "lucky_discount" ? 500 : undefined,
      }
      if (
        window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        candidates.length === 1
      ) {
        finish()
        return
      }
      const delays = [90, 100, 110, 120, 130, 145, 170, 200, 250, 330]
      function tick(step: number) {
        if (!target.current) return
        if (step === delays.length) {
          finish()
          return
        }
        const remaining = delays.length - step - 1
        const index =
          (winner + candidates.length - (remaining % candidates.length)) % candidates.length
        setPreview({ type, id: candidates[index].id })
        timer.current = window.setTimeout(() => tick(step + 1), delays[step])
      }
      tick(0)
    },
    [active, candidates, finish],
  )

  useEffect(() => {
    cancel()
    if (!active) return
    const hide = () => {
      if (document.hidden) cancel()
    }
    document.addEventListener("visibilitychange", hide)
    return () => {
      document.removeEventListener("visibilitychange", hide)
      stop()
    }
  }, [active, memberKey, cancel, stop])

  return {
    spinningAdjustmentType: preview?.type ?? null,
    roulettePreviewMemberId: preview?.id ?? null,
    rouletteCandidates: candidates,
    runRandomFunAdjustment: run,
    finishRoulette: finish,
    cancelRoulette: cancel,
  }
}
