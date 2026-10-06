"use server";

import { redirect } from "next/navigation";
import {
  authenticateAdmin,
  clearSession,
  createSession,
} from "@/lib/auth";

export async function signIn(formData: FormData) {
  const userId = String(formData.get("userId") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const database = String(formData.get("database") ?? "default");
  let user;

  try {
    user = await authenticateAdmin(userId, password, database);
  } catch (error) {
    console.error(error);
    redirect("/login?error=database");
  }

  if (!user) {
    redirect("/login?error=invalid");
  }

  await createSession(user);
  redirect("/admin");
}

export async function signOut() {
  await clearSession();
  redirect("/login");
}
