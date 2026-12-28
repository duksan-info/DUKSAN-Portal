/******
    DuksanPortal 전사 범용 업무일지(IT_0006 / 전사 확장 호환) 테이블 DDL (3종)
    - dbo.DuksanPortal_WorkTask          : 업무 (부서/팀코드, 제목, 구분, 상태, 난이도 1~5, 후속일)
    - dbo.DuksanPortal_WorkLog           : 일지 (업무마다 날짜·작업자별 수행 내역 및 투입시간)
    - dbo.DuksanPortal_WorkTaskRequester : 업무별 요청자 (이름·부서를 입력 시점 그대로 보관)
    직무조사표와 인사평가는 29_DuksanPortal_HR_JobSurvey.sql에 있습니다.

    WorkTask의 일부 열은 처리예정 탭과 장기미결과제 탭에서 씁니다.
    - isLongTerm   : 1이면 장기미결과제 탭에 두는 업무
    - actionPlan   : 처리예정 내용, 장기미결과제에서는 현상 및 요구사항
    - solutionText : 처리방안
    - followUpDate : 후속일, 장기미결과제에서는 다음 확인일
    - priority     : 우선순위 (1 긴급, 2 중기, 3 장기, NULL 보통)
    - ownerUserId  : 담당 (NULL이면 미정)
    - receivedDate : 발생일
    - sourceRef    : '처리예정'으로 시작하면 일지 없이 등록한 업무. 이관할 때는 '처리예정:엑셀 2803행'처럼 뒤에 원본 위치를 붙입니다.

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
        [solutionText] NVARCHAR(MAX)  NULL,
        [isLongTerm]   BIT            NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_isLongTerm DEFAULT (0),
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

-- 장기미결과제 탭(2026-12-24)에서 쓰는 열. 처리예정에 우선순위 '장기'로 넣어 둔 업무는 새 탭으로 옮깁니다.
IF COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'isLongTerm') IS NULL
BEGIN
    ALTER TABLE dbo.DuksanPortal_WorkTask ADD
        [solutionText] NVARCHAR(MAX) NULL,
        [isLongTerm]   BIT NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_isLongTerm DEFAULT (0);
    EXEC(N'UPDATE dbo.DuksanPortal_WorkTask SET isLongTerm = 1 WHERE priority = 3 AND sourceRef LIKE N''처리예정%''');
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

IF COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'jobNodeId') IS NULL
BEGIN
    ALTER TABLE dbo.DuksanPortal_WorkTask ADD [jobNodeId] BIGINT NULL;
END
GO

PRINT N'[TABLE] 전사 범용 업무일지(IT_0006) 테이블 3종 확인/생성 완료';
GO
