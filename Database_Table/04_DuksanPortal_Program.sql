/****** Object:  Table [dbo].[DuksanPortal_Program]    
      DuksanPortal 3-Tier Menu Architecture - 3. Program Registry (프로그램 카탈로그)
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_Program', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_Program (
        [programId]    NVARCHAR(100)  NOT NULL,
        [programCode]  NVARCHAR(100)  NOT NULL,
        [programName]  NVARCHAR(200)  NOT NULL,
        [category]     NVARCHAR(50)   NULL,     -- 업무 영역 ('sale', 'product', 'finance', 'system' 등)
        [path]         NVARCHAR(500)  NOT NULL, -- Next.js 라우트 경로 (/user-dashboard/...)
        [icon]         NVARCHAR(100)  NULL,
        [description]  NVARCHAR(500)  NULL,
        [isActive]     BIT            NOT NULL CONSTRAINT DF_DuksanPortal_Program_isActive DEFAULT (1),
        CONSTRAINT PK_DuksanPortal_Program PRIMARY KEY CLUSTERED ([programId] ASC),
        CONSTRAINT UQ_DuksanPortal_Program_code UNIQUE NONCLUSTERED ([programCode] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_Program_cat_name 
        ON dbo.DuksanPortal_Program ([category] ASC, [programName] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_Program 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_Program 테이블이 이미 존재합니다.';
END
GO
