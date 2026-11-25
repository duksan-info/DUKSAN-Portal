import { normalizeProgramCode } from "./menu-tree";

/**
 * 순수 서버 RBAC 정책 평가 모듈 (Next.js/DB 런타임 비의존 순수 로직)
 */

export const RBAC_UNAUTHENTICATED_MESSAGE =
  "인증되지 않은 사용자입니다. 다시 로그인해 주세요.";
export const RBAC_FORBIDDEN_MENU_MESSAGE =
  "해당 화면 또는 기능에 대한 메뉴 접근 권한이 없습니다.";
export const RBAC_ADMIN_ONLY_MESSAGE =
  "시스템 관리자 콘솔(:3001) 전용 기능입니다. 관리자 권한이 필요합니다.";
export const RBAC_FORBIDDEN_DATABASE_MESSAGE =
  "현재 로그인한 세션으로 접근할 수 없는 데이터베이스입니다.";

export const SYSTEM_ADMIN_GROUP_CODES = [
  "GRP_SYSTEM",
  "GRP_ADMIN",
  "ADMIN",
] as const;

export class RbacAuthError extends Error {
  readonly statusCode: 401 | 403;

  constructor(message: string, statusCode: 401 | 403 = 403) {
    super(message);
    this.name = "RbacAuthError";
    this.statusCode = statusCode;
  }
}

export type PermittedMenuSet = {
  isAdmin: boolean;
  codes: Set<string>;
  paths: Set<string>;
};

export type MenuRecordForRbac = {
  code: string;
  type: string;
  isVisible?: boolean | null;
  path?: string | null;
  programId?: string | null;
  program?: {
    programCode?: string | null;
    path?: string | null;
  } | null;
};

export function normalizeMenuPathForRbac(p?: string | null): string {
  if (!p) return "";
  return p.trim().toLowerCase().replace(/\/+$/, "");
}

/**
 * 허용된 메뉴 레코드 목록으로부터 대소문자 정규화된 코드/경로 Set 생성 (순수 함수)
 */
export function buildPermittedMenuSet(
  menus: readonly MenuRecordForRbac[],
  isAdmin: boolean = false
): PermittedMenuSet {
  const codes = new Set<string>();
  const paths = new Set<string>();

  for (const m of menus) {
    if (!m || m.isVisible === false || m.type?.includes("MAIN")) continue;

    const rawCode = (m.code || "").trim().toUpperCase();
    if (rawCode) codes.add(rawCode);

    const normCode = normalizeProgramCode(m.code, m.program?.programCode)
      .trim()
      .toUpperCase();
    if (normCode) codes.add(normCode);

    const pgmId = (m.programId || "").trim().toUpperCase();
    if (pgmId) codes.add(pgmId);

    const pgmCode = (m.program?.programCode || "").trim().toUpperCase();
    if (pgmCode) codes.add(pgmCode);

    const menuPath = normalizeMenuPathForRbac(m.path);
    if (menuPath) paths.add(menuPath);

    const progPath = normalizeMenuPathForRbac(m.program?.path);
    if (progPath) paths.add(progPath);
  }

  return { isAdmin, codes, paths };
}

/**
 * 주어진 메뉴 권한 Set이 요구되는 메뉴 코드(또는 경로) 중 하나라도 충족하는지 판정 (순수 함수)
 */
export function evaluateMenuAccess(
  permitted: PermittedMenuSet,
  requiredCodes: string | readonly string[],
  allowedPaths?: readonly string[]
): boolean {
  const codeList = (
    typeof requiredCodes === "string" ? [requiredCodes] : requiredCodes
  )
    .map((c) => c.trim())
    .filter(Boolean);

  const pathList = (allowedPaths || []).map(normalizeMenuPathForRbac).filter(Boolean);

  if (codeList.length === 0 && pathList.length === 0) {
    return false;
  }

  if (permitted.isAdmin) {
    return true;
  }

  for (const raw of codeList) {
    const upper = raw.toUpperCase();
    const norm = normalizeProgramCode(raw).trim().toUpperCase();
    if (permitted.codes.has(upper) || (norm && permitted.codes.has(norm))) {
      return true;
    }
  }

  for (const p of pathList) {
    if (permitted.paths.has(p)) {
      return true;
    }
  }

  return false;
}

