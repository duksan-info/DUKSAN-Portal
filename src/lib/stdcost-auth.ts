import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { normalizeDatabaseKey } from "@/lib/db-config";

/**
 * 표준원가(stdcost) Server Action 공통 인증 가드
 *
 * - Server Action은 화면 라우트 보호(proxy.ts)를 거치지 않고 POST로 직접 호출될 수 있으므로
 *   각 액션이 DB에 접근하기 전에 반드시 유효한 로그인 세션을 확인해야 합니다.
 * - 이 파일은 "use server" 모듈이 아니므로 여기의 함수들은 클라이언트에서 직접 호출할 수 없습니다.
 */

export const STDCOST_UNAUTHORIZED_MESSAGE =
  "인증되지 않은 사용자입니다. 다시 로그인해 주세요.";
export const STDCOST_FORBIDDEN_DATABASE_MESSAGE =
  "현재 로그인한 세션으로 접근할 수 없는 데이터베이스입니다.";

export class StdCostAuthError extends Error {
  constructor(message: string = STDCOST_UNAUTHORIZED_MESSAGE) {
    super(message);
    this.name = "StdCostAuthError";
  }
}

async function safeGetUser(role: "USER" | "ADMIN"): Promise<AuthUser | null> {
  try {
    return await getCurrentUser(role);
  } catch {
    return null;
  }
}

/** 현재 요청에서 유효한 세션(사용자 포털 → 관리자 콘솔 순) 목록 */
export async function getStdCostSessionUsers(): Promise<AuthUser[]> {
  const users: AuthUser[] = [];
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
 * 요청한 dbKey가 현재 로그인 세션의 DB와 일치하는지 확인합니다.
 * (클라이언트가 임의의 dbKey를 넘겨 다른 DB에 DDL/시드를 실행하는 것을 방지)
 */
export async function assertStdCostDatabaseAccess(dbKey: string): Promise<AuthUser> {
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
