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

  const sample = await pool.request().query("SELECT TOP 1 * FROM dbo._TCAUser WHERE UserId = 'gslee'");
  console.log('Sample gslee row:', sample.recordset[0]);

  const maxSeqRes = await pool.request().query("SELECT MAX(UserSeq) AS maxSeq FROM dbo._TCAUser");
  let nextSeq = (maxSeqRes.recordset[0]?.maxSeq || 1000) + 1;
  console.log('Next UserSeq:', nextSeq);

  const adminCheck = await pool.request().query("SELECT * FROM dbo._TCAUser WHERE UserId = 'admin'");
  if (adminCheck.recordset.length === 0) {
    console.log('Inserting admin with UserSeq:', nextSeq);
    await pool.request().query(`
      INSERT INTO dbo._TCAUser (CompanySeq, UserSeq, UserId, UserType, UserName, EmpSeq, LoginPwd)
      VALUES (1, ${nextSeq++}, 'admin', 0, N'시스템 관리자', 0, CONVERT(VARCHAR(MAX), HASHBYTES('SHA2_512', 'admin1234'), 2))
    `);
    console.log('Admin user inserted.');
  }

  // Also check if admin has assignments in DuksanBI_UserGroupAssignment
  const adminAssign = await pool.request().query("SELECT * FROM dbo.DuksanBI_UserGroupAssignment WHERE userId = 'admin'");
  console.log('Admin group assignments count:', adminAssign.recordset.length);

  // Test DuksanBI_USER SP for admin
  const testRes = await pool.request()
    .input('InputUserid', sql.NVarChar, 'admin')
    .input('InputPWD', sql.VarChar, 'admin1234')
    .input('UserName', sql.NVarChar, '')
    .input('IsReturn', sql.Int, 1)
    .execute('dbo.DuksanBI_USER');
  console.log('DuksanBI_USER SP for admin:', testRes.recordset);

  // Test DuksanBI_SP_GetAccessibleMenus for admin
  const menuRes = await pool.request()
    .input('InputUserId', sql.NVarChar, 'admin')
    .execute('dbo.DuksanBI_SP_GetAccessibleMenus');
  console.log('Accessible menus for admin:', menuRes.recordset.length);

  await pool.close();
}

main().catch(console.error);
