"use server";

import { redirect } from "next/navigation";
import { getPrisma } from "@/lib/db";
import { getDatabaseDisplayName } from "@/lib/db-config";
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
    >`EXEC [dbo].[DuksanBI_USER] @InputUserid = ${userId}, @InputPWD = ${password}, @UserName = '', @IsReturn = 1`;

    if (!result || result.length === 0) {
      recordLoginFailure(lockoutKey);
      console.warn(`[User Login Failed] User '${userId}' returned no records from SP DuksanBI_USER.`);
      redirect(`/user-login?error=invalid${dbQuery}`);
    }

    const userData = result[0];
    console.log("User Login Attempt:", { userId, database, LoginStatus: userData?.LoginStatus, UserName: userData?.UserName });

    if (userData.LoginStatus !== 1) {
      recordLoginFailure(lockoutKey);
      console.warn(`[User Login Failed] User '${userId}' LoginStatus is ${userData?.LoginStatus}.`);
      redirect(`/user-login?error=invalid${dbQuery}`);
    }

    clearLoginFailures(lockoutKey);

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

export async function signUpUser() {
  // ERP 통합 환경에서는 사용자 계정이 ERP(_TCAUser)에서 관리됩니다.
  redirect("/user-login?notice=erp_user_managed");
}
