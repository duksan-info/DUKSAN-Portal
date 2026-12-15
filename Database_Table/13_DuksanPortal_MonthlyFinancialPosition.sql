/****** Object: Table [dbo].[DuksanPortal_MonthlyFinancialPosition] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_MonthlyFinancialPosition', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MonthlyFinancialPosition (
        [id]                    NVARCHAR(30)   NOT NULL,
        [yearMonth]             NVARCHAR(10)   NOT NULL, -- format 'YYYY-MM'
        [currentAssets]         BIGINT         NOT NULL, -- 유동자산
        [nonCurrentAssets]      BIGINT         NOT NULL, -- 비유동자산
        [totalAssets]           BIGINT         NOT NULL, -- 자산총계
        [currentLiabilities]    BIGINT         NOT NULL, -- 유동부채
        [nonCurrentLiabilities] BIGINT         NOT NULL, -- 비유동부채
        [totalLiabilities]      BIGINT         NOT NULL, -- 부채총계
        [capitalStock]          BIGINT         NOT NULL, -- 자본금
        [capitalAdjustment]     BIGINT         NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyFinancialPosition_capitalAdjustment DEFAULT (0),
        [retainedEarnings]      BIGINT         NOT NULL, -- 이익잉여금
        [totalEquity]           BIGINT         NOT NULL, -- 자본총계
        [notes]                 NVARCHAR(500)  NULL,
        [createdAt]             DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyFinancialPosition_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt]             DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyFinancialPosition_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_MonthlyFinancialPosition PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_MonthlyFinancialPosition_yearMonth UNIQUE NONCLUSTERED ([yearMonth] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MonthlyFinancialPosition_yearMonth 
        ON dbo.DuksanPortal_MonthlyFinancialPosition ([yearMonth] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_MonthlyFinancialPosition 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_MonthlyFinancialPosition 테이블이 이미 존재합니다.';
END
GO
