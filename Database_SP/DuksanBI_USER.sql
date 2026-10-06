/****** Object:  StoredProcedure [dbo].[DuksanBI_USER]    
DuksanBI에서 사용할 Login SP
20261002 최초 생성 MIchael
******/
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO
ALTER PROCEDURE [dbo].[DuksanBI_USER]                                                                  
@InputUserid NVARCHAR(100)
,@InputPWD VARCHAR(100)
,@UserName NVARCHAR(100)
, @IsReturn INT                            
                                                                  

AS                                                                  
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (
        SELECT 1
        FROM _TCAUser A WITH (NOLOCK)
        WHERE A.UserId   = @InputUserid
        AND A.LoginPwd = CONVERT(VARCHAR(MAX), HASHBYTES('SHA2_512', @InputPWD), 2)
    )
    BEGIN
        SELECT 
            A.UserId                      AS UserId,       -- 1항
            A.LoginPwd                    AS LoginPwd,     -- 2항 (원하면 NULL로 해도 됨)
            A.UserName                    AS UserName,     -- 3항
            1                             AS LoginStatus,  -- 4항: 1 = 접속 가능
            ISNULL(A.EmpSeq, 0)           AS EmpSeq        -- 5항: 사원의 시스템 키 (empseq)
        FROM _TCAUser A WITH (NOLOCK)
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
--프로시저 END