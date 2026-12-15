/****** Object:  StoredProcedure [dbo].[DuksanPortal_USER]    
      DuksanPortal Stored Procedure - 사용자 로그인 및 비밀번호 인증
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[DuksanPortal_USER]                                                                  
    @InputUserid NVARCHAR(100),
    @InputPWD    VARCHAR(100),
    @UserName    NVARCHAR(100) = NULL,
    @IsReturn    INT = NULL
AS                                                                  
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (
        SELECT 1
        FROM dbo._TCAUser A WITH (NOLOCK)
        WHERE A.UserId   = @InputUserid
        AND A.LoginPwd = CONVERT(VARCHAR(MAX), HASHBYTES('SHA2_512', @InputPWD), 2)
    )
    BEGIN
        SELECT 
            A.UserId                      AS UserId,       -- 1항: 사용자 ID
            NULL                          AS LoginPwd,     -- 2항: 보안상 비밀번호 해시 미반환
            A.UserName                    AS UserName,     -- 3항: 사용자 이름
            1                             AS LoginStatus,  -- 4항: 1 = 접속 가능
            ISNULL(A.EmpSeq, 0)           AS EmpSeq        -- 5항: 사원의 시스템 키 (EmpSeq)
        FROM dbo._TCAUser A WITH (NOLOCK)
        WHERE A.UserId   = @InputUserid
        AND A.LoginPwd = CONVERT(VARCHAR(MAX), HASHBYTES('SHA2_512', @InputPWD), 2);
    END
    ELSE
    BEGIN
        SELECT 
            @InputUserid                  AS UserId,       -- 1항
            NULL                          AS LoginPwd,     -- 2항
            NULL                          AS UserName,     -- 3항
            2                             AS LoginStatus,  -- 4항: 2 = 접속 불가
            0                             AS EmpSeq;       -- 5항
    END
END
GO
