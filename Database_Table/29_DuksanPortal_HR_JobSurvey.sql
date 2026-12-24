/******
    DuksanPortal 인사 직무조사 · 인사평가(HR_0001) 테이블 DDL (9종)
    자료 순서: 직무 → 부서 → 사람 → 연도별 조사표
    - dbo.DuksanPortal_HR_Job            : 직무 기준서 (직군, 직무명, 개요, 목적, 직무수행요건, 초안/확정)
    - dbo.DuksanPortal_HR_JobTask        : 직무 기준서의 기준 업무 (단위업무, 세부업무, 기준 난이도, 필요 숙련도)
    - dbo.DuksanPortal_HR_JobDept        : 직무를 맡은 부서 (정원)
    - dbo.DuksanPortal_HR_JobAssign      : 담당자와 1차·2차 확인자
    - dbo.DuksanPortal_HR_JobSurvey      : 연도별 직무조사표 (작성중 → 1차확인 → 2차확인 → 완료)
    - dbo.DuksanPortal_HR_JobSurveyDuty  : 직무조사표 Ⅳ. 직무내용 (전결권자, 난이도, 숙련도, 발생빈도, 소요시간과 서버가 계산한 연간 시간·업무비중)
    - dbo.DuksanPortal_HR_EvalPlan       : 연도별 평가 기준 (배점, 등급, 소정근로시간, 결과 공개)
    - dbo.DuksanPortal_HR_Evaluation     : 사람별 평가표와 점수 (시작할 때의 기준과 항목을 함께 보관)
    - dbo.DuksanPortal_HR_ChangeLog      : 변경 이력

    같은 DDL이 src/lib/hr-schema.ts에도 있습니다. 한쪽을 고치면 다른 쪽도 고쳐 주세요.
    예전 직무조사표 테이블(DuksanPortal_JobSurvey, DuksanPortal_JobSurveyDuty)은 더 만들지 않습니다.
    이미 있는 DB에서는 그대로 두며, 화면의 [엑셀 가져오기]에서 새 구조로 옮길 수 있습니다.
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

PRINT N'[TABLE] 직무조사 · 인사평가(HR_0001) 테이블 9종 확인/생성 완료';
GO
