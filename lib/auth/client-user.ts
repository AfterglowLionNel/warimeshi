"use client";

import { getGuestToken } from "@/lib/guest/guest-session";

export interface ClientUser {
  id: string;
  email: string | null;
  nickname: string | null;
  isGuest: boolean;
}

// The server resolves signed-in accounts before guests. Keep the UI in the same order.
// A transport/server failure is not a sign-out and must never start another identity.
export async function fetchClientUser(): Promise<ClientUser | null> {
  const profile = await fetch("/api/users/profile", { signal: AbortSignal.timeout(15000) });
  if (profile.ok) return { ...(await profile.json()), isGuest: false };
  if (profile.status !== 401) throw new Error("ログイン状態を確認できません。通信を確認して再試行してください。");

  const token = getGuestToken();
  const guest = await fetch("/api/auth/guest", {
    headers: token ? { "X-Guest-Token": token } : {},
    signal: AbortSignal.timeout(15000),
  });
  if (guest.status === 401) return null;
  if (!guest.ok) throw new Error("ゲスト情報を確認できません。通信を確認して再試行してください。");
  const data = await guest.json();
  return { id: data.userId, email: null, nickname: data.nickname ?? "ゲスト", isGuest: true };
}
