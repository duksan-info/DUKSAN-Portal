"use server";

import { redirect } from "next/navigation";
import { getPrisma } from "@/lib/db";
import { getDatabaseDisplayName } from "@/lib/db-config";
import { isPortalAccessAllowed } from "@/lib/portal-access";
import {
  createSession,
  clearSession,
  checkLoginLockout,
  recordLoginFailure,
  clearLoginFailures,
} from "@/lib/auth";

export async function signInUser(formData: FormData) {
  const userId = String(formData.get("userId") ?? formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const database = String(formData.get("database") ?? "default");
  const dbQuery = `&database=${encodeURIComponent(database)}&userId=${encodeURIComponent(userId)}`;

  if (!userId) {
    redirect(`/user-login?error=invalid${dbQuery}`);
  }

  const lockoutKey = `user:${database}:${userId.toLowerCase()}`;
  if (checkLoginLockout(lockoutKey)) {
    redirect(`/user-login?error=locked${dbQuery}`);
  }

  const db = getPrisma(database);

  try {
    const result = await db.$queryRaw<
      Array<{
        UserId: string;
        LoginPwd: string | null;
        UserName: string | null;
        LoginStatus: number;
        EmpSeq: number;
      }>
    >`EXEC [dbo].[DuksanPortal_USER] @InputUserid = ${userId}, @InputPWD = ${password}, @UserName = '', @IsReturn = 1`;

    if (!result || result.length === 0) {
      recordLoginFailure(lockoutKey);
      redirect(`/user-login?error=invalid${dbQuery}`);
    }

    const userData = result[0];

    if (userData.LoginStatus !== 1) {
      recordLoginFailure(lockoutKey);
      redirect(`/user-login?error=invalid${dbQuery}`);
    }

    clearLoginFailures(lockoutKey);

    if (!(await isPortalAccessAllowed(db, userData.UserId))) {
      redirect(`/user-login?error=portal_denied${dbQuery}`);
    }

    // SP authentication successful -> create session
    await createSession({
      id: userData.UserId,
      name: userData.UserName || userData.UserId,
      userId: userData.UserId,
      email: userData.UserId,
      role: "USER",
      database: database,
      databaseName: getDatabaseDisplayName(database),
    });
  } catch (e: unknown) {
    if (typeof e === "object" && e !== null && "digest" in e && typeof (e as { digest?: string }).digest === "string" && (e as { digest: string }).digest.startsWith("NEXT_REDIRECT")) {
      throw e;
    }
    console.error("User Login Error:", e);
    redirect(`/user-login?error=invalid${dbQuery}`);
  }

  redirect("/user-dashboard");
}

export async function signOutUser() {
  await clearSession("USER");
  redirect("/user-login");
}

