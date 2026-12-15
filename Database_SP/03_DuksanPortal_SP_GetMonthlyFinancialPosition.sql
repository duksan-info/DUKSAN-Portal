/****** Object:  StoredProcedure [dbo].[DuksanPortal_SP_GetMonthlyFinancialPosition]    
      DuksanPortal Stored Procedure - 연도/기간별 월별 재무상태표 (대차대조표) 조회
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_GetMonthlyFinancialPosition
    @Year NVARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Year IS NULL OR @Year = ''
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_MonthlyFinancialPosition] WITH (NOLOCK)
        ORDER BY [yearMonth] ASC;
    END
    ELSE
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_MonthlyFinancialPosition] WITH (NOLOCK)
        WHERE [yearMonth] LIKE @Year + N'-%'
        ORDER BY [yearMonth] ASC;
    END
END
GO
