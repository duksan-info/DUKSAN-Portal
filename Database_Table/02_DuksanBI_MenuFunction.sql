/****** Object:  Table [dbo].[DuksanBI_MenuFunction]    
      DuksanBI 3-Tier Menu Architecture - 1. Menu Function (메뉴기능)
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanBI_MenuFunction', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanBI_MenuFunction (
        [functionId]   NVARCHAR(30)   NOT NULL,
        [functionCode] NVARCHAR(50)   NOT NULL,
        [functionName] NVARCHAR(100)  NOT NULL,
        [sortOrder]    INT            NOT NULL CONSTRAINT DF_DuksanBI_MenuFunction_sortOrder DEFAULT (1000),
        [wordName]     NVARCHAR(100)  NULL,
        [isVisible]    BIT            NOT NULL CONSTRAINT DF_DuksanBI_MenuFunction_isVisible DEFAULT (1),
        [appType]      NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanBI_MenuFunction_appType DEFAULT ('Web'),
        [remark]       NVARCHAR(500)  NULL,
        [lastUserId]   NVARCHAR(50)   NULL,
        [updatedAt]    DATETIME2      NOT NULL CONSTRAINT DF_DuksanBI_MenuFunction_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanBI_MenuFunction PRIMARY KEY CLUSTERED ([functionId] ASC),
        CONSTRAINT UQ_DuksanBI_MenuFunction_code UNIQUE NONCLUSTERED ([functionCode] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanBI_MenuFunction_sortOrder 
        ON dbo.DuksanBI_MenuFunction ([sortOrder] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanBI_MenuFunction 생성 완료';
END
ELSE IF COL_LENGTH('dbo.DuksanBI_MenuFunction', 'appType') IS NULL
BEGIN
    ALTER TABLE dbo.DuksanBI_MenuFunction
        ADD [appType] NVARCHAR(20) NOT NULL CONSTRAINT DF_DuksanBI_MenuFunction_appType DEFAULT ('Web');
    PRINT N'[ALTER TABLE] dbo.DuksanBI_MenuFunction.appType 컬럼 추가 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanBI_MenuFunction 테이블이 이미 존재합니다.';
END
GO
