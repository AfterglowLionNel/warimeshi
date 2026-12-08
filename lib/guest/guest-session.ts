let memoryToken: string | null = null;
let memoryUserId: string | null = null;
let creating: Promise<GuestSession> | null = null;

const GUEST_TOKEN_KEY = "warimeshi_guest_token";
const GUEST_USER_ID_KEY = "warimeshi_guest_user_id";

export function getGuestToken(): string | null {
  if (typeof window === "undefined") return null;
  try { return localStorage.getItem(GUEST_TOKEN_KEY) || memoryToken; } catch { return memoryToken; }
}

export function getGuestUserId(): string | null {
  if (typeof window === "undefined") return null;
  try { return localStorage.getItem(GUEST_USER_ID_KEY) || memoryUserId; } catch { return memoryUserId; }
}

export function setGuestSession(token: string, userId: string): void {
  if (typeof window === "undefined") return;
  memoryToken = token; memoryUserId = userId;
  try { localStorage.setItem(GUEST_TOKEN_KEY, token); localStorage.setItem(GUEST_USER_ID_KEY, userId); } catch { /* Verified HttpOnly cookie remains usable. */ }
}

export function clearGuestSession(): void {
  if (typeof window === "undefined") return;
  memoryToken = null; memoryUserId = null;
  try { localStorage.removeItem(GUEST_TOKEN_KEY); localStorage.removeItem(GUEST_USER_ID_KEY); } catch { /* Storage may be disabled. */ }
}

export function hasGuestSession(): boolean {
  return !!getGuestToken();
}

export interface GuestSession {
  token: string;
  userId: string;
}

export async function validateGuestToken(token: string): Promise<{ valid: boolean; retryable?: boolean; userId?: string; nickname?: string }> {
  try {
    const response = await fetch("/api/auth/guest", { headers: { "X-Guest-Token": token }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      return { valid: false, retryable: response.status !== 401 };
    }
    const data = await response.json();
    return { valid: true, userId: data.userId, nickname: data.nickname };
  } catch {
    return { valid: false, retryable: true };
  }
}

async function createOrReuseGuest(displayName?: string): Promise<GuestSession> {
  const existingToken = getGuestToken();

  if (existingToken) {
    const validation = await validateGuestToken(existingToken);
    if (validation.valid && validation.userId) {
      return { token: existingToken, userId: validation.userId };
    }
    if (validation.retryable) throw new Error("接続を確認できません。保存したゲスト情報は保持しています。通信が戻ってから再試行してください。");
    clearGuestSession();
  }

  const response = await fetch("/api/auth/guest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ displayName }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const retryAfter = response.headers.get("Retry-After");
    throw new Error(data?.error || (response.status === 429 && retryAfter
      ? `${retryAfter}秒後にゲスト開始を再試行してください。`
      : "ゲストを開始できません。通信が戻ってから再試行してください。"));
  }

  const data = await response.json();
  setGuestSession(data.guestToken, data.userId);

  return { token: data.guestToken, userId: data.userId };
}

export async function refreshGuestSession(): Promise<GuestSession | null> {
  const token = getGuestToken();
  if (!token) return null;

  const validation = await validateGuestToken(token);
  if (validation.retryable) throw new Error("通信が戻ってから再試行してください。ゲスト情報は保持しています。");
  if (!validation.valid || !validation.userId) {
    clearGuestSession();
    return null;
  }

  return { token, userId: validation.userId };
}

export function getOrCreateGuestSession(displayName?: string): Promise<GuestSession> {
  if (!creating) {
    const work = () => createOrReuseGuest(displayName);
    creating = (async () => navigator.locks ? await navigator.locks.request("warimeshi-guest-create", work) : await work())().finally(() => { creating = null; });
  }
  return creating;
}

export async function endGuestSession(): Promise<void> {
  const response = await fetch("/api/auth/guest", { method: "DELETE", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("ゲストの終了に失敗しました。再試行してください。");
  clearGuestSession();
}
