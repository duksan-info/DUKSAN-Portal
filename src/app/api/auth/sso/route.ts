import { NextRequest, NextResponse } from "next/server";
import { buildSessionCookieDescriptor, type AuthUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { getDatabaseDisplayName } from "@/lib/db-config";
import {
  resolvePortalDatabaseKeyForSso,
  verifyGlobalSsoTicket,
} from "@/lib/global-sso";

export const dynamic = "force-dynamic";

function resolveExternalOrigin(request: NextRequest): { origin: string; isHttps: boolean; isPort3001: boolean } {
  const proto = (request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "") || "http")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    request.nextUrl.host
  )
    .split(",")[0]
    .trim();

  const isHttps = process.env.COOKIE_SECURE === "true" || (process.env.COOKIE_SECURE !== "false" && proto === "https");
  const isPort3001 =
    process.env.ADMIN_PORTAL === "true" ||
    host.endsWith(":3001") ||
    host.endsWith(":3003");

  return {
    origin: `${proto}://${host}`,
    isHttps,
    isPort3001,
  };
}

function redirectNoStore(target: URL): NextResponse {
  const res = NextResponse.redirect(target, 302);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function GET(request: NextRequest) {
  const { origin, isHttps, isPort3001 } = resolveExternalOrigin(request);
  const loginFallbackPath = isPort3001 ? "/login" : "/user-login";
  const ticket = request.nextUrl.searchParams.get("sso_ticket");

  if (!ticket) {
    return redirectNoStore(new URL(`${loginFallbackPath}?error=sso_missing`, origin));
  }

  const verified = await verifyGlobalSsoTicket(ticket);
  if (!verified.valid) {
    return redirectNoStore(
      new URL(`${loginFallbackPath}?error=sso_${encodeURIComponent(verified.reason)}`, origin)
    );
  }

  const { claims } = verified;
  const userId = String(claims.sub).trim();
  const dbKey = resolvePortalDatabaseKeyForSso(claims.dbName);
  const db = getPrisma(dbKey);

  try {
    // 1. DuksanPortal_GlobalServiceAccess 실시간 허용 여부 재검증
    try {
      const accessRows = await db.$queryRaw<Array<{ canAccessPortal: boolean | number }>>`
        IF OBJECT_ID(N'dbo.DuksanPortal_GlobalServiceAccess', N'U') IS NOT NULL
        BEGIN
          SELECT TOP 1 [canAccessPortal]
          FROM dbo.DuksanPortal_GlobalServiceAccess
          WHERE LOWER([userId]) = LOWER(${userId})
        END
      `;
      if (accessRows.length > 0 && !Boolean(accessRows[0].canAccessPortal)) {
        return redirectNoStore(new URL(`${loginFallbackPath}?error=sso_forbidden`, origin));
      }
    } catch {
      // 테이블 미생성 초기 환경은 통과
    }

    // 2. ERP _TCAUser 실명 및 계정 매핑 확인
    let resolvedUserId = userId;
    let resolvedName = (claims.name || userId).trim();

    if ((claims.accountType || "ERP") === "ERP") {
      const erpUser = await db.user
        .findUnique({
          where: { userId },
          select: { userId: true, userName: true },
        })
        .catch(() => null);

      if (erpUser) {
        resolvedUserId = erpUser.userId.trim();
        resolvedName = (erpUser.userName || claims.name || resolvedUserId).trim();
      }
    }

    // 3. 관리자 콘솔 포트(:3001)로 SSO 진입 시 관리자 그룹 소속 확인
    if (isPort3001) {
      const isSuperAdmin = resolvedUserId.toLowerCase() === "admin";
      const adminAssignment = isSuperAdmin
        ? true
        : await db.userGroupAssignment.findFirst({
            where: {
              userId: resolvedUserId,
              group: {
                OR: [
                  { code: "GRP_SYSTEM" },
                  { code: "GRP_ADMIN" },
                  { code: "ADMIN" },
                  { code: { startsWith: "GRP_ADMIN_" } },
                  { name: "시스템/운영 관리 그룹" },
                  { name: "시스템 관리자" },
                  { description: { contains: "[관리자 콘솔 접근 권한]" } },
                ],
              },
            },
          });

      if (!adminAssignment) {
        return redirectNoStore(new URL("/login?error=unauthorized", origin));
      }

      const adminUser: AuthUser = {
        id: resolvedUserId,
        name: resolvedName,
        userId: resolvedUserId,
        email: claims.email || resolvedUserId,
        role: "ADMIN",
        database: dbKey,
        databaseName: getDatabaseDisplayName(dbKey),
      };

      const cookieDesc = buildSessionCookieDescriptor(adminUser, isHttps);
      const res = redirectNoStore(new URL("/admin", origin));
      res.cookies.set(cookieDesc.roleCookieName, cookieDesc.token, cookieDesc.options);
      res.cookies.set(cookieDesc.legacyCookieName, cookieDesc.token, cookieDesc.options);

      await db.auditEvent
        .create({
          data: {
            action: "글로벌 포털 SSO 관리자 로그인",
            actorEmail: claims.email || resolvedUserId,
            target: `${resolvedName}(${resolvedUserId})`,
          },
        })
        .catch(() => {});

      return res;
    }

    // 4. 일반 사용자 포털(:3000) 세션 발급 및 대시보드 자동 진입
    const portalUser: AuthUser = {
      id: resolvedUserId,
      name: resolvedName,
      userId: resolvedUserId,
      email: claims.email || resolvedUserId,
      role: "USER",
      database: dbKey,
      databaseName: getDatabaseDisplayName(dbKey),
    };

    const cookieDesc = buildSessionCookieDescriptor(portalUser, isHttps);
    const res = redirectNoStore(new URL("/user-dashboard", origin));
    res.cookies.set(cookieDesc.roleCookieName, cookieDesc.token, cookieDesc.options);
    res.cookies.set(cookieDesc.legacyCookieName, cookieDesc.token, cookieDesc.options);

    await db.auditEvent
      .create({
        data: {
          action: "글로벌 포털 SSO 로그인",
          actorEmail: claims.email || resolvedUserId,
          target: `${resolvedName}(${resolvedUserId}) [${claims.accountType || "ERP"}]`,
        },
      })
      .catch(() => {});

    return res;
  } catch (err) {
    console.error("[/api/auth/sso] SSO Login Error:", err);
    return redirectNoStore(new URL(`${loginFallbackPath}?error=sso_server_error`, origin));
  }
}
