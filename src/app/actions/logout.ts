"use server";

import { redirect } from "next/navigation";
import { clearSession } from "@/lib/auth";

export async function signOutUser() {
  await clearSession();
  redirect("/user-login");
}
