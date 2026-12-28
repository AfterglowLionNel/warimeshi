"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { CheersArt } from "@/components/layout/illustrations"
import { SiteHeader } from "@/components/layout/site-header"
import { GroupInstructions } from "@/components/guide/group-instructions"
import { toast } from "sonner"
import { getGuestToken, getOrCreateGuestSession } from "@/lib/guest/guest-session"
import { useSendOnce } from "@/lib/hooks/use-send-once"
import type { SendTarget } from "@/lib/utils/send-once"

import { BillingFields } from "@/components/group/billing-fields"
import { UnknownResult } from "@/components/group/unknown-result"
import {
  billingSettings,
  billingSettingsSchema,
  DEFAULT_BILLING,
  type BillingSettings,
} from "@/lib/utils/billing"
import { fetchClientUser } from "@/lib/auth/client-user"

const DRAFT_KEY = "wm-table-draft"
const TABLES: SendTarget = {
  url: "/api/tables",
  refused: "作成できませんでした。入力を確認して、もう一度お試しください。",
  unknown: "テーブルを作成できたか確認できませんでした。同じ内容で再送できます。",
}

export default function CreateTablePage() {
  const [tableName, setTableName] = useState("")
  const [eventDate, setEventDate] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [usePassword, setUsePassword] = useState(false)
  // 前の会計の参加者を、名前だけの参加者として写す。
  const [copyFrom, setCopyFrom] = useState("")
  const [pastBills, setPastBills] = useState<
    { id: string; name: string; event_date: string; member_count: number }[]
  >([])
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [billsLoaded, setBillsLoaded] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [billing, setBilling] = useState<BillingSettings>({ ...DEFAULT_BILLING })
  const submitting = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const [draftLoaded, setDraftLoaded] = useState(false)
  const { send, sent, setSent, uncertain } = useSendOnce(TABLES, DRAFT_KEY)
  // 送った人。ログイン状態が変わったあとに送り直すと、前の分を確かめられず、もう1つ作ってしまう。
  const [sender, setSender] = useState<string>()
  const [senderChanged, setSenderChanged] = useState(false)
  // 作成したか、入力を消したあと。次の画面へ移るまで、下書きを書き戻さず、ボタンも押せないようにする。
  const [finished, setFinished] = useState(false)
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null")
      if (
        saved &&
        typeof saved.tableName === "string" &&
        typeof saved.eventDate === "string" &&
        typeof saved.displayName === "string"
      ) {
        setTableName(saved.tableName)
        setEventDate(saved.eventDate)
        setDisplayName(saved.displayName)
        setUsePassword(!!saved.usePassword)
        if (typeof saved.copyFrom === "string") setCopyFrom(saved.copyFrom)
        setBilling(billingSettings(saved.billing))
        if (typeof saved.sent === "string") setSent(saved.sent)
        if (typeof saved.sender === "string") setSender(saved.sender)
      }
    } catch {
      /* optional draft recovery */
    }
    setDraftLoaded(true)
    const sync = () => {
      setStep(window.location.hash === "#settings" ? 2 : 1)
      setSaveError(null)
    }
    sync()
    window.addEventListener("hashchange", sync)
    window.addEventListener("popstate", sync)
    return () => {
      window.removeEventListener("hashchange", sync)
      window.removeEventListener("popstate", sync)
    }
  }, [setSent])
  useEffect(() => {
    if (!draftLoaded) return
    const inputs = { tableName, eventDate, displayName, usePassword, billing, copyFrom }
    const draft = { ...inputs, sent, sender }
    try {
      if (finished) sessionStorage.removeItem(DRAFT_KEY)
      else sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch {
      /* optional persistence */
    }
  }, [
    draftLoaded,
    finished,
    tableName,
    eventDate,
    displayName,
    usePassword,
    billing,
    copyFrom,
    sent,
    sender,
  ])
  // 自分が参加している会計のうち、ほかに参加者がいるものを新しい順に出す。取れなくても作成はできる。
  useEffect(() => {
    let active = true
    setBillsLoaded(false)
    const token = getGuestToken()
    fetch("/api/tables", {
      headers: token ? { "X-Guest-Token": token } : {},
      signal: AbortSignal.timeout(15000),
    })
      .then(res => (res.ok ? res.json() : { tables: [] }))
      .then(data => {
        if (active)
          setPastBills(
            (data.tables ?? []).filter((t: { member_count: number }) => t.member_count > 1),
          )
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setBillsLoaded(true)
      })
    return () => {
      active = false
    }
  }, [loadAttempt])
  const goToStep = (next: number) => {
    window.history.pushState(null, "", next === 2 ? "#settings" : window.location.pathname)
    setStep(next)
    setSaveError(null)
    heading.current?.focus()
  }

  useEffect(() => {
    const today = new Date()
    setEventDate(
      prev =>
        prev ||
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`,
    )
    const loadDefaultName = async () => {
      const identity = await fetchClientUser()
      if (identity) setDisplayName(prev => prev || identity.nickname?.slice(0, 50) || "")
    }

    void loadDefaultName().catch(() => {
      toast.error("表示名を取得できません。入力して続けられます。")
    })
  }, [])

  const source = pastBills.find(bill => bill.id === copyFrom)
  const busy = isLoading || finished
  const locked = busy || uncertain

  function inputProblem() {
    if (!tableName.trim() || !eventDate || !displayName.trim())
      return "テーブル名、開催日、あなたの名前を入力してください。"
    if (copyFrom && !source)
      return "前の会計を確認できません。一覧を読み直すか「入れない」を選んでください。"
    return ""
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // 送り直すのは前に送った内容なので、今の入力は確かめない。
    if (!sent) {
      const problem = inputProblem()
      if (problem) {
        if (step !== 1) goToStep(1)
        setSaveError(problem)
        return
      }
      if (step === 1) {
        goToStep(2)
        return
      }
    }
    if (submitting.current || !draftLoaded) return
    const settings = billingSettingsSchema.safeParse(billing)
    if (!sent && !settings.success) {
      setSaveError("税率と1人あたりの金額を確認してください。")
      return
    }
    submitting.current = true
    setIsLoading(true)
    setSaveError(null)
    await create(settings.data)
    submitting.current = false
    setIsLoading(false)
  }

  async function create(settings?: BillingSettings) {
    try {
      const user = await fetchClientUser()
      if (sent && user?.id !== sender) {
        setSenderChanged(true)
        setSaveError(
          "前の送信のあとにログイン状態が変わったため、再送できません。テーブルの一覧を確認してください。",
        )
        return
      }
      setSender(user?.id ?? (await getOrCreateGuestSession(displayName.trim())).userId)
    } catch {
      setSaveError(
        sent
          ? TABLES.unknown
          : "テーブルを作成できませんでした。通信を確認して、もう一度お試しください。",
      )
      return
    }
    const result = await send<{ inviteToken: string }>(() => ({
      tableName: tableName.trim(),
      eventDate,
      displayName: displayName.trim(),
      usePassword,
      billingSettings: settings,
      ...(source ? { copyMembersFromTableId: source.id } : {}),
    }))
    if (!result) return
    if (result.saved) {
      leave(`/group/table/${result.data.inviteToken}`)
      toast.success("テーブルを作成しました")
    } else if (result.status === 401) router.push("/auth/login?redirect=/group/create")
    else setSaveError(result.error)
  }

  /** 下書きを消して、次の画面へ移る。 */
  function leave(path: string) {
    setFinished(true)
    router.replace(path)
  }

  return (
    <>
      <SiteHeader
        active="/group"
        help={{ title: "注文とお会計の使い方", children: <GroupInstructions /> }}
      />
      <main className="work-width table-create">
        <Link className="plain-action mb-2" href="/group">
          <ArrowLeft size={16} aria-hidden />
          テーブル一覧
        </Link>
        <div className="page-heading">
          <div>
            <p className="note mb-1">
              テーブルを作る<span className="ml-3">{step} / 2</span>
            </p>
            <h1 ref={heading} tabIndex={-1}>
              {step === 1 ? "テーブル情報" : "税・お通し・チャージ"}
            </h1>
          </div>
          <CheersArt />
        </div>
        <form className="space-y-5" onSubmit={handleSubmit}>
          {step === 1 ? (
            <fieldset className="create-info space-y-4" disabled={!draftLoaded || locked}>
              <div>
                <label className="block font-semibold mb-1.5" htmlFor="tableName">
                  テーブル名
                </label>
                <input
                  className="straight-input"
                  id="tableName"
                  maxLength={100}
                  placeholder="例　金曜の打ち上げ"
                  required
                  value={tableName}
                  onChange={e => setTableName(e.target.value)}
                />
              </div>
              <div className="create-half">
                <label className="block font-semibold mb-1.5" htmlFor="eventDate">
                  開催日
                </label>
                <input
                  className="straight-input"
                  id="eventDate"
                  type="date"
                  required
                  value={eventDate}
                  onChange={e => setEventDate(e.target.value)}
                />
              </div>
              <div className="create-half">
                <label className="block font-semibold mb-1.5" htmlFor="displayName">
                  あなたの名前
                </label>
                <input
                  className="straight-input"
                  id="displayName"
                  autoComplete="nickname"
                  maxLength={50}
                  placeholder="例　ゆう"
                  required
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  aria-describedby="display-note"
                />
                <p className="line-note" id="display-note">
                  参加者に表示される名前です。
                </p>
              </div>
              {(pastBills.length > 0 || copyFrom) && (
                <div>
                  <label className="block font-semibold mb-1.5" htmlFor="copy-members">
                    前の会計のメンバーを入れる
                  </label>
                  <select
                    id="copy-members"
                    value={copyFrom}
                    onChange={e => setCopyFrom(e.target.value)}
                    className="straight-input"
                  >
                    <option value="">入れない</option>
                    {copyFrom && !source && (
                      <option value={copyFrom} disabled>
                        {billsLoaded ? "前の会計を確認できません" : "確認中…"}
                      </option>
                    )}
                    {pastBills.map(bill => (
                      <option key={bill.id} value={bill.id}>
                        {bill.name}（{bill.event_date}・{bill.member_count}人）
                      </option>
                    ))}
                  </select>
                  {copyFrom && !source && billsLoaded && (
                    <button
                      className="action-link"
                      type="button"
                      onClick={() => {
                        setLoadAttempt(i => i + 1)
                        setSaveError(null)
                      }}
                    >
                      一覧を読み直す
                    </button>
                  )}
                  {source && (
                    <p className="line-note">
                      自分以外の人の名前だけを追加します。注文は引き継ぎません。
                    </p>
                  )}
                </div>
              )}
              <div className="fine-rule pt-2">
                <label
                  className="flex min-h-11 items-center gap-3 font-semibold cursor-pointer"
                  htmlFor="invite-password-enabled"
                >
                  <input
                    id="invite-password-enabled"
                    type="checkbox"
                    className="size-5 accent-primary"
                    aria-describedby="invite-password-description"
                    checked={usePassword}
                    onChange={e => setUsePassword(e.target.checked)}
                  />
                  招待パスワードを付ける
                </label>
                <p className="note" id="invite-password-description">
                  {usePassword
                    ? "作成後に表示されるパスワードを、参加する人に伝えてください。"
                    : "招待リンクを知っている人が参加できます。"}
                </p>
              </div>
            </fieldset>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 fine-rule pt-2">
                <div className="min-w-0">
                  <p className="font-bold">{tableName}</p>
                  <p className="note">
                    {eventDate} ・ 幹事 {displayName}
                    {usePassword && " ・ パスワードあり"}
                  </p>
                  {source && <p className="note">「{source.name}」のメンバーを追加</p>}
                </div>
                <button
                  type="button"
                  className="action-link shrink-0"
                  disabled={busy}
                  onClick={() => goToStep(1)}
                >
                  <ArrowLeft size={16} aria-hidden />
                  戻る
                </button>
              </div>
              <BillingFields value={billing} onChange={setBilling} disabled={locked} />
            </>
          )}
          {saveError && (
            <p role="alert" className="form-error">
              {saveError}
            </p>
          )}
          {uncertain && (
            <UnknownResult
              explained={!!saveError}
              label="入力を消して一覧を確認"
              title="入力した内容を消しますか？"
              detail="作成済みのテーブルは消えません。一覧にないときは、もう一度作成してください。"
              action="入力を消す"
              disabled={busy}
              onDiscard={() => leave("/group")}
            />
          )}
          <button
            type="submit"
            className="main-action w-full"
            disabled={
              busy || senderChanged || !draftLoaded || (!uncertain && !!copyFrom && !billsLoaded)
            }
          >
            {busy ? (
              "作成中…"
            ) : uncertain ? (
              "同じ内容で再送"
            ) : step === 1 ? (
              <>
                税・お通し・チャージの設定へ
                <ArrowRight size={18} aria-hidden />
              </>
            ) : (
              "テーブルを作成"
            )}
          </button>
        </form>
      </main>
    </>
  )
}
