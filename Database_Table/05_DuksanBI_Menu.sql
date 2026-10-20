/****** Object:  Table [dbo].[DuksanBI_Menu]    
      DuksanBI 3-Tier Menu Architecture - 4. Menu Tree & Deployment (메뉴등록 및 배포)
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanBI_Menu', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanBI_Menu (
        [id]         NVARCHAR(30)   NOT NULL,
        [code]       NVARCHAR(100)  NOT NULL,
        [name]       NVARCHAR(200)  NOT NULL,
        [type]       NVARCHAR(50)   NOT NULL, -- 'SIDE_MAIN', 'SIDE_SUB', 'TOP_MAIN', 'TOP_SUB'
        [category]   NVARCHAR(50)   NULL,     -- 업무 구분 ('sale', 'product', 'finance', 'system' 등)
        [parentId]   NVARCHAR(100)  NULL,     -- 상위 메뉴 코드
        [path]       NVARCHAR(500)  NULL,     -- 라우팅 경로
        [icon]       NVARCHAR(100)  NULL,
        [sortOrder]  INT            NOT NULL CONSTRAINT DF_DuksanBI_Menu_sortOrder DEFAULT (0),
        -- 3-Tier K-System 매핑 컬럼
        [functionId] NVARCHAR(30)   NULL,
        [processId]  NVARCHAR(30)   NULL,
        [programId]  NVARCHAR(100)  NULL,
        [isVisible]  BIT            NOT NULL CONSTRAINT DF_DuksanBI_Menu_isVisible DEFAULT (1),
        CONSTRAINT PK_DuksanBI_Menu PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanBI_Menu_code UNIQUE NONCLUSTERED ([code] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanBI_Menu_func_proc 
        ON dbo.DuksanBI_Menu ([functionId] ASC, [processId] ASC, [programId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanBI_Menu_parentId 
        ON dbo.DuksanBI_Menu ([parentId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanBI_Menu_type_sortOrder 
        ON dbo.DuksanBI_Menu ([type] ASC, [sortOrder] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanBI_Menu 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanBI_Menu 테이블이 이미 존재합니다.';
END
GO
