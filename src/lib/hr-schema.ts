/**
 * 인사 직무조사 · 인사평가(HR_0001): 테이블, 메뉴, 권한 그룹
 *
 * - DDL은 Database_Table/29_DuksanPortal_HR_JobSurvey.sql과 같은 내용입니다. 한쪽을 고치면 다른 쪽도 고쳐 주세요.
 * - 자료 순서는 직무(HR_Job) → 부서(HR_JobDept) → 사람(HR_JobAssign) → 연도별 조사표(HR_JobSurvey)입니다.
 * - 이 파일은 "use server" 모듈이 아니므로 클라이언트에서 직접 호출할 수 없습니다.
 */
import { getPrisma } from "@/lib/db";
import { normalizeDatabaseKey } from "@/lib/db-config";
import { ensureHrTaxonomyInfrastructure } from "@/lib/hr-taxonomy-schema";
import { invalidateRbacCache } from "@/lib/rbac-server";

export const HR_PROGRAM_CODE = "HR_0001";
export const HR_PROGRAM_PATH = "/user-dashboard/hr/hr-0001";
/** 인사 담당 그룹. 관리자 콘솔(:3001)의 권한 그룹 화면에서 사람을 등록합니다. */
export const HR_GROUP_CODE = "GRP_HR";

const TABLE_DDL: readonly string[] = [
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_Job', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_Job (
        [jobId]        BIGINT IDENTITY(1,1) NOT NULL,
        [jobGroup]     NVARCHAR(60)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Group DEFAULT (N''),
        [jobName]      NVARCHAR(100)  NOT NULL,
        [status]       NVARCHAR(10)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Status DEFAULT (N'초안'),
        [overview]     NVARCHAR(MAX)  NULL,
        [purposesJson] NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Purposes DEFAULT (N'[]'),
        [specJson]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Spec DEFAULT (N'{}'),
        [revNo]        INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Rev DEFAULT (1),
        [createdBy]    NVARCHAR(100)  NULL,
        [updatedBy]    NVARCHAR(100)  NULL,
        [createdAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Created DEFAULT (GETDATE()),
        [updatedAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_Job PRIMARY KEY CLUSTERED ([jobId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_Job_Name UNIQUE ([jobName] ASC)
    );
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobTask', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobTask (
        [taskId]      BIGINT IDENTITY(1,1) NOT NULL,
        [jobId]       BIGINT         NOT NULL,
        [sortOrder]   INT            NOT NULL,
        [unitWork]    NVARCHAR(120)  NOT NULL,
        [processDesc] NVARCHAR(500)  NOT NULL,
        [difficulty]  TINYINT        NOT NULL,
        [proficiency] TINYINT        NOT NULL,
        CONSTRAINT PK_DuksanPortal_HR_JobTask PRIMARY KEY CLUSTERED ([taskId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobTask_Job FOREIGN KEY ([jobId])
            REFERENCES dbo.DuksanPortal_HR_Job ([jobId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobTask_Job ON dbo.DuksanPortal_HR_JobTask ([jobId] ASC, [sortOrder] ASC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobDept', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobDept (
        [jobDeptId] BIGINT IDENTITY(1,1) NOT NULL,
        [jobId]     BIGINT         NOT NULL,
        [deptSeq]   INT            NOT NULL,
        [deptName]  NVARCHAR(100)  NOT NULL,
        [headcount] DECIMAL(6,1)   NULL,
        [createdBy] NVARCHAR(100)  NULL,
        [createdAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobDept_Created DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobDept PRIMARY KEY CLUSTERED ([jobDeptId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobDept UNIQUE ([jobId] ASC, [deptSeq] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobDept_Job FOREIGN KEY ([jobId])
            REFERENCES dbo.DuksanPortal_HR_Job ([jobId])
    );
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobAssign', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobAssign (
        [assignId]        BIGINT IDENTITY(1,1) NOT NULL,
        [jobDeptId]       BIGINT         NOT NULL,
        [userId]          NVARCHAR(100)  NOT NULL,
        [reviewer1UserId] NVARCHAR(100)  NULL,
        [reviewer2UserId] NVARCHAR(100)  NULL,
        [isActive]        BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobAssign_Active DEFAULT (1),
        [createdBy]       NVARCHAR(100)  NULL,
        [updatedBy]       NVARCHAR(100)  NULL,
        [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobAssign_Created DEFAULT (GETDATE()),
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobAssign_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobAssign PRIMARY KEY CLUSTERED ([assignId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobAssign UNIQUE ([jobDeptId] ASC, [userId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobAssign_Dept FOREIGN KEY ([jobDeptId])
            REFERENCES dbo.DuksanPortal_HR_JobDept ([jobDeptId])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobAssign_User ON dbo.DuksanPortal_HR_JobAssign ([userId] ASC, [isActive] ASC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobSurvey', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobSurvey (
        [surveyId]         BIGINT IDENTITY(1,1) NOT NULL,
        [assignId]         BIGINT         NOT NULL,
        [surveyYear]       INT            NOT NULL,
        [status]           NVARCHAR(10)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Status DEFAULT (N'작성중'),
        [positionName]     NVARCHAR(60)   NULL,
        [supervisorName]   NVARCHAR(150)  NULL,
        [subordinateNames] NVARCHAR(300)  NULL,
        [overview]         NVARCHAR(MAX)  NULL,
        [purposesJson]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Purposes DEFAULT (N'[]'),
        [specJson]         NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Spec DEFAULT (N'{}'),
        [careersJson]      NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Careers DEFAULT (N'[]'),
        [returnNote]       NVARCHAR(500)  NULL,
        [reviewed1By]      NVARCHAR(100)  NULL,
        [reviewed1At]      DATETIME2(0)   NULL,
        [reviewed2By]      NVARCHAR(100)  NULL,
        [reviewed2At]      DATETIME2(0)   NULL,
        [sourceRef]        NVARCHAR(100)  NULL,
        [revNo]            INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Rev DEFAULT (1),
        [createdBy]        NVARCHAR(100)  NULL,
        [updatedBy]        NVARCHAR(100)  NULL,
        [createdAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Created DEFAULT (GETDATE()),
        [updatedAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobSurvey PRIMARY KEY CLUSTERED ([surveyId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobSurvey UNIQUE ([assignId] ASC, [surveyYear] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobSurvey_Assign FOREIGN KEY ([assignId])
            REFERENCES dbo.DuksanPortal_HR_JobAssign ([assignId])
    );
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobSurveyDuty', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobSurveyDuty (
        [dutyId]        BIGINT IDENTITY(1,1) NOT NULL,
        [surveyId]      BIGINT         NOT NULL,
        [sortOrder]     INT            NOT NULL,
        [taskId]        BIGINT         NULL,
        [unitWork]      NVARCHAR(120)  NOT NULL,
        [processDesc]   NVARCHAR(500)  NOT NULL,
        [approverRank]  NVARCHAR(30)   NULL,
        [difficulty]    TINYINT        NULL,
        [proficiency]   TINYINT        NULL,
        [freqPeriod]    NVARCHAR(16)   NOT NULL,
        [freqCount]     DECIMAL(10,2)  NOT NULL,
        [durationValue] DECIMAL(10,2)  NOT NULL,
        [durationUnit]  NVARCHAR(4)    NOT NULL,
        [annualHours]   DECIMAL(12,2)  NOT NULL,
        [weightPct]     DECIMAL(6,2)   NOT NULL,
        CONSTRAINT PK_DuksanPortal_HR_JobSurveyDuty PRIMARY KEY CLUSTERED ([dutyId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobSurveyDuty_Survey FOREIGN KEY ([surveyId])
            REFERENCES dbo.DuksanPortal_HR_JobSurvey ([surveyId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobSurveyDuty_Survey ON dbo.DuksanPortal_HR_JobSurveyDuty ([surveyId] ASC, [sortOrder] ASC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_EvalPlan', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_EvalPlan (
        [planYear]   INT            NOT NULL,
        [status]     NVARCHAR(10)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Status DEFAULT (N'초안'),
        [stdHours]   INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Hours DEFAULT (2080),
        [configJson] NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Config DEFAULT (N'{}'),
        [openResult] BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Open DEFAULT (0),
        [revNo]      INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Rev DEFAULT (1),
        [updatedBy]  NVARCHAR(100)  NULL,
        [updatedAt]  DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_EvalPlan PRIMARY KEY CLUSTERED ([planYear] ASC)
    );
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_Evaluation', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_Evaluation (
        [evalId]          BIGINT IDENTITY(1,1) NOT NULL,
        [planYear]        INT            NOT NULL,
        [userId]          NVARCHAR(100)  NOT NULL,
        [status]          NVARCHAR(10)   NOT NULL,
        [reviewer1UserId] NVARCHAR(100)  NULL,
        [reviewer2UserId] NVARCHAR(100)  NULL,
        [configJson]      NVARCHAR(MAX)  NOT NULL,
        [itemsJson]       NVARCHAR(MAX)  NOT NULL,
        [scores1Json]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_S1 DEFAULT (N'{}'),
        [scores2Json]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_S2 DEFAULT (N'{}'),
        [comment1]        NVARCHAR(2000) NULL,
        [comment2]        NVARCHAR(2000) NULL,
        [finalScore]      DECIMAL(5,1)   NULL,
        [finalGrade]      NVARCHAR(10)   NULL,
        [hrNote]          NVARCHAR(1000) NULL,
        [revNo]           INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_Rev DEFAULT (1),
        [createdBy]       NVARCHAR(100)  NULL,
        [updatedBy]       NVARCHAR(100)  NULL,
        [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_Created DEFAULT (GETDATE()),
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_Evaluation PRIMARY KEY CLUSTERED ([evalId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_Evaluation UNIQUE ([planYear] ASC, [userId] ASC)
    );
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_HR_ChangeLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_ChangeLog (
        [logId]     BIGINT IDENTITY(1,1) NOT NULL,
        [target]    NVARCHAR(30)   NOT NULL,
        [targetId]  NVARCHAR(120)  NOT NULL,
        [action]    NVARCHAR(60)   NOT NULL,
        [detail]    NVARCHAR(1000) NULL,
        [actor]     NVARCHAR(100)  NOT NULL,
        [createdAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_ChangeLog_Created DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_ChangeLog PRIMARY KEY CLUSTERED ([logId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_ChangeLog_Target ON dbo.DuksanPortal_HR_ChangeLog ([target] ASC, [targetId] ASC, [logId] DESC);
END`,
];

export function getHrTableDdl(): readonly string[] {
  return TABLE_DDL;
}

type Db = ReturnType<typeof getPrisma>;

/** 인사관리 아래에 메뉴를 만들고 HR 그룹과 IT팀(시범 사용)에 권한을 줍니다. 이미 있는 설정은 바꾸지 않습니다. */
async function ensureHrMenu(db: Db) {
  await db.menuFunction.upsert({
    where: { functionId: "FN_HR" },
    update: {},
    create: { functionId: "FN_HR", functionCode: "FN_HR", functionName: "인사관리", wordName: "인사관리", sortOrder: 3, isVisible: true, appType: "Web" },
  });
  await db.menuProcess.upsert({
    where: { processId: "PROC_HR_JOB" },
    update: {},
    create: { processId: "PROC_HR_JOB", functionId: "FN_HR", processName: "직무 · 평가", wordName: "직무 · 평가", processSort: 1 },
  });
  const program = {
    programName: "직무조사 · 인사평가",
    category: "hr",
    path: HR_PROGRAM_PATH,
    icon: "FileText",
    isActive: true,
  };
  await db.program.upsert({
    where: { programCode: HR_PROGRAM_CODE },
    update: program,
    create: { programId: `PGM_${HR_PROGRAM_CODE}`, programCode: HR_PROGRAM_CODE, ...program },
  });
  const menu = await db.menu.upsert({
    where: { code: HR_PROGRAM_CODE },
    update: { sortOrder: 2 },
    create: {
      code: HR_PROGRAM_CODE,
      name: program.programName,
      type: "SIDE_SUB",
      category: "hr",
      path: HR_PROGRAM_PATH,
      icon: program.icon,
      sortOrder: 2,
      functionId: "FN_HR",
      processId: "PROC_HR_JOB",
      programId: `PGM_${HR_PROGRAM_CODE}`,
      isVisible: true,
    },
  });

  const hr = await db.permissionGroup.upsert({
    where: { code: HR_GROUP_CODE },
    update: {},
    create: { code: HR_GROUP_CODE, name: "인사 담당 그룹", description: "전사 직무조사표와 인사평가를 관리하는 인사 담당자" },
  });
  // 첫 권한은 DB마다 한 번만 줍니다. 관리자가 나중에 뺀 권한을 되살리지 않습니다.
  const granted = await db.$queryRaw<Array<{ logId: bigint | number }>>`
    SELECT TOP 1 logId FROM dbo.DuksanPortal_HR_ChangeLog WHERE target = N'권한' AND targetId = ${HR_PROGRAM_CODE}
  `;
  if (granted[0]) return;
  const it = await db.permissionGroup.findUnique({ where: { code: "GRP_IT" }, select: { id: true } });
  for (const groupId of [hr.id, it?.id]) {
    if (!groupId) continue;
    await db.groupMenuPermission.upsert({
      where: { groupId_menuId: { groupId, menuId: menu.id } },
      update: {},
      create: { groupId, menuId: menu.id },
    });
  }
  await db.$executeRaw`
    INSERT INTO dbo.DuksanPortal_HR_ChangeLog (target, targetId, action, detail, actor)
    VALUES (N'권한', ${HR_PROGRAM_CODE}, N'첫 권한 부여', N'GRP_HR, GRP_IT', N'system')
  `;
}

const ready = new Map<string, Promise<void>>();

/** 테이블과 메뉴를 보장합니다. 서버가 켜져 있는 동안 DB마다 한 번만 실행하고, 실패하면 다음 요청에서 다시 합니다. */
export function ensureHrInfrastructure(dbKey: string = "default"): Promise<void> {
  const key = normalizeDatabaseKey(dbKey);
  const running = ready.get(key);
  if (running) return running;
  const run = (async () => {
    const db = getPrisma(key);
    for (const ddl of TABLE_DDL) await db.$executeRawUnsafe(ddl);
    await ensureHrMenu(db);
    await ensureHrTaxonomyInfrastructure(key);
    invalidateRbacCache(key);
  })();
  ready.set(key, run);
  run.catch(() => ready.delete(key));
  return run;
}
