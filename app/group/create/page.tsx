"use client";

import type React from "react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ArrowLeft, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { getGuestToken, getOrCreateGuestSession } from "@/lib/guest/guest-session";

import { BillingFields } from "@/components/group/billing-fields";
import { billingSettingsSchema, DEFAULT_BILLING, type BillingSettings } from "@/lib/utils/billing";
import { operationId, finishOperation } from "@/lib/menu/client";

import { fetchClientUser } from "@/lib/auth/client-user";

export default function CreateTablePage() {
  const [tableName, setTableName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  // 前の会計の参加者を、名前だけの参加者として写す。
  const [copyFrom, setCopyFrom] = useState("");
  const [pastBills, setPastBills] = useState<{ id: string; name: string; event_date: string; member_count: number }[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [billing, setBilling] = useState<BillingSettings>({ ...DEFAULT_BILLING });
  const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("wm-table-draft") || "null");
      if (saved && typeof saved.tableName === "string" && typeof saved.eventDate === "string" && typeof saved.displayName === "string") {
        setTableName(saved.tableName); setEventDate(saved.eventDate); setDisplayName(saved.displayName); setUsePassword(!!saved.usePassword);
        if (typeof saved.copyFrom === "string") setCopyFrom(saved.copyFrom);
        const settings = billingSettingsSchema.safeParse(saved.billing);
        if (settings.success) setBilling(settings.data);
      }
    } catch { /* optional draft recovery */ }
    setDraftLoaded(true);
    const sync = () => setStep(window.location.hash === "#settings" ? 2 : 1);
    sync(); window.addEventListener("hashchange", sync); window.addEventListener("popstate", sync);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); };
  }, []);
  useEffect(() => {
    if (draftLoaded) try { sessionStorage.setItem("wm-table-draft", JSON.stringify({ tableName, eventDate, displayName, usePassword, billing, copyFrom })); } catch { /* optional persistence */ }
  }, [draftLoaded, tableName, eventDate, displayName, usePassword, billing, copyFrom]);
  // 自分が参加している会計のうち、ほかに参加者がいるものを新しい順に出す。取れなくても作成はできる。
  useEffect(() => {
    let active = true;
    const token = getGuestToken();
    fetch("/api/tables", { headers: token ? { "X-Guest-Token": token } : {}, signal: AbortSignal.timeout(15000) })
      .then(res => res.ok ? res.json() : { tables: [] })
      .then(data => { if (active) setPastBills((data.tables ?? []).filter((t: { member_count: number }) => t.member_count > 1).slice(0, 20)); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  const goToStep = (next: number) => {
    window.history.pushState(null, "", next === 2 ? "#settings" : window.location.pathname);
    setStep(next); setSaveError(null); heading.current?.focus();
  };

  useEffect(() => {
    const today = new Date();
    setEventDate(prev => prev || `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`);
    const loadDefaultName = async () => {
      const identity = await fetchClientUser();
      if (identity) setDisplayName(prev => prev || identity.nickname || identity.email?.split("@")[0] || "");
    };

    void loadDefaultName().catch(() => { toast.error("表示名を取得できません。入力して続けられます。"); });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableName.trim() || !eventDate || !displayName.trim()) {
      toast.error("全ての項目を入力してください");
      return;
    }

    if (step === 1) { goToStep(2); return; }
    if (submitting.current) return;
    const settings = billingSettingsSchema.safeParse(billing);
    if (!settings.success) { setSaveError("税率・お通しの人数と単価を確認してください。整数で入力してください。"); return; }
    submitting.current = true;
    setIsLoading(true);
    setSaveError(null);

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      let guestToken = getGuestToken();

      const identity = await fetchClientUser();
      if (!identity) {
        const guest = await getOrCreateGuestSession(displayName.trim());
        guestToken = guest.token;
      }

      if (guestToken) {
        headers["X-Guest-Token"] = guestToken;
      }

      const source = pastBills.some(bill => bill.id === copyFrom) ? copyFrom : "";
      const payload = { tableName, eventDate, displayName, usePassword, billingSettings: settings.data, ...(source ? { copyMembersFromTableId: source } : {}) };
      const requestId = await operationId("wm-create-table", payload);
      const res = await fetch("/api/tables", {
        signal: AbortSignal.timeout(15000),
        method: "POST",
        headers,
        body: JSON.stringify({ ...payload, requestId }),
      });

      if (res.status === 401) {
        router.push("/auth/login?redirect=/group/create");
        return;
      }

      if (!res.ok) {
        const result = await res.json().catch(() => null);
        throw new Error(result?.error || "テーブルを作成できませんでした。");
      }

      const { inviteToken } = (await res.json()) as { inviteToken: string };

      finishOperation("wm-create-table");
      try { sessionStorage.removeItem("wm-table-draft"); } catch { /* optional persistence */ }
      toast.success("テーブルを作成しました");
      router.push(`/group/table/${inviteToken}`);
    } catch {
      setSaveError("会計を作成できませんでした。入力は保持しています。通信を確認して再試行してください。");
    } finally {
      submitting.current = false;
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col">
      {saveError && <p role="alert" className="mx-auto max-w-md p-4 text-sm text-destructive">{saveError}</p>}
      {/* Header */}
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4">
          <Link
            href="/group"
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2"
          >
            <ArrowLeft className="h-4 w-4" />
            グループ一覧に戻る
          </Link>
          <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4">テーブルを作成</h1>
        </div>
      </header>

      <div className="flex-1 container mx-auto px-4 py-4">
        <Card className="max-w-md mx-auto">
          <CardHeader>
            <CardTitle>{step === 1 ? "1 / 2 テーブル情報" : "2 / 2 税とお通し"}</CardTitle>
            <CardDescription>{step === 1 ? "名称と参加時の設定を入力してください。" : "お店の価格表示に合わせて設定してください。"}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {step === 1 ? <>
              <div className="space-y-2">
                <Label htmlFor="tableName">テーブル名 *</Label>
                <Input
                  id="tableName"
                  maxLength={100}
                  placeholder="例: 金曜の食事会"
                  required
                  value={tableName}
                  onChange={(e) => setTableName(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="eventDate">開催日 *</Label>
                <Input
                  id="eventDate"
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="displayName">あなたの表示名 *</Label>
                <Input
                  id="displayName"
                  maxLength={50}
                  placeholder="例: 田中"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">このテーブルでの表示名です（テーブルごとに変更可能）</p>
              </div>

              {pastBills.length > 0 && (
                <div className="space-y-2">
                  <Label htmlFor="copy-members">前の会計のメンバーを入れる（任意）</Label>
                  <select
                    id="copy-members"
                    value={pastBills.some(bill => bill.id === copyFrom) ? copyFrom : ""}
                    onChange={(e) => setCopyFrom(e.target.value)}
                    className="h-11 w-full rounded-md border border-input bg-background px-3 text-base"
                  >
                    <option value="">入れない</option>
                    {pastBills.map(bill => <option key={bill.id} value={bill.id}>{bill.name}（{bill.event_date}・{bill.member_count}人）</option>)}
                  </select>
                  <p className="text-xs text-muted-foreground">選んだ会計の参加者を、名前だけで最初から入れます。二次会や、いつもの顔ぶれのときに使えます。</p>
                </div>
              )}

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <Label htmlFor="invite-password-enabled" className="text-sm font-medium">招待パスワード</Label>
                    <p id="invite-password-description" className="text-xs text-muted-foreground">参加時にパスワード入力を必須にする</p>
                  </div>
                </div>
                <Switch id="invite-password-enabled" aria-describedby="invite-password-description" checked={usePassword} onCheckedChange={setUsePassword} />
              </div>

              </> : <BillingFields value={billing} onChange={setBilling} disabled={isLoading} />}
              {step === 2 && <Button type="button" variant="outline" className="w-full min-h-12" disabled={isLoading} onClick={() => goToStep(1)}>テーブル情報へ戻る</Button>}
              <Button type="submit" className="w-full min-h-12" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    作成中...
                  </>
                ) : (
                  step === 1 ? "税とお通しの設定へ" : "テーブルを作成"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
