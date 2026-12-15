import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import sql from "mssql";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

function parseSqlServerUrl(urlStr) {
  const m = urlStr.match(/sqlserver:\/\/([^:;]+):(\d+);database=([^;]+);user=([^;]+);password=([^;]+)/i);
  if (!m) throw new Error("Invalid DATABASE_URL format");
  return {
    server: m[1],
    port: parseInt(m[2], 10),
    database: m[3],
    user: m[4],
    password: m[5],
    options: { encrypt: true, trustServerCertificate: true },
    requestTimeout: 60000,
  };
}

async function runSqlBatches(pool, sqlPath) {
  const raw = fs.readFileSync(sqlPath, "utf-8");
  const batches = raw
    .split(/^\s*GO\s*$/gim)
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && !/^USE\s+/i.test(b));
  for (const batch of batches) {
    await pool.request().query(batch);
  }
}

async function main() {
  const jsonPath = process.argv[2];
  if (!jsonPath || !fs.existsSync(jsonPath)) {
    throw new Error(`JSON file not found: ${jsonPath}`);
  }

  const config = parseSqlServerUrl(process.env.DATABASE_URL);
  console.log(`Connecting to ${config.server}:${config.port} / DB=${config.database} ...`);
  const pool = await sql.connect(config);

  try {
    // 1. Ensure tables exist
    const ddlPath = path.resolve(process.cwd(), "Database_Table/25_DuksanPortal_IT_AssetManagement.sql");
    await runSqlBatches(pool, ddlPath);
    console.log("✓ DDL ensured (DuksanPortal_IT_Document, DuksanPortal_IT_LedgerItem, DuksanPortal_IT_ChangeLog)");

    const payload = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
    const documents = payload.documents || [];
    const ledgerItems = payload.ledgerItems || [];

    // 2. Upsert Documents
    let docCount = 0;
    for (const d of documents) {
      await pool
        .request()
        .input("docId", sql.NVarChar(30), d.docId)
        .input("docNo", sql.Int, d.docNo || 0)
        .input("category", sql.NVarChar(100), d.category || "기타")
        .input("title", sql.NVarChar(500), d.title || d.docId)
        .input("author", sql.NVarChar(100), d.author || null)
        .input("regDate", sql.NVarChar(30), d.regDate || null)
        .input("version", sql.NVarChar(30), d.version || null)
        .input("retention", sql.NVarChar(50), d.retention || null)
        .input("officialDocNo", sql.NVarChar(100), d.officialDocNo || null)
        .input("summary", sql.NVarChar(sql.MAX), d.summary || null)
        .input("fullBody", sql.NVarChar(sql.MAX), d.fullBody || null)
        .input("rawTablesJson", sql.NVarChar(sql.MAX), d.rawTablesJson || "[]")
        .input("htmlSource", sql.NVarChar(sql.MAX), d.htmlSource || null)
        .input("tableCount", sql.Int, d.tableCount || 0)
        .input("attachmentCount", sql.Int, d.attachmentCount || 0)
        .input("status", sql.NVarChar(50), d.status || "미확인")
        .input("ownerName", sql.NVarChar(100), d.ownerName || null)
        .input("checkedAt", sql.NVarChar(30), d.checkedAt || null)
        .input("webUrl", sql.NVarChar(1000), d.webUrl || null)
        .input("sheetName", sql.NVarChar(200), d.sheetName || null)
        .query(`
          MERGE dbo.DuksanPortal_IT_Document AS T
          USING (SELECT @docId AS docId) AS S
          ON T.docId = S.docId
          WHEN MATCHED THEN
            UPDATE SET
              docNo = @docNo, category = @category, title = @title,
              author = @author, regDate = @regDate, version = @version,
              retention = @retention, officialDocNo = @officialDocNo,
              summary = @summary, fullBody = @fullBody,
              rawTablesJson = @rawTablesJson, htmlSource = @htmlSource,
              tableCount = @tableCount, attachmentCount = @attachmentCount,
              webUrl = @webUrl, sheetName = @sheetName,
              updatedBy = N'IMPORT', updatedAt = GETDATE()
          WHEN NOT MATCHED THEN
            INSERT (docId, docNo, category, title, author, regDate, version, retention, officialDocNo,
                    summary, fullBody, rawTablesJson, htmlSource, tableCount, attachmentCount,
                    status, ownerName, checkedAt, webUrl, sheetName, createdBy, updatedBy)
            VALUES (@docId, @docNo, @category, @title, @author, @regDate, @version, @retention, @officialDocNo,
                    @summary, @fullBody, @rawTablesJson, @htmlSource, @tableCount, @attachmentCount,
                    @status, @ownerName, @checkedAt, @webUrl, @sheetName, N'IMPORT', N'IMPORT');
        `);
      docCount++;
    }
    console.log(`✓ Upserted ${docCount} documents into dbo.DuksanPortal_IT_Document`);

    // 3. Upsert Ledger Items
    let itemCount = 0;
    for (const it of ledgerItems) {
      await pool
        .request()
        .input("id", sql.NVarChar(50), it.id)
        .input("sheetKey", sql.NVarChar(40), it.sheetKey)
        .input("sortOrder", sql.Int, it.sortOrder || 0)
        .input("category", sql.NVarChar(200), it.category || null)
        .input("subCategory", sql.NVarChar(200), it.subCategory || null)
        .input("primaryKey", sql.NVarChar(300), it.primaryKey || null)
        .input("title", sql.NVarChar(500), it.title || null)
        .input("status", sql.NVarChar(50), it.status || "미확인")
        .input("ownerName", sql.NVarChar(100), it.ownerName || null)
        .input("checkedAt", sql.NVarChar(30), it.checkedAt || null)
        .input("docId", sql.NVarChar(30), it.docId || null)
        .input("sourceLocation", sql.NVarChar(200), it.sourceLocation || null)
        .input("sourceUrl", sql.NVarChar(1000), it.sourceUrl || null)
        .input("fieldsJson", sql.NVarChar(sql.MAX), it.fieldsJson || "{}")
        .input("searchText", sql.NVarChar(sql.MAX), it.searchText || null)
        .input("remark", sql.NVarChar(1000), it.remark || null)
        .query(`
          MERGE dbo.DuksanPortal_IT_LedgerItem AS T
          USING (SELECT @id AS id) AS S
          ON T.id = S.id
          WHEN MATCHED THEN
            UPDATE SET
              sheetKey = @sheetKey, sortOrder = @sortOrder,
              category = @category, subCategory = @subCategory,
              primaryKey = @primaryKey, title = @title,
              docId = @docId, sourceLocation = @sourceLocation,
              sourceUrl = @sourceUrl, fieldsJson = @fieldsJson,
              searchText = @searchText, remark = @remark,
              updatedBy = N'IMPORT', updatedAt = GETDATE()
          WHEN NOT MATCHED THEN
            INSERT (id, sheetKey, sortOrder, category, subCategory, primaryKey, title,
                    status, ownerName, checkedAt, docId, sourceLocation, sourceUrl,
                    fieldsJson, searchText, remark, createdBy, updatedBy)
            VALUES (@id, @sheetKey, @sortOrder, @category, @subCategory, @primaryKey, @title,
                    @status, @ownerName, @checkedAt, @docId, @sourceLocation, @sourceUrl,
                    @fieldsJson, @searchText, @remark, N'IMPORT', N'IMPORT');
        `);
      itemCount++;
      if (itemCount % 250 === 0) {
        console.log(`  ... ${itemCount} / ${ledgerItems.length}`);
      }
    }
    console.log(`✓ Upserted ${itemCount} ledger items into dbo.DuksanPortal_IT_LedgerItem`);

    // 4. Initial change log entry (idempotent)
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_IT_ChangeLog WHERE id = 'CHG-INIT-0001')
      BEGIN
        INSERT INTO dbo.DuksanPortal_IT_ChangeLog
          (id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto)
        VALUES
          ('CHG-INIT-0001', '2026-12-04', N'전체 대장', N'ALL', N'초기 데이터 이관',
           NULL, N'문서 60건 + 관리대장 13종 1,320건 통합 적재', N'SYSTEM',
           N'덕산_관리용_통합본.xlsx 및 덕산_전체문서_정리.xlsx 기준 초기 구축', 1);
      END
    `);
    console.log("✓ Initial change log recorded");
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
