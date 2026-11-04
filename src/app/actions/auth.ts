"use server";

import { redirect } from "next/navigation";
import {
  authenticateAdmin,
  clearSession,
  createSession,
} from "@/lib/auth";

export async function signIn(formData: FormData) {
  const userId = String(formData.get("userId") ?? formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const database = String(formData.get("database") ?? "default");

  const dbQuery = `&database=${encodeURIComponent(database)}&userId=${encodeURIComponent(userId)}`;

  try {
    const authResult = await authenticateAdmin(userId, password, database);
    if (!authResult.user) {
      if (authResult.error === "locked") {
        redirect(`/login?error=locked${dbQuery}`);
      }
      if (authResult.error === "not_admin") {
        redirect(`/login?error=not_admin${dbQuery}`);
      }
      redirect(`/login?error=invalid${dbQuery}`);
    }

    await createSession(authResult.user);
    redirect("/admin");
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      typeof (error as { digest?: string }).digest === "string" &&
      (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
    ) {
      throw error;
    }
    console.error("Admin authentication error:", error);
    redirect(`/login?error=database${dbQuery}`);
  }
}

export async function signOut() {
  await clearSession("ADMIN");
  redirect("/login");
}
