/****** Object:  Table [dbo].[DuksanBI_MenuProcess]    
      DuksanBI 3-Tier Menu Architecture - 2. Menu Process (메뉴프로세스)
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanBI_MenuProcess', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanBI_MenuProcess (
        [processId]         NVARCHAR(30)   NOT NULL,
        [functionId]        NVARCHAR(30)   NOT NULL,
        [parentProcessId]   NVARCHAR(30)   NULL,
        [processName]       NVARCHAR(100)  NOT NULL,
        [processSort]       INT            NOT NULL CONSTRAINT DF_DuksanBI_MenuProcess_processSort DEFAULT (1),
        [wordName]          NVARCHAR(100)  NULL,
        [defaultProgramId]  NVARCHAR(100)  NULL,
        [remark]            NVARCHAR(500)  NULL,
        CONSTRAINT PK_DuksanBI_MenuProcess PRIMARY KEY CLUSTERED ([processId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanBI_MenuProcess_func_parent 
        ON dbo.DuksanBI_MenuProcess ([functionId] ASC, [parentProcessId] ASC, [processSort] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanBI_MenuProcess 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanBI_MenuProcess 테이블이 이미 존재합니다.';
END
GO
