import "server-only"
import bcrypt from "bcryptjs"
import { decryptInvitePassword, isEncryptedInvitePassword } from "@/lib/crypto/invite-password"

// Apply the same normalization when checking a join and excluding the old code on rotation.
export async function matchesInvitePassword(stored: string, input: string) {
  const normalized = input.trim().toUpperCase()
  if (isEncryptedInvitePassword(stored))
    return decryptInvitePassword(stored)?.toUpperCase() === normalized
  if (stored.startsWith("$2")) return bcrypt.compare(normalized, stored)
  return stored.toUpperCase() === normalized
}
