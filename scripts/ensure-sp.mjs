import sql from 'mssql';
import dotenv from 'dotenv';
dotenv.config();

async function main() {
  const pool = await sql.connect({
    server: '220.88.54.76',
    port: 21433,
    user: 'genuine',
    password: process.env.ERP_PASSWORD || 'Duksan209#',
    database: 'DUKSAN',
    options: { encrypt: true, trustServerCertificate: true }
  });

  const spSql = `
CREATE OR ALTER PROCEDURE dbo.DuksanBI_SP_GetAccessibleMenus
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
`;

  await pool.request().query(spSql);
  console.log('DuksanBI_SP_GetAccessibleMenus created/updated successfully!');

  const testAdmin = await pool.request().input('InputUserId', sql.NVarChar, 'admin').execute('dbo.DuksanBI_SP_GetAccessibleMenus');
  console.log('Admin accessible menus:', testAdmin.recordset.length);

  await pool.close();
}

main().catch(console.error);
