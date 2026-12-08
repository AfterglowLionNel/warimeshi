import "server-only";
import { z } from "zod";

import { db } from "@/lib/db";
import { users, tables, tableMembers } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";

/**
 * Resolve user ID from a guest token
 */
export async function resolveUserIdFromGuestToken(guestToken: string): Promise<string | null> {
  if (!z.string().uuid().safeParse(guestToken).success) return null;
  const [guestUser] = await db
    .select({ id: users.id, isGuestUser: users.isGuestUser, guestTokenExpiresAt: users.guestTokenExpiresAt })
    .from(users)
    .where(eq(users.guestToken, guestToken))
    .limit(1);

  if (!guestUser || !guestUser.isGuestUser) {
    return null;
  }

  if (guestUser.guestTokenExpiresAt && new Date(guestUser.guestTokenExpiresAt) < new Date()) {
    return null;
  }

  return guestUser.id;
}

/**
 * Get user by guest token
 */
export async function getUserByGuestToken(guestToken: string) {
  if (!z.string().uuid().safeParse(guestToken).success) return null;
  const [guestUser] = await db
    .select()
    .from(users)
    .where(eq(users.guestToken, guestToken))
    .limit(1);

  if (!guestUser || !guestUser.isGuestUser) {
    return null;
  }

  if (guestUser.guestTokenExpiresAt && new Date(guestUser.guestTokenExpiresAt) < new Date()) {
    return null;
  }

  return guestUser;
}

/** Resolve the signed-in subject by its immutable ID, never by a reused email. */
export async function resolveDbUserId(sessionUserId: string): Promise<string | null> {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, sessionUserId)).limit(1);
  return user?.id ?? null;
}

export async function isUserTableMember(userId: string, tableId: string): Promise<boolean> {
  const [member] = await db.select({ id: tableMembers.id }).from(tableMembers).where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId))).limit(1);
  return !!member;
}

export async function isUserTableOwner(userId: string, tableId: string): Promise<boolean> {
  const [table] = await db.select({ id: tables.id }).from(tables).where(and(eq(tables.id, tableId), eq(tables.ownerUserId, userId))).limit(1);
  return !!table;
}

/**
 * Check if a user can access a table (is member or owner)
 */
export async function checkTableAccess(userId: string, tableId: string): Promise<boolean> {
  const [isMember, isOwner] = await Promise.all([
    isUserTableMember(userId, tableId),
    isUserTableOwner(userId, tableId),
  ]);

  return isMember || isOwner;
}

/**
 * Get the user's member record for a table
 */
export async function getUserTableMember(userId: string, tableId: string) {
  const [member] = await db
    .select()
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1);

  return member ?? null;
}
