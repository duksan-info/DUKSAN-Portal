/****** 
    DuksanBI Stored Procedure Master Deployment Script
    Target DBMS : Microsoft SQL Server 2016+ (MSSQL)
    Target DB   : DUKSAN / DuksanBI
    Author      : DuksanBI Architecture Team
    Date        : 2026-10-20
    Version     : 1.0.0
    Description : DuksanBI 시스템에서 사용되는 4개 핵심 저장 프로시저 통합 생성/갱신 스크립트
******/

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

PRINT N'>>> DuksanBI Stored Procedure 일괄 배포를 시작합니다...';
GO


/* ==============================================================================
   1. [PROCEDURE] dbo.DuksanBI_USER
   - 영림원 ERP _TCAUser 인증 및 SHA2_512 비밀번호 검증
   ============================================================================== */
CREATE OR ALTER PROCEDURE dbo.DuksanBI_USER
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
            A.UserId                      AS UserId,       -- 1항
            NULL                          AS LoginPwd,     -- 2항: 보안상 비밀번호 해시 미반환
            A.UserName                    AS UserName,     -- 3항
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
PRINT N'[CREATE/ALTER] dbo.DuksanBI_USER 생성 완료';
GO


/* ==============================================================================
   2. [PROCEDURE] dbo.DuksanBI_SP_GetAccessibleMenus
   - 사용자/권한그룹별 인가된 메뉴 트리 실시간 조회 (3-Tier 연동 및 isVisible 반영)
   ============================================================================== */
CREATE OR ALTER PROCEDURE dbo.DuksanBI_SP_GetAccessibleMenus
    @InputUserId NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    -- 1. 사용자 존재 여부 검사
    IF NOT EXISTS (SELECT 1 FROM dbo._TCAUser WITH (NOLOCK) WHERE UserId = @InputUserId)
    BEGIN
        SELECT TOP 0 * FROM dbo.[DuksanBI_Menu];
        RETURN;
    END

    -- 2. 관리자 권한 확인 (admin 계정 또는 GRP_ADMIN 그룹 소속인 경우 전체 메뉴 반환)
    IF LOWER(@InputUserId) = N'admin' OR EXISTS (
        SELECT 1 
        FROM dbo.[DuksanBI_UserGroupAssignment] uga WITH (NOLOCK)
        INNER JOIN dbo.[DuksanBI_PermissionGroup] pg WITH (NOLOCK) ON uga.groupId = pg.id
        WHERE uga.userId = @InputUserId AND pg.code IN (N'GRP_ADMIN', N'ADMIN')
    )
    BEGIN
        SELECT * 
        FROM dbo.[DuksanBI_Menu] WITH (NOLOCK)
        WHERE [isVisible] = 1
        ORDER BY [type] ASC, [sortOrder] ASC;
        RETURN;
    END

    -- 3. 일반 사용자: 그룹 인가 메뉴 + 개인 직접 인가 메뉴 합집합 (UNION)
    ;WITH UserGroupMenus AS (
        SELECT gmp.menuId
        FROM dbo.[DuksanBI_UserGroupAssignment] uga WITH (NOLOCK)
        INNER JOIN dbo.[DuksanBI_GroupMenuPermission] gmp WITH (NOLOCK) ON uga.groupId = gmp.groupId
        WHERE uga.userId = @InputUserId
    ),
    UserDirectMenus AS (
        SELECT ump.menuId
        FROM dbo.[DuksanBI_UserMenuPermission] ump WITH (NOLOCK)
        WHERE ump.userId = @InputUserId
    ),
    MergedMenuIds AS (
        SELECT menuId FROM UserGroupMenus
        UNION
        SELECT menuId FROM UserDirectMenus
    )
    SELECT m.*
    FROM dbo.[DuksanBI_Menu] m WITH (NOLOCK)
    INNER JOIN MergedMenuIds mmi ON m.id = mmi.menuId
    WHERE m.[isVisible] = 1
    ORDER BY m.[type] ASC, m.[sortOrder] ASC;
END
GO
PRINT N'[CREATE/ALTER] dbo.DuksanBI_SP_GetAccessibleMenus 생성 완료';
GO


/* ==============================================================================
   3. [PROCEDURE] dbo.DuksanBI_SP_GetMonthlyFinancialPosition
   - 연도/기간별 월별 재무상태표 (대차대조표) 조회
   ============================================================================== */
CREATE OR ALTER PROCEDURE dbo.DuksanBI_SP_GetMonthlyFinancialPosition
    @Year NVARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Year IS NULL OR @Year = ''
    BEGIN
        SELECT * 
        FROM dbo.[DuksanBI_MonthlyFinancialPosition] WITH (NOLOCK)
        ORDER BY [yearMonth] ASC;
    END
    ELSE
    BEGIN
        SELECT * 
        FROM dbo.[DuksanBI_MonthlyFinancialPosition] WITH (NOLOCK)
        WHERE [yearMonth] LIKE @Year + N'-%'
        ORDER BY [yearMonth] ASC;
    END
END
GO
PRINT N'[CREATE/ALTER] dbo.DuksanBI_SP_GetMonthlyFinancialPosition 생성 완료';
GO


/* ==============================================================================
   4. [PROCEDURE] dbo.DuksanBI_SP_GetMonthlyIncomeStatement
   - 연도/기간별 월별 손익계산서 (매출/원가/영업이익/순이익) 조회
   ============================================================================== */
CREATE OR ALTER PROCEDURE dbo.DuksanBI_SP_GetMonthlyIncomeStatement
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
PRINT N'[CREATE/ALTER] dbo.DuksanBI_SP_GetMonthlyIncomeStatement 생성 완료';
GO

PRINT N'>>> 모든 DuksanBI Stored Procedure 배포가 성공적으로 완료되었습니다.';
GO
