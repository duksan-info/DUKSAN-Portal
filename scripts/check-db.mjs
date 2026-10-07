import sql from 'mssql';
import dotenv from 'dotenv';
dotenv.config();

async function check() {
  const config = {
    server: '220.88.54.76',
    port: 21433,
    user: 'genuine',
    password: process.env.ERP_PASSWORD || 'Duksan209#',
    database: 'DUKSAN',
    options: {
      encrypt: true,
      trustServerCertificate: true,
    }
  };
  try {
    const pool = await sql.connect(config);
    console.log('Connected to MSSQL DUKSAN successfully!');
    const res = await pool.request().query("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME LIKE 'DuksanBI%' OR TABLE_NAME = '_TCAUser' ORDER BY TABLE_NAME");
    console.log('Found tables:', res.recordset.map(r => r.TABLE_NAME));
    const groups = [
      'cmuupuizk0000xs5oresz5aoj',
      'cmuupuj1i0009xs5oimxjk0bn',
      'cmuupuj1w000fxs5o0rxbnjir',
      'cmuupuj22000ixs5oaqf1ktsr',
    ];
    for (const g of groups) {
      await pool.request().query(`
        IF NOT EXISTS (SELECT 1 FROM dbo.DuksanBI_UserGroupAssignment WHERE userId = '000303' AND groupId = '${g}')
        BEGIN
          INSERT INTO dbo.DuksanBI_UserGroupAssignment (id, userId, groupId)
          VALUES ('assign_000303_' + '${g.slice(-6)}', '000303', '${g}');
        END
      `);
    }

    const menus = await pool.request().input('InputUserId', sql.NVarChar, '000303').execute('dbo.DuksanBI_SP_GetAccessibleMenus');
    console.log('000303 accessible menus count:', menus.recordset.length);

    await pool.close();
  } catch (err) {
    console.error('Error connecting to MSSQL:', err.message);
  }
}
check();
