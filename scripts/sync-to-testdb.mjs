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
    server: matchHostPort ? matchHostPort[1] : 'localhost',
    port: matchHostPort && matchHostPort[2] ? parseInt(matchHostPort[2], 10) : 1433,
    database: matchDb ? matchDb[1] : defaultDb,
    user: matchUser ? matchUser[1] : 'sa',
    password: matchPwd ? matchPwd[1] : '',
    options: { encrypt: true, trustServerCertificate: true }
  };
}

async function main() {
  const sourceConfig = parseSqlServerUrl(process.env.DATABASE_URL, 'DUKSAN');
  const targetConfig = parseSqlServerUrl(process.env.DATABASE_URL_2, 'DUKSANTEST1');

  if (!sourceConfig || !targetConfig) {
    console.error('DATABASE_URL or DATABASE_URL_2 is not set in .env');
    process.exit(1);
  }

  console.log(`Connecting to source (${sourceConfig.database}) and target (${targetConfig.database})...`);
  const sourcePool = await sql.connect(sourceConfig);
  const targetPool = await new sql.ConnectionPool(targetConfig).connect();

  console.log('1. Connected to both databases.');

  // Tables to synchronize (DuksanBI 자체 관리 테이블 22종 전체)
  const tables = [
    'DuksanBI_MenuFunction',
    'DuksanBI_MenuProcess',
    'DuksanBI_Program',
    'DuksanBI_Menu',
    'DuksanBI_PermissionGroup',
    'DuksanBI_UserGroupAssignment',
    'DuksanBI_GroupMenuPermission',
    'DuksanBI_UserMenuPermission',
    'DuksanBI_AuditEvent',
    'DuksanBI_RevenueChannel',
    'DuksanBI_SystemSetting',
    'DuksanBI_MonthlyIncomeStatement',
    'DuksanBI_MonthlyFinancialPosition',
    'DuksanBI_StdCostVersion',
    'DuksanBI_StdMaterialPrice',
    'DuksanBI_StdCostCenterRate',
    'DuksanBI_StdBomRouting',
    'DuksanBI_StdCostRollupResult',
    'DuksanBI_StdVsActualVariance',
    'DuksanBI_StdBatchJobLog',
    'DuksanBI_SysCodeMajor',
    'DuksanBI_SysCodeMinor'
  ];

  for (const table of tables) {
    // Check if table exists in target
    const checkTarget = await targetPool.request().query(`
      SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = '${table}'
    `);

    if (checkTarget.recordset.length === 0) {
      console.log(`Creating table ${table} in DUKSANTEST1...`);
      // Get column definitions from source
      const colRes = await sourcePool.request().query(`
        SELECT 
          COLUMN_NAME, 
          DATA_TYPE, 
          CHARACTER_MAXIMUM_LENGTH, 
          NUMERIC_PRECISION, 
          NUMERIC_SCALE, 
          IS_NULLABLE,
          COLUMN_DEFAULT
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = '${table}'
        ORDER BY ORDINAL_POSITION
      `);

      // Get Primary Key columns
      const pkRes = await sourcePool.request().query(`
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
        WHERE OBJECTPROPERTY(OBJECT_ID(CONSTRAINT_SCHEMA + '.' + QUOTENAME(CONSTRAINT_NAME)), 'IsPrimaryKey') = 1
        AND TABLE_NAME = '${table}'
      `);
      const pks = pkRes.recordset.map(r => `[${r.COLUMN_NAME}]`);

      const colDefs = colRes.recordset.map(c => {
        let typeStr = c.DATA_TYPE.toUpperCase();
        if (['VARCHAR', 'NVARCHAR', 'CHAR', 'NCHAR'].includes(typeStr)) {
          typeStr += c.CHARACTER_MAXIMUM_LENGTH === -1 ? '(MAX)' : `(${c.CHARACTER_MAXIMUM_LENGTH})`;
        } else if (['DECIMAL', 'NUMERIC'].includes(typeStr)) {
          typeStr += `(${c.NUMERIC_PRECISION}, ${c.NUMERIC_SCALE})`;
        }
        const nullStr = c.IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL';
        const defStr = c.COLUMN_DEFAULT ? `DEFAULT ${c.COLUMN_DEFAULT}` : '';
        return `  [${c.COLUMN_NAME}] ${typeStr} ${nullStr} ${defStr}`.trimEnd();
      });

      if (pks.length > 0) {
        colDefs.push(`  CONSTRAINT [PK_${table}] PRIMARY KEY (${pks.join(', ')})`);
      }

      const createSql = `
CREATE TABLE [dbo].[${table}] (
${colDefs.join(',\n')}
);
      `;
      await targetPool.request().query(createSql);
      console.log(` Table ${table} created successfully.`);
    } else {
      console.log(` Table ${table} already exists in DUKSANTEST1.`);
    }

    // Copy initial data if target table is empty
    const countTarget = await targetPool.request().query(`SELECT COUNT(*) AS cnt FROM [dbo].[${table}]`);
    if (countTarget.recordset[0].cnt === 0) {
      const sourceRows = await sourcePool.request().query(`SELECT * FROM [dbo].[${table}]`);
      if (sourceRows.recordset.length > 0) {
        console.log(` Copying ${sourceRows.recordset.length} rows to ${table}...`);
        for (const row of sourceRows.recordset) {
          const keys = Object.keys(row);
          const cols = keys.map(k => `[${k}]`).join(', ');
          const req = targetPool.request();
          const valPlaceholders = keys.map((k, i) => {
            req.input(`p${i}`, row[k]);
            return `@p${i}`;
          }).join(', ');
          await req.query(`INSERT INTO [dbo].[${table}] (${cols}) VALUES (${valPlaceholders})`);
        }
        console.log(` Copied ${sourceRows.recordset.length} rows to ${table}.`);
      }
    }
  }

  // 2. Install Stored Procedures
  console.log('\n2. Installing Stored Procedures in DUKSANTEST1...');
  const spFiles = [
    '01_DuksanBI_USER.sql',
    '02_DuksanBI_SP_GetAccessibleMenus.sql',
    '03_DuksanBI_SP_GetMonthlyFinancialPosition.sql',
    '04_DuksanBI_SP_GetMonthlyIncomeStatement.sql'
  ];

  for (const f of spFiles) {
    const filePath = path.join(process.cwd(), 'Database_SP', f);
    if (fs.existsSync(filePath)) {
      let content = fs.readFileSync(filePath, 'utf-8');
      // Remove GO and comments before CREATE/ALTER
      // Split by GO
      const batches = content
        .split(/^\s*GO\s*$/im)
        .map(b => b.trim())
        .filter(b => b.length > 0);

      for (const batch of batches) {
        // Change ALTER PROCEDURE to CREATE OR ALTER PROCEDURE
        let cleanBatch = batch.replace(/ALTER\s+PROCEDURE/i, 'CREATE OR ALTER PROCEDURE');
        cleanBatch = cleanBatch.replace(/CREATE\s+PROCEDURE/i, 'CREATE OR ALTER PROCEDURE');
        try {
          await targetPool.request().query(cleanBatch);
        } catch (e) {
          console.error(` Error in batch of ${f}:`, e.message);
        }
      }
      console.log(` Installed SP ${f}`);
    }
  }

  // 3. Ensure user 000303 has group assignments in DUKSANTEST1
  console.log('\n3. Verifying user 000303 permissions in DUKSANTEST1...');
  const groups = [
    'cmuupuizk0000xs5oresz5aoj',
    'cmuupuj1i0009xs5oimxjk0bn',
    'cmuupuj1w000fxs5o0rxbnjir',
    'cmuupuj22000ixs5oaqf1ktsr',
  ];
  for (const g of groups) {
    await targetPool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.DuksanBI_UserGroupAssignment WHERE userId = '000303' AND groupId = '${g}')
      BEGIN
        INSERT INTO dbo.DuksanBI_UserGroupAssignment (id, userId, groupId)
        VALUES ('assign_000303_' + '${g.slice(-6)}', '000303', '${g}');
      END
    `);
  }

  // 4. Test login SP
  console.log('\n4. Testing DuksanBI_USER for 000303 in DUKSANTEST1...');
  const testSp = await targetPool.request()
    .input('InputUserid', sql.NVarChar, '000303')
    .input('InputPWD', sql.VarChar, '000303') // try 000303 or test if SP executes
    .input('UserName', sql.NVarChar, '')
    .input('IsReturn', sql.Int, 1)
    .execute('dbo.DuksanBI_USER');
  console.log(' DuksanBI_USER Execution Result:', testSp.recordset);

  // 5. Test GetAccessibleMenus SP
  const testMenus = await targetPool.request()
    .input('InputUserId', sql.NVarChar, '000303')
    .execute('dbo.DuksanBI_SP_GetAccessibleMenus');
  console.log(` DuksanBI_SP_GetAccessibleMenus Result count: ${testMenus.recordset.length} menus accessible.`);

  await sourcePool.close();
  await targetPool.close();
  console.log('\nAll sync tasks completed successfully!');
}

main().catch(console.error);
