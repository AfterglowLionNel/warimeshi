"use client"
import { getGuestToken } from "@/lib/guest/guest-session"

export function menuHeaders() {
  const token = getGuestToken()
  return { "Content-Type": "application/json", ...(token ? { "X-Guest-Token": token } : {}) }
}

const pending = new Map<string, { fingerprint: string; id: string }>()
export async function operationId(key: string, payload: unknown) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(payload)),
  )
  const fingerprint = Array.from(new Uint8Array(hash), byte =>
    byte.toString(16).padStart(2, "0"),
  ).join("")
  let previous = pending.get(key)
  try {
    previous ??= JSON.parse(sessionStorage.getItem(key) || "null")
  } catch {
    /* memory protects retries when storage is unavailable */
  }
  const next =
    previous?.fingerprint === fingerprint ? previous : { fingerprint, id: crypto.randomUUID() }
  pending.set(key, next)
  try {
    sessionStorage.setItem(key, JSON.stringify(next))
  } catch {
    /* optional persistence */
  }
  return next.id
}

export function finishOperation(key: string) {
  pending.delete(key)
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* optional persistence */
  }
}
