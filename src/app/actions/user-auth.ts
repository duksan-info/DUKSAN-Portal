"use server";

import { redirect } from "next/navigation";
import { getPrisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession } from "@/lib/auth";

export async function signUpUser(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const userId = String(formData.get("userId") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const database = String(formData.get("database") ?? "default");

  if (!name || !userId || !password) {
    redirect("/user-login?error=missing_fields");
  }

  // 폼에서 선택된 데이터베이스를 사용합니다
  const db = getPrisma(database);

  const existingUser = await db.user.findUnique({
    where: { userId },
  });

  if (existingUser) {
    redirect("/user-login?error=email_exists");
  }

  const passwordHash = hashPassword(password);

  const user = await db.user.create({
    data: {
      name,
      userId,
      passwordHash,
      role: "USER",
      status: "ACTIVE",
    },
  });

  await createSession({
    id: user.id,
    name: user.name,
    userId: user.userId,
    role: "USER",
    database: database,
  });

  redirect("/user-dashboard");
}

export async function signInUser(formData: FormData) {
  const userId = String(formData.get("userId") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const database = String(formData.get("database") ?? "default");

  if (!userId || !password) {
    redirect("/user-login?error=invalid");
  }

  const db = getPrisma(database);
  
  try {
    const result: any[] = await db.$queryRaw`EXEC [dbo].[DuksanBI_USER] @InputUserid = ${userId}, @InputPWD = ${password}, @UserName = '', @IsReturn = 1`;

    if (!result || result.length === 0) {
      redirect("/user-login?error=invalid");
    }

    const userData = result[0];

    if (userData.LoginStatus !== 1) {
      redirect("/user-login?error=invalid");
    }

    // SP authentication successful
    await createSession({
      id: String(userData.EmpSeq) || userData.UserId,
      name: userData.UserName || userData.UserId,
      userId: userData.UserId,
      role: "USER",
      database: database,
    });
  } catch (e: any) {
    if (e.message === "NEXT_REDIRECT") throw e;
    console.error("Login Error:", e);
    redirect("/user-login?error=invalid");
  }

  redirect("/user-dashboard");
}
