import { calculateBill } from "@/lib/utils/billing";
import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { cache } from "react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users, tables, tableMembers, orders } from "@/lib/db/schema";
import { eq, inArray, desc, isNull, and, or, sql } from "drizzle-orm";
import { GroupPageClient } from "@/components/group/group-page-client";

const getSession = cache(() => auth());
const title = "グループ割り勘";
const description = "招待リンクで集まって、飲み会や旅行の注文をみんなで記録。会計ごとに一人ひとりの負担額と支払い状況を確認できます。";

export async function generateMetadata(): Promise<Metadata> {
  const session = await getSession();
  const personal = Boolean(session?.user?.id) || (await cookies()).has("wm_guest_token");
  return {
    title,
    description,
    robots: { index: !personal, follow: !personal },
    alternates: { canonical: personal ? null : "/group" },
    openGraph: { title, description, url: "/group", images: [{ url: "/opengraph-image", width: 1200, height: 630 }] },
  };
}

export default async function GroupPage() {
  const session = await getSession();

  // If no session, render the client component which will handle guest auth
  if (!session?.user?.id) {
    return <GroupPageClient serverUser={null} serverTables={[]} />;
  }

  // OAuth account creation belongs to the Auth.js adapter. Page reads never recreate identities.
  const [dbUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!dbUser) return <main className="p-6"><h1>再ログインが必要です</h1><p>アカウントを確認できません。ログアウトしてから再度ログインしてください。</p><Link href="/api/auth/signout" prefetch={false}>ログアウト</Link></main>;

  // Get tables where user is a member
  const memberships = await db
    .select({
      tableId: tableMembers.tableId,
      isMaster: tableMembers.isMaster,
      displayName: tableMembers.displayName,
    })
    .from(tableMembers)
    .where(eq(tableMembers.userId, dbUser.id));

  const tableIds = memberships.map((m) => m.tableId);

  let tablesWithDetails: Array<{
    id: string;
    name: string;
    event_date: string;
    invite_token: string;
    is_archived: boolean;
    is_master: boolean;
    member_count: number;
    order_count: number;
    total_amount: number;
  }> = [];

  if (tableIds.length > 0) {
    const tablesData = await db
      .select()
      .from(tables)
      .where(and(inArray(tables.id, tableIds), or(eq(tables.isArchived, false), eq(tables.ownerUserId, dbUser.id))))
      .orderBy(desc(tables.eventDate));

    if (tablesData.length > 0) {
      // Get member counts for each table
      const memberCounts = await Promise.all(
        tablesData.map(async (table) => {
          const members = await db
            .select({ id: tableMembers.id })
            .from(tableMembers)
            .where(eq(tableMembers.tableId, table.id));
          return { tableId: table.id, count: members.length };
        })
      );

      // Aggregate order count and total amount per table (excluding soft-deleted)
      const orderSummaries = await db
        .select({
          tableId: orders.tableId,
          count: sql<number>`count(*)::int`,
          total: sql<number>`coalesce(sum(${orders.lineTotal}), 0)::int`,
        })
        .from(orders)
        .where(and(inArray(orders.tableId, tableIds), isNull(orders.deletedAt)))
        .groupBy(orders.tableId);

      tablesWithDetails = tablesData.map((table) => {
        const membership = memberships.find((m) => m.tableId === table.id);
        const countData = memberCounts.find((c) => c.tableId === table.id);
        const summary = orderSummaries.find((s) => s.tableId === table.id);
        return {
          id: table.id,
          name: table.name,
          event_date: table.eventDate.toISOString().split("T")[0],
          invite_token: table.inviteToken,
          is_archived: table.isArchived,
          is_master: membership?.isMaster || false,
          member_count: countData?.count || 0,
          order_count: Number(summary?.count ?? 0),
          total_amount: calculateBill(Number(summary?.total ?? 0), table.billingSettings).totalAmount,
        };
      });
    }
  }

  // Client Component に渡す最小限の DTO。
  // is_admin / created_at / updated_at は UI で使わず、漏らす理由がないため含めない。
  const userForComponent = {
    id: dbUser.id,
    email: dbUser.email,
    nickname: dbUser.nickname,
  };

  return <GroupPageClient serverUser={userForComponent} serverTables={tablesWithDetails} />;
}
