import sql from 'mssql';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config();

/**
 * [DEV(DUKSANTEST1) -> LIVE(DUKSAN) 안전 이관 스크립트]
 * - 개발 DB(DUKSANTEST1)에서 검증 완료한 테이블 스키마(DDL), 저장 프로시저(SP 7종),
 *   그리고 시스템 정의 코드·프로그램 등록·메뉴 구성·권한 그룹 메타데이터만 LIVE(DUKSAN)로 안전하게 Upsert 반영합니다.
 * - LIVE 운영 DB의 재무/원가/감사로그 등 현업 업무 데이터는 절대 덮어쓰거나 삭제하지 않습니다.
 */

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

async function cleanupRetiredTestMetadata(pool, label) {
  await pool.request().query(`
    IF OBJECT_ID(N'dbo.DuksanPortal_Menu', N'U') IS NOT NULL
    BEGIN
      DECLARE @RetiredMenuIds TABLE (id NVARCHAR(100));
      INSERT INTO @RetiredMenuIds (id)
      SELECT [id] FROM [dbo].[DuksanPortal_Menu]
      WHERE [code] IN (N'OLAP_TEST', N'SIDE_SUB_OLAP_TEST', N'SIDE_OLAP')
         OR [path] = N'/user-dashboard/lab/olap-test';

      IF EXISTS (SELECT 1 FROM @RetiredMenuIds)
      BEGIN
        IF OBJECT_ID(N'dbo.DuksanPortal_GroupMenuPermission', N'U') IS NOT NULL
          DELETE FROM [dbo].[DuksanPortal_GroupMenuPermission] WHERE [menuId] IN (SELECT id FROM @RetiredMenuIds);
        IF OBJECT_ID(N'dbo.DuksanPortal_UserMenuPermission', N'U') IS NOT NULL
          DELETE FROM [dbo].[DuksanPortal_UserMenuPermission] WHERE [menuId] IN (SELECT id FROM @RetiredMenuIds);
        DELETE FROM [dbo].[DuksanPortal_Menu] WHERE [id] IN (SELECT id FROM @RetiredMenuIds);
      END
    END

    IF OBJECT_ID(N'dbo.DuksanPortal_Program', N'U') IS NOT NULL
    BEGIN
      DELETE FROM [dbo].[DuksanPortal_Program]
      WHERE [programCode] = N'OLAP_TEST'
         OR [programId] = N'PGM_OLAP_TEST'
         OR [path] = N'/user-dashboard/lab/olap-test';
    END
  `);
  console.log(`  ✓ ${label}: 폐기된 개발 TEST 메뉴/프로그램(OLAP_TEST) 정리 완료`);
}

async function getLiveTableColumnSet(livePool, tableName) {
  const res = await livePool.request()
    .input('tbl', tableName)
    .query(`SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = @tbl`);
  return new Set(res.recordset.map((r) => r.COLUMN_NAME.toLowerCase()));
}

async function upsertMetadataTable(devPool, livePool, tableName, pkCol, uniqueCols = [], fkMaps = {}) {
  const pkMap = new Map();
  const devRows = await devPool.request().query(`SELECT * FROM [dbo].[${tableName}]`);
  if (devRows.recordset.length === 0) {
    console.log(`  - ${tableName}: 반영할 데이터 0건`);
    return pkMap;
  }

  const liveCols = await getLiveTableColumnSet(livePool, tableName);
  const uniqueColList = (Array.isArray(uniqueCols) ? uniqueCols : [uniqueCols]).filter(Boolean);

  let applied = 0;
  for (const rawRow of devRows.recordset) {
    const row = { ...rawRow };
    for (const [fkCol, idMap] of Object.entries(fkMaps)) {
      if (row[fkCol] && idMap instanceof Map && idMap.has(row[fkCol])) {
        row[fkCol] = idMap.get(row[fkCol]);
      }
    }

    const keys = Object.keys(row).filter((k) => liveCols.has(k.toLowerCase()));
    const pkKey = keys.find((k) => k.toLowerCase() === pkCol.toLowerCase());
    if (!pkKey) continue;

    const uKeys = uniqueColList
      .map((u) => keys.find((k) => k.toLowerCase() === u.toLowerCase()))
      .filter(Boolean);

    // 1) 유니크 키 기준 LIVE 기존 행 조회
    let existingLivePk = null;
    if (uKeys.length > 0 && uKeys.length === uniqueColList.length) {
      const checkReq = livePool.request();
      const whereParts = uKeys.map((uk, idx) => {
        checkReq.input(`u${idx}`, row[uk]);
        return `[${uk}] = @u${idx}`;
      });
      const foundByUnique = await checkReq.query(
        `SELECT TOP 1 [${pkKey}] AS pk FROM [dbo].[${tableName}] WHERE ${whereParts.join(' AND ')}`
      );
      if (foundByUnique.recordset.length > 0) {
        existingLivePk = foundByUnique.recordset[0].pk;
      }
    }

    // 2) PK 기준 LIVE 기존 행 조회
    if (existingLivePk === null) {
      const pkCheckReq = livePool.request();
      pkCheckReq.input('pk', row[pkKey]);
      const foundByPk = await pkCheckReq.query(
        `SELECT TOP 1 [${pkKey}] AS pk FROM [dbo].[${tableName}] WHERE [${pkKey}] = @pk`
      );
      if (foundByPk.recordset.length > 0) {
        existingLivePk = foundByPk.recordset[0].pk;
      }
    }

    const req = livePool.request();
    keys.forEach((k, idx) => req.input(`p${idx}`, row[k]));

    if (existingLivePk !== null) {
      pkMap.set(row[pkKey], existingLivePk);
      req.input('targetPk', existingLivePk);
      const immutableLower = new Set([
        pkKey.toLowerCase(),
        ...(existingLivePk !== row[pkKey] ? uKeys.map((u) => u.toLowerCase()) : []),
      ]);
      const updateAssigns = keys
        .map((k, idx) => (immutableLower.has(k.toLowerCase()) ? null : `[${k}] = @p${idx}`))
        .filter(Boolean)
        .join(', ');
      if (updateAssigns) {
        await req.query(`UPDATE [dbo].[${tableName}] SET ${updateAssigns} WHERE [${pkKey}] = @targetPk`);
      }
    } else {
      pkMap.set(row[pkKey], row[pkKey]);
      const cols = keys.map((k) => `[${k}]`).join(', ');
      const vals = keys.map((_, idx) => `@p${idx}`).join(', ');
      await req.query(`INSERT INTO [dbo].[${tableName}] (${cols}) VALUES (${vals})`);
    }
    applied++;
  }
  console.log(`  ✓ ${tableName}: ${applied}건 LIVE 반영(Upsert) 완료`);
  return pkMap;
}

async function main() {
  const devConfig = parseSqlServerUrl(process.env.DATABASE_URL, 'DUKSANTEST1');
  const liveConfig = parseSqlServerUrl(process.env.LIVE_DATABASE_URL, 'DUKSAN');

  if (!devConfig || !liveConfig) {
    console.error('.env 파일에 DATABASE_URL(DUKSANTEST1)과 LIVE_DATABASE_URL(DUKSAN)이 모두 설정되어 있어야 합니다.');
    process.exit(1);
  }
  if (!devConfig.database.toUpperCase().includes('TEST') && !devConfig.database.toUpperCase().includes('DEV')) {
    console.error(`원본 개발 DB(${devConfig.database})가 테스트 DB가 아닙니다. 안전을 위해 중단합니다.`);
    process.exit(1);
  }
  if (devConfig.database.toUpperCase() === liveConfig.database.toUpperCase()) {
    console.error('원본 개발 DB와 대상 LIVE DB가 동일합니다. 중단합니다.');
    process.exit(1);
  }

  console.log(`=== [DEV -> LIVE 안전 이관] ${devConfig.database} ➔ ${liveConfig.database} ===`);
  const devPool = await new sql.ConnectionPool(devConfig).connect();
  const livePool = await new sql.ConnectionPool(liveConfig).connect();

  console.log('1. LIVE DB 신규 테이블/뷰 DDL 점검 및 반영 중 (기존 데이터 보존)...');
  await runSqlMasterFile(livePool, 'Database_Table/00_DuksanPortal_Schema_Master.sql');

  console.log('2. LIVE DB 저장 프로시저(SP 7종) 최신본 반영 중...');
  await runSqlMasterFile(livePool, 'Database_SP/00_DuksanPortal_SP_Master.sql');

  console.log('3. 폐기된 개발 TEST 메타데이터(OLAP_TEST) 사전 정리 중...');
  await cleanupRetiredTestMetadata(devPool, devConfig.database);
  await cleanupRetiredTestMetadata(livePool, liveConfig.database);

  console.log('4. 개발 DB에서 구성한 시스템 정의 코드·프로그램·메뉴 메타데이터 LIVE 이관 중...');
  await upsertMetadataTable(devPool, livePool, 'DuksanPortal_SysCodeMajor', 'majorCode');
  await upsertMetadataTable(devPool, livePool, 'DuksanPortal_SysCodeMinor', 'id', ['majorCode', 'minorCode']);
  const funcIdMap = await upsertMetadataTable(devPool, livePool, 'DuksanPortal_MenuFunction', 'functionId', ['functionCode']);
  const procIdMap = await upsertMetadataTable(devPool, livePool, 'DuksanPortal_MenuProcess', 'processId', [], {
    functionId: funcIdMap,
  });
  const progIdMap = await upsertMetadataTable(devPool, livePool, 'DuksanPortal_Program', 'programId', ['programCode']);
  await upsertMetadataTable(devPool, livePool, 'DuksanPortal_Menu', 'id', ['code'], {
    functionId: funcIdMap,
    processId: procIdMap,
    programId: progIdMap,
  });
  await upsertMetadataTable(devPool, livePool, 'DuksanPortal_PermissionGroup', 'id', ['code']);

  await devPool.close();
  await livePool.close();
  console.log(`\n✓ ${devConfig.database} ➔ ${liveConfig.database} 스키마·SP·메뉴·코드 반영이 완료되었습니다!`);
}

main().catch((err) => {
  console.error('promote-to-livedb 오류:', err);
  process.exit(1);
});

