import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { resolveDbUserId } from "@/lib/auth/permissions";

const patchSchema = z.object({
  nickname: z.string().trim().max(50),
});

export async function PATCH(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const nickname = parsed.data.nickname;

  try {
    const id = await resolveDbUserId(session.user.id, session.user.email);
    if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    // Try to update by session ID first
    const result = await db
      .update(users)
      .set({
        nickname: nickname || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning({ id: users.id });

    if (result.length === 0) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    return NextResponse.json({ success: true });
  } catch {
    console.error("Profile update failed");
    return NextResponse.json({ error: "プロフィールを更新できません。再試行してください。" }, { status: 503 });
  }
}

export async function GET() {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const id = await resolveDbUserId(session.user.id, session.user.email);
    if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const [dbUser] = await db
      .select({ id: users.id, nickname: users.nickname, email: users.email, image: users.image })
      .from(users).where(eq(users.id, id)).limit(1);
    if (!dbUser) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json(dbUser);
  } catch {
    console.error("Profile lookup failed");
    return NextResponse.json({ error: "ログイン状態を確認できません。再試行してください。" }, { status: 503 });
  }
}
