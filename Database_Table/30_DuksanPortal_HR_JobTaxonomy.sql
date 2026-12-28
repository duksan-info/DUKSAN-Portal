/******
    DuksanPortal 인사 직무 입력 설정 · 부서/TF 권한 위임 및 이관 (HR_0000) 테이블 DDL (5종)
    - dbo.DuksanPortal_HR_JobLevelConfig : 직무 계층 레벨(L1 ~ L10) 명칭 설정 (기본: L1 업무, L2 단위, L3 구분 ...)
    - dbo.DuksanPortal_HR_JobNode        : N단계(최대 L10) 계층형 직무 마스터 트리 및 직무 설명
    - dbo.DuksanPortal_HR_JobTfOrg       : 사내 TF · 프로젝트 가상조직 마스터 (영림원 ERP _TDADept 보완)
    - dbo.DuksanPortal_HR_JobTfMember    : TF · 프로젝트 조직 소속 구성원
    - dbo.DuksanPortal_HR_JobGrant       : 부서(DEPT) · TF · 개인(USER)별 직무 사용(USE) / 직무오너 위임(OWNER) 권한 및 이관 이력
    - dbo.DuksanPortal_WorkTask.jobNodeId: 업무일지 업무(WorkTask) ↔ 직무 마스터 노드 연결 열

    같은 DDL이 src/lib/hr-taxonomy-schema.ts 에도 있습니다. 한쪽을 고치면 다른 쪽도 고쳐 주세요.
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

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
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_WorkTask', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'jobNodeId') IS NULL
BEGIN
    ALTER TABLE dbo.DuksanPortal_WorkTask ADD [jobNodeId] BIGINT NULL;
END
GO

PRINT N'[TABLE] 직무 입력 설정 · 부서/TF 권한 위임 및 이관(HR_0000) 테이블 5종 확인/생성 완료';
GO
