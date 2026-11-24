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

async function upsertMetadataTable(devPool, livePool, tableName, pkCol, uniqueCol = null) {
  const devRows = await devPool.request().query(`SELECT * FROM [dbo].[${tableName}]`);
  if (devRows.recordset.length === 0) {
    console.log(`  - ${tableName}: 반영할 데이터 0건`);
    return;
  }

  let applied = 0;
  for (const row of devRows.recordset) {
    const keys = Object.keys(row);
    const req = livePool.request();
    keys.forEach((k, idx) => req.input(`p${idx}`, row[k]));

    const matchCol = uniqueCol || pkCol;
    const matchIdx = keys.findIndex((k) => k.toLowerCase() === matchCol.toLowerCase());
    const pkIdx = keys.findIndex((k) => k.toLowerCase() === pkCol.toLowerCase());

    const updateAssigns = keys
      .map((k, idx) => (idx === pkIdx || idx === matchIdx ? null : `[${k}] = @p${idx}`))
      .filter(Boolean)
      .join(', ');
    const cols = keys.map((k) => `[${k}]`).join(', ');
    const vals = keys.map((_, idx) => `@p${idx}`).join(', ');

    await req.query(`
      IF EXISTS (SELECT 1 FROM [dbo].[${tableName}] WHERE [${keys[matchIdx]}] = @p${matchIdx})
        UPDATE [dbo].[${tableName}] SET ${updateAssigns} WHERE [${keys[matchIdx]}] = @p${matchIdx};
      ELSE
        INSERT INTO [dbo].[${tableName}] (${cols}) VALUES (${vals});
    `);
    applied++;
  }
  console.log(`  ✓ ${tableName}: ${applied}건 LIVE 반영(Upsert) 완료`);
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
  await runSqlMasterFile(livePool, 'Database_Table/00_DuksanBI_Schema_Master.sql');

  console.log('2. LIVE DB 저장 프로시저(SP 7종) 최신본 반영 중...');
  await runSqlMasterFile(livePool, 'Database_SP/00_DuksanBI_SP_Master.sql');

  console.log('3. 개발 DB에서 구성한 시스템 정의 코드·프로그램·메뉴 메타데이터 LIVE 이관 중...');
  await upsertMetadataTable(devPool, livePool, 'DuksanBI_SysCodeMajor', 'majorCode');
  await upsertMetadataTable(devPool, livePool, 'DuksanBI_SysCodeMinor', 'id');
  await upsertMetadataTable(devPool, livePool, 'DuksanBI_MenuFunction', 'functionId', 'functionCode');
  await upsertMetadataTable(devPool, livePool, 'DuksanBI_MenuProcess', 'processId');
  await upsertMetadataTable(devPool, livePool, 'DuksanBI_Program', 'programId', 'programCode');
  await upsertMetadataTable(devPool, livePool, 'DuksanBI_Menu', 'id', 'code');
  await upsertMetadataTable(devPool, livePool, 'DuksanBI_PermissionGroup', 'id', 'code');

  await devPool.close();
  await livePool.close();
  console.log(`\n✓ ${devConfig.database} ➔ ${liveConfig.database} 스키마·SP·메뉴·코드 반영이 완료되었습니다!`);
}

main().catch((err) => {
  console.error('promote-to-livedb 오류:', err);
  process.exit(1);
});

