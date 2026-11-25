import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { normalizeDatabaseKey } from "@/lib/db-config";
import {
  evaluateMenuAccess,
  loadUserPermittedMenus,
  RBAC_FORBIDDEN_MENU_MESSAGE,
} from "@/lib/rbac-server";

/**
 * 표준원가(stdcost) Server Action 공통 인증 및 메뉴 권한(RBAC) 가드
 *
 * - Server Action은 화면 라우트 보호(proxy.ts)를 거치지 않고 POST로 직접 호출될 수 있으므로
 *   각 액션이 DB에 접근하기 전에 반드시 유효한 로그인 세션과 해당 표준원가 프로그램 메뉴 권한을 확인해야 합니다.
 * - 이 파일은 "use server" 모듈이 아니므로 여기의 함수들은 클라이언트에서 직접 호출할 수 없습니다.
 */

export const STDCOST_UNAUTHORIZED_MESSAGE =
  "인증되지 않은 사용자입니다. 다시 로그인해 주세요.";
export const STDCOST_FORBIDDEN_DATABASE_MESSAGE =
  "현재 로그인한 세션으로 접근할 수 없는 데이터베이스입니다.";
export const STDCOST_FORBIDDEN_MENU_MESSAGE = RBAC_FORBIDDEN_MENU_MESSAGE;

export const STDCOST_ALL_PROGRAM_CODES = [
  "STDCOST_0001",
  "STDCOST_0002",
  "STDCOST_0003",
  "STDCOST_0004",
  "STDCOST_0005",
  "STDCOST_0006",
  "STDCOST_0007",
  "STDCOST_0008",
  "STDCOST_0009",
  "STDCOST_0010",
  "STDCOST_0011",
  "STDCOST_0012",
  "STDCOST_0013",
  "STDCOST_0014",
  "STDCOST_0015",
  "STDCOST_0016",
] as const;

export class StdCostAuthError extends Error {
  constructor(message: string = STDCOST_UNAUTHORIZED_MESSAGE) {
    super(message);
    this.name = "StdCostAuthError";
  }
}

async function safeGetUser(role?: "USER" | "ADMIN"): Promise<AuthUser | null> {
  try {
    return role ? await getCurrentUser(role) : await getCurrentUser();
  } catch {
    return null;
  }
}

/** 현재 요청 포트에 맞는 활성 세션 조회 (포트 미식별 환경 폴백 지원) */
export async function getStdCostSessionUsers(): Promise<AuthUser[]> {
  const users: AuthUser[] = [];
  const primary = await safeGetUser();
  if (primary) {
    users.push(primary);
    return users;
  }
  const user = await safeGetUser("USER");
  if (user) users.push(user);
  const admin = await safeGetUser("ADMIN");
  if (admin) users.push(admin);
  return users;
}

/**
 * 유효한 로그인 세션이 없으면 예외를 던집니다.
 * (기존처럼 세션이 없을 때 "default" DB / "ADMIN" 작업자로 대체 실행하지 않음)
 */
export async function requireStdCostUser(): Promise<AuthUser> {
  const users = await getStdCostSessionUsers();
  if (users.length === 0) {
    throw new StdCostAuthError();
  }
  return users[0];
}

/**
 * 표준원가 특정 화면(예: STDCOST_0001 ~ STDCOST_0016)에 대한 로그인 세션 + 서버 측 메뉴 권한(RBAC)을 함께 검증합니다.
 */
export async function requireStdCostMenuAccess(
  programCodes: string | readonly string[]
): Promise<AuthUser> {
  const user = await requireStdCostUser();
  const permitted = await loadUserPermittedMenus(user);

  const codes =
    typeof programCodes === "string" ? [programCodes] : [...programCodes];
  const expandedCodes = codes.flatMap((c) => {
    const clean = c.trim().toUpperCase();
    return clean.startsWith("PGM_") ? [clean] : [clean, `PGM_${clean}`];
  });
  const allowedPaths = codes
    .map((c) => c.trim().toLowerCase().replace(/^pgm_/, "").replace(/_/g, "-"))
    .filter((slug) => slug.startsWith("stdcost-"))
    .map((slug) => `/user-dashboard/stdcost/${slug}`);

  if (!evaluateMenuAccess(permitted, expandedCodes, allowedPaths)) {
    throw new StdCostAuthError(STDCOST_FORBIDDEN_MENU_MESSAGE);
  }

  return user;
}

/**
 * 요청한 dbKey가 현재 로그인 세션의 DB와 일치하는지 확인합니다.
 * (메뉴 초기화 시점에도 호출되므로 세션·DB 격리를 검증하고, 실제 데이터 조회·변경은 각 화면 액션의 requireStdCostMenuAccess가 차단합니다)
 */
export async function assertStdCostDatabaseAccess(
  dbKey: string
): Promise<AuthUser> {
  const users = await getStdCostSessionUsers();
  if (users.length === 0) {
    throw new StdCostAuthError();
  }
  const target = normalizeDatabaseKey(dbKey);
  const matched = users.find(
    (u) => normalizeDatabaseKey(u.database ?? "default") === target
  );
  if (!matched) {
    throw new StdCostAuthError(STDCOST_FORBIDDEN_DATABASE_MESSAGE);
  }
  return matched;
}
