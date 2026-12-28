"use server";

import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db";
import { normalizeDatabaseKey } from "@/lib/db-config";
import { HrInputError, sameUser, toHrFailure, type HrEmployee, type HrResult } from "@/lib/hr-context";
import { HR_GROUP_CODE, ensureHrInfrastructure } from "@/lib/hr-schema";
import {
  buildNodeChainMap,
  DEFAULT_JOB_LEVEL_NAMES,
  MAX_JOB_LEVEL,
  parseTaxonomyPasteRows,
  resolveUserJobPermissions,
  type HrJobGrantDto,
  type HrJobGrantRole,
  type HrJobGrantTargetType,
  type HrJobNodeDto,
  type HrTfOrgDto,
  type JobLevelConfigDto,
} from "@/lib/hr-taxonomy";
import {
  ensureHrTaxonomyInfrastructure,
  HR_TAXONOMY_PROGRAM_CODE,
  HR_TAXONOMY_PROGRAM_PATH,
  rebuildAllJobNodePaths,
  syncOwnerMenuPermission,
} from "@/lib/hr-taxonomy-schema";
import {
  evaluateMenuAccess,
  loadUserPermittedMenus,
  RbacAuthError,
  requireAuthenticatedSession,
} from "@/lib/rbac-server";
import { isIsoDate } from "@/lib/worklog-parse";

type Db = ReturnType<typeof getPrisma>;

export type ErpDepartmentDto = {
  deptSeq: number;
  deptName: string;
  memberCount: number;
};

export type HrTaxonomyBoardDto = {
  me: {
    userId: string;
    name: string;
    deptSeq: number | null;
    deptName: string;
    /** 인사 담당(GRP_HR) 또는 시스템 관리자: 전체 L1~L10 직무·TF·직무오너 총괄 */
    isFullManager: boolean;
    isHr: boolean;
    /** 특정 직무에 OWNER로 위임받은 현업 책임자 여부 */
    isDelegatedOwner: boolean;
    /** 편집·하위추가·USE 권한부여가 허용된 노드 ID 목록 */
    editableNodeIds: number[];
  };
  levelConfigs: JobLevelConfigDto[];
  nodes: HrJobNodeDto[];
  departments: ErpDepartmentDto[];
  tfOrgs: HrTfOrgDto[];
  employees: HrEmployee[];
  grants: HrJobGrantDto[];
  taskUsageByCode: Record<string, number>;
};

function todayIsoServer(): string {
  return new Date().toISOString().slice(0, 10);
}

async function writeTaxonomyAudit(
  db: Pick<Db, "$executeRaw">,
  entry: { target: string; targetId: string | number; action: string; detail?: string; actor: string }
) {
  await db.$executeRaw`
    INSERT INTO dbo.DuksanPortal_HR_ChangeLog (target, targetId, action, detail, actor)
    VALUES (
      ${entry.target.slice(0, 30)},
      ${String(entry.targetId).slice(0, 120)},
      ${entry.action.slice(0, 60)},
      ${entry.detail ? entry.detail.slice(0, 1000) : null},
      ${entry.actor.slice(0, 100)}
    )
  `;
}

async function loadActiveEmployeesAndDepts(db: Db): Promise<{
  employees: HrEmployee[];
  departments: ErpDepartmentDto[];
}> {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const [empRows, allDeptRows] = await Promise.all([
    db.$queryRaw<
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
    `,
    db
      .$queryRaw<Array<{ deptSeq: number; deptName: string | null }>>`
        SELECT DISTINCT DeptSeq AS deptSeq, RTRIM(DeptName) AS deptName
        FROM dbo._TDADept WITH (NOLOCK)
        WHERE ISNULL(RTRIM(DeptName), N'') <> N''
      `
      .catch(() => []),
  ]);

  const byId = new Map<string, HrEmployee>();
  const deptCounts = new Map<number, { deptName: string; count: number }>();

  for (const d of allDeptRows) {
    const seq = Number(d.deptSeq);
    const dName = (d.deptName || "").trim();
    if (seq > 0 && dName && !dName.includes("폐지")) {
      deptCounts.set(seq, { deptName: dName, count: 0 });
    }
  }

  for (const r of empRows) {
    const userId = (r.userId || "").trim();
    const name = (r.userName || "").trim();
    const retire = (r.retireDate || "").trim();
    const retired = /^\d{8}$/.test(retire) && retire !== "99991231" && retire < today;
    if (!userId || !name || retired || name.includes("퇴사") || !r.deptSeq || byId.has(userId.toLowerCase())) {
      continue;
    }
    const seq = Number(r.deptSeq);
    const deptName = (r.deptName || "").trim();
    byId.set(userId.toLowerCase(), {
      userId,
      name,
      deptSeq: seq,
      deptName,
      positionName: (r.jpName || r.pgName || "").trim(),
    });
    const cur = deptCounts.get(seq) ?? { deptName, count: 0 };
    deptCounts.set(seq, { deptName: cur.deptName || deptName, count: cur.count + 1 });
  }

  const employees = [...byId.values()].sort(
    (a, b) =>
      a.deptName.localeCompare(b.deptName, "ko") ||
      a.name.localeCompare(b.name, "ko") ||
      a.userId.localeCompare(b.userId)
  );

  // 재직자가 있거나 유효한 ERP 부서 목록 정렬
  const departments: ErpDepartmentDto[] = [...deptCounts.entries()]
    .filter(([, info]) => info.count > 0)
    .map(([deptSeq, info]) => ({
      deptSeq,
      deptName: info.deptName,
      memberCount: info.count,
    }))
    .sort((a, b) => a.deptName.localeCompare(b.deptName, "ko"));

  return { employees, departments };
}

async function loadAllTaxonomyState(db: Db, employees: readonly HrEmployee[]) {
  const empMap = new Map(employees.map((e) => [e.userId.toLowerCase(), e]));

  const [levelRows, nodeRows, tfRows, tfMemberRows, grantRows, usageRows] = await Promise.all([
    db.$queryRaw<Array<{ levelNo: number; levelName: string }>>`
      SELECT levelNo, levelName FROM dbo.DuksanPortal_HR_JobLevelConfig ORDER BY levelNo ASC
    `,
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
        tfId: bigint | number;
        tfCode: string;
        tfName: string;
        description: string | null;
        leaderUserId: string | null;
        validFrom: string | null;
        validTo: string | null;
        isActive: boolean;
      }>
    >`
      SELECT tfId, tfCode, tfName, description, leaderUserId,
             CONVERT(NVARCHAR(10), validFrom, 23) AS validFrom,
             CONVERT(NVARCHAR(10), validTo, 23) AS validTo,
             isActive
      FROM dbo.DuksanPortal_HR_JobTfOrg
      ORDER BY isActive DESC, tfName ASC, tfId DESC
    `,
    db.$queryRaw<Array<{ tfId: bigint | number; userId: string; memberRole: string | null }>>`
      SELECT tfId, RTRIM(userId) AS userId, memberRole
      FROM dbo.DuksanPortal_HR_JobTfMember
      ORDER BY id ASC
    `,
    db.$queryRaw<
      Array<{
        grantId: bigint | number;
        nodeId: bigint | number;
        targetType: string;
        targetKey: string;
        targetLabel: string;
        grantRole: string;
        includeChildren: boolean;
        effectiveFrom: string | null;
        effectiveTo: string | null;
        isActive: boolean;
        transferredFromGrantId: bigint | number | null;
        note: string | null;
        updatedBy: string | null;
        updatedAt: string;
      }>
    >`
      SELECT grantId, nodeId, targetType, RTRIM(targetKey) AS targetKey, targetLabel, grantRole,
             includeChildren,
             CONVERT(NVARCHAR(10), effectiveFrom, 23) AS effectiveFrom,
             CONVERT(NVARCHAR(10), effectiveTo, 23) AS effectiveTo,
             isActive, transferredFromGrantId, note, updatedBy,
             CONVERT(NVARCHAR(19), updatedAt, 120) AS updatedAt
      FROM dbo.DuksanPortal_HR_JobGrant
      ORDER BY isActive DESC, grantRole ASC, updatedAt DESC, grantId DESC
    `,
    db
      .$queryRaw<Array<{ categoryCode: string; cnt: number }>>`
        SELECT categoryCode, COUNT(*) AS cnt
        FROM dbo.DuksanPortal_WorkTask
        WHERE categoryCode IS NOT NULL
        GROUP BY categoryCode
      `
      .catch(() => []),
  ]);

  const levelConfigs: JobLevelConfigDto[] = [];
  for (let lv = 1; lv <= MAX_JOB_LEVEL; lv++) {
    const row = levelRows.find((r) => Number(r.levelNo) === lv);
    levelConfigs.push({
      levelNo: lv,
      levelName: row?.levelName?.trim() || DEFAULT_JOB_LEVEL_NAMES[lv] || `L${lv}`,
    });
  }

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

  const nodeById = new Map(nodes.map((n) => [n.nodeId, n]));

  const membersByTf = new Map<number, HrTfOrgDto["members"]>();
  for (const m of tfMemberRows) {
    const tfId = Number(m.tfId);
    const emp = empMap.get(m.userId.toLowerCase());
    const list = membersByTf.get(tfId) ?? [];
    list.push({
      userId: m.userId,
      userName: emp?.name ?? m.userId,
      deptName: emp?.deptName ?? "",
      positionName: emp?.positionName ?? "",
      memberRole: m.memberRole ?? "",
    });
    membersByTf.set(tfId, list);
  }

  const tfOrgs: HrTfOrgDto[] = tfRows.map((t) => {
    const tfId = Number(t.tfId);
    const leader = t.leaderUserId ? empMap.get(t.leaderUserId.trim().toLowerCase()) : undefined;
    return {
      tfId,
      tfCode: t.tfCode,
      tfName: t.tfName,
      description: t.description ?? "",
      leaderUserId: t.leaderUserId?.trim() || null,
      leaderName: leader?.name ?? t.leaderUserId ?? "",
      validFrom: t.validFrom,
      validTo: t.validTo,
      isActive: Boolean(t.isActive),
      members: membersByTf.get(tfId) ?? [],
    };
  });

  const grants: HrJobGrantDto[] = grantRows.map((g) => {
    const node = nodeById.get(Number(g.nodeId));
    return {
      grantId: Number(g.grantId),
      nodeId: Number(g.nodeId),
      nodePathNames: node?.pathNames || node?.nodeName || `#${g.nodeId}`,
      nodeLevelNo: node?.levelNo ?? 1,
      targetType: (g.targetType === "TF" || g.targetType === "USER" ? g.targetType : "DEPT") as HrJobGrantTargetType,
      targetKey: g.targetKey,
      targetLabel: g.targetLabel,
      grantRole: (g.grantRole === "OWNER" ? "OWNER" : "USE") as HrJobGrantRole,
      includeChildren: Boolean(g.includeChildren),
      effectiveFrom: g.effectiveFrom,
      effectiveTo: g.effectiveTo,
      isActive: Boolean(g.isActive),
      transferredFromGrantId: g.transferredFromGrantId === null ? null : Number(g.transferredFromGrantId),
      note: g.note ?? "",
      updatedBy: g.updatedBy ?? "",
      updatedAt: g.updatedAt,
    };
  });

  const taskUsageByCode: Record<string, number> = {};
  for (const u of usageRows) {
    if (u.categoryCode) taskUsageByCode[u.categoryCode] = Number(u.cnt);
  }

  return { levelConfigs, nodes, tfOrgs, grants, taskUsageByCode };
}

async function resolveTaxonomyContext() {
  const user = await requireAuthenticatedSession();
  const dbKey = normalizeDatabaseKey(user.database ?? "default");
  const db = getPrisma(dbKey);
  const userId = (user.userId || user.id || "").trim();

  await ensureHrInfrastructure(dbKey);
  await ensureHrTaxonomyInfrastructure(dbKey);

  const [permitted, hrMember, empAndDepts] = await Promise.all([
    loadUserPermittedMenus(user),
    db.userGroupAssignment.findFirst({
      where: { userId, group: { code: HR_GROUP_CODE } },
      select: { id: true },
    }),
    loadActiveEmployeesAndDepts(db),
  ]);

  const isHr = Boolean(hrMember);
  const isFullManager = isHr || permitted.isAdmin || userId.toLowerCase() === "admin";
  const state = await loadAllTaxonomyState(db, empAndDepts.employees);

  const meEmp = empAndDepts.employees.find((e) => sameUser(e.userId, userId));
  const today = todayIsoServer();
  const myTfIds = state.tfOrgs
    .filter(
      (tf) =>
        tf.isActive &&
        (!tf.validFrom || tf.validFrom <= today) &&
        (!tf.validTo || tf.validTo >= today) &&
        (sameUser(tf.leaderUserId, userId) || tf.members.some((m) => sameUser(m.userId, userId)))
    )
    .map((tf) => tf.tfId);

  const perm = resolveUserJobPermissions({
    nodes: state.nodes,
    grants: state.grants,
    userId,
    deptSeq: meEmp?.deptSeq ?? null,
    tfIds: myTfIds,
    isFullManager,
    todayIso: today,
  });

  const hasMenu = evaluateMenuAccess(
    permitted,
    [HR_TAXONOMY_PROGRAM_CODE, `PGM_${HR_TAXONOMY_PROGRAM_CODE}`],
    [HR_TAXONOMY_PROGRAM_PATH]
  );

  if (!isFullManager && !perm.isDelegatedOwner && !hasMenu) {
    throw new RbacAuthError(
      "직무 입력 설정 메뉴 접근 권한이 없습니다. 인사 담당자 또는 관리자에게 요청해 주세요.",
      403
    );
  }

  const displayName = meEmp?.name || user.name || userId;
  return {
    db,
    dbKey,
    userId,
    name: displayName,
    actor: `${displayName} (${userId})`.slice(0, 100),
    meEmp,
    isHr,
    isFullManager,
    perm,
    ...empAndDepts,
    ...state,
  };
}

/** 직무 입력 설정(HR_0000) 전체 보드 데이터 조회 */
export async function getHrTaxonomyBoard(): Promise<HrResult<{ board: HrTaxonomyBoardDto }>> {
  try {
    const ctx = await resolveTaxonomyContext();
    return {
      success: true,
      board: {
        me: {
          userId: ctx.userId,
          name: ctx.name,
          deptSeq: ctx.meEmp?.deptSeq ?? null,
          deptName: ctx.meEmp?.deptName ?? "",
          isFullManager: ctx.isFullManager,
          isHr: ctx.isHr,
          isDelegatedOwner: ctx.perm.isDelegatedOwner,
          editableNodeIds: [...ctx.perm.ownerManageableNodeIds],
        },
        levelConfigs: ctx.levelConfigs,
        nodes: ctx.nodes,
        departments: ctx.departments,
        tfOrgs: ctx.tfOrgs,
        employees: ctx.employees,
        grants: ctx.grants,
        taskUsageByCode: ctx.taskUsageByCode,
      },
    };
  } catch (err) {
    return toHrFailure(err, "직무 입력 설정 조회");
  }
}

async function generateUniqueNodeCode(db: Db, levelNo: number): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const suffix = `${Date.now().toString(36).toUpperCase().slice(-5)}${Math.random().toString(36).toUpperCase().slice(2, 5)}`;
    const candidate = `JOB_L${levelNo}_${suffix}`;
    const exists = await db.$queryRaw<Array<{ nodeId: bigint | number }>>`
      SELECT TOP 1 nodeId FROM dbo.DuksanPortal_HR_JobNode WHERE nodeCode = ${candidate}
    `;
    if (!exists[0]) return candidate;
  }
  throw new HrInputError("직무 코드를 자동 생성하지 못했습니다. 코드를 직접 입력해 주세요.");
}

/** 직무 노드(L1 ~ L10) 등록 또는 수정 */
export async function saveHrJobNode(input: {
  nodeId: number | null;
  parentId: number | null;
  nodeCode?: string;
  nodeName: string;
  description?: string;
  defaultDifficulty?: number | null;
  sortOrder?: number;
  isActive?: boolean;
}): Promise<HrResult<{ nodeId: number }>> {
  try {
    const ctx = await resolveTaxonomyContext();
    const nodeName = String(input?.nodeName ?? "").trim();
    if (!nodeName) throw new HrInputError("직무 명칭을 입력해 주세요.");
    if (nodeName.length > 120) throw new HrInputError("직무 명칭은 120자 이내로 입력해 주세요.");

    const description = String(input?.description ?? "").trim().slice(0, 1000);
    const sortOrder = Number.isFinite(Number(input?.sortOrder)) ? Math.trunc(Number(input.sortOrder)) : 1;
    const isActive = input?.isActive !== false;
    const diffRaw = input?.defaultDifficulty;
    const defaultDifficulty =
      diffRaw === null || diffRaw === undefined
        ? null
        : Number.isInteger(diffRaw) && diffRaw >= 1 && diffRaw <= 5
          ? diffRaw
          : null;

    const parentId = input?.parentId === null || input?.parentId === undefined ? null : Number(input.parentId);
    const parentNode = parentId !== null ? ctx.nodes.find((n) => n.nodeId === parentId) : null;
    if (parentId !== null && !parentNode) {
      throw new HrInputError("상위 직무 노드를 찾을 수 없습니다. 새로고침 후 다시 시도해 주세요.");
    }

    const levelNo = parentNode ? parentNode.levelNo + 1 : 1;
    if (levelNo > MAX_JOB_LEVEL) {
      throw new HrInputError(`직무 계층은 최대 L${MAX_JOB_LEVEL}(10단계)까지만 확장할 수 있습니다.`);
    }

    // 권한 검사: L1 생성은 총괄 관리자(HR/Admin)만 가능, 하위(L2~L10) 생성/수정은 직무 오너도 가능
    if (input.nodeId === null) {
      if (parentId === null && !ctx.isFullManager) {
        throw new HrInputError("최상위 L1(업무) 직무 신설은 인사 담당자만 수행할 수 있습니다.");
      }
      if (parentId !== null && !ctx.isFullManager && !ctx.perm.ownerManageableNodeIds.has(parentId)) {
        throw new HrInputError("위임받은 직무 범위 안에서만 하위 직무를 추가할 수 있습니다.");
      }
    } else {
      const existing = ctx.nodes.find((n) => n.nodeId === Number(input.nodeId));
      if (!existing) throw new HrInputError("수정할 직무를 찾을 수 없습니다.");
      if (!ctx.isFullManager && !ctx.perm.ownerManageableNodeIds.has(existing.nodeId)) {
        throw new HrInputError("해당 직무를 수정할 권한이 없습니다.");
      }
      if (parentId !== existing.parentId) {
        if (!ctx.isFullManager && (parentId === null || !ctx.perm.ownerManageableNodeIds.has(parentId))) {
          throw new HrInputError("위임받지 않은 상위 직무로 이동할 수 없습니다.");
        }
        // 순환 참조 방지
        const chains = buildNodeChainMap(ctx.nodes);
        const targetParentChain = parentId !== null ? (chains.get(parentId)?.ids ?? []) : [];
        if (targetParentChain.includes(existing.nodeId)) {
          throw new HrInputError("자기 자신이나 자신의 하위 직무 아래로 이동할 수 없습니다.");
        }
        // 하위 최대 깊이 합산이 L10을 넘는지 검사
        const maxDescendantOffset = ctx.nodes
          .filter((n) => (chains.get(n.nodeId)?.ids ?? []).includes(existing.nodeId))
          .reduce((mx, n) => Math.max(mx, n.levelNo - existing.levelNo), 0);
        if (levelNo + maxDescendantOffset > MAX_JOB_LEVEL) {
          throw new HrInputError(`이동 시 하위 직무 깊이가 최대 L${MAX_JOB_LEVEL}을 초과합니다.`);
        }
      }
    }

    // 같은 부모 아래 동일 명칭 중복 방지
    const dupSibling = ctx.nodes.find(
      (n) =>
        n.parentId === parentId &&
        n.nodeId !== (input.nodeId ?? -1) &&
        n.nodeName.trim().toLowerCase() === nodeName.toLowerCase()
    );
    if (dupSibling) {
      throw new HrInputError(`같은 상위 직무 아래에 '${nodeName}' 항목이 이미 존재합니다.`);
    }

    let savedNodeId: number;
    if (input.nodeId === null) {
      const requestedCode = String(input?.nodeCode ?? "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, "")
        .slice(0, 50);
      const nodeCode = requestedCode || (await generateUniqueNodeCode(ctx.db, levelNo));

      if (ctx.nodes.some((n) => n.nodeCode.toLowerCase() === nodeCode.toLowerCase())) {
        throw new HrInputError(`직무 코드 '${nodeCode}'는 이미 사용 중입니다.`);
      }

      const inserted = await ctx.db.$queryRaw<Array<{ nodeId: bigint | number }>>`
        INSERT INTO dbo.DuksanPortal_HR_JobNode
          (parentId, levelNo, nodeCode, nodeName, description, defaultDifficulty, sortOrder, isActive, createdBy, updatedBy)
        OUTPUT INSERTED.nodeId
        VALUES
          (${parentId}, ${levelNo}, ${nodeCode}, ${nodeName}, ${description || null}, ${defaultDifficulty},
           ${sortOrder}, ${isActive ? 1 : 0}, ${ctx.actor}, ${ctx.actor})
      `;
      savedNodeId = Number(inserted[0].nodeId);
      await rebuildAllJobNodePaths(ctx.db);
      await writeTaxonomyAudit(ctx.db, {
        target: "직무체계",
        targetId: savedNodeId,
        action: `L${levelNo} 직무 등록`,
        detail: `${parentNode ? `${parentNode.pathNames} > ` : ""}${nodeName} (${nodeCode})`,
        actor: ctx.actor,
      });
    } else {
      savedNodeId = Number(input.nodeId);
      await ctx.db.$executeRaw`
        UPDATE dbo.DuksanPortal_HR_JobNode
        SET parentId = ${parentId},
            levelNo = ${levelNo},
            nodeName = ${nodeName},
            description = ${description || null},
            defaultDifficulty = ${defaultDifficulty},
            sortOrder = ${sortOrder},
            isActive = ${isActive ? 1 : 0},
            updatedBy = ${ctx.actor},
            updatedAt = GETDATE()
        WHERE nodeId = ${savedNodeId}
      `;
      await rebuildAllJobNodePaths(ctx.db);
      await writeTaxonomyAudit(ctx.db, {
        target: "직무체계",
        targetId: savedNodeId,
        action: `L${levelNo} 직무 수정`,
        detail: `${nodeName}${isActive ? "" : " (사용안함)"}`,
        actor: ctx.actor,
      });
    }

    return { success: true, nodeId: savedNodeId };
  } catch (err) {
    return toHrFailure(err, "직무 저장");
  }
}

/** 직무 노드 삭제 (하위 노드나 실제 업무일지 기록이 있으면 보호 안내) */
export async function deleteHrJobNode(input: { nodeId: number }): Promise<HrResult<object>> {
  try {
    const ctx = await resolveTaxonomyContext();
    const targetId = Number(input?.nodeId);
    const node = ctx.nodes.find((n) => n.nodeId === targetId);
    if (!node) throw new HrInputError("삭제할 직무를 찾을 수 없습니다.");

    if (node.levelNo === 1 && !ctx.isFullManager) {
      throw new HrInputError("최상위 L1 직무 삭제는 인사 담당자만 수행할 수 있습니다.");
    }
    if (!ctx.isFullManager && !ctx.perm.ownerManageableNodeIds.has(targetId)) {
      throw new HrInputError("해당 직무를 삭제할 권한이 없습니다.");
    }

    if (ctx.nodes.some((n) => n.parentId === targetId)) {
      throw new HrInputError("하위 직무가 달려 있어 바로 삭제할 수 없습니다. 하위 직무를 먼저 정리하거나 '사용 안 함'으로 전환해 주세요.");
    }

    const usedCount = ctx.taskUsageByCode[node.nodeCode] ?? 0;
    if (usedCount > 0) {
      throw new HrInputError(
        `이미 작성된 업무일지 ${usedCount}건에서 이 직무('${node.nodeName}')를 참조하고 있습니다. 과거 이력 보존을 위해 삭제 대신 '사용 안 함'으로 전환해 주세요.`
      );
    }

    await ctx.db.$executeRaw`DELETE FROM dbo.DuksanPortal_HR_JobGrant WHERE nodeId = ${targetId}`;
    await ctx.db.$executeRaw`DELETE FROM dbo.DuksanPortal_HR_JobNode WHERE nodeId = ${targetId}`;
    await writeTaxonomyAudit(ctx.db, {
      target: "직무체계",
      targetId,
      action: "직무 삭제",
      detail: `${node.pathNames} (${node.nodeCode})`,
      actor: ctx.actor,
    });
    return { success: true };
  } catch (err) {
    return toHrFailure(err, "직무 삭제");
  }
}

/** 엑셀 붙여넣기로 L1 ~ L10 다단계 직무 및 직무 설명 일괄 등록/갱신 */
export async function importHrJobNodesPaste(input: {
  rawText: string;
  levelColumnCount: number;
}): Promise<HrResult<{ createdCount: number; updatedCount: number }>> {
  try {
    const ctx = await resolveTaxonomyContext();
    const rows = parseTaxonomyPasteRows(input?.rawText ?? "", input?.levelColumnCount ?? 3);
    if (rows.length === 0) {
      throw new HrInputError("붙여넣은 내용에서 직무 행을 찾지 못했습니다. 탭으로 구분된 표를 붙여넣어 주세요.");
    }
    if (rows.length > 500) {
      throw new HrInputError("한 번에 최대 500행까지 일괄 등록할 수 있습니다.");
    }

    const liveNodes = [...ctx.nodes];
    let createdCount = 0;
    let updatedCount = 0;

    for (const row of rows) {
      let parentId: number | null = null;
      for (let i = 0; i < row.levels.length; i++) {
        const levelNo = i + 1;
        if (levelNo > MAX_JOB_LEVEL) break;
        const name = row.levels[i].trim().slice(0, 120);
        const isLast = i === row.levels.length - 1;
        const desc = isLast ? row.description.slice(0, 1000) : "";

        const found = liveNodes.find(
          (n) => n.parentId === parentId && n.nodeName.trim().toLowerCase() === name.toLowerCase()
        );

        if (found) {
          if (isLast && desc && desc !== found.description) {
            if (!ctx.isFullManager && !ctx.perm.ownerManageableNodeIds.has(found.nodeId)) {
              throw new HrInputError(`'${found.pathNames || found.nodeName}' 직무를 수정할 권한이 없습니다.`);
            }
            await ctx.db.$executeRaw`
              UPDATE dbo.DuksanPortal_HR_JobNode
              SET description = ${desc}, updatedBy = ${ctx.actor}, updatedAt = GETDATE()
              WHERE nodeId = ${found.nodeId}
            `;
            found.description = desc;
            updatedCount++;
          }
          parentId = found.nodeId;
        } else {
          if (parentId === null && !ctx.isFullManager) {
            throw new HrInputError(`새 L1 직무('${name}') 생성은 인사 담당자만 가능합니다.`);
          }
          if (parentId !== null && !ctx.isFullManager && !ctx.perm.ownerManageableNodeIds.has(parentId)) {
            throw new HrInputError(`위임받지 않은 상위 직무 아래에 '${name}' 항목을 추가할 수 없습니다.`);
          }
          const siblingCount = liveNodes.filter((n) => n.parentId === parentId).length;
          const nodeCode = await generateUniqueNodeCode(ctx.db, levelNo);
          const currentParentId: number | null = parentId;
          const inserted: Array<{ nodeId: bigint | number }> = await ctx.db.$queryRaw<
            Array<{ nodeId: bigint | number }>
          >`
            INSERT INTO dbo.DuksanPortal_HR_JobNode
              (parentId, levelNo, nodeCode, nodeName, description, sortOrder, isActive, createdBy, updatedBy)
            OUTPUT INSERTED.nodeId
            VALUES
              (${currentParentId}, ${levelNo}, ${nodeCode}, ${name}, ${desc || null}, ${siblingCount + 1}, 1, ${ctx.actor}, ${ctx.actor})
          `;
          const newNodeId: number = Number(inserted[0].nodeId);
          liveNodes.push({
            nodeId: newNodeId,
            parentId,
            levelNo,
            nodeCode,
            nodeName: name,
            description: desc,
            pathIds: "/",
            pathNames: name,
            defaultDifficulty: null,
            sortOrder: siblingCount + 1,
            isActive: true,
          });
          if (ctx.isFullManager || (parentId !== null && ctx.perm.ownerManageableNodeIds.has(parentId))) {
            ctx.perm.ownerManageableNodeIds.add(newNodeId);
          }
          parentId = newNodeId;
          createdCount++;
        }
      }
    }

    await rebuildAllJobNodePaths(ctx.db);
    await writeTaxonomyAudit(ctx.db, {
      target: "직무체계",
      targetId: "BULK",
      action: "엑셀 일괄 등록",
      detail: `신규 ${createdCount}건, 설명 갱신 ${updatedCount}건`,
      actor: ctx.actor,
    });

    return { success: true, createdCount, updatedCount };
  } catch (err) {
    return toHrFailure(err, "직무 일괄 등록");
  }
}

/** 레벨 명칭 설정 (L1 ~ L10) 저장 — 인사 담당/관리자 전용 */
export async function saveHrJobLevelConfigs(input: {
  configs: JobLevelConfigDto[];
}): Promise<HrResult<object>> {
  try {
    const ctx = await resolveTaxonomyContext();
    if (!ctx.isFullManager) {
      throw new HrInputError("레벨 명칭(L1~L10) 변경은 인사 담당자만 수행할 수 있습니다.");
    }
    const list = Array.isArray(input?.configs) ? input.configs : [];
    for (const item of list) {
      const lv = Number(item.levelNo);
      if (!Number.isInteger(lv) || lv < 1 || lv > MAX_JOB_LEVEL) continue;
      const name = String(item.levelName ?? "").trim().slice(0, 40) || DEFAULT_JOB_LEVEL_NAMES[lv] || `L${lv}`;
      await ctx.db.$executeRaw`
        IF EXISTS (SELECT 1 FROM dbo.DuksanPortal_HR_JobLevelConfig WHERE levelNo = ${lv})
          UPDATE dbo.DuksanPortal_HR_JobLevelConfig SET levelName = ${name}, updatedBy = ${ctx.actor}, updatedAt = GETDATE() WHERE levelNo = ${lv}
        ELSE
          INSERT INTO dbo.DuksanPortal_HR_JobLevelConfig (levelNo, levelName, updatedBy) VALUES (${lv}, ${name}, ${ctx.actor})
      `;
    }
    await writeTaxonomyAudit(ctx.db, {
      target: "직무레벨",
      targetId: "L1-L10",
      action: "레벨 명칭 수정",
      actor: ctx.actor,
    });
    return { success: true };
  } catch (err) {
    return toHrFailure(err, "레벨 명칭 저장");
  }
}

/** 사내 TF · 프로젝트 가상조직 생성 및 구성원 저장 (인사 담당/관리자 전용) */
export async function saveHrTfOrg(input: {
  tfId: number | null;
  tfName: string;
  description?: string;
  leaderUserId?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
  isActive?: boolean;
  memberUserIds: string[];
}): Promise<HrResult<{ tfId: number }>> {
  try {
    const ctx = await resolveTaxonomyContext();
    if (!ctx.isFullManager) {
      throw new HrInputError("사내 TF·프로젝트 조직 생성 및 변경은 인사 담당자만 수행할 수 있습니다.");
    }

    const tfName = String(input?.tfName ?? "").trim().slice(0, 120);
    if (!tfName) throw new HrInputError("TF / 프로젝트 조직명을 입력해 주세요.");
    const description = String(input?.description ?? "").trim().slice(0, 500);
    const leaderUserId = input?.leaderUserId?.trim() || null;
    const validFrom = input?.validFrom && isIsoDate(input.validFrom) ? input.validFrom : null;
    const validTo = input?.validTo && isIsoDate(input.validTo) ? input.validTo : null;
    if (validFrom && validTo && validFrom > validTo) {
      throw new HrInputError("TF 운영 시작일이 종료일보다 늦을 수 없습니다.");
    }
    const isActive = input?.isActive !== false;

    const cleanMembers = [
      ...new Set(
        [...(leaderUserId ? [leaderUserId] : []), ...(input?.memberUserIds ?? [])]
          .map((u) => String(u ?? "").trim())
          .filter(Boolean)
      ),
    ];

    let savedTfId: number;
    if (input.tfId === null) {
      const tfCode = `TF_${Date.now().toString(36).toUpperCase()}`;
      const inserted = await ctx.db.$queryRaw<Array<{ tfId: bigint | number }>>`
        INSERT INTO dbo.DuksanPortal_HR_JobTfOrg
          (tfCode, tfName, description, leaderUserId, validFrom, validTo, isActive, createdBy, updatedBy)
        OUTPUT INSERTED.tfId
        VALUES
          (${tfCode}, ${tfName}, ${description || null}, ${leaderUserId},
           CAST(${validFrom} AS DATE), CAST(${validTo} AS DATE), ${isActive ? 1 : 0}, ${ctx.actor}, ${ctx.actor})
      `;
      savedTfId = Number(inserted[0].tfId);
    } else {
      savedTfId = Number(input.tfId);
      await ctx.db.$executeRaw`
        UPDATE dbo.DuksanPortal_HR_JobTfOrg
        SET tfName = ${tfName},
            description = ${description || null},
            leaderUserId = ${leaderUserId},
            validFrom = CAST(${validFrom} AS DATE),
            validTo = CAST(${validTo} AS DATE),
            isActive = ${isActive ? 1 : 0},
            updatedBy = ${ctx.actor},
            updatedAt = GETDATE()
        WHERE tfId = ${savedTfId}
      `;
    }

    await ctx.db.$executeRaw`DELETE FROM dbo.DuksanPortal_HR_JobTfMember WHERE tfId = ${savedTfId}`;
    for (const uid of cleanMembers) {
      const roleLabel = leaderUserId && sameUser(uid, leaderUserId) ? "TF장" : "TF원";
      await ctx.db.$executeRaw`
        INSERT INTO dbo.DuksanPortal_HR_JobTfMember (tfId, userId, memberRole)
        VALUES (${savedTfId}, ${uid}, ${roleLabel})
      `;
    }

    await writeTaxonomyAudit(ctx.db, {
      target: "TF조직",
      targetId: savedTfId,
      action: input.tfId === null ? "TF 신설" : "TF 수정",
      detail: `${tfName} (인원 ${cleanMembers.length}명)`,
      actor: ctx.actor,
    });

    return { success: true, tfId: savedTfId };
  } catch (err) {
    return toHrFailure(err, "TF 조직 저장");
  }
}

function resolveTargetLabel(
  ctx: Awaited<ReturnType<typeof resolveTaxonomyContext>>,
  targetType: HrJobGrantTargetType,
  targetKey: string
): string {
  if (targetType === "DEPT") {
    const dept = ctx.departments.find((d) => String(d.deptSeq) === targetKey);
    if (!dept) throw new HrInputError("선택한 부서를 찾을 수 없습니다.");
    return dept.deptName;
  }
  if (targetType === "TF") {
    const tf = ctx.tfOrgs.find((t) => String(t.tfId) === targetKey);
    if (!tf) throw new HrInputError("선택한 TF 조직을 찾을 수 없습니다.");
    return `[TF] ${tf.tfName}`;
  }
  const emp = ctx.employees.find((e) => sameUser(e.userId, targetKey));
  if (!emp) throw new HrInputError("선택한 사원을 찾을 수 없습니다.");
  return `${emp.name} (${emp.deptName || emp.userId})`;
}

/** 부서(DEPT) · TF · 개인(USER)에게 직무 사용(USE) 또는 직무 오너(OWNER) 권한 부여 */
export async function saveHrJobGrant(input: {
  nodeIds: number[];
  targetType: HrJobGrantTargetType;
  targetKey: string;
  grantRole: HrJobGrantRole;
  includeChildren?: boolean;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  note?: string;
}): Promise<HrResult<{ appliedCount: number }>> {
  try {
    const ctx = await resolveTaxonomyContext();
    const nodeIds = [...new Set((input?.nodeIds ?? []).map(Number).filter(Number.isSafeInteger))];
    if (nodeIds.length === 0) throw new HrInputError("권한을 부여할 직무를 하나 이상 선택해 주세요.");

    const targetType = input.targetType;
    if (!["DEPT", "TF", "USER"].includes(targetType)) throw new HrInputError("권한 대상 유형을 확인해 주세요.");
    const targetKey = String(input.targetKey ?? "").trim();
    if (!targetKey) throw new HrInputError("권한을 부여할 부서, TF 또는 담당자를 선택해 주세요.");

    const grantRole: HrJobGrantRole = input.grantRole === "OWNER" ? "OWNER" : "USE";
    if (grantRole === "OWNER" && !ctx.isFullManager) {
      throw new HrInputError("직무 오너(위임 관리자) 지정은 인사 담당자만 수행할 수 있습니다.");
    }

    for (const nid of nodeIds) {
      const exists = ctx.nodes.find((n) => n.nodeId === nid);
      if (!exists) throw new HrInputError("존재하지 않는 직무가 포함되어 있습니다.");
      if (!ctx.isFullManager && !ctx.perm.ownerManageableNodeIds.has(nid)) {
        throw new HrInputError(`'${exists.pathNames}' 직무의 권한을 부여할 수 있는 오너 권한이 없습니다.`);
      }
    }

    const targetLabel = resolveTargetLabel(ctx, targetType, targetKey);
    const includeChildren = input.includeChildren !== false;
    const effectiveFrom = input.effectiveFrom && isIsoDate(input.effectiveFrom) ? input.effectiveFrom : todayIsoServer();
    const effectiveTo = input.effectiveTo && isIsoDate(input.effectiveTo) ? input.effectiveTo : null;
    if (effectiveFrom && effectiveTo && effectiveFrom > effectiveTo) {
      throw new HrInputError("권한 시작일이 종료일보다 늦을 수 없습니다.");
    }
    const note = String(input.note ?? "").trim().slice(0, 500);

    let appliedCount = 0;
    for (const nid of nodeIds) {
      const existing = await ctx.db.$queryRaw<Array<{ grantId: bigint | number }>>`
        SELECT TOP 1 grantId
        FROM dbo.DuksanPortal_HR_JobGrant
        WHERE nodeId = ${nid}
          AND targetType = ${targetType}
          AND LOWER(targetKey) = LOWER(${targetKey})
          AND grantRole = ${grantRole}
          AND isActive = 1
      `;
      if (existing[0]) {
        await ctx.db.$executeRaw`
          UPDATE dbo.DuksanPortal_HR_JobGrant
          SET targetLabel = ${targetLabel},
              includeChildren = ${includeChildren ? 1 : 0},
              effectiveFrom = CAST(${effectiveFrom} AS DATE),
              effectiveTo = CAST(${effectiveTo} AS DATE),
              note = ${note || null},
              updatedBy = ${ctx.actor},
              updatedAt = GETDATE()
          WHERE grantId = ${Number(existing[0].grantId)}
        `;
      } else {
        await ctx.db.$executeRaw`
          INSERT INTO dbo.DuksanPortal_HR_JobGrant
            (nodeId, targetType, targetKey, targetLabel, grantRole, includeChildren, effectiveFrom, effectiveTo, isActive, note, createdBy, updatedBy)
          VALUES
            (${nid}, ${targetType}, ${targetKey}, ${targetLabel}, ${grantRole}, ${includeChildren ? 1 : 0},
             CAST(${effectiveFrom} AS DATE), CAST(${effectiveTo} AS DATE), 1, ${note || null}, ${ctx.actor}, ${ctx.actor})
        `;
      }
      appliedCount++;
    }

    if (grantRole === "OWNER" && targetType === "USER") {
      await syncOwnerMenuPermission(ctx.db, ctx.dbKey, targetKey);
    }

    await writeTaxonomyAudit(ctx.db, {
      target: "직무권한",
      targetId: `${targetType}:${targetKey}`,
      action: grantRole === "OWNER" ? "직무 오너 위임" : "직무 사용권한 부여",
      detail: `${targetLabel} ➔ 직무 ${appliedCount}건${note ? ` (${note})` : ""}`,
      actor: ctx.actor,
    });

    return { success: true, appliedCount };
  } catch (err) {
    return toHrFailure(err, "직무 권한 부여");
  }
}

/** 부여된 직무 권한 회수(종료 처리) */
export async function revokeHrJobGrant(input: { grantId: number }): Promise<HrResult<object>> {
  try {
    const ctx = await resolveTaxonomyContext();
    const grantId = Number(input?.grantId);
    const grant = ctx.grants.find((g) => g.grantId === grantId);
    if (!grant) throw new HrInputError("회수할 권한 내역을 찾을 수 없습니다.");

    if (grant.grantRole === "OWNER" && !ctx.isFullManager) {
      throw new HrInputError("직무 오너 권한 해제는 인사 담당자만 수행할 수 있습니다.");
    }
    if (!ctx.isFullManager && !ctx.perm.ownerManageableNodeIds.has(grant.nodeId)) {
      throw new HrInputError("해당 직무 권한을 회수할 권한이 없습니다.");
    }

    const today = todayIsoServer();
    await ctx.db.$executeRaw`
      UPDATE dbo.DuksanPortal_HR_JobGrant
      SET isActive = 0,
          effectiveTo = COALESCE(effectiveTo, CAST(${today} AS DATE)),
          updatedBy = ${ctx.actor},
          updatedAt = GETDATE()
      WHERE grantId = ${grantId}
    `;

    if (grant.grantRole === "OWNER" && grant.targetType === "USER") {
      await syncOwnerMenuPermission(ctx.db, ctx.dbKey, grant.targetKey);
    }

    await writeTaxonomyAudit(ctx.db, {
      target: "직무권한",
      targetId: grantId,
      action: "직무 권한 회수",
      detail: `${grant.targetLabel} - ${grant.nodePathNames} (${grant.grantRole})`,
      actor: ctx.actor,
    });

    return { success: true };
  } catch (err) {
    return toHrFailure(err, "직무 권한 회수");
  }
}

/**
 * 부서 신설 · 조직개편 · TF 발족 시 직무 권한 이관(TRANSFER) 또는 복사(COPY)
 * - TRANSFER: 원본 부서/TF/담당자의 선택된 직무 권한을 기준일자로 종료(이력 보존)하고 대상 부서/TF/담당자에게 즉시 이관
 * - COPY: 원본 권한을 유지한 채 신설 TF/부서에 동일 직무 권한을 복제 부여
 */
export async function transferOrCopyHrJobGrants(input: {
  mode: "TRANSFER" | "COPY";
  grantIds: number[];
  toTargetType: HrJobGrantTargetType;
  toTargetKey: string;
  effectiveDate?: string | null;
  reason?: string;
}): Promise<HrResult<{ processedCount: number }>> {
  try {
    const ctx = await resolveTaxonomyContext();
    const mode = input?.mode === "COPY" ? "COPY" : "TRANSFER";
    const grantIds = [...new Set((input?.grantIds ?? []).map(Number).filter(Number.isSafeInteger))];
    if (grantIds.length === 0) throw new HrInputError("이관하거나 복사할 권한 항목을 하나 이상 선택해 주세요.");

    const toTargetType = input.toTargetType;
    const toTargetKey = String(input.toTargetKey ?? "").trim();
    if (!["DEPT", "TF", "USER"].includes(toTargetType) || !toTargetKey) {
      throw new HrInputError("권한을 넘겨받을 대상 부서·TF·담당자를 선택해 주세요.");
    }

    const toTargetLabel = resolveTargetLabel(ctx, toTargetType, toTargetKey);
    const effectiveDate = input.effectiveDate && isIsoDate(input.effectiveDate) ? input.effectiveDate : todayIsoServer();
    const reason = String(input.reason ?? "").trim().slice(0, 400);

    const sourceGrants = grantIds
      .map((id) => ctx.grants.find((g) => g.grantId === id && g.isActive))
      .filter((g): g is HrJobGrantDto => Boolean(g));

    if (sourceGrants.length === 0) {
      throw new HrInputError("선택한 권한이 이미 종료되었거나 존재하지 않습니다.");
    }

    for (const g of sourceGrants) {
      if (g.targetType === toTargetType && sameUser(g.targetKey, toTargetKey)) {
        throw new HrInputError("원본 대상과 이관 받을 대상이 같습니다. 다른 부서·TF·담당자를 선택해 주세요.");
      }
      if (g.grantRole === "OWNER" && !ctx.isFullManager) {
        throw new HrInputError("직무 오너 권한의 이관은 인사 담당자만 수행할 수 있습니다.");
      }
      if (!ctx.isFullManager && !ctx.perm.ownerManageableNodeIds.has(g.nodeId)) {
        throw new HrInputError(`'${g.nodePathNames}' 직무를 이관할 오너 권한이 없습니다.`);
      }
    }

    let processedCount = 0;
    const notePrefix = mode === "TRANSFER" ? "[권한이관]" : "[권한복사]";

    await ctx.db.$transaction(async (tx) => {
      for (const src of sourceGrants) {
        const transferNote = `${notePrefix} ${src.targetLabel} ➔ ${toTargetLabel}${reason ? ` | ${reason}` : ""}`.slice(0, 500);

        if (mode === "TRANSFER") {
          await tx.$executeRaw`
            UPDATE dbo.DuksanPortal_HR_JobGrant
            SET isActive = 0,
                effectiveTo = CAST(${effectiveDate} AS DATE),
                note = ${`${src.note ? `${src.note} / ` : ""}[${effectiveDate} ${toTargetLabel}로 이관됨]`.slice(0, 500)},
                updatedBy = ${ctx.actor},
                updatedAt = GETDATE()
            WHERE grantId = ${src.grantId}
          `;
        }

        const existingDest = await tx.$queryRaw<Array<{ grantId: bigint | number }>>`
          SELECT TOP 1 grantId
          FROM dbo.DuksanPortal_HR_JobGrant
          WHERE nodeId = ${src.nodeId}
            AND targetType = ${toTargetType}
            AND LOWER(targetKey) = LOWER(${toTargetKey})
            AND grantRole = ${src.grantRole}
            AND isActive = 1
        `;
        if (existingDest[0]) {
          await tx.$executeRaw`
            UPDATE dbo.DuksanPortal_HR_JobGrant
            SET includeChildren = ${src.includeChildren || true ? 1 : 0},
                transferredFromGrantId = ${src.grantId},
                note = ${transferNote},
                updatedBy = ${ctx.actor},
                updatedAt = GETDATE()
            WHERE grantId = ${Number(existingDest[0].grantId)}
          `;
        } else {
          await tx.$executeRaw`
            INSERT INTO dbo.DuksanPortal_HR_JobGrant
              (nodeId, targetType, targetKey, targetLabel, grantRole, includeChildren, effectiveFrom, isActive, transferredFromGrantId, note, createdBy, updatedBy)
            VALUES
              (${src.nodeId}, ${toTargetType}, ${toTargetKey}, ${toTargetLabel}, ${src.grantRole}, ${src.includeChildren ? 1 : 0},
               CAST(${effectiveDate} AS DATE), 1, ${src.grantId}, ${transferNote}, ${ctx.actor}, ${ctx.actor})
          `;
        }
        processedCount++;
      }

      await tx.$executeRaw`
        INSERT INTO dbo.DuksanPortal_HR_ChangeLog (target, targetId, action, detail, actor)
        VALUES (
          N'직무이관',
          ${`${toTargetType}:${toTargetKey}`.slice(0, 120)},
          ${mode === "TRANSFER" ? "부서·TF 직무권한 이관" : "부서·TF 직무권한 복사"},
          ${`${sourceGrants[0].targetLabel} 등 ➔ ${toTargetLabel} (${processedCount}건)${reason ? ` / 사유: ${reason}` : ""}`.slice(0, 1000)},
          ${ctx.actor}
        )
      `;
    });

    // OWNER 권한이 개인에게 이관/회수된 경우 메뉴 권한 동기화
    if (toTargetType === "USER" && sourceGrants.some((g) => g.grantRole === "OWNER")) {
      await syncOwnerMenuPermission(ctx.db, ctx.dbKey, toTargetKey);
    }
    for (const src of sourceGrants) {
      if (mode === "TRANSFER" && src.targetType === "USER" && src.grantRole === "OWNER") {
        await syncOwnerMenuPermission(ctx.db, ctx.dbKey, src.targetKey);
      }
    }

    return { success: true, processedCount };
  } catch (err) {
    return toHrFailure(err, "직무 권한 이관/복사");
  }
}
