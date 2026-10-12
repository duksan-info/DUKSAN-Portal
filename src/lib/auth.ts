import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getPrisma } from "@/lib/db";
import { getDatabaseDisplayName } from "@/lib/db-config";

export const SESSION_ADMIN_COOKIE = "duksanbi_admin_session";
export const SESSION_USER_COOKIE = "duksanbi_user_session";
export const SESSION_COOKIE = "duksanbi_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;

export type AuthRole = "ADMIN" | "OPERATOR" | "VIEWER" | "USER";

export type AuthUser = {
  id: string;
  name: string;
  userId: string;
  email: string;
  role: AuthRole;
  database: string;
  databaseName?: string;
};

type SessionPayload = {
  user: AuthUser;
  expiresAt: number;
};

export async function getRequestPort(): Promise<number | null> {
  try {
    const headerList = await headers();
    const host = headerList.get("host") || "";
    const match = host.match(/:(\d+)$/);
    if (match) return parseInt(match[1], 10);
  } catch {
    // headers() unavailable in some contexts
  }
  if (process.env.PORT) {
    const p = parseInt(process.env.PORT, 10);
    if (!isNaN(p)) return p;
  }
  return null;
}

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

export async function authenticateAdmin(userId: string, password: string, database: string = "default"): Promise<AuthUser | null> {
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

    const user = result[0];

    console.log("Admin Login Attempt:", { userId, database, LoginStatus: user?.LoginStatus });

    if (!user || user.LoginStatus !== 1) {
      return null;
    }

    return {
      id: user.UserId,
      name: user.UserName || user.UserId,
      userId: user.UserId,
      email: user.UserId,
      role: "ADMIN" as AuthRole,
      database,
      databaseName: getDatabaseDisplayName(database),
    };
  } catch (err) {
    console.error("authenticateAdmin error:", err);
    return null;
  }
}

export async function createSession(user: AuthUser) {
  const cookieStore = await cookies();
  const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
  const token = createToken({ user, expiresAt });
  const cookieOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
  };

  if (user.role === "USER") {
    cookieStore.set(SESSION_USER_COOKIE, token, cookieOptions);
  } else {
    cookieStore.set(SESSION_ADMIN_COOKIE, token, cookieOptions);
  }
  cookieStore.set(SESSION_COOKIE, token, cookieOptions);
}

export async function clearSession(targetRole?: "ADMIN" | "USER" | "ALL") {
  const cookieStore = await cookies();
  const port = await getRequestPort();

  const expireCookie = (name: string) => {
    try {
      cookieStore.delete(name);
    } catch {}
    try {
      cookieStore.set(name, "", {
        path: "/",
        maxAge: 0,
        expires: new Date(0),
        httpOnly: true,
      });
    } catch {}
  };

  expireCookie(SESSION_COOKIE);

  if (targetRole === "USER" || (!targetRole && (port === 3000 || port === 3002))) {
    expireCookie(SESSION_USER_COOKIE);
  } else if (targetRole === "ADMIN" || (!targetRole && (port === 3001 || port === 3003))) {
    expireCookie(SESSION_ADMIN_COOKIE);
  } else {
    expireCookie(SESSION_ADMIN_COOKIE);
    expireCookie(SESSION_USER_COOKIE);
  }
}

export async function getCurrentUser(preferredRole?: "ADMIN" | "USER"): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const port = await getRequestPort();

  const returnUserWithDbName = (u: AuthUser | null) => {
    if (u) {
      u.databaseName = u.databaseName || getDatabaseDisplayName(u.database);
    }
    return u;
  };

  if (preferredRole === "ADMIN" || (!preferredRole && (port === 3001 || port === 3003))) {
    const adminToken = cookieStore.get(SESSION_ADMIN_COOKIE)?.value;
    const adminPayload = readToken(adminToken);
    if (adminPayload?.user && adminPayload.user.role !== "USER") {
      return returnUserWithDbName(adminPayload.user);
    }
    const legacyPayload = readToken(cookieStore.get(SESSION_COOKIE)?.value);
    if (legacyPayload?.user && legacyPayload.user.role !== "USER") {
      return returnUserWithDbName(legacyPayload.user);
    }
    return null;
  }

  if (preferredRole === "USER" || (!preferredRole && (port === 3000 || port === 3002))) {
    const userToken = cookieStore.get(SESSION_USER_COOKIE)?.value;
    const userPayload = readToken(userToken);
    if (userPayload?.user && userPayload.user.role === "USER") {
      return returnUserWithDbName(userPayload.user);
    }
    const legacyPayload = readToken(cookieStore.get(SESSION_COOKIE)?.value);
    if (legacyPayload?.user && legacyPayload.user.role === "USER") {
      return returnUserWithDbName(legacyPayload.user);
    }
    return null;
  }

  const adminPayload = readToken(cookieStore.get(SESSION_ADMIN_COOKIE)?.value);
  if (adminPayload?.user && adminPayload.user.role !== "USER") {
    return returnUserWithDbName(adminPayload.user);
  }

  const userPayload = readToken(cookieStore.get(SESSION_USER_COOKIE)?.value);
  if (userPayload?.user && userPayload.user.role === "USER") {
    return returnUserWithDbName(userPayload.user);
  }

  const legacyPayload = readToken(cookieStore.get(SESSION_COOKIE)?.value);
  if (legacyPayload?.user) {
    return returnUserWithDbName(legacyPayload.user);
  }

  return null;
}

export async function getValidAdminUser(): Promise<AuthUser | null> {
  const sessionUser = await getCurrentUser("ADMIN");
  if (!sessionUser) return null;
  return sessionUser;
}

export async function requireAdmin(): Promise<AuthUser> {
  const sessionUser = await getCurrentUser("ADMIN");

  if (!sessionUser) {
    redirect("/login");
  }

  if (sessionUser.role !== "ADMIN" && sessionUser.role !== "OPERATOR") {
    redirect("/login?error=unauthorized");
  }

  return sessionUser;
}
