/****** Object:  StoredProcedure [dbo].[DuksanBI_SP_GetMonthlyIncomeStatement]    
      DuksanBI Stored Procedure
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO
IF OBJECT_ID(N'dbo.DuksanBI_SP_GetMonthlyIncomeStatement', N'P') IS NOT NULL
    DROP PROCEDURE dbo.DuksanBI_SP_GetMonthlyIncomeStatement;
GO

CREATE PROCEDURE dbo.DuksanBI_SP_GetMonthlyIncomeStatement
    @Year NVARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Year IS NULL OR @Year = ''
    BEGIN
        SELECT * 
        FROM dbo.[DuksanBI_MonthlyIncomeStatement] WITH (NOLOCK)
        ORDER BY [yearMonth] ASC;
    END
    ELSE
    BEGIN
        SELECT * 
        FROM dbo.[DuksanBI_MonthlyIncomeStatement] WITH (NOLOCK)
        WHERE [yearMonth] LIKE @Year + N'-%'
        ORDER BY [yearMonth] ASC;
    END
END
GO
