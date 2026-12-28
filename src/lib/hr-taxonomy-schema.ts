/**
 * 직무 입력 설정 · 부서/TF 권한 위임 및 이관 (HR_0000):
 * - 테이블 5종 생성 보장
 * - 기존 시스템 정의 코드(SysCodeMajor / SysCodeMinor)의 '업무일지 구분'(WORKLOG, WL_*)을
 *   HR_JobNode(L1 → L2 → L3) 트리로 100% 무손실 자동 이관 후 시스템 정의 코드에서 삭제
 * - 인사관리 메뉴에서 '직무 입력 설정(HR_0000)'을 '직무조사 · 인사평가(HR_0001)' 바로 위에 배치
 */

import { getPrisma } from "@/lib/db";
import { normalizeDatabaseKey } from "@/lib/db-config";
import { HR_GROUP_CODE } from "@/lib/hr-schema";
import {
  buildNodeChainMap,
  DEFAULT_JOB_LEVEL_NAMES,
  MAX_JOB_LEVEL,
  type HrJobNodeDto,
} from "@/lib/hr-taxonomy";
import { IT_TEAM_GROUP_CODE } from "@/lib/it-asset-auth";
import { invalidateRbacCache } from "@/lib/rbac-server";
import { WORKLOG_CATEGORY_SEED, worklogCategoryCode } from "@/lib/worklog-schema";

export const HR_TAXONOMY_PROGRAM_CODE = "HR_0000";
export const HR_TAXONOMY_PROGRAM_PATH = "/user-dashboard/hr/hr-0000";

type Db = ReturnType<typeof getPrisma>;

const TAXONOMY_TABLE_DDL: readonly string[] = [
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobLevelConfig', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobLevelConfig (
        [levelNo]   TINYINT       NOT NULL,
        [levelName] NVARCHAR(40)  NOT NULL,
        [updatedBy] NVARCHAR(100) NULL,
        [updatedAt] DATETIME2(7)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobLevelConfig_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobLevelConfig PRIMARY KEY CLUSTERED ([levelNo] ASC),
        CONSTRAINT CK_DuksanPortal_HR_JobLevelConfig_Range CHECK ([levelNo] BETWEEN 1 AND 10)
    );
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobNode', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobNode (
        [nodeId]            BIGINT IDENTITY(1,1) NOT NULL,
        [parentId]          BIGINT         NULL,
        [levelNo]           TINYINT        NOT NULL,
        [nodeCode]          NVARCHAR(50)   NOT NULL,
        [nodeName]          NVARCHAR(120)  NOT NULL,
        [description]       NVARCHAR(1000) NULL,
        [pathIds]           NVARCHAR(300)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_PathIds DEFAULT (N'/'),
        [pathNames]         NVARCHAR(1000) NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_PathNames DEFAULT (N''),
        [defaultDifficulty] TINYINT        NULL,
        [sortOrder]         INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_Sort DEFAULT (1),
        [isActive]          BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_Active DEFAULT (1),
        [createdBy]         NVARCHAR(100)  NULL,
        [updatedBy]         NVARCHAR(100)  NULL,
        [createdAt]         DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_Created DEFAULT (GETDATE()),
        [updatedAt]         DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobNode PRIMARY KEY CLUSTERED ([nodeId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobNode_Code UNIQUE ([nodeCode] ASC),
        CONSTRAINT CK_DuksanPortal_HR_JobNode_Level CHECK ([levelNo] BETWEEN 1 AND 10),
        CONSTRAINT FK_DuksanPortal_HR_JobNode_Parent FOREIGN KEY ([parentId])
            REFERENCES dbo.DuksanPortal_HR_JobNode ([nodeId])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobNode_Parent
        ON dbo.DuksanPortal_HR_JobNode ([parentId] ASC, [sortOrder] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobNode_Path
        ON dbo.DuksanPortal_HR_JobNode ([pathIds] ASC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobTfOrg', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobTfOrg (
        [tfId]         BIGINT IDENTITY(1,1) NOT NULL,
        [tfCode]       NVARCHAR(40)   NOT NULL,
        [tfName]       NVARCHAR(120)  NOT NULL,
        [description]  NVARCHAR(500)  NULL,
        [leaderUserId] NVARCHAR(100)  NULL,
        [validFrom]    DATE           NULL,
        [validTo]      DATE           NULL,
        [isActive]     BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobTfOrg_Active DEFAULT (1),
        [createdBy]    NVARCHAR(100)  NULL,
        [updatedBy]    NVARCHAR(100)  NULL,
        [createdAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobTfOrg_Created DEFAULT (GETDATE()),
        [updatedAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobTfOrg_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobTfOrg PRIMARY KEY CLUSTERED ([tfId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobTfOrg_Code UNIQUE ([tfCode] ASC)
    );
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobTfMember', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobTfMember (
        [id]         BIGINT IDENTITY(1,1) NOT NULL,
        [tfId]       BIGINT         NOT NULL,
        [userId]     NVARCHAR(100)  NOT NULL,
        [memberRole] NVARCHAR(60)   NULL,
        [createdAt]  DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobTfMember_Created DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobTfMember PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobTfMember UNIQUE ([tfId] ASC, [userId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobTfMember_Tf FOREIGN KEY ([tfId])
            REFERENCES dbo.DuksanPortal_HR_JobTfOrg ([tfId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobTfMember_User
        ON dbo.DuksanPortal_HR_JobTfMember ([userId] ASC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobGrant', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobGrant (
        [grantId]                BIGINT IDENTITY(1,1) NOT NULL,
        [nodeId]                 BIGINT         NOT NULL,
        [targetType]             NVARCHAR(16)   NOT NULL,
        [targetKey]              NVARCHAR(100)  NOT NULL,
        [targetLabel]            NVARCHAR(150)  NOT NULL,
        [grantRole]              NVARCHAR(16)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Role DEFAULT (N'USE'),
        [includeChildren]        BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Children DEFAULT (1),
        [effectiveFrom]          DATE           NULL,
        [effectiveTo]            DATE           NULL,
        [isActive]               BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Active DEFAULT (1),
        [transferredFromGrantId] BIGINT         NULL,
        [note]                   NVARCHAR(500)  NULL,
        [createdBy]              NVARCHAR(100)  NULL,
        [updatedBy]              NVARCHAR(100)  NULL,
        [createdAt]              DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Created DEFAULT (GETDATE()),
        [updatedAt]              DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobGrant PRIMARY KEY CLUSTERED ([grantId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobGrant_Node FOREIGN KEY ([nodeId])
            REFERENCES dbo.DuksanPortal_HR_JobNode ([nodeId])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobGrant_Target
        ON dbo.DuksanPortal_HR_JobGrant ([targetType] ASC, [targetKey] ASC, [isActive] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobGrant_Node
        ON dbo.DuksanPortal_HR_JobGrant ([nodeId] ASC, [isActive] ASC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_WorkTask', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'jobNodeId') IS NULL
BEGIN
    ALTER TABLE dbo.DuksanPortal_WorkTask ADD [jobNodeId] BIGINT NULL;
END`,
];

/** 전사 기본 L1 직무 시드 (최초 초기화 시 IT 외 핵심 직군 골격을 함께 등록) */
const STARTER_ENTERPRISE_TREES: ReadonlyArray<{
  code: string;
  name: string;
  description: string;
  children: ReadonlyArray<{
    code: string;
    name: string;
    description: string;
    children: ReadonlyArray<{ code: string; name: string; description: string }>;
  }>;
}> = [
  {
    code: "JOB_SALES",
    name: "영업",
    description: "국내·해외 영업, 견적·수주, 거래처 및 채권 관리 전반",
    children: [
      {
        code: "JOB_SALES_DOM",
        name: "국내영업",
        description: "국내 거래처 영업 및 수주·납품 관리",
        children: [
          { code: "JOB_SALES_QUOTE", name: "견적·수주관리", description: "견적서 발행, 단가 협의 및 수주 입력" },
          { code: "JOB_SALES_CUST", name: "거래처·채권관리", description: "거래처 원장, 매출채권 회수 및 미수 관리" },
        ],
      },
      {
        code: "JOB_SALES_EXP",
        name: "해외영업",
        description: "수출 오더, 해외 바이어 대응 및 선적 서류 관리",
        children: [
          { code: "JOB_SALES_EXPORT", name: "수출·바이어대응", description: "해외 견적, 수출 통관 및 바이어 커뮤니케이션" },
        ],
      },
    ],
  },
  {
    code: "JOB_PURCHASE",
    name: "구매",
    description: "원부자재·상품 발주, 공급사 평가 및 수입 조달 관리",
    children: [
      {
        code: "JOB_PUR_MAT",
        name: "자재·원료구매",
        description: "원재료·부자재 소요량 산출 및 발주·입고 관리",
        children: [
          { code: "JOB_PUR_ORDER", name: "발주·납기관리", description: "구매 발주서 발행, 입고 일정 및 검수 조율" },
          { code: "JOB_PUR_VENDOR", name: "단가·공급사관리", description: "구매 단가 협상 및 협력사 평가" },
        ],
      },
    ],
  },
  {
    code: "JOB_PROD",
    name: "생산",
    description: "제조·포장 생산계획, 공정 운영, 설비 및 품질 관리",
    children: [
      {
        code: "JOB_PROD_PLAN",
        name: "생산계획·공정",
        description: "작업지시, 제조·소분 공정 실적 및 수율 관리",
        children: [
          { code: "JOB_PROD_WORK", name: "작업지시·생산실적", description: "일일 작업지시 편성 및 생산실적 집계" },
          { code: "JOB_PROD_WMS", name: "물류·재고(WMS)", description: "원료·완제품 입출고 및 로트 재고 관리" },
        ],
      },
    ],
  },
  {
    code: "JOB_COST",
    name: "실제원가",
    description: "월별 실제원가 결산, 표준 대 실제 차이분석 및 제조원가 검증 (직무 오너 위임 대상)",
    children: [
      {
        code: "JOB_COST_CLOSE",
        name: "원가결산·검증",
        description: "월별 원가 마감, 수불 대사 및 배부 기준 검증",
        children: [
          { code: "JOB_COST_ACT", name: "월별실제원가결산", description: "원재료·노무비·제조경비 집계 및 제품별 실제원가 산출" },
          { code: "JOB_COST_VAR", name: "표준·실제차이분석", description: "표준원가 대비 실제원가 단가·수량·배부 차이 분석" },
        ],
      },
    ],
  },
];

async function ensureLevelConfigs(db: Db) {
  const existing = await db.$queryRaw<Array<{ levelNo: number }>>`
    SELECT levelNo FROM dbo.DuksanPortal_HR_JobLevelConfig
  `;
  const have = new Set(existing.map((r) => Number(r.levelNo)));
  for (let lv = 1; lv <= MAX_JOB_LEVEL; lv++) {
    if (have.has(lv)) continue;
    const label = DEFAULT_JOB_LEVEL_NAMES[lv] ?? `L${lv}`;
    await db.$executeRaw`
      IF NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_HR_JobLevelConfig WHERE levelNo = ${lv})
      INSERT INTO dbo.DuksanPortal_HR_JobLevelConfig (levelNo, levelName, updatedBy)
      VALUES (${lv}, ${label}, N'system')
    `;
  }
}

/** 모든 HR_JobNode 의 pathIds / pathNames / levelNo 를 트리 구조에 맞게 일괄 재계산하여 정합성을 보장합니다. */
export async function rebuildAllJobNodePaths(db: Db): Promise<void> {
  const rows = await db.$queryRaw<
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
    SELECT nodeId, parentId, levelNo, nodeCode, nodeName, description, pathIds, pathNames, defaultDifficulty, sortOrder, isActive
    FROM dbo.DuksanPortal_HR_JobNode
  `;
  const dtoList: HrJobNodeDto[] = rows.map((r) => ({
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

  const chains = buildNodeChainMap(dtoList);
  for (const n of dtoList) {
    const ch = chains.get(n.nodeId);
    if (!ch) continue;
    const lv = Math.min(ch.ids.length, MAX_JOB_LEVEL);
    if (n.pathIds !== ch.pathIds || n.pathNames !== ch.pathNames || n.levelNo !== lv) {
      await db.$executeRaw`
        UPDATE dbo.DuksanPortal_HR_JobNode
        SET levelNo = ${lv},
            pathIds = ${ch.pathIds},
            pathNames = ${ch.pathNames}
        WHERE nodeId = ${n.nodeId}
      `;
    }
  }
}

async function upsertJobNode(
  db: Db,
  input: {
    parentId: number | null;
    levelNo: number;
    nodeCode: string;
    nodeName: string;
    description: string | null;
    sortOrder: number;
    isActive: boolean;
  }
): Promise<number> {
  const found = await db.$queryRaw<Array<{ nodeId: bigint | number }>>`
    SELECT TOP 1 nodeId FROM dbo.DuksanPortal_HR_JobNode WHERE nodeCode = ${input.nodeCode}
  `;
  if (found[0]) return Number(found[0].nodeId);

  // 같은 부모 아래 같은 이름의 노드가 이미 있으면 재사용
  const sameName = await db.$queryRaw<Array<{ nodeId: bigint | number }>>`
    SELECT TOP 1 nodeId
    FROM dbo.DuksanPortal_HR_JobNode
    WHERE ((${input.parentId} IS NULL AND parentId IS NULL) OR parentId = ${input.parentId})
      AND nodeName = ${input.nodeName}
  `;
  if (sameName[0]) return Number(sameName[0].nodeId);

  const inserted = await db.$queryRaw<Array<{ nodeId: bigint | number }>>`
    INSERT INTO dbo.DuksanPortal_HR_JobNode
      (parentId, levelNo, nodeCode, nodeName, description, sortOrder, isActive, createdBy, updatedBy)
    OUTPUT INSERTED.nodeId
    VALUES
      (${input.parentId}, ${input.levelNo}, ${input.nodeCode}, ${input.nodeName}, ${input.description}, ${input.sortOrder}, ${input.isActive ? 1 : 0}, N'system', N'system')
  `;
  return Number(inserted[0].nodeId);
}

async function ensureGrantIfMissing(
  db: Db,
  input: {
    nodeId: number;
    targetType: "DEPT" | "TF" | "USER";
    targetKey: string;
    targetLabel: string;
    grantRole: "USE" | "OWNER";
    note: string;
  }
) {
  const exists = await db.$queryRaw<Array<{ grantId: bigint | number }>>`
    SELECT TOP 1 grantId
    FROM dbo.DuksanPortal_HR_JobGrant
    WHERE nodeId = ${input.nodeId}
      AND targetType = ${input.targetType}
      AND LOWER(targetKey) = LOWER(${input.targetKey})
      AND grantRole = ${input.grantRole}
  `;
  if (exists[0]) return;
  await db.$executeRaw`
    INSERT INTO dbo.DuksanPortal_HR_JobGrant
      (nodeId, targetType, targetKey, targetLabel, grantRole, includeChildren, isActive, note, createdBy, updatedBy)
    VALUES
      (${input.nodeId}, ${input.targetType}, ${input.targetKey}, ${input.targetLabel}, ${input.grantRole}, 1, 1, ${input.note}, N'system', N'system')
  `;
}

/**
 * 1) 시스템 정의 코드(SysCodeMajor / SysCodeMinor)에 남아 있는 '업무일지 구분'(WORKLOG, WL_*) 데이터를
 *    HR_JobNode(L1 → L2 → L3) 트리로 무손실 이관한 뒤 시스템 정의 코드에서 영구 삭제합니다.
 * 2) 최초 구축 DB여서 HR_JobNode 가 비어 있으면 IT팀 55개 기본 시드 + 전사 예시 L1(영업·구매·생산·실제원가)을 구성합니다.
 * 3) 기존 WorkTask.categoryCode 와 일치하는 WorkTask.jobNodeId 를 자동 연결합니다.
 */
export async function migrateWorklogSysCodesAndSeedTaxonomy(db: Db): Promise<void> {
  // 시스템 정의 코드 테이블이 있는 경우 WORKLOG 및 WL_* 조회
  const hasSysTable = await db.$queryRaw<Array<{ id: number | null }>>`
    SELECT OBJECT_ID(N'dbo.DuksanPortal_SysCodeMajor', N'U') AS id
  `;

  type LegacyMajor = { majorCode: string; majorName: string };
  type LegacyMinor = {
    majorCode: string;
    minorCode: string;
    minorName: string;
    dictName: string | null;
    remark: string | null;
    sortOrder: number;
    isActive: boolean;
  };

  let legacyMajors: LegacyMajor[] = [];
  let legacyMinors: LegacyMinor[] = [];

  if (hasSysTable[0]?.id) {
    legacyMajors = await db.$queryRaw<LegacyMajor[]>`
      SELECT majorCode, majorName
      FROM dbo.DuksanPortal_SysCodeMajor
      WHERE majorCode = N'WORKLOG'
         OR majorCode LIKE N'WL[_]%'
         OR majorName LIKE N'업무일지 구분%'
    `;
    if (legacyMajors.length > 0) {
      legacyMinors = await db.$queryRaw<LegacyMinor[]>`
        SELECT M.majorCode, M.minorCode, M.minorName, M.dictName, M.remark, M.sortOrder, M.isActive
        FROM dbo.DuksanPortal_SysCodeMinor M
        INNER JOIN dbo.DuksanPortal_SysCodeMajor J ON J.majorCode = M.majorCode
        WHERE J.majorCode = N'WORKLOG'
           OR J.majorCode LIKE N'WL[_]%'
           OR J.majorName LIKE N'업무일지 구분%'
        ORDER BY J.majorCode ASC, M.sortOrder ASC, M.minorCode ASC
      `;
    }
  }

  const existingCountRows = await db.$queryRaw<Array<{ cnt: number }>>`
    SELECT COUNT(*) AS cnt FROM dbo.DuksanPortal_HR_JobNode
  `;
  const existingCount = Number(existingCountRows[0]?.cnt ?? 0);

  let itL1NodeId: number | null = null;

  // A. 기존 시스템 정의 코드에 있던 업무일지 구분(WORKLOG, WL_*)을 HR_JobNode(L1 -> L2 -> L3)로 이관
  if (legacyMajors.length > 0) {
    let l1Sort = 1;
    for (const mj of legacyMajors) {
      const isIt = mj.majorCode === "WORKLOG" || mj.majorCode === "WL_IT";
      const deptMatch = mj.majorCode.match(/^WL_DEPT_(\d+)$/i);
      const rawTeamLabel = mj.majorName
        .replace(/^업무일지\s*구분\s*\(?/, "")
        .replace(/\)$/, "")
        .trim();
      const l1Name = isIt ? "IT" : rawTeamLabel || mj.majorCode;
      const l1Code = isIt ? "JOB_IT" : `JOB_${mj.majorCode}`;

      const l1Id = await upsertJobNode(db, {
        parentId: null,
        levelNo: 1,
        nodeCode: l1Code.slice(0, 50),
        nodeName: l1Name.slice(0, 120),
        description: `${l1Name} 직무 대분류 (시스템 정의 코드 '${mj.majorName}'에서 자동 이관)`,
        sortOrder: l1Sort++,
        isActive: true,
      });
      if (isIt) itL1NodeId = l1Id;

      const minors = legacyMinors.filter((m) => m.majorCode === mj.majorCode);
      const l2Map = new Map<string, number>();
      let l2Sort = 1;
      for (const mn of minors) {
        const l2Name = (mn.dictName || "일반단위").trim();
        let l2Id = l2Map.get(l2Name);
        if (!l2Id) {
          l2Id = await upsertJobNode(db, {
            parentId: l1Id,
            levelNo: 2,
            nodeCode: `${l1Code}_L2_${String(l2Sort).padStart(2, "0")}`.slice(0, 50),
            nodeName: l2Name.slice(0, 120),
            description: `${l1Name} > ${l2Name} 단위직무`,
            sortOrder: l2Sort++,
            isActive: true,
          });
          l2Map.set(l2Name, l2Id);
        }

        // 기존 minorCode(예: WL001~WL055)를 그대로 nodeCode로 보존해 기존 업무일지 참조 무손실 보장!
        await upsertJobNode(db, {
          parentId: l2Id,
          levelNo: 3,
          nodeCode: mn.minorCode.trim().slice(0, 50),
          nodeName: mn.minorName.trim().slice(0, 120),
          description: mn.remark?.trim() || null,
          sortOrder: Number(mn.sortOrder || 1),
          isActive: Boolean(mn.isActive),
        });
      }

      // WL_DEPT_<deptSeq> 였던 부서는 해당 ERP 부서에 자동 USE 권한 부여
      if (deptMatch) {
        const deptSeq = deptMatch[1];
        await ensureGrantIfMissing(db, {
          nodeId: l1Id,
          targetType: "DEPT",
          targetKey: deptSeq,
          targetLabel: l1Name,
          grantRole: "USE",
          note: "시스템 정의 코드 업무일지 구분 이관 시 자동 부여",
        });
      }
    }
  }

  // B. 최초 설치 등으로 IT 직무가 아직 없다면 기본 55개 시드로 L1(IT) -> L2 -> L3 구성
  if (existingCount === 0 && itL1NodeId === null) {
    itL1NodeId = await upsertJobNode(db, {
      parentId: null,
      levelNo: 1,
      nodeCode: "JOB_IT",
      nodeName: "IT",
      description: "전산 인프라·하드웨어 운용, 소프트웨어(ERP/그룹웨어/WMS/포탈) 개발 및 전산기획 직무",
      sortOrder: 1,
      isActive: true,
    });

    const l2Map = new Map<string, number>();
    let l2Sort = 1;
    for (let i = 0; i < WORKLOG_CATEGORY_SEED.length; i++) {
      const [group, name, remark] = WORKLOG_CATEGORY_SEED[i];
      let l2Id = l2Map.get(group);
      if (!l2Id) {
        l2Id = await upsertJobNode(db, {
          parentId: itL1NodeId,
          levelNo: 2,
          nodeCode: `JOB_IT_L2_${String(l2Sort).padStart(2, "0")}`,
          nodeName: group,
          description: `IT > ${group} 단위직무`,
          sortOrder: l2Sort++,
          isActive: true,
        });
        l2Map.set(group, l2Id);
      }
      await upsertJobNode(db, {
        parentId: l2Id,
        levelNo: 3,
        nodeCode: worklogCategoryCode(i, "WL"),
        nodeName: name,
        description: remark || null,
        sortOrder: i + 1,
        isActive: true,
      });
    }
  }

  // C. 최초 시드 시 영업 / 구매 / 생산 / 실제원가 L1~L3 표준 직무 골격 등록 (이미 등록된 경우 건너뜀)
  if (existingCount === 0) {
    let baseSort = 10;
    for (const l1 of STARTER_ENTERPRISE_TREES) {
      const l1Id = await upsertJobNode(db, {
        parentId: null,
        levelNo: 1,
        nodeCode: l1.code,
        nodeName: l1.name,
        description: l1.description,
        sortOrder: baseSort++,
        isActive: true,
      });
      let s2 = 1;
      for (const l2 of l1.children) {
        const l2Id = await upsertJobNode(db, {
          parentId: l1Id,
          levelNo: 2,
          nodeCode: l2.code,
          nodeName: l2.name,
          description: l2.description,
          sortOrder: s2++,
          isActive: true,
        });
        let s3 = 1;
        for (const l3 of l2.children) {
          await upsertJobNode(db, {
            parentId: l2Id,
            levelNo: 3,
            nodeCode: l3.code,
            nodeName: l3.name,
            description: l3.description,
            sortOrder: s3++,
            isActive: true,
          });
        }
      }
    }
  }

  // D. IT 직무에 대해 IT 관련 ERP 부서 및 GRP_IT 소속 사용자 기본 사용 권한 보장 (최초 1회)
  const itRootRows = await db.$queryRaw<Array<{ nodeId: bigint | number }>>`
    SELECT TOP 1 nodeId FROM dbo.DuksanPortal_HR_JobNode WHERE nodeCode = N'JOB_IT' OR (parentId IS NULL AND nodeName = N'IT')
  `;
  const resolvedItNodeId = itL1NodeId ?? (itRootRows[0] ? Number(itRootRows[0].nodeId) : null);
  if (resolvedItNodeId !== null) {
    const anyItGrant = await db.$queryRaw<Array<{ grantId: bigint | number }>>`
      SELECT TOP 1 grantId FROM dbo.DuksanPortal_HR_JobGrant WHERE nodeId = ${resolvedItNodeId}
    `;
    if (!anyItGrant[0]) {
      // 1) ERP 부서 중 IT/전산/정보 관련 부서 자동 매핑
      const itDepts = await db
        .$queryRaw<Array<{ deptSeq: number; deptName: string }>>`
          SELECT DISTINCT DeptSeq AS deptSeq, RTRIM(DeptName) AS deptName
          FROM dbo._TDADept WITH (NOLOCK)
          WHERE DeptName LIKE N'%IT%' OR DeptName LIKE N'%전산%' OR DeptName LIKE N'%정보%'
        `
        .catch(() => []);
      for (const d of itDepts) {
        await ensureGrantIfMissing(db, {
          nodeId: resolvedItNodeId,
          targetType: "DEPT",
          targetKey: String(d.deptSeq),
          targetLabel: d.deptName || `부서 ${d.deptSeq}`,
          grantRole: "USE",
          note: "IT 직무 기본 부서 권한",
        });
      }

      // 2) GRP_IT 권한 그룹 구성원 개인 권한도 보장 (겸직·타 부서 소속 IT 담당자 누락 방지)
      const itMembers = await db
        .$queryRaw<Array<{ userId: string; userName: string | null }>>`
          SELECT DISTINCT RTRIM(A.userId) AS userId, RTRIM(ISNULL(U.UserName, A.userId)) AS userName
          FROM dbo.DuksanPortal_UserGroupAssignment A
          INNER JOIN dbo.DuksanPortal_PermissionGroup G ON G.id = A.groupId
          LEFT JOIN dbo._TCAUser U WITH (NOLOCK) ON U.UserId = A.userId
          WHERE G.code = ${IT_TEAM_GROUP_CODE}
        `
        .catch(() => []);
      for (const m of itMembers) {
        if (!m.userId || m.userId.toLowerCase() === "admin") continue;
        await ensureGrantIfMissing(db, {
          nodeId: resolvedItNodeId,
          targetType: "USER",
          targetKey: m.userId,
          targetLabel: `${m.userName || m.userId} (${m.userId})`,
          grantRole: "USE",
          note: "GRP_IT 구성원 IT 직무 기본 권한",
        });
      }
    }
  }

  // E. pathIds / pathNames 전체 정합성 갱신 및 WorkTask.jobNodeId 백필
  await rebuildAllJobNodePaths(db);

  await db.$executeRaw`
    IF OBJECT_ID(N'dbo.DuksanPortal_WorkTask', N'U') IS NOT NULL
       AND COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'jobNodeId') IS NOT NULL
    BEGIN
      UPDATE T
      SET T.jobNodeId = N.nodeId
      FROM dbo.DuksanPortal_WorkTask T
      INNER JOIN dbo.DuksanPortal_HR_JobNode N ON N.nodeCode = T.categoryCode
      WHERE T.categoryCode IS NOT NULL AND T.jobNodeId IS NULL;
    END
  `;

  // F. 시스템 정의 코드(SysCodeMajor / SysCodeMinor)에서 업무일지 구분(WORKLOG, WL_*) 영구 삭제!
  if (hasSysTable[0]?.id && legacyMajors.length > 0) {
    await db.$executeRaw`
      DELETE FROM dbo.DuksanPortal_SysCodeMinor
      WHERE majorCode = N'WORKLOG'
         OR majorCode LIKE N'WL[_]%'
         OR majorCode IN (
           SELECT majorCode FROM dbo.DuksanPortal_SysCodeMajor WHERE majorName LIKE N'업무일지 구분%'
         );

      DELETE FROM dbo.DuksanPortal_SysCodeMajor
      WHERE majorCode = N'WORKLOG'
         OR majorCode LIKE N'WL[_]%'
         OR majorName LIKE N'업무일지 구분%';
    `;
  }
}

/**
 * 인사관리(FN_HR) > 직무 · 평가(PROC_HR_JOB) 안에
 * 1) 직무 입력 설정 (HR_0000, sortOrder = 1)
 * 2) 직무조사 · 인사평가 (HR_0001, sortOrder = 2)
 * 순서로 메뉴를 보장합니다.
 */
async function ensureHrTaxonomyMenu(db: Db): Promise<void> {
  await db.menuFunction.upsert({
    where: { functionId: "FN_HR" },
    update: {},
    create: {
      functionId: "FN_HR",
      functionCode: "FN_HR",
      functionName: "인사관리",
      wordName: "인사관리",
      sortOrder: 3,
      isVisible: true,
      appType: "Web",
    },
  });
  await db.menuProcess.upsert({
    where: { processId: "PROC_HR_JOB" },
    update: {},
    create: {
      processId: "PROC_HR_JOB",
      functionId: "FN_HR",
      processName: "직무 · 평가",
      wordName: "직무 · 평가",
      processSort: 1,
    },
  });

  const programData = {
    programName: "직무 입력 설정",
    category: "hr",
    path: HR_TAXONOMY_PROGRAM_PATH,
    icon: "FolderTree",
    isActive: true,
  };
  await db.program.upsert({
    where: { programCode: HR_TAXONOMY_PROGRAM_CODE },
    update: programData,
    create: {
      programId: `PGM_${HR_TAXONOMY_PROGRAM_CODE}`,
      programCode: HR_TAXONOMY_PROGRAM_CODE,
      ...programData,
    },
  });

  const menu = await db.menu.upsert({
    where: { code: HR_TAXONOMY_PROGRAM_CODE },
    update: {
      name: programData.programName,
      path: HR_TAXONOMY_PROGRAM_PATH,
      sortOrder: 1,
      functionId: "FN_HR",
      processId: "PROC_HR_JOB",
      programId: `PGM_${HR_TAXONOMY_PROGRAM_CODE}`,
    },
    create: {
      code: HR_TAXONOMY_PROGRAM_CODE,
      name: programData.programName,
      type: "SIDE_SUB",
      category: "hr",
      path: HR_TAXONOMY_PROGRAM_PATH,
      icon: programData.icon,
      sortOrder: 1,
      functionId: "FN_HR",
      processId: "PROC_HR_JOB",
      programId: `PGM_${HR_TAXONOMY_PROGRAM_CODE}`,
      isVisible: true,
    },
  });

  // 기존 직무조사 · 인사평가(HR_0001)가 sortOrder=1이면 2로 내려서 항상 '직무 입력 설정' 바로 아래에 오게 정렬
  await db.menu
    .updateMany({
      where: { code: "HR_0001", sortOrder: { lte: 1 } },
      data: { sortOrder: 2 },
    })
    .catch(() => {});

  const hrGroup = await db.permissionGroup.upsert({
    where: { code: HR_GROUP_CODE },
    update: {},
    create: {
      code: HR_GROUP_CODE,
      name: "인사 담당 그룹",
      description: "전사 직무 체계, 직무조사표 및 인사평가를 관리하는 인사 담당자",
    },
  });

  if (
    await db.$queryRaw<Array<{ id: number | null }>>`
      SELECT OBJECT_ID(N'dbo.DuksanPortal_HR_ChangeLog', N'U') AS id
    `.then((r) => Boolean(r[0]?.id))
  ) {
    const granted = await db.$queryRaw<Array<{ logId: bigint | number }>>`
      SELECT TOP 1 logId FROM dbo.DuksanPortal_HR_ChangeLog WHERE target = N'권한' AND targetId = ${HR_TAXONOMY_PROGRAM_CODE}
    `;
    if (!granted[0]) {
      const itGroup = await db.permissionGroup.findUnique({
        where: { code: IT_TEAM_GROUP_CODE },
        select: { id: true },
      });
      for (const groupId of [hrGroup.id, itGroup?.id]) {
        if (!groupId) continue;
        await db.groupMenuPermission.upsert({
          where: { groupId_menuId: { groupId, menuId: menu.id } },
          update: {},
          create: { groupId, menuId: menu.id },
        });
      }
      await db.$executeRaw`
        INSERT INTO dbo.DuksanPortal_HR_ChangeLog (target, targetId, action, detail, actor)
        VALUES (N'권한', ${HR_TAXONOMY_PROGRAM_CODE}, N'첫 권한 부여', N'GRP_HR, GRP_IT', N'system')
      `;
    }
  }
}

/**
 * 직무 오너(OWNER)로 위임된 개인 사용자에게 '직무 입력 설정(HR_0000)' 메뉴 접근 권한을 자동 동기화합니다.
 */
export async function syncOwnerMenuPermission(db: Db, dbKey: string, targetUserId: string): Promise<void> {
  const uid = targetUserId.trim();
  if (!uid) return;
  const menu = await db.menu.findUnique({
    where: { code: HR_TAXONOMY_PROGRAM_CODE },
    select: { id: true },
  });
  if (!menu) return;

  const activeOwnerRows = await db.$queryRaw<Array<{ cnt: number }>>`
    SELECT COUNT(*) AS cnt
    FROM dbo.DuksanPortal_HR_JobGrant
    WHERE targetType = N'USER'
      AND LOWER(targetKey) = LOWER(${uid})
      AND grantRole = N'OWNER'
      AND isActive = 1
  `;
  const hasOwnerRole = Number(activeOwnerRows[0]?.cnt ?? 0) > 0;

  if (hasOwnerRole) {
    await db.userMenuPermission
      .upsert({
        where: { userId_menuId: { userId: uid, menuId: menu.id } },
        update: { granted: true },
        create: { userId: uid, menuId: menu.id, granted: true },
      })
      .catch(() => {});
  }
  invalidateRbacCache(dbKey);
}

const taxonomyReady = new Map<string, Promise<void>>();

export function ensureHrTaxonomyInfrastructure(dbKey: string = "default"): Promise<void> {
  const key = normalizeDatabaseKey(dbKey);
  const inflight = taxonomyReady.get(key);
  if (inflight) return inflight;

  const run = (async () => {
    const db = getPrisma(key);
    for (const ddl of TAXONOMY_TABLE_DDL) {
      await db.$executeRawUnsafe(ddl);
    }
    await ensureLevelConfigs(db);
    await migrateWorklogSysCodesAndSeedTaxonomy(db);
    await ensureHrTaxonomyMenu(db);
    invalidateRbacCache(key);
  })();

  taxonomyReady.set(key, run);
  run.catch(() => taxonomyReady.delete(key));
  return run;
}
