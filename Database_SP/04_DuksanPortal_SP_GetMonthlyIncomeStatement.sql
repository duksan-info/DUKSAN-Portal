/****** Object:  StoredProcedure [dbo].[DuksanPortal_SP_GetMonthlyIncomeStatement]    
      DuksanPortal Stored Procedure - 연도/기간별 월별 손익계산서 조회
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_GetMonthlyIncomeStatement
    @Year NVARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Year IS NULL OR @Year = ''
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_MonthlyIncomeStatement] WITH (NOLOCK)
        ORDER BY [yearMonth] ASC;
    END
    ELSE
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_MonthlyIncomeStatement] WITH (NOLOCK)
        WHERE [yearMonth] LIKE @Year + N'-%'
        ORDER BY [yearMonth] ASC;
    END
END
GO
