/**
 * 전사 범용 업무일지 · 직무조사표(IT_0006 및 전사 부서 확장 호환): 테이블 DDL 및 업무 구분 코드 기본값
 *
 * - DDL은 Database_Table/28_DuksanPortal_WorkLog.sql과 같은 내용입니다. 한쪽을 고치면 다른 쪽도 고쳐 주세요.
 * - 이 파일은 "use server" 모듈이 아니므로 클라이언트에서 직접 호출할 수 없습니다.
 */
import type { getPrisma } from "@/lib/db";

export const WORKLOG_PROGRAM_CODE = "IT_0006";
export const WORKLOG_TEAM_CODE = "IT";
export const WORKLOG_CATEGORY_MAJOR = "WORKLOG";
export const WORKLOG_CATEGORY_MAJOR_NAME = "업무일지 구분 (IT팀)";

/** 부서 코드(teamCode)별 시스템 정의 코드 대분류(MajorCode) 규칙 */
export function categoryMajorForTeam(teamCode: string): string {
  const clean = (teamCode || "IT").trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
  if (!clean || clean === "IT") return WORKLOG_CATEGORY_MAJOR;
  return `WL_${clean}`.slice(0, 20);
}

type CategorySeed = readonly [group: string, name: string, remark: string];

/** 주간업무일지 엑셀의 [업무구분] 시트 55개 조합. 최초 1회만 등록하며 이후에는 시스템 정의 코드 화면에서 관리합니다. */
export const WORKLOG_CATEGORY_SEED: readonly CategorySeed[] = [
  ["IT지원", "PC관리, 테블릿, PDA", "개인 PC 이상, 공인인증, 보안프로그램(사이버브런치), 인터넷 브라우저 설정"],
  ["IT지원", "전화기", "노화된 전화기 교체 및 장애 처리"],
  ["IT지원", "메일", "DAUM서버 이전 관련 셋팅, 2차인증 관련 사항 진행 CO.KR 메일, 아웃룩 설정, 스팸메일 문의 등"],
  ["IT지원", "네트워크", "핸드폰 와이파이설정, 핸드폰 메일설정"],
  ["IT지원", "프린터", "프린터/FAX 드라이버 설치, 프린터 정비, 토너 관리"],
  ["IT지원", "담당업무지원", "대관보고 자료 작성, 엑셀사용법, 급여이체지원"],
  ["IT지원", "CCTV, 진천관제", "진천, 안산 CCTV오류, ADT연락"],
  ["IT지원", "영신산업", "영신산업지원업무"],
  ["IT지원", "B2B", "2017년 이전 자료 집계 지원"],
  ["IT지원", "AI지원", "AI계정 추가 수정 삭제 등"],
  ["SoftWare개발", "KSYSTEM", "KSYSTEM 프로그램 개발 및 수정"],
  ["SoftWare개발", "홈페이지", "홈페이지 프로그램 개발 및 수정"],
  ["SoftWare개발", "QC MANAGER", "QC MANAGER 프로그램 개발 및 수정"],
  ["SoftWare개발", "B2BERP", "B2BERP 프로그램 개발 및 수정"],
  ["SoftWare개발", "PDA", "PDA 프로그램 개발 및 수정"],
  ["SoftWare개발", "라벨", "라벨실 프로그램 지원, BARTENDER"],
  ["SoftWare개발", "MES", "MES 프로그램 개발 및 수정"],
  ["SoftWare개발", "그룹웨어", "그룹웨어 양식, 게시판 설정"],
  ["SoftWare개발", "DuksanWMS", ""],
  ["SoftWare개발", "DuksanBI", ""],
  ["HardWare운용", "B2BERP", "구형서버 노화로 가상화구성"],
  ["HardWare운용", "홈페이지", "홈페이지 관련 서버 및 네트워크 보안 설정"],
  ["HardWare운용", "KSYSTEM", "개발 데이타베이스 구성 및 원가관련 테스트 진행 KSYSTEM DEV 구성"],
  ["HardWare운용", "QC MANAGER", "QC MANAGER DB 마이그레이션 DB 리부팅, APP 리부팅"],
  ["HardWare운용", "방화벽, 보안", "방화벽설정"],
  ["HardWare운용", "네트워크", "안산, 진천공장 네트워크 장애처리 및 유지보수 인투방문, 무선 아루바 설정, 무선공유기, 허브, 네트웍선 이상 도메인관리"],
  ["HardWare운용", "MAIL", "MAIL 설정"],
  ["HardWare운용", "백업 및 점검", "서버 백업 및 백업개선작업 진행 중"],
  ["HardWare운용", "사이버브런치", ""],
  ["HardWare운용", "가상서버", ""],
  ["HardWare운용", "그룹웨어", ""],
  ["HardWare운용", "기타", "콜박스, 내부저장서버셋팅, 홈페이지서버 유지보수 등"],
  ["System운용", "KSYSTEM사용법", "각 업무별 KSYSTEM 사용 방법 교육 및 서포트"],
  ["System운용", "품목정보관리", "품목코드 등록, MSDS 등록 등"],
  ["System운용", "홈페이지관리", "홈페이지 기준정보관리"],
  ["System운용", "KSYSTEM관리", "KSYSTEM 기준정보 관리, 재집계, 권한부여, 계산서처리, 매출채권회수일 등록 등"],
  ["System운용", "QC MANAGER관리", "QC MANAGER 기준정보 관리 - 권한 등"],
  ["System운용", "라이센스관리,세금계산서", "소프트웨어 라이센스관리, 프린터 계약, AI 사용 관리"],
  ["System운용", "B2BERP", "B2BERP 설치"],
  ["System운용", "그룹웨어", ""],
  ["System운용", "DataBase", "Lock 해결 등"],
  ["전산기획", "BPR, 업무개선", "프로세스 개선, 부자재 적용, 사업계획, 화학물질 전주기 관리"],
  ["전산기획", "홈페이지", "홈페이지리뉴얼. 파이썬. 드장고"],
  ["전산기획", "BI 솔루션", ""],
  ["전산기획", "신기술", "코파일럿, AI"],
  ["전산기획", "협업, 그룹웨어", ""],
  ["전산기획", "회의, 보고", "팀장회의, 결산회의"],
  ["전산기획", "보안, 정보보호", "보안점검, 취급자교육실시"],
  ["전산기획", "ISP, 교육, 계획", "예산"],
  ["원가관리", "원가관리", "월별 원가결산, 가결산 및 원가검증, 원가계산, 원가 시뮬레이션 등"],
  ["업무", "회의", "부서회의, 회계사 회의, 보고"],
  ["업무", "보고", "주간보고작성 및 주간보고, 각종 보고서 작성"],
  ["업무", "기타", "시무식, 안전관리 교육, 연말정산, 건강검진, 연차"],
  ["업무", "인사평가", "인사평가"],
  ["경영지원", "경영지원", "회사 프로세스 개선"],
];

/** 타 부서가 처음 접속했을 때 바로 쓸 수 있는 공통 기본 단위업무·구분 시드 */
export const DEFAULT_DEPT_CATEGORY_SEED: readonly CategorySeed[] = [
  ["고유업무", "주력 실무 수행", "부서 고유 담당 실무 처리 및 기준정보 관리"],
  ["고유업무", "문서 · 자료 작성", "기안서, 대관/대내외 자료 및 장표 작성"],
  ["기획·개선", "업무 프로세스 개선", "현행 업무 개선안 수립 및 표준화"],
  ["기획·개선", "계획 수립 · 검토", "월간/분기/연간 업무 계획 및 실적 분석"],
  ["협업·지원", "타 부서 협업 · 응대", "유관 부서 요청사항 지원 및 대외 기관 응대"],
  ["공통업무", "회의 · 보고", "주간/월간 회의, 결산·실적 보고"],
  ["공통업무", "교육 · 기타", "직무 교육, 법정 교육, 인사평가 등"],
];

export function worklogCategoryCode(index: number, prefix = "WL"): string {
  return `${prefix}${String(index + 1).padStart(3, "0")}`;
}

const TABLE_DDL: readonly string[] = [
  `
IF OBJECT_ID(N'dbo.DuksanPortal_WorkTask', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_WorkTask (
        [taskId]       BIGINT IDENTITY(1,1) NOT NULL,
        [teamCode]     NVARCHAR(30)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_teamCode DEFAULT (N'IT'),
        [title]        NVARCHAR(300)  NOT NULL,
        [categoryCode] NVARCHAR(50)   NULL,
        [status]       NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_status DEFAULT (N'진행'),
        [priority]     TINYINT        NULL,
        [difficulty]   TINYINT        NULL,
        [actionPlan]   NVARCHAR(MAX)  NULL,
        [ownerUserId]  NVARCHAR(100)  NULL,
        [receivedDate] DATE           NULL,
        [followUpDate] DATE           NULL,
        [closedDate]   DATE           NULL,
        [sourceRef]    NVARCHAR(100)  NULL,
        [createdBy]    NVARCHAR(100)  NULL,
        [updatedBy]    NVARCHAR(100)  NULL,
        [createdAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_createdAt DEFAULT (GETDATE()),
        [updatedAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_WorkTask PRIMARY KEY CLUSTERED ([taskId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkTask_Owner
        ON dbo.DuksanPortal_WorkTask ([teamCode] ASC, [ownerUserId] ASC, [status] ASC, [followUpDate] ASC);
END
ELSE IF COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'teamCode') IS NOT NULL
    AND COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'teamCode') < 60
BEGIN
    ALTER TABLE dbo.DuksanPortal_WorkTask ALTER COLUMN [teamCode] NVARCHAR(30) NOT NULL;
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_WorkLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_WorkLog (
        [logId]          BIGINT IDENTITY(1,1) NOT NULL,
        [taskId]         BIGINT         NOT NULL,
        [workDate]       DATE           NOT NULL,
        [workerUserId]   NVARCHAR(100)  NOT NULL,
        [content]        NVARCHAR(MAX)  NOT NULL,
        [workMinutes]    INT            NULL,
        [reviewerUserId] NVARCHAR(100)  NULL,
        [revNo]          INT            NOT NULL CONSTRAINT DF_DuksanPortal_WorkLog_revNo DEFAULT (1),
        [isDeleted]      BIT            NOT NULL CONSTRAINT DF_DuksanPortal_WorkLog_isDeleted DEFAULT (0),
        [sourceRef]      NVARCHAR(100)  NULL,
        [createdBy]      NVARCHAR(100)  NULL,
        [updatedBy]      NVARCHAR(100)  NULL,
        [createdAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkLog_createdAt DEFAULT (GETDATE()),
        [updatedAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkLog_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_WorkLog PRIMARY KEY CLUSTERED ([logId] ASC),
        CONSTRAINT FK_DuksanPortal_WorkLog_Task FOREIGN KEY ([taskId])
            REFERENCES dbo.DuksanPortal_WorkTask ([taskId])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkLog_Worker
        ON dbo.DuksanPortal_WorkLog ([workerUserId] ASC, [workDate] DESC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkLog_Task
        ON dbo.DuksanPortal_WorkLog ([taskId] ASC, [workDate] DESC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkLog_Date
        ON dbo.DuksanPortal_WorkLog ([workDate] DESC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_WorkTaskRequester', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_WorkTaskRequester (
        [id]         BIGINT IDENTITY(1,1) NOT NULL,
        [taskId]     BIGINT         NOT NULL,
        [userId]     NVARCHAR(100)  NULL,
        [personName] NVARCHAR(100)  NULL,
        [deptName]   NVARCHAR(100)  NULL,
        CONSTRAINT PK_DuksanPortal_WorkTaskRequester PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT FK_DuksanPortal_WorkTaskRequester_Task FOREIGN KEY ([taskId])
            REFERENCES dbo.DuksanPortal_WorkTask ([taskId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkTaskRequester_Task
        ON dbo.DuksanPortal_WorkTaskRequester ([taskId] ASC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_JobSurvey', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_JobSurvey (
        [surveyId]         BIGINT IDENTITY(1,1) NOT NULL,
        [userId]           NVARCHAR(100)  NOT NULL,
        [surveyYear]       INT            NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_Year DEFAULT (YEAR(GETDATE())),
        [teamCode]         NVARCHAR(30)   NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_Team DEFAULT (N'IT'),
        [deptName]         NVARCHAR(100)  NOT NULL,
        [jobTitle]         NVARCHAR(150)  NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_Title DEFAULT (N''),
        [positionName]     NVARCHAR(60)   NULL,
        [supervisorName]   NVARCHAR(150)  NULL,
        [subordinateNames] NVARCHAR(300)  NULL,
        [reviewer1Name]    NVARCHAR(100)  NULL,
        [reviewer2Name]    NVARCHAR(100)  NULL,
        [status]           NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_Status DEFAULT (N'작성중'),
        [jobOverview]      NVARCHAR(MAX)  NULL,
        [purposesJson]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_Purposes DEFAULT (N'[]'),
        [specJson]         NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_Spec DEFAULT (N'{}'),
        [revNo]            INT            NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_RevNo DEFAULT (1),
        [createdBy]        NVARCHAR(100)  NULL,
        [updatedBy]        NVARCHAR(100)  NULL,
        [createdAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_CreatedAt DEFAULT (GETDATE()),
        [updatedAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_JobSurvey_UpdatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_JobSurvey PRIMARY KEY CLUSTERED ([surveyId] ASC),
        CONSTRAINT UQ_DuksanPortal_JobSurvey_UserYear UNIQUE ([userId] ASC, [surveyYear] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_JobSurvey_TeamYear
        ON dbo.DuksanPortal_JobSurvey ([teamCode] ASC, [surveyYear] DESC, [userId] ASC);
END`,
  `
IF OBJECT_ID(N'dbo.DuksanPortal_JobSurveyDuty', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_JobSurveyDuty (
        [dutyId]        BIGINT IDENTITY(1,1) NOT NULL,
        [surveyId]      BIGINT         NOT NULL,
        [sortOrder]     INT            NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_Sort DEFAULT (1),
        [unitWork]      NVARCHAR(120)  NOT NULL,
        [processDesc]   NVARCHAR(500)  NOT NULL,
        [categoryCodes] NVARCHAR(500)  NULL,
        [approverRank]  NVARCHAR(50)   NULL,
        [difficulty]    TINYINT        NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_Diff DEFAULT (3),
        [proficiency]   TINYINT        NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_Prof DEFAULT (3),
        [freqPeriod]    NVARCHAR(16)   NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_Period DEFAULT (N'MONTH'),
        [freqCount]     DECIMAL(10,2)  NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_Count DEFAULT (1),
        [durationValue] DECIMAL(10,2)  NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_DurVal DEFAULT (1),
        [durationUnit]  NVARCHAR(4)    NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_DurUnit DEFAULT (N'H'),
        [annualHours]   DECIMAL(12,2)  NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_AnnualH DEFAULT (0),
        [weightPct]     DECIMAL(6,2)   NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_Weight DEFAULT (0),
        [createdAt]     DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_JobSurveyDuty_CreatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_JobSurveyDuty PRIMARY KEY CLUSTERED ([dutyId] ASC),
        CONSTRAINT FK_DuksanPortal_JobSurveyDuty_Survey FOREIGN KEY ([surveyId])
            REFERENCES dbo.DuksanPortal_JobSurvey ([surveyId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_JobSurveyDuty_Survey
        ON dbo.DuksanPortal_JobSurveyDuty ([surveyId] ASC, [sortOrder] ASC);
END`,
];

export function getWorkLogTableDdl(): readonly string[] {
  return TABLE_DDL;
}

/** 업무일지·직무조사표 테이블 5종과 기본 업무 구분 코드를 보장합니다. 이미 있으면 아무것도 바꾸지 않습니다. */
export async function ensureWorkLogTables(db: ReturnType<typeof getPrisma>): Promise<void> {
  for (const ddl of TABLE_DDL) {
    await db.$executeRawUnsafe(ddl);
  }

  await ensureTeamCategoryMajor(db, WORKLOG_TEAM_CODE, "IT팀");
}

/**
 * 부서별 업무일지·직무조사표 구분 대분류(SysCodeMajor)를 보장합니다.
 * - IT팀은 기존 WORKLOG(55개 시드)를 유지하고, 타 부서는 최초 진입 시 공통 기본 구분 7종을 생성합니다.
 * - 이후 각 부서원이 직무조사표에서 단위업무·세부업무를 추가하거나 관리자가 시스템 정의 코드에서 편집할 수 있습니다.
 */
export async function ensureTeamCategoryMajor(
  db: ReturnType<typeof getPrisma>,
  teamCode: string,
  teamName: string
): Promise<string> {
  const majorCode = categoryMajorForTeam(teamCode);
  const existing = await db.sysCodeMajor.findUnique({
    where: { majorCode },
    select: { majorCode: true },
  });
  if (existing) return majorCode;

  const isIt = majorCode === WORKLOG_CATEGORY_MAJOR;
  const seeds = isIt ? WORKLOG_CATEGORY_SEED : DEFAULT_DEPT_CATEGORY_SEED;
  const codePrefix = isIt ? "WL" : `${majorCode}_`;
  const majorName = isIt ? WORKLOG_CATEGORY_MAJOR_NAME : `업무일지 구분 (${teamName || teamCode})`;

  await db
    .$transaction(
      async (tx) => {
        const again = await tx.sysCodeMajor.findUnique({
          where: { majorCode },
          select: { majorCode: true },
        });
        if (again) return;

        await tx.sysCodeMajor.create({
          data: {
            majorCode,
            majorName: majorName.slice(0, 100),
            sortOrder: isIt ? 90 : 91,
            remark: `${teamName || teamCode} 업무일지 및 직무조사표 구분 목록. 사전명 칸에 단위업무(분야)를 적습니다.`,
            isActive: true,
          },
        });

        for (let i = 0; i < seeds.length; i++) {
          const [group, name, remark] = seeds[i];
          const minorCode = worklogCategoryCode(i, codePrefix).slice(0, 30);
          await tx.sysCodeMinor.create({
            data: {
              id: `syscode_${majorCode}_${minorCode}`.slice(0, 80),
              majorCode,
              minorCode,
              minorName: name,
              sortOrder: i + 1,
              remark: remark || null,
              dictName: group,
              isActive: true,
            },
          });
        }
      },
      { maxWait: 10_000, timeout: 60_000 }
    )
    .catch(() => {
      // 동시 최초 요청으로 이미 만들어진 경우 조용히 넘어갑니다.
    });

  return majorCode;
}
