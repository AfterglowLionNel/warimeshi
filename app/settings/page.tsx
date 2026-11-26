import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { SettingsForm } from "@/components/settings/settings-form";

export const metadata = { robots: { index: false, follow: false }, alternates: { canonical: null } };

export default async function SettingsPage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/auth/login?redirect=/settings");
  }

  const [dbUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!dbUser) {
    redirect("/auth/error?error=user_not_found");
  }

  // Convert to expected format
  const userForComponent = {
    id: dbUser.id,
    firebase_uid: dbUser.id,
    email: dbUser.email,
    nickname: dbUser.nickname,
    is_admin: dbUser.isAdmin,
    created_at: dbUser.createdAt.toISOString(),
    updated_at: dbUser.updatedAt.toISOString(),
  };

  return <SettingsForm user={userForComponent} />;
}
