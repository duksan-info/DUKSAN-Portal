import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import sql from "mssql";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        // skip
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function norm070(val) {
  const s = String(val || "").replace(/^'+/, "").replace(/[-\s]/g, "").trim();
  if (/^070\d{8}$/.test(s)) return `${s.slice(0, 3)}-${s.slice(3, 7)}-${s.slice(7)}`;
  return "";
}

function splitPhoneCols(phones) {
  const c91 = [];
  const c11 = [];
  for (const p of phones) {
    if (p.startsWith("070-8858-")) c91.push(p.slice(9));
    else if (p.startsWith("070-8856-")) c11.push(p.slice(9));
    else if (p.startsWith("070-")) c91.push(p.replace(/^070-/, "").replace(/-/g, ""));
  }
  return { c91: c91.join(", "), c11: c11.join(", ") };
}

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

async function main() {
  const csvPath = process.argv[2] || "c:/Users/kws/Desktop/user_info.csv";
  const buf = fs.readFileSync(csvPath);
  const text =
    buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf
      ? buf.slice(3).toString("utf-8")
      : new TextDecoder("euc-kr").decode(buf);

  const rows = parseCsv(text);
  const callbox = new Map();
  for (const r of rows) {
    if (!r || r.length < 21) continue;
    const ext = String(r[0] || "").trim();
    if (!/^\d+$/.test(ext)) continue;
    const did070 = norm070(r[1]);
    const dod070 = norm070(r[2]);
    const e1Did070 = norm070(r[16]);
    const e1Dod070 = norm070(r[17]);
    const phones070 = Array.from(new Set([did070, dod070, e1Did070, e1Dod070].filter(Boolean)));
    const name = String(r[3] || "").trim();
    const modeRaw = String(r[19] || "").trim().toLowerCase();
    const ipRaw = String(r[20] || "").trim();
    const mode = modeRaw || (ipRaw ? "static" : "dhcp");
    const ip = mode === "dhcp" ? "" : ipRaw;
    callbox.set(ext, { ext, name, phones070, mode, ip, dodRaw: String(r[2] || "").trim() });
  }

  const pool = await sql.connect(parseSqlServerUrl(process.env.DATABASE_URL));
  try {
    const dbRes = await pool.request().query(`
      SELECT id, sortOrder, status, fieldsJson, remark
      FROM dbo.DuksanPortal_IT_LedgerItem
      WHERE sheetKey = 'PHONE'
      ORDER BY sortOrder ASC
    `);

    const dbByExt = new Map();
    let maxSort = 0;
    let maxTelNum = 0;
    for (const row of dbRes.recordset) {
      maxSort = Math.max(maxSort, Number(row.sortOrder || 0));
      const mId = String(row.id).match(/^TEL-(\d+)$/);
      if (mId) maxTelNum = Math.max(maxTelNum, parseInt(mId[1], 10));

      const f = JSON.parse(row.fieldsJson || "{}");
      const ext = String(f["내선"] || "").trim();
      if (!ext) continue;
      if (!dbByExt.has(ext)) dbByExt.set(ext, []);
      dbByExt.get(ext).push({ row, f });
    }

    const today = "2026-12-04";
    const changes = [];
    const registeredCallboxIps = new Set();

    // 1. Update / Insert all 116 CallBox extensions
    for (const [ext, cb] of callbox) {
      if (cb.ip) registeredCallboxIps.add(cb.ip);
      const { c91, c11 } = splitPhoneCols(cb.phones070);
      const ipShort = cb.ip.startsWith("192.168.1.") ? cb.ip.slice(10) : cb.ip;

      const candidates = dbByExt.get(ext);
      const target = candidates ? candidates.find((x) => x.row.status !== "종료") || candidates[0] : null;

      if (target) {
        const f = { ...target.f };
        const prevName = String(f["이름"] || "").trim();
        const prevIp = String(f["IP 전체"] || "").trim() || (/^\d{1,3}$/.test(f["IP 원문"] || "") ? `192.168.1.${f["IP 원문"]}` : f["IP 원문"] || "");
        const prev070 = String(f["070 전체번호"] || "").trim();
        const new070 = cb.phones070.join(", ");

        const diffs = [];
        if (prevName !== cb.name) diffs.push(`이름: ${prevName} -> ${cb.name}`);
        if ((prevIp === "DHCP" ? "" : prevIp) !== cb.ip) diffs.push(`IP: ${prevIp || "없음"} -> ${cb.ip || "DHCP"}`);
        if (prev070 !== new070) diffs.push(`070: ${prev070 || "없음"} -> ${new070 || "없음"}`);

        f["내선"] = ext;
        f["이름"] = cb.name;
        f["원문 상태"] = f["원문 상태"] && f["원문 상태"] !== "퇴사(제외)" ? f["원문 상태"] : "정상";
        f["IP 원문"] = cb.mode === "dhcp" ? "DHCP" : ipShort;
        f["IP 전체"] = cb.ip;
        f["IP 방식"] = cb.mode;
        f["구분"] = "기존";
        f["070 전체번호"] = new070;
        f["8858-91XX"] = c91;
        f["8856-11XX"] = c11;

        const searchText = [target.row.id, ext, cb.name, f["부서"], cb.ip, new070, c91, c11].filter(Boolean).join(" ");

        await pool
          .request()
          .input("id", sql.NVarChar(50), target.row.id)
          .input("pk", sql.NVarChar(300), ext)
          .input("title", sql.NVarChar(500), cb.name || ext)
          .input("fj", sql.NVarChar(sql.MAX), JSON.stringify(f))
          .input("st", sql.NVarChar(sql.MAX), searchText)
          .input("checkedAt", sql.NVarChar(30), today)
          .query(`
            UPDATE dbo.DuksanPortal_IT_LedgerItem
            SET primaryKey = @pk, title = @title, status = N'확인완료',
                ownerName = N'콜박스동기화', checkedAt = @checkedAt,
                fieldsJson = @fj, searchText = @st,
                updatedBy = N'CALLBOX_SYNC', updatedAt = GETDATE()
            WHERE id = @id
          `);

        if (diffs.length > 0) {
          changes.push({ id: target.row.id, ext, summary: diffs.join(" | ") });
        }
      } else {
        maxSort++;
        maxTelNum++;
        const newId = `TEL-${String(maxTelNum).padStart(4, "0")}`;
        const new070 = cb.phones070.join(", ");
        const f = {
          내선: ext,
          이름: cb.name,
          "원문 상태": "정상",
          부서: "",
          "IP 원문": cb.mode === "dhcp" ? "DHCP" : ipShort,
          "IP 전체": cb.ip,
          "IP 방식": cb.mode,
          구분: "기존",
          추가일: "",
          "070 전체번호": new070,
          "8858-91XX": c91,
          "8856-11XX": c11,
        };
        const searchText = [newId, ext, cb.name, cb.ip, new070, c91, c11].filter(Boolean).join(" ");

        await pool
          .request()
          .input("id", sql.NVarChar(50), newId)
          .input("sort", sql.Int, maxSort)
          .input("pk", sql.NVarChar(300), ext)
          .input("title", sql.NVarChar(500), cb.name || ext)
          .input("fj", sql.NVarChar(sql.MAX), JSON.stringify(f))
          .input("st", sql.NVarChar(sql.MAX), searchText)
          .input("checkedAt", sql.NVarChar(30), today)
          .query(`
            INSERT INTO dbo.DuksanPortal_IT_LedgerItem
              (id, sheetKey, sortOrder, subCategory, primaryKey, title, status, ownerName, checkedAt, docId, fieldsJson, searchText, createdBy, updatedBy)
            VALUES
              (@id, 'PHONE', @sort, N'정상', @pk, @title, N'확인완료', N'콜박스동기화', @checkedAt, 'DOC-002', @fj, @st, N'CALLBOX_SYNC', N'CALLBOX_SYNC')
          `);
        changes.push({ id: newId, ext, summary: `신규 추가: ${cb.name} / ${cb.ip || "DHCP"} / ${new070}` });
      }
    }

    // 2. Remove stale state.json draft row TEL-0149 (내선 204 계은지 — 실제 콜박스에는 내선 206 계은지로 등록됨)
    const stale204 = await pool.request().query(`
      SELECT id, fieldsJson FROM dbo.DuksanPortal_IT_LedgerItem WHERE id = 'TEL-0149' AND sheetKey = 'PHONE'
    `);
    if (stale204.recordset.length > 0) {
      await pool.request().query(`DELETE FROM dbo.DuksanPortal_IT_LedgerItem WHERE id = 'TEL-0149'`);
      changes.push({
        id: "TEL-0149",
        ext: "204",
        summary: "테스트/중복 행 삭제 (계은지 실제 내선은 206 / 192.168.1.29 / 070-8856-1100)",
      });
    }

    // 3. Clean registered IPs out of IT_IP_SCAN_SEEN
    const seenRow = await pool.request().query(`SELECT [value] FROM dbo.DuksanPortal_SystemSetting WHERE [key] = 'IT_IP_SCAN_SEEN'`);
    if (seenRow.recordset.length > 0) {
      const scanStore = JSON.parse(seenRow.recordset[0].value || '{"lastScanBySubnet":{},"seen":{}}');
      let cleanedSeen = 0;
      for (const ip of registeredCallboxIps) {
        if (scanStore.seen && scanStore.seen[ip]) {
          delete scanStore.seen[ip];
          cleanedSeen++;
        }
      }
      if (cleanedSeen > 0) {
        await pool
          .request()
          .input("v", sql.NVarChar(sql.MAX), JSON.stringify(scanStore))
          .query(`UPDATE dbo.DuksanPortal_SystemSetting SET [value] = @v, updatedAt = SYSUTCDATETIME() WHERE [key] = 'IT_IP_SCAN_SEEN'`);
        console.log(`✓ Cleaned ${cleanedSeen} now-registered IPs from IT_IP_SCAN_SEEN`);
      }
    }

    // 4. Write ChangeLog entries for each modified item
    for (const ch of changes) {
      const logId = `CHG-CB-${ch.ext}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
      await pool
        .request()
        .input("id", sql.NVarChar(50), logId)
        .input("date", sql.NVarChar(30), today)
        .input("tid", sql.NVarChar(50), ch.id)
        .input("afterVal", sql.NVarChar(sql.MAX), `[내선 ${ch.ext}] ${ch.summary}`)
        .query(`
          INSERT INTO dbo.DuksanPortal_IT_ChangeLog
            (id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto)
          VALUES
            (@id, @date, N'전화번호', @tid, N'콜박스 CSV 보정', NULL, @afterVal, N'CALLBOX_SYNC', N'user_info.csv 실제 콜박스 기준 동기화', 1)
        `);
    }

    // 5. Verify next free 070 & free 192.168.1.x IPs
    const finalPhones = await pool.request().query(`
      SELECT fieldsJson FROM dbo.DuksanPortal_IT_LedgerItem WHERE sheetKey = 'PHONE' AND status <> N'종료'
    `);
    const used070 = new Set();
    const usedIps = new Set();
    for (const r of finalPhones.recordset) {
      const f = JSON.parse(r.fieldsJson || "{}");
      if (f["070 전체번호"]) {
        for (const n of f["070 전체번호"].split(/[,;\s]+/)) {
          if (n.trim()) used070.add(n.trim());
        }
      }
      if (f["IP 전체"]) usedIps.add(f["IP 전체"]);
    }
    const free91 = [];
    for (let i = 9100; i <= 9199; i++) {
      const num = `070-8858-${i}`;
      if (!used070.has(num)) free91.push(num);
    }
    const free11 = [];
    for (let i = 1100; i <= 1199; i++) {
      const num = `070-8856-${i}`;
      if (!used070.has(num)) free11.push(num);
    }

    console.log(`\n✓ CallBox sync complete! (${changes.length} changes applied across 116 CallBox extensions)`);
    for (const ch of changes) {
      console.log(`  - [${ch.id}] 내선 ${ch.ext}: ${ch.summary}`);
    }
    console.log(`\n✓ Remaining 070-8858-91XX (${free91.length}개): ${free91.slice(0, 10).join(", ")}${free91.length > 10 ? " ..." : ""}`);
    console.log(`✓ Remaining 070-8856-11XX (${free11.length}개): ${free11.slice(0, 10).join(", ")}${free11.length > 10 ? " ..." : ""}`);
  } finally {
    await pool.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
