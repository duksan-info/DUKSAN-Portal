/****** Object: Table [dbo].[DuksanPortal_MonthlyIncomeStatement] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_MonthlyIncomeStatement', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MonthlyIncomeStatement (
        [id]                   NVARCHAR(30)   NOT NULL,
        [yearMonth]            NVARCHAR(10)   NOT NULL, -- format 'YYYY-MM'
        [revenue]              BIGINT         NOT NULL, -- 매출액
        [cogs]                 BIGINT         NOT NULL, -- 매출원가
        [grossProfit]          BIGINT         NOT NULL, -- 매출총이익
        [operatingExpenses]    BIGINT         NOT NULL, -- 판매비와 관리비
        [operatingIncome]      BIGINT         NOT NULL, -- 영업이익
        [nonOperatingIncome]   BIGINT         NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyIncomeStatement_nonOperatingIncome DEFAULT (0),
        [nonOperatingExpenses] BIGINT         NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyIncomeStatement_nonOperatingExpenses DEFAULT (0),
        [netIncome]            BIGINT         NOT NULL, -- 당기순이익
        [notes]                NVARCHAR(500)  NULL,
        [createdAt]            DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyIncomeStatement_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt]            DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyIncomeStatement_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_MonthlyIncomeStatement PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_MonthlyIncomeStatement_yearMonth UNIQUE NONCLUSTERED ([yearMonth] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MonthlyIncomeStatement_yearMonth 
        ON dbo.DuksanPortal_MonthlyIncomeStatement ([yearMonth] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_MonthlyIncomeStatement 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_MonthlyIncomeStatement 테이블이 이미 존재합니다.';
END
GO
