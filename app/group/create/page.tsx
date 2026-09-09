"use client";

import type React from "react";
import { useEffect, useState } from "react";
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

import { fetchClientUser } from "@/lib/auth/client-user";

export default function CreateTablePage() {
  const [tableName, setTableName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const today = new Date();
    setEventDate(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`);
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

      const res = await fetch("/api/tables", {
        signal: AbortSignal.timeout(15000),
        method: "POST",
        headers,
        body: JSON.stringify({ tableName, eventDate, displayName, usePassword }),
      });

      if (res.status === 401) {
        router.push("/auth/login?redirect=/group/create");
        return;
      }

      if (!res.ok) {
        throw new Error("Failed to create table");
      }

      const { inviteToken } = (await res.json()) as { inviteToken: string };

      toast.success("テーブルを作成しました");
      router.push(`/group/table/${inviteToken}`);
    } catch {
      setSaveError("会計を作成できませんでした。入力は保持しています。通信を確認して再試行してください。");
    } finally {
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
          <h1 className="text-xl font-bold text-primary">新規テーブル作成</h1>
        </div>
      </header>

      <div className="flex-1 container mx-auto px-4 py-4">
        <Card className="max-w-md mx-auto">
          <CardHeader>
            <CardTitle>テーブル情報</CardTitle>
            <CardDescription>飲み会やイベントの情報を入力してください</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="tableName">テーブル名 *</Label>
                <Input
                  id="tableName"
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
                  placeholder="例: 田中"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">このテーブルでの表示名です（テーブルごとに変更可能）</p>
              </div>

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

              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    作成中...
                  </>
                ) : (
                  "テーブルを作成"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
