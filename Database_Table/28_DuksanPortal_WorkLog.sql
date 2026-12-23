/******
    DuksanPortal 전사 범용 업무일지 · 직무조사표(IT_0006 / 전사 확장 호환) 테이블 DDL (5종)
    - dbo.DuksanPortal_WorkTask          : 업무 (부서/팀코드, 제목, 구분, 상태, 난이도 1~5, 후속일)
    - dbo.DuksanPortal_WorkLog           : 일지 (업무마다 날짜·작업자별 수행 내역 및 투입시간)
    - dbo.DuksanPortal_WorkTaskRequester : 업무별 요청자 (이름·부서를 입력 시점 그대로 보관)
    - dbo.DuksanPortal_JobSurvey         : 직무조사표 헤더 (Ⅰ.기본사항, Ⅱ.직무개요, Ⅲ.직무목적, Ⅴ.직무수행요건)
    - dbo.DuksanPortal_JobSurveyDuty     : 직무조사표 Ⅳ.직무내용 (단위업무·세부절차·전결권자·난이도·숙련도·빈도·소요시간·업무비중 100%)

    같은 DDL이 src/lib/worklog-schema.ts에도 있습니다. 한쪽을 고치면 다른 쪽도 고쳐 주세요.
    업무 구분은 시스템 정의 코드(IT팀: WORKLOG, 타 부서: WORKLOG_DEPT_{DeptSeq} 등)를 사용합니다.
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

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
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

PRINT N'[TABLE] 전사 범용 업무일지·직무조사표(IT_0006) 테이블 5종 확인/생성 완료';
GO
