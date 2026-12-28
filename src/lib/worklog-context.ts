import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { normalizeDatabaseKey } from "@/lib/db-config";
import { HR_GROUP_CODE } from "@/lib/hr-schema";
import {
  buildWorkCategoriesFromJobNodes,
  resolveUserJobPermissions,
  type HrJobGrantRole,
  type HrJobGrantTargetType,
  type HrJobNodeDto,
} from "@/lib/hr-taxonomy";
import { ensureHrTaxonomyInfrastructure } from "@/lib/hr-taxonomy-schema";
import { IT_TEAM_GROUP_CODE } from "@/lib/it-asset-auth";
import { evaluateMenuAccess, loadUserPermittedMenus, RbacAuthError } from "@/lib/rbac-server";
import type { WorkCategoryDto, WorkPersonDto } from "@/lib/worklog-parse";
import {
  categoryMajorForTeam,
  ensureWorkLogTables,
  WORKLOG_PROGRAM_CODE,
  WORKLOG_TEAM_CODE,
} from "@/lib/worklog-schema";
import { ensureItAssetInfrastructure } from "@/app/actions/it/it-setup";

/**
 * 전사 범용 업무일지 서버 컨텍스트
 * - 현재는 메뉴 권한이 IT_0006(GRP_IT)에 배정되어 있어 IT팀에서 안전하게 선검증하며,
 *   추후 관리자 콘솔에서 타 부서/전사 그룹에 메뉴 권한을 부여하거나 인사·공통 메뉴(HR_WORKLOG, COM_WORKLOG 등)로 확장하면
 *   코드 변경 없이 각 사용자의 영림원 ERP 부서(_TDADept) 및 직위(_THRAdmOrdEmp) 기준으로 자동 분리 동작합니다.
 */

const ALLOWED_WORKLOG_PROGRAM_CODES = [
  WORKLOG_PROGRAM_CODE,
  "PGM_IT_0006",
  "HR_WORKLOG",
  "PGM_HR_WORKLOG",
  "COM_WORKLOG",
  "PGM_COM_WORKLOG",
] as const;

const ALLOWED_WORKLOG_PATHS = [
  "/user-dashboard/it/it-0006",
  "/user-dashboard/hr/worklog",
  "/user-dashboard/common/worklog",
] as const;

export type WorkMemberDto = WorkPersonDto & {
  positionName: string;
};

export type WorkTeamInfoDto = {
  teamCode: string;
  teamName: string;
  categoryMajorCode: string;
  myPositionName: string;
  userId: string;
  deptSeq: number | null;
  isHr: boolean;
  isAdmin: boolean;
};

export type ResolvedWorkContext = {
  db: ReturnType<typeof getPrisma>;
  dbKey: string;
  user: AuthUser;
  userId: string;
  name: string;
  actor: string;
  team: WorkTeamInfoDto;
};

async function resolveSessionUser(): Promise<AuthUser | null> {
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

export type ErpEmployeeProfile = {
  userId: string;
  userName: string;
  deptSeq: number | null;
  deptName: string;
  positionName: string;
};

export async function loadErpEmployeeProfile(
  db: ReturnType<typeof getPrisma>,
  targetUserId: string
): Promise<ErpEmployeeProfile | null> {
  const rows = await db.$queryRaw<
    Array<{
      userId: string;
      userName: string | null;
      deptSeq: number | null;
      deptName: string | null;
      jpName: string | null;
      pgName: string | null;
    }>
  >`
    SELECT TOP 1
      RTRIM(U.UserId) AS userId,
      RTRIM(COALESCE(NULLIF(RTRIM(U.UserName), N''), NULLIF(RTRIM(E.EmpName), N''), RTRIM(U.UserId))) AS userName,
      COALESCE(NULLIF(O.DeptSeq, 0), NULLIF(U.DeptSeq, 0), NULLIF(E.DeptSeq, 0)) AS deptSeq,
      RTRIM(D.DeptName) AS deptName,
      RTRIM(JP.MinorName) AS jpName,
      RTRIM(PG.MinorName) AS pgName
    FROM dbo._TCAUser U WITH (NOLOCK)
    LEFT JOIN dbo._TDAEmp E WITH (NOLOCK)
      ON E.CompanySeq = ISNULL(U.CompanySeq, 1)
     AND E.EmpSeq = U.EmpSeq
     AND ISNULL(U.EmpSeq, 0) > 0
    OUTER APPLY (
      SELECT TOP 1 AO.DeptSeq, AO.UMJpSeq, AO.UMPgSeq
      FROM dbo._THRAdmOrdEmp AO WITH (NOLOCK)
      WHERE AO.CompanySeq = ISNULL(U.CompanySeq, 1)
        AND AO.EmpSeq = U.EmpSeq
        AND ISNULL(U.EmpSeq, 0) > 0
      ORDER BY AO.IsLast DESC, AO.OrdDate DESC, AO.IntSeq DESC
    ) O
    LEFT JOIN dbo._TDADept D WITH (NOLOCK)
      ON D.CompanySeq = ISNULL(U.CompanySeq, 1)
     AND D.DeptSeq = COALESCE(NULLIF(O.DeptSeq, 0), NULLIF(U.DeptSeq, 0), NULLIF(E.DeptSeq, 0))
    LEFT JOIN dbo._TDAUMinor JP WITH (NOLOCK)
      ON JP.CompanySeq = ISNULL(U.CompanySeq, 1) AND JP.MinorSeq = O.UMJpSeq
    LEFT JOIN dbo._TDAUMinor PG WITH (NOLOCK)
      ON PG.CompanySeq = ISNULL(U.CompanySeq, 1) AND PG.MinorSeq = O.UMPgSeq
    WHERE U.UserId = ${targetUserId}
  `;
  const r = rows[0];
  if (!r) return null;
  return {
    userId: (r.userId || targetUserId).trim(),
    userName: (r.userName || targetUserId).trim(),
    deptSeq: r.deptSeq ? Number(r.deptSeq) : null,
    deptName: (r.deptName || "").trim(),
    positionName: (r.jpName || r.pgName || "").trim(),
  };
}

/**
 * 현재 로그인 사용자의 메뉴 접근 권한과 소속 부서(IT팀 기능그룹 또는 ERP 부서)를 판별합니다.
 */
export async function resolveWorkTeamContext(): Promise<ResolvedWorkContext> {
  const user = await resolveSessionUser();
  if (!user) {
    throw new RbacAuthError("인증되지 않은 사용자입니다. 다시 로그인해 주세요.", 401);
  }

  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const userId = (user.userId || user.id || "").trim();
  const isAdmin =
    user.role === "ADMIN" ||
    user.role === "OPERATOR" ||
    userId.toLowerCase() === "admin";

  const db = getPrisma(dbKey);

  // 메뉴 권한 확인 (현재는 GRP_IT에만 IT_0006 권한이 부여되어 있으며, 전사 확대 시 권한을 받은 모든 부서 허용)
  if (!isAdmin) {
    const permitted = await loadUserPermittedMenus(user);
    const hasMenuAccess = evaluateMenuAccess(
      permitted,
      [...ALLOWED_WORKLOG_PROGRAM_CODES],
      [...ALLOWED_WORKLOG_PATHS]
    );
    if (!hasMenuAccess) {
      throw new RbacAuthError(
        "업무일지 메뉴 접근 권한이 없습니다. 관리자에게 권한 부여를 요청해 주세요.",
        403
      );
    }
  }

  await ensureItAssetInfrastructure(dbKey);
  await ensureWorkLogTables(db);
  await ensureHrTaxonomyInfrastructure(dbKey);

  // GRP_IT · GRP_HR 소속 여부 + ERP 부서/직위 조회를 병렬 수행
  const [itGroupAssign, hrGroupAssign, erpProfile] = await Promise.all([
    db.userGroupAssignment.findFirst({
      where: {
        userId,
        group: { code: IT_TEAM_GROUP_CODE },
      },
      select: { id: true },
    }),
    db.userGroupAssignment.findFirst({
      where: {
        userId,
        group: { code: HR_GROUP_CODE },
      },
      select: { id: true },
    }),
    loadErpEmployeeProfile(db, userId).catch(() => null),
  ]);

  const isItTeam = Boolean(itGroupAssign) || userId.toLowerCase() === "admin";
  const isHr = Boolean(hrGroupAssign);
  let teamCode: string;
  let teamName: string;

  if (isItTeam) {
    teamCode = WORKLOG_TEAM_CODE;
    teamName = "IT팀";
  } else if (erpProfile?.deptSeq) {
    teamCode = `DEPT_${erpProfile.deptSeq}`;
    teamName = erpProfile.deptName || `부서 ${erpProfile.deptSeq}`;
  } else {
    teamCode = "COMMON";
    teamName = erpProfile?.deptName || "공통부서";
  }

  const categoryMajorCode = categoryMajorForTeam(teamCode);
  const name = (erpProfile?.userName || user.name || userId).trim();
  const myPositionName = erpProfile?.positionName || "";

  return {
    db,
    dbKey,
    user,
    userId,
    name,
    actor: `${name} (${userId})`.slice(0, 100),
    team: {
      teamCode,
      teamName,
      categoryMajorCode,
      myPositionName,
      userId,
      deptSeq: erpProfile?.deptSeq ?? null,
      isHr,
      isAdmin,
    },
  };
}

/** 현재 부서/팀의 구성원 목록을 직위 정보와 함께 불러옵니다. */
export async function loadTeamMembers(
  db: ReturnType<typeof getPrisma>,
  team: WorkTeamInfoDto
): Promise<WorkMemberDto[]> {
  if (team.teamCode === WORKLOG_TEAM_CODE) {
    const rows = await db.$queryRaw<
      Array<{ userId: string; userName: string | null; jpName: string | null }>
    >`
      SELECT DISTINCT
        RTRIM(A.userId) AS userId,
        RTRIM(U.UserName) AS userName,
        RTRIM(JP.MinorName) AS jpName
      FROM dbo.DuksanPortal_UserGroupAssignment A
      INNER JOIN dbo.DuksanPortal_PermissionGroup G ON G.id = A.groupId
      LEFT JOIN dbo._TCAUser U WITH (NOLOCK) ON U.UserId = A.userId
      OUTER APPLY (
        SELECT TOP 1 AO.UMJpSeq
        FROM dbo._THRAdmOrdEmp AO WITH (NOLOCK)
        WHERE AO.CompanySeq = ISNULL(U.CompanySeq, 1)
          AND AO.EmpSeq = U.EmpSeq
          AND ISNULL(U.EmpSeq, 0) > 0
        ORDER BY AO.IsLast DESC, AO.OrdDate DESC, AO.IntSeq DESC
      ) O
      LEFT JOIN dbo._TDAUMinor JP WITH (NOLOCK)
        ON JP.CompanySeq = ISNULL(U.CompanySeq, 1) AND JP.MinorSeq = O.UMJpSeq
      WHERE G.code = ${IT_TEAM_GROUP_CODE}
    `;
    const byId = new Map<string, WorkMemberDto>();
    for (const r of rows) {
      const id = String(r.userId || "").trim();
      if (!id || id.toLowerCase() === "admin" || byId.has(id)) continue;
      byId.set(id, {
        userId: id,
        name: String(r.userName || id).trim(),
        deptName: team.teamName,
        positionName: String(r.jpName || "").trim(),
      });
    }
    return [...byId.values()].sort((a, b) => a.userId.localeCompare(b.userId));
  }

  const deptMatch = team.teamCode.match(/^DEPT_(\d+)$/);
  const deptSeq = deptMatch ? Number(deptMatch[1]) : 0;
  const todayYmd = new Date().toISOString().slice(0, 10).replace(/-/g, "");

  const rows = await db.$queryRaw<
    Array<{
      userId: string;
      userName: string | null;
      retireDate: string | null;
      jpName: string | null;
    }>
  >`
    SELECT
      RTRIM(U.UserId) AS userId,
      RTRIM(U.UserName) AS userName,
      RTRIM(E.RetireDate) AS retireDate,
      RTRIM(JP.MinorName) AS jpName
    FROM dbo._TCAUser U WITH (NOLOCK)
    LEFT JOIN dbo._TDAEmp E WITH (NOLOCK)
      ON E.CompanySeq = ISNULL(U.CompanySeq, 1)
     AND E.EmpSeq = U.EmpSeq
     AND ISNULL(U.EmpSeq, 0) > 0
    OUTER APPLY (
      SELECT TOP 1 AO.DeptSeq, AO.UMJpSeq
      FROM dbo._THRAdmOrdEmp AO WITH (NOLOCK)
      WHERE AO.CompanySeq = ISNULL(U.CompanySeq, 1)
        AND AO.EmpSeq = U.EmpSeq
        AND ISNULL(U.EmpSeq, 0) > 0
      ORDER BY AO.IsLast DESC, AO.OrdDate DESC, AO.IntSeq DESC
    ) O
    LEFT JOIN dbo._TDAUMinor JP WITH (NOLOCK)
      ON JP.CompanySeq = ISNULL(U.CompanySeq, 1) AND JP.MinorSeq = O.UMJpSeq
    WHERE ISNULL(RTRIM(U.UserId), N'') <> N''
      AND (${deptSeq} = 0 OR COALESCE(NULLIF(O.DeptSeq, 0), NULLIF(U.DeptSeq, 0), NULLIF(E.DeptSeq, 0)) = ${deptSeq})
  `;

  const byId = new Map<string, WorkMemberDto>();
  for (const r of rows) {
    const id = String(r.userId || "").trim();
    const name = String(r.userName || "").trim();
    const retire = String(r.retireDate || "").trim();
    const retired = /^\d{8}$/.test(retire) && retire !== "99991231" && retire < todayYmd;
    if (!id || !name || retired || name.includes("퇴사") || id.toLowerCase() === "admin" || byId.has(id.toLowerCase())) {
      continue;
    }
    byId.set(id.toLowerCase(), {
      userId: id,
      name,
      deptName: team.teamName,
      positionName: String(r.jpName || "").trim(),
    });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/**
 * 인사관리 > 직무 입력 설정(HR_JobNode + HR_JobGrant + TF 소속)을 기준으로
 * 현재 로그인 사용자가 사용할 수 있는 직무 분류(L1 ~ L10) 목록을 불러옵니다.
 * - 부서·TF 이관 후에도 과거 업무일지에 기록된 직무명은 그대로 조회되도록 referencedCodes를 함께 보존합니다.
 */
export async function loadTeamCategories(
  db: ReturnType<typeof getPrisma>,
  teamOrMajor: WorkTeamInfoDto | string
): Promise<WorkCategoryDto[]> {
  const today = new Date().toISOString().slice(0, 10);
  const teamObj = typeof teamOrMajor === "string" ? null : teamOrMajor;
  const userId = teamObj?.userId ?? "";
  const deptSeq = teamObj?.deptSeq ?? null;
  const isFullManager = Boolean(teamObj?.isAdmin || teamObj?.isHr);
  const teamCode = teamObj?.teamCode ?? WORKLOG_TEAM_CODE;

  const [nodeRows, grantRows, myTfRows, usedRows] = await Promise.all([
    db.$queryRaw<
      Array<{
        nodeId: bigint | number;
        parentId: bigint | number | null;
        levelNo: number;
        nodeCode: string;
        nodeName: string;
        description: string | null;
        pathIds: string;
        pathNames: string;
        defaultDifficulty: number | null;
        sortOrder: number;
        isActive: boolean;
      }>
    >`
      SELECT nodeId, parentId, levelNo, nodeCode, nodeName, description, pathIds, pathNames,
             defaultDifficulty, sortOrder, isActive
      FROM dbo.DuksanPortal_HR_JobNode
      ORDER BY levelNo ASC, sortOrder ASC, nodeId ASC
    `,
    db.$queryRaw<
      Array<{
        nodeId: bigint | number;
        targetType: string;
        targetKey: string;
        grantRole: string;
        includeChildren: boolean;
        effectiveFrom: string | null;
        effectiveTo: string | null;
        isActive: boolean;
      }>
    >`
      SELECT nodeId, targetType, RTRIM(targetKey) AS targetKey, grantRole, includeChildren,
             CONVERT(NVARCHAR(10), effectiveFrom, 23) AS effectiveFrom,
             CONVERT(NVARCHAR(10), effectiveTo, 23) AS effectiveTo,
             isActive
      FROM dbo.DuksanPortal_HR_JobGrant
      WHERE isActive = 1
    `,
    userId
      ? db.$queryRaw<Array<{ tfId: bigint | number }>>`
          SELECT DISTINCT O.tfId
          FROM dbo.DuksanPortal_HR_JobTfOrg O
          LEFT JOIN dbo.DuksanPortal_HR_JobTfMember M ON M.tfId = O.tfId
          WHERE O.isActive = 1
            AND (O.validFrom IS NULL OR O.validFrom <= CAST(${today} AS DATE))
            AND (O.validTo IS NULL OR O.validTo >= CAST(${today} AS DATE))
            AND (LOWER(RTRIM(ISNULL(O.leaderUserId, N''))) = LOWER(${userId}) OR LOWER(RTRIM(ISNULL(M.userId, N''))) = LOWER(${userId}))
        `
      : Promise.resolve([]),
    db
      .$queryRaw<Array<{ categoryCode: string }>>`
        SELECT DISTINCT categoryCode
        FROM dbo.DuksanPortal_WorkTask
        WHERE teamCode = ${teamCode} AND categoryCode IS NOT NULL
      `
      .catch(() => []),
  ]);

  const nodes: HrJobNodeDto[] = nodeRows.map((r) => ({
    nodeId: Number(r.nodeId),
    parentId: r.parentId === null ? null : Number(r.parentId),
    levelNo: Number(r.levelNo),
    nodeCode: r.nodeCode,
    nodeName: r.nodeName,
    description: r.description ?? "",
    pathIds: r.pathIds,
    pathNames: r.pathNames,
    defaultDifficulty: r.defaultDifficulty === null ? null : Number(r.defaultDifficulty),
    sortOrder: Number(r.sortOrder),
    isActive: Boolean(r.isActive),
  }));

  const grants = grantRows.map((g) => ({
    nodeId: Number(g.nodeId),
    targetType: (g.targetType === "TF" || g.targetType === "USER" ? g.targetType : "DEPT") as HrJobGrantTargetType,
    targetKey: g.targetKey,
    grantRole: (g.grantRole === "OWNER" ? "OWNER" : "USE") as HrJobGrantRole,
    includeChildren: Boolean(g.includeChildren),
    effectiveFrom: g.effectiveFrom,
    effectiveTo: g.effectiveTo,
    isActive: Boolean(g.isActive),
  }));

  const tfIds = myTfRows.map((r) => Number(r.tfId));

  const perm = resolveUserJobPermissions({
    nodes,
    grants,
    userId,
    deptSeq,
    tfIds,
    isFullManager: teamObj === null ? true : isFullManager,
    todayIso: today,
  });

  // IT팀 소속이면서 아직 별도 권한 행이 매핑되기 전인 경우 JOB_IT 직무 트리를 기본 허용
  let usableNodeIds = perm.usableNodeIds;
  if (usableNodeIds.size === 0 && teamCode === WORKLOG_TEAM_CODE) {
    const itRoot = nodes.find((n) => n.parentId === null && (n.nodeCode === "JOB_IT" || n.nodeName === "IT"));
    if (itRoot) {
      usableNodeIds = new Set(
        nodes.filter((n) => n.pathIds.startsWith(itRoot.pathIds)).map((n) => n.nodeId)
      );
    }
  }

  const referencedCodes = new Set(usedRows.map((u) => u.categoryCode).filter(Boolean));
  return buildWorkCategoriesFromJobNodes({
    nodes,
    usableNodeIds,
    referencedCodes,
  });
}
