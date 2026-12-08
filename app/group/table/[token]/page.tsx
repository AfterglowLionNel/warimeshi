import type { Metadata } from "next";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { tables, tableMembers } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { TableDetailPageClient } from "@/components/group/table-detail-page-client";
import { decryptInvitePassword, isEncryptedInvitePassword } from "@/lib/crypto/invite-password";
import { redirect } from "next/navigation";
import { ArchivedTableNotice } from "@/components/group/archived-table-notice";

// 動的URLは検索エンジンにインデックスさせない
export const metadata: Metadata = {
  alternates: { canonical: null },
  robots: {
    index: false,
    follow: false,
  },
};

export default async function TableDetailPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  // Get table by invite token (server-side)
  const [table] = await db
    .select()
    .from(tables)
    .where(eq(tables.inviteToken, token))
    .limit(1);

  if (!table) {
    return <TableDetailPageClient table={null} token={token} error="table_not_found" />;
  }

  const currentUserId = await requestUserId();
  if (!currentUserId) redirect(`/group/join/${token}`);
  const [membership] = await db.select({ id: tableMembers.id }).from(tableMembers).where(and(eq(tableMembers.tableId, table.id), eq(tableMembers.userId, currentUserId))).limit(1);
  if (!membership) redirect(`/group/join/${token}`);
  if (table.isArchived && table.ownerUserId !== currentUserId) {
    return <ArchivedTableNotice tableName="この会計" eventDate="" ownerName="幹事" />;
  }

  // Get owner info
  const [ownerMember] = await db
    .select({ displayName: tableMembers.displayName })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, table.id), eq(tableMembers.isMaster, true)))
    .limit(1);

  // 現在のユーザーがテーブルのオーナーかを判定。
  // オーナーにのみ復号した招待パスワードを返す (一般メンバーには渡さない)。
  const isOwner = currentUserId !== null && currentUserId === table.ownerUserId;

  let invitePasswordForOwner: string | null = null;
  if (isOwner && table.invitePassword) {
    if (isEncryptedInvitePassword(table.invitePassword)) {
      invitePasswordForOwner = decryptInvitePassword(table.invitePassword);
    } else if (!table.invitePassword.startsWith("$2")) {
      // 旧平文 (移行期間)。bcrypt ハッシュは復元不能なので null のまま。
      invitePasswordForOwner = table.invitePassword;
    }
  }

  // Convert table to expected format
  const tableForComponent = {
    id: table.id,
    owner_user_id: table.ownerUserId,
    billing_settings: table.billingSettings,
    billing_version: table.billingVersion,
    name: table.name,
    event_date: table.eventDate.toISOString().split("T")[0],
    invite_token: table.inviteToken,
    invite_password: invitePasswordForOwner,
    is_archived: table.isArchived,
    archived_at: table.archivedAt?.toISOString() ?? null,
    is_locked: table.isLocked,
    auto_lock_at: table.autoLockAt?.toISOString() ?? null,
    created_at: table.createdAt.toISOString(),
    updated_at: table.updatedAt.toISOString(),
  };

  return (
    <TableDetailPageClient
      table={tableForComponent}
      token={token}
      ownerName={ownerMember?.displayName || "作成者"}
    />
  );
}
