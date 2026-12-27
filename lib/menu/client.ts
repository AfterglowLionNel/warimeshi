"use client"
import { getGuestToken } from "@/lib/guest/guest-session"

export function menuHeaders() {
  const token = getGuestToken()
  return { "Content-Type": "application/json", ...(token ? { "X-Guest-Token": token } : {}) }
}
