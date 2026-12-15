/******
    DuksanPortal IT팀 전용 통합 자산·인프라·라이선스·문서 관리 테이블 DDL (3종)
    - dbo.DuksanPortal_IT_Document   : IT 문서/매뉴얼 마스터 (60건 + 전체 원문/표/HTML 통합)
    - dbo.DuksanPortal_IT_LedgerItem : 13개 IT 관리 대장 통합 테이블 (공인IP, 전화번호, IP배정, 라이선스, 대조, 구매주문, 제조사계정, 네트워크장비, 프린터, PC프로그램, 모바일기기, 계약관리, 자료목록)
    - dbo.DuksanPortal_IT_ChangeLog  : IT 자산/문서 변경이력 (자동 + 수동 감사 로그)
******/

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_IT_Document', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_IT_Document (
        [docId]           NVARCHAR(30)   NOT NULL,
        [docNo]           INT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_docNo DEFAULT (0),
        [category]        NVARCHAR(100)  NOT NULL,
        [title]           NVARCHAR(500)  NOT NULL,
        [author]          NVARCHAR(100)  NULL,
        [regDate]         NVARCHAR(30)   NULL,
        [version]         NVARCHAR(30)   NULL,
        [retention]       NVARCHAR(50)   NULL,
        [officialDocNo]   NVARCHAR(100)  NULL,
        [summary]         NVARCHAR(MAX)  NULL,
        [fullBody]        NVARCHAR(MAX)  NULL,
        [rawTablesJson]   NVARCHAR(MAX)  NULL,
        [htmlSource]      NVARCHAR(MAX)  NULL,
        [tableCount]      INT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_tableCount DEFAULT (0),
        [attachmentCount] INT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_attachmentCount DEFAULT (0),
        [status]          NVARCHAR(50)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_status DEFAULT (N'미확인'),
        [ownerName]       NVARCHAR(100)  NULL,
        [checkedAt]       NVARCHAR(30)   NULL,
        [webUrl]          NVARCHAR(1000) NULL,
        [sheetName]       NVARCHAR(200)  NULL,
        [createdBy]       NVARCHAR(100)  NULL,
        [updatedBy]       NVARCHAR(100)  NULL,
        [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_createdAt DEFAULT (GETDATE()),
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_IT_Document PRIMARY KEY CLUSTERED ([docId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_Document_Category
        ON dbo.DuksanPortal_IT_Document ([category] ASC, [docNo] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_Document_Status
        ON dbo.DuksanPortal_IT_Document ([status] ASC);
    PRINT N'[CREATE TABLE] dbo.DuksanPortal_IT_Document 생성 완료';
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_IT_LedgerItem', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_IT_LedgerItem (
        [id]             NVARCHAR(50)   NOT NULL,
        [sheetKey]       NVARCHAR(40)   NOT NULL,
        [sortOrder]      INT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_sortOrder DEFAULT (0),
        [category]       NVARCHAR(200)  NULL,
        [subCategory]    NVARCHAR(200)  NULL,
        [primaryKey]     NVARCHAR(300)  NULL,
        [title]          NVARCHAR(500)  NULL,
        [status]         NVARCHAR(50)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_status DEFAULT (N'미확인'),
        [ownerName]      NVARCHAR(100)  NULL,
        [checkedAt]      NVARCHAR(30)   NULL,
        [docId]          NVARCHAR(30)   NULL,
        [sourceLocation] NVARCHAR(200)  NULL,
        [sourceUrl]      NVARCHAR(1000) NULL,
        [fieldsJson]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_fieldsJson DEFAULT (N'{}'),
        [searchText]     NVARCHAR(MAX)  NULL,
        [remark]         NVARCHAR(1000) NULL,
        [createdBy]      NVARCHAR(100)  NULL,
        [updatedBy]      NVARCHAR(100)  NULL,
        [createdAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_createdAt DEFAULT (GETDATE()),
        [updatedAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_IT_LedgerItem PRIMARY KEY CLUSTERED ([id] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_Sheet_Sort
        ON dbo.DuksanPortal_IT_LedgerItem ([sheetKey] ASC, [sortOrder] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_Sheet_Status
        ON dbo.DuksanPortal_IT_LedgerItem ([sheetKey] ASC, [status] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_DocId
        ON dbo.DuksanPortal_IT_LedgerItem ([docId] ASC);
    PRINT N'[CREATE TABLE] dbo.DuksanPortal_IT_LedgerItem 생성 완료';
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_IT_ChangeLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_IT_ChangeLog (
        [id]          NVARCHAR(50)   NOT NULL,
        [changedDate] NVARCHAR(30)   NOT NULL,
        [targetSheet] NVARCHAR(60)   NOT NULL,
        [targetId]    NVARCHAR(50)   NOT NULL,
        [fieldName]   NVARCHAR(200)  NOT NULL,
        [beforeValue] NVARCHAR(MAX)  NULL,
        [afterValue]  NVARCHAR(MAX)  NULL,
        [changedBy]   NVARCHAR(100)  NOT NULL,
        [reason]      NVARCHAR(500)  NULL,
        [isAuto]      BIT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_ChangeLog_isAuto DEFAULT (1),
        [createdAt]   DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_ChangeLog_createdAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_IT_ChangeLog PRIMARY KEY CLUSTERED ([id] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_ChangeLog_Created
        ON dbo.DuksanPortal_IT_ChangeLog ([createdAt] DESC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_ChangeLog_Target
        ON dbo.DuksanPortal_IT_ChangeLog ([targetSheet] ASC, [targetId] ASC);
    PRINT N'[CREATE TABLE] dbo.DuksanPortal_IT_ChangeLog 생성 완료';
END
GO
