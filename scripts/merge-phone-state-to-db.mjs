import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import sql from "mssql";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

function parseSqlServerUrl(urlStr) {
  const m = urlStr.match(/sqlserver:\/\/([^:;]+):(\d+);database=([^;]+);user=([^;]+);password=([^;]+)/i);
  if (!m) throw new Error("Invalid DATABASE_URL");
  return {
    server: m[1],
    port: parseInt(m[2], 10),
    database: m[3],
    user: m[4],
    password: m[5],
    options: { encrypt: true, trustServerCertificate: true },
  };
}

function splitPhoneColumns(phones) {
  const col91 = [];
  const col11 = [];
  for (const p of phones || []) {
    if (p.startsWith("070-8858-")) col91.push(p.slice(9));
    else if (p.startsWith("070-8856-")) col11.push(p.slice(9));
    else if (p.startsWith("070-")) col91.push(p.replace(/^070-/, "").replace(/-/g, ""));
  }
  return { c91: col91.join(", "), c11: col11.join(", ") };
}

async function main() {
  const statePath = process.argv[2] || "D:/Rev_work/07_Project/IP랑전화번호자동부여프로그램/state.json";
  const state = JSON.parse(fs.readFileSync(statePath, "utf-8"));

  const pool = await sql.connect(parseSqlServerUrl(process.env.DATABASE_URL));
  try {
    // 1. Load existing PHONE ledger items
    const existingRes = await pool.request().query(`
      SELECT id, sortOrder, status, ownerName, checkedAt, docId, sourceLocation, sourceUrl, fieldsJson, remark
      FROM dbo.DuksanPortal_IT_LedgerItem
      WHERE sheetKey = 'PHONE'
      ORDER BY sortOrder ASC
    `);

    const byExt = new Map();
    let maxSort = 0;
    let maxTelNum = 0;

    for (const row of existingRes.recordset) {
      maxSort = Math.max(maxSort, Number(row.sortOrder || 0));
      const mId = String(row.id).match(/^TEL-(\d+)$/);
      if (mId) maxTelNum = Math.max(maxTelNum, parseInt(mId[1], 10));

      let fields = {};
      try {
        fields = JSON.parse(row.fieldsJson || "{}");
      } catch {}

      const extStr = String(fields["내선"] || "").trim();
      const nameStr = String(fields["이름"] || "").trim();

      // Retired 김서현 (ext 263) -> mark as 종료 and clear active 070 so it's not double-counted
      if (nameStr === "김서현" && extStr === "263") {
        fields["원문 상태"] = "퇴사(제외)";
        fields["070 전체번호"] = "";
        fields["구분"] = "종료";
        await pool
          .request()
          .input("id", sql.NVarChar(50), row.id)
          .input("fj", sql.NVarChar(sql.MAX), JSON.stringify(fields))
          .query(`
            UPDATE dbo.DuksanPortal_IT_LedgerItem
            SET status = N'종료', fieldsJson = @fj, remark = N'퇴사자 제외(state.json 반영)', updatedBy = N'MERGE_STATE', updatedAt = GETDATE()
            WHERE id = @id
          `);
        continue;
      }

      // Duplicate 263 이예진 -> actual ext is 264 per PBX CSV
      if (nameStr === "이예진" && extStr === "263") {
        fields["내선"] = "264";
        byExt.set("264", { row, fields });
        continue;
      }

      if (extStr && !byExt.has(extStr)) {
        byExt.set(extStr, { row, fields });
      }
    }

    let updated = 0;
    let inserted = 0;

    for (const person of state.people || []) {
      const extStr = String(person.ext);
      const phones = Array.isArray(person.phones) ? person.phones : [];
      const { c91, c11 } = splitPhoneColumns(phones);
      const ipShort = person.ip && person.ip.startsWith("192.168.1.") ? person.ip.slice(10) : person.ip || "";

      const hit = byExt.get(extStr);
      if (hit) {
        const f = { ...hit.fields };
        f["내선"] = extStr;
        if (person.name) f["이름"] = person.name;
        if (person.dept) f["부서"] = person.dept;
        f["IP 원문"] = ipShort || (person.mode === "dhcp" ? "DHCP" : f["IP 원문"] || "");
        f["IP 전체"] = person.ip || "";
        f["IP 방식"] = person.mode || "static";
        f["구분"] = person.src || "기존";
        if (person.at) f["추가일"] = person.at;
        f["070 전체번호"] = phones.join(", ");
        if (c91) f["8858-91XX"] = c91;
        if (c11) f["8856-11XX"] = c11;
        if (!f["원문 상태"]) f["원문 상태"] = "정상";

        const searchText = [hit.row.id, extStr, f["이름"], f["부서"], person.ip, phones.join(" "), f["8858-91XX"], f["8856-11XX"]].filter(Boolean).join(" ");

        await pool
          .request()
          .input("id", sql.NVarChar(50), hit.row.id)
          .input("cat", sql.NVarChar(200), f["부서"] || null)
          .input("sub", sql.NVarChar(200), f["원문 상태"] || null)
          .input("pk", sql.NVarChar(300), extStr)
          .input("title", sql.NVarChar(500), f["이름"] || extStr)
          .input("fj", sql.NVarChar(sql.MAX), JSON.stringify(f))
          .input("st", sql.NVarChar(sql.MAX), searchText)
          .query(`
            UPDATE dbo.DuksanPortal_IT_LedgerItem
            SET category = @cat, subCategory = @sub, primaryKey = @pk, title = @title,
                fieldsJson = @fj, searchText = @st, updatedBy = N'MERGE_STATE', updatedAt = GETDATE()
            WHERE id = @id
          `);
        updated++;
      } else {
        maxSort++;
        maxTelNum++;
        const newId = `TEL-${String(maxTelNum).padStart(4, "0")}`;
        const f = {
          내선: extStr,
          이름: person.name || "",
          "원문 상태": "정상",
          부서: person.dept || "",
          "IP 원문": ipShort || (person.mode === "dhcp" ? "DHCP" : ""),
          "IP 전체": person.ip || "",
          "IP 방식": person.mode || "static",
          구분: person.src || "기존",
          추가일: person.at || "",
          "070 전체번호": phones.join(", "),
          "8858-91XX": c91,
          "8856-11XX": c11,
        };
        const searchText = [newId, extStr, f["이름"], f["부서"], person.ip, phones.join(" ")].filter(Boolean).join(" ");

        await pool
          .request()
          .input("id", sql.NVarChar(50), newId)
          .input("sort", sql.Int, maxSort)
          .input("cat", sql.NVarChar(200), f["부서"] || null)
          .input("sub", sql.NVarChar(200), f["원문 상태"])
          .input("pk", sql.NVarChar(300), extStr)
          .input("title", sql.NVarChar(500), f["이름"] || extStr)
          .input("status", sql.NVarChar(50), person.src === "신규" ? "확인완료" : "사용중")
          .input("fj", sql.NVarChar(sql.MAX), JSON.stringify(f))
          .input("st", sql.NVarChar(sql.MAX), searchText)
          .query(`
            INSERT INTO dbo.DuksanPortal_IT_LedgerItem
              (id, sheetKey, sortOrder, category, subCategory, primaryKey, title, status, docId, fieldsJson, searchText, createdBy, updatedBy)
            VALUES
              (@id, 'PHONE', @sort, @cat, @sub, @pk, @title, @status, 'DOC-002', @fj, @st, N'MERGE_STATE', N'MERGE_STATE')
          `);
        inserted++;
      }
    }

    // 2. Save IT_AUTO_ASSIGN_CONFIG and IT_IP_SCAN_SEEN into DuksanPortal_SystemSetting
    const autoConfig = {
      phoneRanges: state.phoneRanges || [
        ["070-8858-9100", "070-8858-9199"],
        ["070-8856-1100", "070-8856-1199"],
      ],
      phoneReservations: state.phoneReservations || [],
      extRules: { 영업부: [2], 품질: [3, 4], 연구소: [4], 관리부: [5], 생산: [6] },
    };

    const seenWrapped = {
      lastScanBySubnet: state.lastScan ? { "192.168.1.": state.lastScan } : {},
      seen: {},
    };
    for (const [ip, info] of Object.entries(state.seen || {})) {
      const parts = ip.split(".");
      const subnet = parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.` : "192.168.1.";
      seenWrapped.seen[ip] = {
        by: info.by || "ping",
        mac: info.mac || "",
        host: info.host || "",
        last: info.last || "",
        subnet,
      };
    }

    for (const [k, v] of [
      ["IT_AUTO_ASSIGN_CONFIG", JSON.stringify(autoConfig)],
      ["IT_IP_SCAN_SEEN", JSON.stringify(seenWrapped)],
    ]) {
      await pool
        .request()
        .input("k", sql.NVarChar(100), k)
        .input("v", sql.NVarChar(sql.MAX), v)
        .query(`
          MERGE dbo.DuksanPortal_SystemSetting AS T
          USING (SELECT @k AS [key]) AS S
          ON T.[key] = S.[key]
          WHEN MATCHED THEN UPDATE SET [value] = @v, updatedAt = SYSUTCDATETIME()
          WHEN NOT MATCHED THEN INSERT ([key], [value], updatedAt) VALUES (@k, @v, SYSUTCDATETIME());
        `);
    }

    // 3. Log merge in DuksanPortal_IT_ChangeLog
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_IT_ChangeLog WHERE id = 'CHG-MERGE-STATE-001')
      BEGIN
        INSERT INTO dbo.DuksanPortal_IT_ChangeLog
          (id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto)
        VALUES
          ('CHG-MERGE-STATE-001', '2026-12-04', N'전화번호', N'ALL', N'교환기·070 자동배정 데이터 병합',
           NULL, N'state.json 117명 병합(갱신 ${updated}건, 추가 ${inserted}건) + 070 대역/스캔 이력 반영', N'SYSTEM',
           N'IP랑전화번호자동부여프로그램 state.json 통합 반영', 1);
      END
    `);

    console.log(`✓ Merged state.json: updated=${updated}, inserted=${inserted}`);
    console.log("✓ Saved IT_AUTO_ASSIGN_CONFIG & IT_IP_SCAN_SEEN");
  } finally {
    await pool.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
