import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPrisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";

const SESSION_COOKIE = "duksanbi_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;

export type AuthRole = "ADMIN" | "OPERATOR" | "VIEWER" | "USER";

export type AuthUser = {
  id: string;
  name: string;
  userId: string;
  role: AuthRole;
  database: string;
};

type SessionPayload = {
  user: AuthUser;
  expiresAt: number;
};

function getSecret() {
  return process.env.AUTH_SECRET ?? "dev-secret-change-me";
}

function encode(value: string) {
  return Buffer.from(value).toString("base64url");
}

function decode(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(value: string) {
  return createHmac("sha256", getSecret()).update(value).digest("base64url");
}

function createToken(payload: SessionPayload) {
  const encoded = encode(JSON.stringify(payload));
  return `${encoded}.${sign(encoded)}`;
}

function readToken(token: string | undefined): SessionPayload | null {
  if (!token) {
    return null;
  }

  const [encoded, signature] = token.split(".");

  if (!encoded || !signature) {
    return null;
  }

  const expected = sign(encoded);
  const actualSignature = Buffer.from(signature);
  const expectedSignature = Buffer.from(expected);

  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(decode(encoded)) as SessionPayload;

    if (payload.expiresAt < Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export async function authenticateAdmin(userId: string, password: string, database: string = "default") {
  const db = getPrisma(database);
  
  const result = await db.$queryRaw<
    Array<{
      UserId: string;
      LoginPwd: string | null;
      UserName: string | null;
      LoginStatus: number;
      EmpSeq: number;
    }>
  >`EXEC [dbo].[DuksanBI_USER] @InputUserid = ${userId}, @InputPWD = ${password}, @UserName = '', @IsReturn = 1`;

  const user = result[0];

  console.log("Admin Login Attempt:", { userId, database, LoginStatus: user?.LoginStatus });

  if (!user || user.LoginStatus !== 1) {
    return null;
  }

  return {
    id: user.UserId,
    name: user.UserName || "ERP User",
    userId: user.UserId,
    role: "ADMIN" as AuthRole,
    database,
  };
}

export async function createSession(user: AuthUser) {
  const cookieStore = await cookies();
  const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;

  cookieStore.set(SESSION_COOKIE, createToken({ user, expiresAt }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const payload = readToken(cookieStore.get(SESSION_COOKIE)?.value);

  return payload?.user ?? null;
}

export async function requireAdmin() {
  const sessionUser = await getCurrentUser();

  if (!sessionUser) {
    redirect("/login");
  }

  if (sessionUser.role !== "ADMIN") {
    redirect("/login?error=unauthorized");
  }

  return sessionUser;
}
