/****** Object:  StoredProcedure [dbo].[DuksanPortal_SP_GetAccessibleMenus]    
      DuksanPortal Stored Procedure - 사용자/권한그룹별 인가 메뉴 실시간 조회
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_GetAccessibleMenus
    @InputUserId NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    -- 1. 사용자 존재 여부 검사
    IF NOT EXISTS (SELECT 1 FROM dbo._TCAUser WITH (NOLOCK) WHERE UserId = @InputUserId)
    BEGIN
        SELECT TOP 0 * FROM dbo.[DuksanPortal_Menu];
        RETURN;
    END

    -- 2. 관리자 권한 확인 (admin 계정 또는 GRP_ADMIN 그룹 소속인 경우 전체 메뉴 반환)
    IF LOWER(@InputUserId) = N'admin' OR EXISTS (
        SELECT 1 
        FROM dbo.[DuksanPortal_UserGroupAssignment] uga WITH (NOLOCK)
        INNER JOIN dbo.[DuksanPortal_PermissionGroup] pg WITH (NOLOCK) ON uga.groupId = pg.id
        WHERE uga.userId = @InputUserId AND pg.code IN (N'GRP_ADMIN', N'ADMIN')
    )
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_Menu] WITH (NOLOCK)
        WHERE [isVisible] = 1
        ORDER BY [type] ASC, [sortOrder] ASC;
        RETURN;
    END

    -- 3. 일반 사용자: 그룹 인가 메뉴 + 개인 직접 인가 메뉴 합집합 (UNION)
    ;WITH UserGroupMenus AS (
        SELECT gmp.menuId
        FROM dbo.[DuksanPortal_UserGroupAssignment] uga WITH (NOLOCK)
        INNER JOIN dbo.[DuksanPortal_GroupMenuPermission] gmp WITH (NOLOCK) ON uga.groupId = gmp.groupId
        WHERE uga.userId = @InputUserId
    ),
    UserDirectMenus AS (
        SELECT ump.menuId
        FROM dbo.[DuksanPortal_UserMenuPermission] ump WITH (NOLOCK)
        WHERE ump.userId = @InputUserId
    ),
    MergedMenuIds AS (
        SELECT menuId FROM UserGroupMenus
        UNION
        SELECT menuId FROM UserDirectMenus
    )
    SELECT m.*
    FROM dbo.[DuksanPortal_Menu] m WITH (NOLOCK)
    INNER JOIN MergedMenuIds mmi ON m.id = mmi.menuId
    WHERE m.[isVisible] = 1
    ORDER BY m.[type] ASC, m.[sortOrder] ASC;
END
GO
