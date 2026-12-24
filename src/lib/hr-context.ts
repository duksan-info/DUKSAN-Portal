/**
 * 인사 직무조사 · 인사평가 서버 컨텍스트: 로그인 사용자, 인사 담당 여부, 사원 목록
 *
 * - 이 파일은 "use server" 모듈이 아니므로 클라이언트에서 직접 호출할 수 없습니다.
 */
import { getPrisma } from "@/lib/db";
import { normalizeDatabaseKey } from "@/lib/db-config";
import { HR_GROUP_CODE, HR_PROGRAM_CODE, HR_PROGRAM_PATH, ensureHrInfrastructure } from "@/lib/hr-schema";
import { evaluateMenuAccess, loadUserPermittedMenus, RbacAuthError, requireAuthenticatedSession } from "@/lib/rbac-server";

export type HrDb = ReturnType<typeof getPrisma>;

export type HrEmployee = {
  userId: string;
  name: string;
  deptSeq: number;
  deptName: string;
  positionName: string;
};

export type HrContext = {
  db: HrDb;
  userId: string;
  actor: string;
  /** 직무, 부서 배치, 전사 조사표를 관리할 수 있음 (인사 담당 그룹 또는 포털 관리자) */
  isManager: boolean;
  /** 평가 기준과 전사 평가 결과를 볼 수 있음 (인사 담당 그룹만. 포털 관리자도 그룹에 들어 있어야 함) */
  isHr: boolean;
  employees: HrEmployee[];
  employeeOf: (userId: string | null | undefined) => HrEmployee | undefined;
};

export class HrInputError extends Error {
  readonly code?: "CONFLICT" | "SECRET";
  constructor(message: string, code?: "CONFLICT" | "SECRET") {
    super(message);
    this.name = "HrInputError";
    this.code = code;
  }
}

export type HrFailure = { success: false; error: string; code?: "CONFLICT" | "SECRET" };
export type HrResult<T> = ({ success: true } & T) | HrFailure;

export function toHrFailure(err: unknown, context: string): HrFailure {
  if (err instanceof HrInputError) return { success: false, error: err.message, code: err.code };
  if (err instanceof RbacAuthError) return { success: false, error: err.message };
  console.error(`[직무조사 · 인사평가] ${context} 오류:`, err);
  return { success: false, error: `${context} 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.` };
}

export const sameUser = (a: string | null | undefined, b: string | null | undefined): boolean =>
  Boolean(a && b) && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/** 재직 중인 전 사원. 부서와 직위는 최종 인사발령 기준입니다. */
async function loadEmployees(db: HrDb): Promise<HrEmployee[]> {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rows = await db.$queryRaw<
    Array<{
      userId: string;
      userName: string | null;
      retireDate: string | null;
      deptSeq: number | null;
      deptName: string | null;
      jpName: string | null;
      pgName: string | null;
    }>
  >`
    SELECT
      RTRIM(U.UserId) AS userId,
      RTRIM(COALESCE(NULLIF(RTRIM(U.UserName), N''), RTRIM(E.EmpName))) AS userName,
      RTRIM(E.RetireDate) AS retireDate,
      D.DeptSeq AS deptSeq,
      RTRIM(D.DeptName) AS deptName,
      RTRIM(JP.MinorName) AS jpName,
      RTRIM(PG.MinorName) AS pgName
    FROM dbo._TCAUser U WITH (NOLOCK)
    INNER JOIN dbo._TDAEmp E WITH (NOLOCK)
      ON E.CompanySeq = ISNULL(U.CompanySeq, 1)
     AND E.EmpSeq = U.EmpSeq
     AND ISNULL(U.EmpSeq, 0) > 0
    OUTER APPLY (
      SELECT TOP 1 AO.DeptSeq, AO.UMJpSeq, AO.UMPgSeq
      FROM dbo._THRAdmOrdEmp AO WITH (NOLOCK)
      WHERE AO.CompanySeq = ISNULL(U.CompanySeq, 1) AND AO.EmpSeq = U.EmpSeq
      ORDER BY AO.IsLast DESC, AO.OrdDate DESC, AO.IntSeq DESC
    ) O
    INNER JOIN dbo._TDADept D WITH (NOLOCK)
      ON D.CompanySeq = ISNULL(U.CompanySeq, 1)
     AND D.DeptSeq = COALESCE(NULLIF(O.DeptSeq, 0), NULLIF(U.DeptSeq, 0), NULLIF(E.DeptSeq, 0))
    LEFT JOIN dbo._TDAUMinor JP WITH (NOLOCK)
      ON JP.CompanySeq = ISNULL(U.CompanySeq, 1) AND JP.MinorSeq = O.UMJpSeq
    LEFT JOIN dbo._TDAUMinor PG WITH (NOLOCK)
      ON PG.CompanySeq = ISNULL(U.CompanySeq, 1) AND PG.MinorSeq = O.UMPgSeq
    WHERE ISNULL(RTRIM(U.UserId), N'') <> N''
  `;
  const byId = new Map<string, HrEmployee>();
  for (const r of rows) {
    const userId = (r.userId || "").trim();
    const name = (r.userName || "").trim();
    const retire = (r.retireDate || "").trim();
    const retired = /^\d{8}$/.test(retire) && retire !== "99991231" && retire < today;
    if (!userId || !name || retired || name.includes("퇴사") || !r.deptSeq || byId.has(userId.toLowerCase())) continue;
    byId.set(userId.toLowerCase(), {
      userId,
      name,
      deptSeq: Number(r.deptSeq),
      deptName: (r.deptName || "").trim(),
      positionName: (r.jpName || r.pgName || "").trim(),
    });
  }
  return [...byId.values()].sort(
    (a, b) => a.deptName.localeCompare(b.deptName, "ko") || a.name.localeCompare(b.name, "ko") || a.userId.localeCompare(b.userId)
  );
}

const EMPLOYEE_TTL_MS = 60_000;
const employeeCache = new Map<string, { expiresAt: number; value: Promise<HrEmployee[]> }>();

function cachedEmployees(dbKey: string, db: HrDb): Promise<HrEmployee[]> {
  const hit = employeeCache.get(dbKey);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = loadEmployees(db);
  employeeCache.set(dbKey, { expiresAt: Date.now() + EMPLOYEE_TTL_MS, value });
  value.catch(() => employeeCache.delete(dbKey));
  return value;
}

export async function resolveHrContext(): Promise<HrContext> {
  const user = await requireAuthenticatedSession();
  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const db = getPrisma(dbKey);
  const userId = (user.userId || user.id || "").trim();
  await ensureHrInfrastructure(dbKey);

  const permitted = await loadUserPermittedMenus(user);
  if (!evaluateMenuAccess(permitted, [HR_PROGRAM_CODE, `PGM_${HR_PROGRAM_CODE}`], [HR_PROGRAM_PATH])) {
    throw new RbacAuthError("직무조사 · 인사평가 메뉴 권한이 없습니다. 관리자에게 요청해 주세요.", 403);
  }

  const [hrMember, employees] = await Promise.all([
    db.userGroupAssignment.findFirst({ where: { userId, group: { code: HR_GROUP_CODE } }, select: { id: true } }),
    cachedEmployees(dbKey, db),
  ]);
  const byId = new Map(employees.map((e) => [e.userId.toLowerCase(), e]));
  const employeeOf = (id: string | null | undefined) => (id ? byId.get(id.trim().toLowerCase()) : undefined);
  const isHr = Boolean(hrMember);
  return {
    db,
    userId,
    actor: `${employeeOf(userId)?.name || user.name || userId} (${userId})`.slice(0, 100),
    isManager: isHr || permitted.isAdmin,
    isHr,
    employees,
    employeeOf,
  };
}

export async function writeHrLog(
  tx: Pick<HrDb, "$executeRaw">,
  entry: { target: "직무" | "부서" | "담당" | "조사표" | "평가기준" | "평가"; targetId: string | number; action: string; detail?: string; actor: string }
) {
  await tx.$executeRaw`
    INSERT INTO dbo.DuksanPortal_HR_ChangeLog (target, targetId, action, detail, actor)
    VALUES (${entry.target}, ${String(entry.targetId).slice(0, 120)}, ${entry.action}, ${entry.detail?.slice(0, 1000) ?? null}, ${entry.actor})
  `;
}
