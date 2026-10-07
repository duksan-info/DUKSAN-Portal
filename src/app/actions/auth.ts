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
  let user;

  const dbQuery = `&database=${encodeURIComponent(database)}&userId=${encodeURIComponent(userId)}`;

  try {
    user = await authenticateAdmin(userId, password, database);
  } catch (error) {
    console.error("Admin authentication error:", error);
    redirect(`/login?error=database${dbQuery}`);
  }

  if (!user) {
    redirect(`/login?error=invalid${dbQuery}`);
  }

  await createSession(user);
  redirect("/admin");
}

export async function signOut() {
  await clearSession("ADMIN");
  redirect("/login");
}
