import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { clearSession, createSession } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import {
  extractDatabaseNameFromUrl,
  getDatabaseDisplayName,
  getDatabaseUrl,
} from "@/lib/db-config";
import { isPortalAccessAllowed } from "@/lib/portal-access";

/**
 * GET /api/sso/callback?code=...
 *
 * 글로벌 포털에서 '덕산 포탈 접속'을 누르면 일회용 코드와 함께 이 주소로 들어옵니다.
 * 1. 이 서버가 글로벌 포털에 코드를 직접 확인합니다. 브라우저가 보낸 사용자 정보는 믿지 않습니다.
 * 2. ERP 계정이고, 같은 DB를 쓰고, 덕산 포탈 권한이 있을 때만 일반 사용자로 로그인시킵니다.
 * 3. 관리자 콘솔(:3001)은 대상이 아니며, 관리자 세션은 만들지 않습니다.
 *
 * 설정: Duksan-Global-Portal 에서 `npm run sso:link`
 */

const NONCE_COOKIE = "duksan_sso_nonce";
const DATABASE_KEY = "default";

type ExchangeResult = {
  ok?: boolean;
  reason?: string;
  database?: string;
  user?: { userId?: string; userName?: string; accountType?: string };
};

type LoginError = "sso" | "portal_denied";

function redirectTo(path: string) {
  // 게이트웨이 뒤에서는 request.url 이 내부 주소(127.0.0.1:3100)일 수 있어 상대 경로로 이동합니다.
  return new NextResponse(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

async function fail(error: LoginError, reason: string) {
  console.warn(`[SSO] 자동 로그인 거부: ${reason}`);
  // 같은 PC에 남아 있던 다른 사용자의 세션으로 들어가지 않도록 기존 사용자 세션을 지웁니다.
  await clearSession("USER");
  return redirectTo(`/user-login?error=${error}`);
}

async function exchangeCode(code: string, nonce: string): Promise<ExchangeResult> {
  const secret = process.env.SSO_EXCHANGE_SECRET || "";
  if (secret.length < 32) return { ok: false, reason: "SSO_NOT_CONFIGURED" };
  const baseUrl = process.env.GLOBAL_PORTAL_INTERNAL_URL || "http://127.0.0.1:4173";

  const res = await fetch(new URL("/api/sso/exchange", baseUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
    body: JSON.stringify({ service: "portal", code, nonce }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  return (await res.json()) as ExchangeResult;
}

export async function GET(request: NextRequest) {
  if (process.env.ADMIN_PORTAL === "true") return redirectTo("/login");

  const code = request.nextUrl.searchParams.get("code") || "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) return redirectTo("/user-login");

  const cookieStore = await cookies();
  const nonce = cookieStore.get(NONCE_COOKIE)?.value || "";
  cookieStore.set(NONCE_COOKIE, "", { path: "/api/sso", maxAge: 0, httpOnly: true });

  try {
    const result = await exchangeCode(code, nonce);
    if (!result.ok || !result.user?.userId) {
      const reason = result.reason || "EXCHANGE_FAILED";
      return await fail(reason === "FORBIDDEN_SERVICE" ? "portal_denied" : "sso", reason);
    }
    if (result.user.accountType !== "ERP") return await fail("portal_denied", "NOT_ERP_ACCOUNT");

    // 테스트 DB에서 로그인한 사용자가 운영 DB로 넘어오는 것을 막습니다.
    const portalDb = extractDatabaseNameFromUrl(getDatabaseUrl(DATABASE_KEY)) || "";
    if (!portalDb || portalDb.toUpperCase() !== String(result.database || "").trim().toUpperCase()) {
      return await fail("sso", `DATABASE_MISMATCH (portal=${portalDb}, global=${result.database})`);
    }

    const db = getPrisma(DATABASE_KEY);
    const user = await db.user.findFirst({
      where: { userId: result.user.userId },
      select: { userId: true, userName: true },
    });
    if (!user) return await fail("sso", "USER_NOT_FOUND");
    if (!(await isPortalAccessAllowed(db, user.userId))) {
      return await fail("portal_denied", "PORTAL_ACCESS_DENIED");
    }

    const userId = user.userId.trim();
    await createSession({
      id: userId,
      name: user.userName?.trim() || userId,
      userId,
      email: userId,
      role: "USER",
      database: DATABASE_KEY,
      databaseName: getDatabaseDisplayName(DATABASE_KEY),
    });
    return redirectTo("/user-dashboard");
  } catch (err) {
    return await fail("sso", err instanceof Error ? `${err.name}: ${err.message}` : "UNKNOWN");
  }
}
