/****** Object:  StoredProcedure [dbo].[DuksanBI_SP_GetAccessibleMenus]    
      DuksanBI Stored Procedure
      Database: DUKSAN ERP MSSQL
******/
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO
IF OBJECT_ID(N'dbo.DuksanBI_SP_GetAccessibleMenus', N'P') IS NOT NULL
    DROP PROCEDURE dbo.DuksanBI_SP_GetAccessibleMenus;
GO

CREATE   PROCEDURE dbo.DuksanBI_SP_GetAccessibleMenus
    @InputUserId NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo._TCAUser WITH (NOLOCK) WHERE UserId = @InputUserId)
    BEGIN
        SELECT TOP 0 * FROM dbo.[DuksanBI_Menu];
        RETURN;
    END

    IF LOWER(@InputUserId) = N'admin' OR EXISTS (
        SELECT 1 
        FROM dbo.[DuksanBI_UserGroupAssignment] uga WITH (NOLOCK)
        INNER JOIN dbo.[DuksanBI_PermissionGroup] pg WITH (NOLOCK) ON uga.groupId = pg.id
        WHERE uga.userId = @InputUserId AND pg.code IN (N'GRP_ADMIN', N'ADMIN')
    )
    BEGIN
        SELECT * 
        FROM dbo.[DuksanBI_Menu] WITH (NOLOCK)
        ORDER BY [type] ASC, [sortOrder] ASC;
        RETURN;
    END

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
    ORDER BY m.[type] ASC, m.[sortOrder] ASC;
END
GO
