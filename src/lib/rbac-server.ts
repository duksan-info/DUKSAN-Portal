import { redirect } from "next/navigation";
import { getCurrentUser, getRequestPort, type AuthUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { normalizeDatabaseKey } from "@/lib/db-config";
import {
  buildPermittedMenuSet,
  evaluateMenuAccess,
  RbacAuthError,
  RBAC_ADMIN_ONLY_MESSAGE,
  RBAC_FORBIDDEN_DATABASE_MESSAGE,
  RBAC_FORBIDDEN_MENU_MESSAGE,
  RBAC_UNAUTHENTICATED_MESSAGE,
  SYSTEM_ADMIN_GROUP_CODES,
  type MenuRecordForRbac,
  type PermittedMenuSet,
} from "./rbac-policy";

export {
  buildPermittedMenuSet,
  evaluateMenuAccess,
  RbacAuthError,
  RBAC_ADMIN_ONLY_MESSAGE,
  RBAC_FORBIDDEN_DATABASE_MESSAGE,
  RBAC_FORBIDDEN_MENU_MESSAGE,
  RBAC_UNAUTHENTICATED_MESSAGE,
  SYSTEM_ADMIN_GROUP_CODES,
  type MenuRecordForRbac,
  type PermittedMenuSet,
};

/**
 * 서버 사이드 통합 RBAC(역할 및 메뉴 권한) 검증 모듈
 *
 * - 이 파일은 "use server" 모듈이 아니므로 클라이언트에서 직접 호출할 수 없습니다.
 * - 모든 Server Actions 및 직접 URL 라우트(Page)에서 로그인 여부뿐 아니라
 *   DB(DuksanPortal_GroupMenuPermission / DuksanPortal_UserMenuPermission)에 부여된
 *   실제 메뉴·프로그램 접근 권한을 서버 측에서 강제 검증합니다.
 */

type CacheEntry = {
  expiresAt: number;
  value: PermittedMenuSet;
};

const RBAC_CACHE_TTL_MS = 5_000;
const rbacPermissionCache = new Map<string, CacheEntry>();

export function invalidateRbacCache(dbKey?: string, userId?: string) {
  if (!dbKey && !userId) {
    rbacPermissionCache.clear();
    return;
  }
  const normDb = dbKey ? normalizeDatabaseKey(dbKey) : null;
  const normUid = userId ? userId.trim().toLowerCase() : null;

  for (const key of rbacPermissionCache.keys()) {
    const [kDb, kUid] = key.split("::");
    if ((normDb && kDb !== normDb) || (normUid && kUid !== normUid)) {
      continue;
    }
    rbacPermissionCache.delete(key);
  }
}

/**
 * 관리자 콘솔(:3001) 전용 세션 강제 검증
 * - 사용자 포털(:3000 / ADMIN_PORTAL="false") 요청 및 일반 USER 세션은 전면 차단합니다.
 */
export async function requireAdminPortalSession(): Promise<AuthUser> {
  const port = await getRequestPort();
  if (
    process.env.ADMIN_PORTAL === "false" ||
    port === 3000 ||
    port === 3002
  ) {
    throw new RbacAuthError(RBAC_ADMIN_ONLY_MESSAGE, 403);
  }

  const adminUser = await getCurrentUser("ADMIN");
  if (!adminUser) {
    throw new RbacAuthError(RBAC_UNAUTHENTICATED_MESSAGE, 401);
  }

  if (adminUser.role !== "ADMIN" && adminUser.role !== "OPERATOR") {
    throw new RbacAuthError(RBAC_ADMIN_ONLY_MESSAGE, 403);
  }

  return adminUser;
}

/**
 * 관리자 콘솔 전용 DB 인프라 초기화 시 세션 및 대상 DB 일치 검증
 */
export async function assertAdminDatabaseAccess(
  dbKey: string = "default"
): Promise<AuthUser> {
  const adminUser = await requireAdminPortalSession();
  const sessionDb = normalizeDatabaseKey(adminUser.database ?? "default");
  const requestedDb = normalizeDatabaseKey(dbKey);

  if (sessionDb !== requestedDb) {
    throw new RbacAuthError(RBAC_FORBIDDEN_DATABASE_MESSAGE, 403);
  }

  return adminUser;
}

/**
 * 현재 요청 포트에 맞는 활성 로그인 세션 조회
 * - Port 3000(:3000)에서는 USER 세션만, Port 3001(:3001)에서는 ADMIN 세션만 반환(getCurrentUser 기본 동작)
 */
export async function requireAuthenticatedSession(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new RbacAuthError(RBAC_UNAUTHENTICATED_MESSAGE, 401);
  }
  return user;
}

/**
 * 특정 사용자의 DB 기준 허용 메뉴 코드·경로 Set 조회 (5초 캐시 적용)
 */
export async function loadUserPermittedMenus(
  user: AuthUser
): Promise<PermittedMenuSet> {
  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const uid = (user.userId || user.id || "").trim();

  if (!uid) {
    return { isAdmin: false, codes: new Set(), paths: new Set() };
  }

  // 관리자 콘솔 세션(ADMIN/OPERATOR) 또는 최고관리자('admin') 계정은 전체 메뉴 접근 허용
  if (
    user.role === "ADMIN" ||
    user.role === "OPERATOR" ||
    uid.toLowerCase() === "admin"
  ) {
    return { isAdmin: true, codes: new Set(), paths: new Set() };
  }

  const cacheKey = `${dbKey}::${uid.toLowerCase()}`;
  const cached = rbacPermissionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const db = getPrisma(dbKey);

  const userGroups = await db.userGroupAssignment.findMany({
    where: { userId: uid },
    select: {
      groupId: true,
      group: {
        select: { code: true },
      },
    },
  });

  // 시스템 관리자 권한 그룹(GRP_SYSTEM, GRP_ADMIN, ADMIN) 소속인 경우 전체 메뉴 허용 (SP 기준 동일)
  const inSystemAdminGroup = userGroups.some((ug) =>
    (SYSTEM_ADMIN_GROUP_CODES as readonly string[]).includes(ug.group.code)
  );
  if (inSystemAdminGroup) {
    const adminResult: PermittedMenuSet = {
      isAdmin: true,
      codes: new Set(),
      paths: new Set(),
    };
    rbacPermissionCache.set(cacheKey, {
      expiresAt: Date.now() + RBAC_CACHE_TTL_MS,
      value: adminResult,
    });
    return adminResult;
  }

  const groupIds = userGroups.map((g) => g.groupId);

  const [groupPerms, directPerms] = await Promise.all([
    groupIds.length > 0
      ? db.groupMenuPermission.findMany({
          where: { groupId: { in: groupIds } },
          include: {
            menu: {
              include: {
                program: { select: { programCode: true, path: true } },
              },
            },
          },
        })
      : Promise.resolve([]),
    db.userMenuPermission.findMany({
      where: { userId: uid },
      include: {
        menu: {
          include: {
            program: { select: { programCode: true, path: true } },
          },
        },
      },
    }),
  ]);

  const mergedMenus: MenuRecordForRbac[] = [];
  for (const gp of groupPerms) {
    if (gp.menu) mergedMenus.push(gp.menu);
  }
  for (const up of directPerms) {
    if (up.menu) mergedMenus.push(up.menu);
  }

  const result = buildPermittedMenuSet(mergedMenus, false);
  rbacPermissionCache.set(cacheKey, {
    expiresAt: Date.now() + RBAC_CACHE_TTL_MS,
    value: result,
  });

  return result;
}

/**
 * Server Action용 메뉴 권한(RBAC) 강제 검증
 * - 비로그인 시 401 RbacAuthError, 메뉴 권한 미보유 시 403 RbacAuthError를 throw합니다.
 */
export async function requireMenuPermission(
  requiredCodes: string | readonly string[],
  options?: { allowedPaths?: readonly string[] }
): Promise<AuthUser> {
  const user = await requireAuthenticatedSession();
  const permitted = await loadUserPermittedMenus(user);

  if (!evaluateMenuAccess(permitted, requiredCodes, options?.allowedPaths)) {
    throw new RbacAuthError(RBAC_FORBIDDEN_MENU_MESSAGE, 403);
  }

  return user;
}

/**
 * 예외를 던지지 않고 결과 객체로 메뉴 권한 보유 여부를 반환하는 헬퍼
 * (`{ success: false, error }` 응답 패턴을 쓰는 Server Action용)
 */
export async function verifyMenuPermission(
  requiredCodes: string | readonly string[],
  options?: { allowedPaths?: readonly string[] }
): Promise<
  | { ok: true; user: AuthUser }
  | { ok: false; status: 401 | 403; error: string }
> {
  try {
    const user = await requireMenuPermission(requiredCodes, options);
    return { ok: true, user };
  } catch (err) {
    if (err instanceof RbacAuthError) {
      return { ok: false, status: err.statusCode, error: err.message };
    }
    return { ok: false, status: 403, error: RBAC_FORBIDDEN_MENU_MESSAGE };
  }
}

/**
 * 직접 URL 진입(Next.js Page Server Component) 시 메뉴 권한 강제 검증
 * - 비로그인 시 /user-login 리다이렉트, 권한 미보유 시 /user-dashboard 로 리다이렉트합니다.
 */
export async function requirePageMenuPermission(
  requiredCodes: string | readonly string[],
  options?: { allowedPaths?: readonly string[] }
): Promise<AuthUser> {
  const user = await getCurrentUser("USER");
  if (!user || user.role !== "USER") {
    redirect("/user-login");
  }

  const permitted = await loadUserPermittedMenus(user);
  if (!evaluateMenuAccess(permitted, requiredCodes, options?.allowedPaths)) {
    redirect("/user-dashboard?error=forbidden");
  }

  return user;
}
