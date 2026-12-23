import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { normalizeDatabaseKey } from "@/lib/db-config";
import {
  evaluateMenuAccess,
  loadUserPermittedMenus,
  RbacAuthError,
} from "@/lib/rbac-server";

/**
 * IT팀 전용(GRP_IT) 서버 사이드 인증 및 접근 제어 가드
 *
 * - 이 파일은 "use server" 모듈이 아니므로 클라이언트에서 직접 호출할 수 없습니다.
 * - 일반 부서 사용자는 물론, GRP_IT 소속이 아닌 계정의 직접 Server Action 호출을 403으로 원천 차단합니다.
 */

export const IT_TEAM_GROUP_CODE = "GRP_IT";
export const IT_ALL_PROGRAM_CODES = [
  "IT_0001",
  "IT_0002",
  "IT_0003",
  "IT_0004",
  "IT_0005",
  "IT_0006",
] as const;

export const IT_FORBIDDEN_MESSAGE =
  "IT팀 전용 화면입니다. IT팀 권한 그룹(GRP_IT)에 등록된 사용자만 접근할 수 있습니다.";

async function resolveActiveUser(): Promise<AuthUser | null> {
  try {
    const primary = await getCurrentUser();
    if (primary) return primary;
  } catch {}
  try {
    const user = await getCurrentUser("USER");
    if (user) return user;
  } catch {}
  try {
    const admin = await getCurrentUser("ADMIN");
    if (admin) return admin;
  } catch {}
  return null;
}

/**
 * 현재 사용자가 IT팀 전용 권한 그룹(GRP_IT) 또는 관리자 콘솔 세션인지 엄격 검증합니다.
 */
export async function requireItTeamAccess(
  programCodes: string | readonly string[] = IT_ALL_PROGRAM_CODES
): Promise<AuthUser> {
  const user = await resolveActiveUser();
  if (!user) {
    throw new RbacAuthError("인증되지 않은 사용자입니다. 다시 로그인해 주세요.", 401);
  }

  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const uid = (user.userId || user.id || "").trim();

  // 1. 관리자 콘솔(ADMIN/OPERATOR) 또는 슈퍼관리자('admin')는 허용
  const isSuperOrAdminConsole =
    user.role === "ADMIN" ||
    user.role === "OPERATOR" ||
    uid.toLowerCase() === "admin";

  if (!isSuperOrAdminConsole) {
    // 2. DB에서 GRP_IT 그룹 소속 여부 엄격 검증
    const db = getPrisma(dbKey);
    const itGroupAssign = await db.userGroupAssignment.findFirst({
      where: {
        userId: uid,
        group: {
          code: IT_TEAM_GROUP_CODE,
        },
      },
      select: { id: true },
    });

    if (!itGroupAssign) {
      throw new RbacAuthError(IT_FORBIDDEN_MESSAGE, 403);
    }

    // 3. 요청한 IT_000x 프로그램 메뉴 권한(RBAC) 검증
    const permitted = await loadUserPermittedMenus(user);
    const codes =
      typeof programCodes === "string" ? [programCodes] : [...programCodes];
    const expandedCodes = codes.flatMap((c) => {
      const clean = c.trim().toUpperCase();
      return clean.startsWith("PGM_") ? [clean] : [clean, `PGM_${clean}`];
    });
    const allowedPaths = codes
      .map((c) => c.trim().toLowerCase().replace(/^pgm_/, "").replace(/_/g, "-"))
      .filter((slug) => slug.startsWith("it-"))
      .map((slug) => `/user-dashboard/it/${slug}`);

    if (!evaluateMenuAccess(permitted, expandedCodes, allowedPaths)) {
      throw new RbacAuthError(IT_FORBIDDEN_MESSAGE, 403);
    }
  }

  return user;
}
