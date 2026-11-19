import sql from 'mssql';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config();

function parseSqlServerUrl(urlStr, defaultDb = 'DUKSAN') {
  if (!urlStr) return null;
  const matchHostPort = urlStr.match(/sqlserver:\/\/([^:;]+)(?::(\d+))?/i);
  const matchDb = urlStr.match(/database=([^;]+)/i);
  const matchUser = urlStr.match(/user=([^;]+)/i);
  const matchPwd = urlStr.match(/password=([^;]+)/i);
  return {
    server: matchHostPort ? matchHostPort[1] : '220.88.54.76',
    port: matchHostPort && matchHostPort[2] ? parseInt(matchHostPort[2], 10) : 21433,
    database: matchDb ? matchDb[1] : defaultDb,
    user: matchUser ? matchUser[1] : 'genuine',
    password: matchPwd ? matchPwd[1] : (process.env.ERP_PASSWORD || 'Duksan209#'),
    options: { encrypt: true, trustServerCertificate: true }
  };
}

async function main() {
  const dbConfig = parseSqlServerUrl(process.env.DATABASE_URL, 'DUKSAN');
  console.log(`Connecting to database ${dbConfig.database} on ${dbConfig.server}...`);
  const pool = await sql.connect(dbConfig);

  const spFiles = [
    '01_DuksanBI_USER.sql',
    '02_DuksanBI_SP_GetAccessibleMenus.sql',
    '03_DuksanBI_SP_GetMonthlyFinancialPosition.sql',
    '04_DuksanBI_SP_GetMonthlyIncomeStatement.sql',
    '05_DuksanBI_SP_STDCOST_SYNC_MASTER.sql',
    '06_DuksanBI_SP_STDCOST_ROLLUP_BATCH.sql',
    '07_DuksanBI_SP_STDCOST_VARIANCE_BATCH.sql'
  ];

  for (const file of spFiles) {
    const filePath = path.join(process.cwd(), 'Database_SP', file);
    if (!fs.existsSync(filePath)) {
      console.warn(`File not found: ${filePath}`);
      continue;
    }

    const rawSql = fs.readFileSync(filePath, 'utf-8');
    // Split batches by GO commands
    const batches = rawSql
      .split(/^\s*GO\s*$/gim)
      .map(b => b.trim())
      .filter(b => b.length > 0 && !b.startsWith('SET ANSI_NULLS') && !b.startsWith('SET QUOTED_IDENTIFIER'));

    for (const batch of batches) {
      if (
        batch.toUpperCase().includes('CREATE OR ALTER PROCEDURE') ||
        batch.toUpperCase().includes('DROP PROCEDURE')
      ) {
        console.log(`Deploying SP from ${file}...`);
        await pool.request().query(batch);
        console.log(`✓ ${file} applied successfully.`);
      }
    }
  }

  // Verification test
  const adminMenus = await pool.request()
    .input('InputUserId', sql.NVarChar, 'admin')
    .execute('dbo.DuksanBI_SP_GetAccessibleMenus');
  console.log(`\nVerification: Admin accessible menus count = ${adminMenus.recordset.length}`);

  await pool.close();
  console.log('All stored procedures ensured successfully!');
}

main().catch(err => {
  console.error('Error ensuring stored procedures:', err);
  process.exit(1);
});
