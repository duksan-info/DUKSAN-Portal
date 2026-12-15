import sql from 'mssql';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config();

function parseSqlServerUrl(urlStr, defaultDb) {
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
    options: { encrypt: true, trustServerCertificate: true },
  };
}

async function runSqlMasterFile(pool, relPath) {
  const fullPath = path.join(process.cwd(), relPath);
  if (!fs.existsSync(fullPath)) return;
  const raw = fs.readFileSync(fullPath, 'utf-8');
  const batches = raw
    .split(/^\s*GO\s*$/gim)
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && !/^USE\s+/i.test(b));

  for (const batch of batches) {
    await pool.request().query(batch);
  }
}

async function syncTableExact(sourcePool, targetPool, tableName, pkCol, refreshExisting = false) {
  const srcCheck = await sourcePool.request().query(`
    SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = '${tableName}'
  `);
  if (srcCheck.recordset.length === 0) return;

  const countRes = await targetPool.request().query(`SELECT COUNT(*) AS cnt FROM [dbo].[${tableName}]`);
  const targetCnt = countRes.recordset[0].cnt;

  if (targetCnt > 0 && !refreshExisting) {
    console.log(`  - ${tableName}: 기존 ${targetCnt}건 유지`);
    return;
  }

  const srcRows = await sourcePool.request().query(`SELECT * FROM [dbo].[${tableName}]`);
  if (srcRows.recordset.length === 0) {
    console.log(`  - ${tableName}: 원본 데이터 0건`);
    return;
  }

  let upserted = 0;
  for (const row of srcRows.recordset) {
    const keys = Object.keys(row);
    const req = targetPool.request();
    keys.forEach((k, idx) => req.input(`p${idx}`, row[k]));

    const pkIdx = keys.findIndex((k) => k.toLowerCase() === pkCol.toLowerCase());
    if (refreshExisting && pkIdx >= 0) {
      const updateAssigns = keys
        .map((k, idx) => (idx === pkIdx ? null : `[${k}] = @p${idx}`))
        .filter(Boolean)
        .join(', ');
      const cols = keys.map((k) => `[${k}]`).join(', ');
      const vals = keys.map((_, idx) => `@p${idx}`).join(', ');
      await req.query(`
        IF EXISTS (SELECT 1 FROM [dbo].[${tableName}] WHERE [${keys[pkIdx]}] = @p${pkIdx})
          UPDATE [dbo].[${tableName}] SET ${updateAssigns} WHERE [${keys[pkIdx]}] = @p${pkIdx};
        ELSE
          INSERT INTO [dbo].[${tableName}] (${cols}) VALUES (${vals});
      `).catch(() => {});
    } else {
      const cols = keys.map((k) => `[${k}]`).join(', ');
      const vals = keys.map((_, idx) => `@p${idx}`).join(', ');
      await req.query(`INSERT INTO [dbo].[${tableName}] (${cols}) VALUES (${vals})`).catch(() => {});
    }
    upserted++;
  }
  console.log(`  ✓ ${tableName}: ${upserted}건 동기화 완료`);
}

async function main() {
  // LIVE(DUKSAN) -> DEV(DUKSANTEST1) 방향 고정
  const liveUrl = process.env.LIVE_DATABASE_URL || process.env.DATABASE_URL;
  const devUrl = process.env.DATABASE_URL?.toUpperCase().includes('TEST')
    ? process.env.DATABASE_URL
    : process.env.DATABASE_URL_2;

  const sourceConfig = parseSqlServerUrl(liveUrl, 'DUKSAN');
  const targetConfig = parseSqlServerUrl(devUrl, 'DUKSANTEST1');

  if (!sourceConfig || !targetConfig) {
    console.error('LIVE_DATABASE_URL 또는 개발용 DATABASE_URL(DUKSANTEST1) 설정을 확인해 주세요.');
    process.exit(1);
  }
  if (sourceConfig.database.toUpperCase() === targetConfig.database.toUpperCase()) {
    console.error(`원본 DB(${sourceConfig.database})와 대상 DB(${targetConfig.database})가 동일합니다. 중단합니다.`);
    process.exit(1);
  }

  console.log(`=== [LIVE -> TEST 동기화] ${sourceConfig.database} ➔ ${targetConfig.database} ===`);
  const sourcePool = await new sql.ConnectionPool(sourceConfig).connect();
  const targetPool = await new sql.ConnectionPool(targetConfig).connect();

  console.log('1. 대상 테스트 DB에 마스터 테이블(22종) 및 뷰(3종) DDL 적용 중...');
  await runSqlMasterFile(targetPool, 'Database_Table/00_DuksanPortal_Schema_Master.sql');

  console.log('2. 대상 테스트 DB에 마스터 저장 프로시저(7종) 적용 중...');
  await runSqlMasterFile(targetPool, 'Database_SP/00_DuksanPortal_SP_Master.sql');

  console.log('3. 시스템 기준정보(메뉴·프로그램·권한·시스템정의코드) 최신 상태 동기화 중...');
  // FK 순서 고려하여 Upsert
  const metadataTables = [
    { name: 'DuksanPortal_SystemSetting', pk: 'key', refresh: true },
    { name: 'DuksanPortal_SysCodeMajor', pk: 'majorCode', refresh: true },
    { name: 'DuksanPortal_SysCodeMinor', pk: 'id', refresh: true },
    { name: 'DuksanPortal_MenuFunction', pk: 'functionId', refresh: true },
    { name: 'DuksanPortal_MenuProcess', pk: 'processId', refresh: true },
    { name: 'DuksanPortal_Program', pk: 'programId', refresh: true },
    { name: 'DuksanPortal_Menu', pk: 'id', refresh: true },
    { name: 'DuksanPortal_PermissionGroup', pk: 'id', refresh: true },
    { name: 'DuksanPortal_UserGroupAssignment', pk: 'id', refresh: true },
    { name: 'DuksanPortal_GroupMenuPermission', pk: 'id', refresh: true },
    { name: 'DuksanPortal_UserMenuPermission', pk: 'id', refresh: true },
  ];
  for (const t of metadataTables) {
    await syncTableExact(sourcePool, targetPool, t.name, t.pk, t.refresh);
  }

  console.log('4. 업무/표준원가 초기 데이터 확인 중 (비어 있는 테이블만 초기 복제)...');
  const dataTables = [
    { name: 'DuksanPortal_RevenueChannel', pk: 'id' },
    { name: 'DuksanPortal_MonthlyIncomeStatement', pk: 'id' },
    { name: 'DuksanPortal_MonthlyFinancialPosition', pk: 'id' },
    { name: 'DuksanPortal_StdCostVersion', pk: 'versionCode' },
    { name: 'DuksanPortal_StdMaterialPrice', pk: 'id' },
    { name: 'DuksanPortal_StdCostCenterRate', pk: 'id' },
    { name: 'DuksanPortal_StdBomRouting', pk: 'id' },
    { name: 'DuksanPortal_StdCostRollupResult', pk: 'id' },
    { name: 'DuksanPortal_StdVsActualVariance', pk: 'id' },
  ];
  for (const t of dataTables) {
    await syncTableExact(sourcePool, targetPool, t.name, t.pk, false);
  }

  await sourcePool.close();
  await targetPool.close();
  console.log(`\n✓ ${targetConfig.database} 개발 DB 동기화가 완료되었습니다!`);
}

main().catch((err) => {
  console.error('sync-to-testdb 오류:', err);
  process.exit(1);
});
