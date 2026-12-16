"use server";

import { getPrisma } from "@/lib/db";
import { requireItTeamAccess } from "@/lib/it-asset-auth";
import {
  IT_SHEET_CONFIG,
  type ItChangeLogDto,
  type ItDocumentDetailDto,
  type ItDocumentRawTable,
  type ItDocumentSummaryDto,
  type ItLedgerItemDto,
  type ItSheetKey,
} from "@/lib/it-asset-config";
import { ensureItAssetInfrastructure } from "./it-setup";

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function fmtDateTime(val: Date | string | null | undefined): string {
  if (!val) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 19).replace("T", " ");
  return String(val).slice(0, 19).replace("T", " ");
}

function makeChangeLogId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `CHG-${ts}-${rnd}`;
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function resolveItContext(programCodes: string | readonly string[]) {
  const user = await requireItTeamAccess(programCodes);
  const dbKey = user.database ?? "default";
  await ensureItAssetInfrastructure(dbKey);
  const db = getPrisma(dbKey);
  const actor = `${user.name || user.userId} (${user.userId})`;
  return { db, user, actor, dbKey };
}

async function writeAutoChangeLog(
  db: ReturnType<typeof getPrisma>,
  params: {
    targetSheet: string;
    targetId: string;
    fieldName: string;
    beforeValue?: string | null;
    afterValue?: string | null;
    changedBy: string;
    reason?: string | null;
    isAuto?: boolean;
  }
) {
  const id = makeChangeLogId();
  const changedDate = todayIso();
  await db.$executeRaw`
    INSERT INTO dbo.DuksanPortal_IT_ChangeLog
      (id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto, createdAt)
    VALUES
      (${id}, ${changedDate}, ${params.targetSheet}, ${params.targetId}, ${params.fieldName},
       ${params.beforeValue ?? null}, ${params.afterValue ?? null}, ${params.changedBy},
       ${params.reason ?? null}, ${params.isAuto === false ? 0 : 1}, GETDATE())
  `;
}

function computeDerivedLedgerFields(sheetKey: ItSheetKey, id: string, fields: Record<string, string>, docId: string, status: string, ownerName: string) {
  const meta = IT_SHEET_CONFIG[sheetKey];
  const category = meta.categoryField ? (fields[meta.categoryField] || "").trim() : "";
  const subCategory = meta.subCategoryField ? (fields[meta.subCategoryField] || "").trim() : "";
  const remark = (fields["비고"] || fields["기타"] || "").trim();

  let primaryKey = id;
  let title = id;

  switch (sheetKey) {
    case "PUBLIC_IP":
      primaryKey = fields["공인IP 원문"] || fields["내부IP 원문"] || id;
      title = fields["서버명"] || fields["비고"] || primaryKey;
      break;
    case "IP_ASSIGN": {
      const gw = (fields["Gateway 원문"] || "").trim();
      const ipEnd = (fields["IP 또는 끝자리"] || "").trim();
      primaryKey = gw && ipEnd ? `${gw}.${ipEnd}` : ipEnd || gw || id;
      title = fields["이름"] || fields["장비명"] || fields["Hostname"] || primaryKey;
      break;
    }
    case "PHONE":
      primaryKey = fields["내선"] || id;
      title = fields["이름"] || primaryKey;
      break;
    case "LICENSE":
      primaryKey = fields["제품키 또는 시리얼"] || id;
      title = fields["제품 또는 라이선스"] || primaryKey;
      break;
    case "LICENSE_COMPARE":
      primaryKey = id;
      title = (fields["원문 상세"] || fields["개별 문서"] || id).slice(0, 400);
      break;
    case "PURCHASE_ORDER":
      primaryKey = fields["주문번호"] || fields["부품번호"] || id;
      title = fields["제품명"] || primaryKey;
      break;
    case "VENDOR_ACCOUNT":
      primaryKey = fields["ID"] || fields["제조사"] || id;
      title = fields["사용프로그램"] || fields["제조사"] || primaryKey;
      break;
    case "NETWORK_DEVICE":
      primaryKey = fields["관리번호"] || fields["IP"] || id;
      title = `${fields["메이커"] || ""} ${fields["모델명"] || ""}`.trim() || fields["기능"] || id;
      break;
    case "PRINTER": {
      const ipEnd = (fields["IP 끝자리"] || "").trim();
      primaryKey = /^\d+$/.test(ipEnd) ? `192.168.100.${ipEnd}` : ipEnd || fields["관리번호"] || id;
      title = `${fields["메이커"] || ""} ${fields["제품명"] || ""}`.trim() || fields["관리번호"] || id;
      break;
    }
    case "PC_SOFTWARE":
      primaryKey = fields["PC명"] || fields["MAC"] || id;
      title = fields["이름"] || primaryKey;
      break;
    case "MOBILE_DEVICE":
      primaryKey = fields["사번"] || id;
      title = fields["이름"] || fields["기기"] || id;
      break;
    case "CONTRACT":
      primaryKey = fields["계약번호"] || id;
      title = fields["계약명"] || primaryKey;
      break;
    case "ATTACHMENT":
      primaryKey = id;
      title = fields["파일명"] || id;
      break;
  }

  const searchParts = [
    id,
    docId,
    status,
    ownerName,
    ...Object.values(fields).filter(Boolean),
  ];

  return {
    category: category.slice(0, 200) || null,
    subCategory: subCategory.slice(0, 200) || null,
    primaryKey: primaryKey.slice(0, 300),
    title: title.slice(0, 500),
    remark: remark.slice(0, 1000) || null,
    searchText: searchParts.join(" "),
  };
}

// ============================================================================
// 1. IT_0001: 통합 대시보드, 전체 크로스 검색, 변경이력
// ============================================================================

export type ItSheetStatDto = {
  sheetKey: string;
  sheetName: string;
  programCode: string;
  total: number;
  confirmed: number;
  unconfirmed: number;
  ended: number;
};

export type ItDashboardOverviewDto = {
  totalItems: number;
  totalDocuments: number;
  totalConfirmed: number;
  totalUnconfirmed: number;
  sheetStats: ItSheetStatDto[];
  docCategoryStats: Array<{ category: string; count: number; confirmed: number }>;
  pcSwSummary: {
    totalPcs: number;
    ms2016: number;
    ms2013: number;
    ms2024: number;
    alpdf: number;
    hancom: number;
    cad: number;
    adobe: number;
  };
  itMembers: Array<{ userId: string; userName: string }>;
  recentChanges: ItChangeLogDto[];
  currentUserName: string;
};

export async function getItDashboardOverview(): Promise<ItDashboardOverviewDto> {
  const { db, user } = await resolveItContext("IT_0001");

  const [ledgerStatsRaw, docStatsRaw, docCatRaw, pcRows, changeRows, itMembersRaw] =
    await Promise.all([
      db.$queryRaw<any[]>`
        SELECT
          sheetKey,
          COUNT(*) AS total,
          SUM(CASE WHEN status IN (N'확인완료', N'사용중', N'반영완료') THEN 1 ELSE 0 END) AS confirmed,
          SUM(CASE WHEN status = N'미확인' THEN 1 ELSE 0 END) AS unconfirmed,
          SUM(CASE WHEN status = N'종료' THEN 1 ELSE 0 END) AS ended
        FROM dbo.DuksanPortal_IT_LedgerItem
        GROUP BY sheetKey
      `,
      db.$queryRaw<any[]>`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status IN (N'확인완료', N'사용중', N'반영완료') THEN 1 ELSE 0 END) AS confirmed,
          SUM(CASE WHEN status = N'미확인' THEN 1 ELSE 0 END) AS unconfirmed,
          SUM(CASE WHEN status = N'종료' THEN 1 ELSE 0 END) AS ended
        FROM dbo.DuksanPortal_IT_Document
      `,
      db.$queryRaw<any[]>`
        SELECT
          category,
          COUNT(*) AS cnt,
          SUM(CASE WHEN status IN (N'확인완료', N'사용중') THEN 1 ELSE 0 END) AS confirmed
        FROM dbo.DuksanPortal_IT_Document
        GROUP BY category
        ORDER BY cnt DESC
      `,
      db.$queryRaw<any[]>`
        SELECT fieldsJson FROM dbo.DuksanPortal_IT_LedgerItem WHERE sheetKey = 'PC_SOFTWARE'
      `,
      db.$queryRaw<any[]>`
        SELECT TOP 30 id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto, createdAt
        FROM dbo.DuksanPortal_IT_ChangeLog
        ORDER BY createdAt DESC
      `,
      db.$queryRaw<any[]>`
        SELECT a.userId, COALESCE(u.UserName, a.userId) AS userName
        FROM dbo.DuksanPortal_UserGroupAssignment a
        INNER JOIN dbo.DuksanPortal_PermissionGroup g ON a.groupId = g.id
        LEFT JOIN dbo._TCAUser u ON u.UserId = a.userId
        WHERE g.code = 'GRP_IT'
        ORDER BY a.userId ASC
      `.catch(() => []),
    ]);

  const statMap = new Map<string, any>();
  for (const r of ledgerStatsRaw) statMap.set(String(r.sheetKey), r);

  const orderedKeys: ItSheetKey[] = [
    "PUBLIC_IP",
    "IP_ASSIGN",
    "PHONE",
    "LICENSE",
    "LICENSE_COMPARE",
    "PURCHASE_ORDER",
    "VENDOR_ACCOUNT",
    "PC_SOFTWARE",
    "NETWORK_DEVICE",
    "PRINTER",
    "MOBILE_DEVICE",
    "CONTRACT",
    "ATTACHMENT",
  ];

  const sheetStats: ItSheetStatDto[] = orderedKeys.map((k) => {
    const meta = IT_SHEET_CONFIG[k];
    const row = statMap.get(k);
    return {
      sheetKey: k,
      sheetName: meta.shortLabel,
      programCode: meta.programCode,
      total: Number(row?.total || 0),
      confirmed: Number(row?.confirmed || 0),
      unconfirmed: Number(row?.unconfirmed || 0),
      ended: Number(row?.ended || 0),
    };
  });

  const dStat = docStatsRaw[0] || { total: 0, confirmed: 0, unconfirmed: 0, ended: 0 };
  sheetStats.push({
    sheetKey: "DOCUMENT",
    sheetName: "문서 · 매뉴얼",
    programCode: "IT_0005",
    total: Number(dStat.total || 0),
    confirmed: Number(dStat.confirmed || 0),
    unconfirmed: Number(dStat.unconfirmed || 0),
    ended: Number(dStat.ended || 0),
  });

  const totalItems = sheetStats.reduce((acc, s) => acc + s.total, 0);
  const totalConfirmed = sheetStats.reduce((acc, s) => acc + s.confirmed, 0);
  const totalUnconfirmed = sheetStats.reduce((acc, s) => acc + s.unconfirmed, 0);

  let ms2016 = 0,
    ms2013 = 0,
    ms2024 = 0,
    alpdf = 0,
    hancom = 0,
    cad = 0,
    adobe = 0;

  for (const pr of pcRows) {
    const f = parseJsonSafe<Record<string, string>>(pr.fieldsJson, {});
    const ms = (f["MS"] || "").trim();
    if (ms.includes("2016")) ms2016++;
    else if (ms.includes("2013")) ms2013++;
    else if (ms.includes("2024")) ms2024++;
    if ((f["알PDF"] || "").trim()) alpdf++;
    if ((f["한글"] || "").trim()) hancom++;
    if ((f["CAD"] || "").trim()) cad++;
    if ((f["Adobe"] || "").trim()) adobe++;
  }

  return {
    totalItems,
    totalDocuments: Number(dStat.total || 0),
    totalConfirmed,
    totalUnconfirmed,
    sheetStats,
    docCategoryStats: docCatRaw.map((r) => ({
      category: String(r.category),
      count: Number(r.cnt),
      confirmed: Number(r.confirmed || 0),
    })),
    pcSwSummary: {
      totalPcs: pcRows.length,
      ms2016,
      ms2013,
      ms2024,
      alpdf,
      hancom,
      cad,
      adobe,
    },
    itMembers: (itMembersRaw as any[]).map((m) => ({
      userId: String(m.userId),
      userName: String(m.userName || m.userId),
    })),
    recentChanges: changeRows.map((c) => ({
      id: String(c.id),
      changedDate: String(c.changedDate),
      targetSheet: String(c.targetSheet),
      targetId: String(c.targetId),
      fieldName: String(c.fieldName),
      beforeValue: c.beforeValue ? String(c.beforeValue) : null,
      afterValue: c.afterValue ? String(c.afterValue) : null,
      changedBy: String(c.changedBy),
      reason: c.reason ? String(c.reason) : null,
      isAuto: Boolean(c.isAuto),
      createdAt: fmtDateTime(c.createdAt),
    })),
    currentUserName: user.name || user.userId,
  };
}

export type ItGlobalSearchHit = {
  kind: "LEDGER" | "DOCUMENT";
  id: string;
  sheetKey: string;
  sheetLabel: string;
  programCode: string;
  category: string;
  primaryKey: string;
  title: string;
  snippet: string;
  status: string;
  docId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
};

export async function searchItGlobal(query: string): Promise<ItGlobalSearchHit[]> {
  const { db } = await resolveItContext("IT_0001");
  const q = (query || "").trim();
  if (!q) return [];
  const like = `%${q}%`;

  const [ledgerHits, docHits] = await Promise.all([
    db.$queryRaw<any[]>`
      SELECT TOP 60 id, sheetKey, category, primaryKey, title, status, docId, remark, searchText,
             createdBy, createdAt, updatedBy, updatedAt
      FROM dbo.DuksanPortal_IT_LedgerItem
      WHERE searchText LIKE ${like} OR id LIKE ${like} OR primaryKey LIKE ${like} OR title LIKE ${like}
      ORDER BY sheetKey ASC, sortOrder ASC
    `,
    db.$queryRaw<any[]>`
      SELECT TOP 30 docId, category, title, summary, status, author, regDate,
             createdBy, createdAt, updatedBy, updatedAt
      FROM dbo.DuksanPortal_IT_Document
      WHERE title LIKE ${like} OR summary LIKE ${like} OR fullBody LIKE ${like} OR docId LIKE ${like} OR author LIKE ${like}
      ORDER BY docNo ASC
    `,
  ]);

  const results: ItGlobalSearchHit[] = [];

  for (const d of docHits) {
    results.push({
      kind: "DOCUMENT",
      id: String(d.docId),
      sheetKey: "DOCUMENT",
      sheetLabel: "문서 · 매뉴얼",
      programCode: "IT_0005",
      category: String(d.category || ""),
      primaryKey: String(d.docId),
      title: String(d.title || ""),
      snippet: String(d.summary || `${d.author || ""} ${d.regDate || ""}`).slice(0, 140),
      status: String(d.status || "미확인"),
      docId: String(d.docId),
      createdBy: d.createdBy ? String(d.createdBy) : null,
      createdAt: fmtDateTime(d.createdAt),
      updatedBy: d.updatedBy ? String(d.updatedBy) : null,
      updatedAt: fmtDateTime(d.updatedAt),
    });
  }

  for (const l of ledgerHits) {
    const sk = String(l.sheetKey) as ItSheetKey;
    const meta = IT_SHEET_CONFIG[sk];
    results.push({
      kind: "LEDGER",
      id: String(l.id),
      sheetKey: sk,
      sheetLabel: meta?.shortLabel || sk,
      programCode: meta?.programCode || "IT_0002",
      category: String(l.category || ""),
      primaryKey: String(l.primaryKey || l.id),
      title: String(l.title || ""),
      snippet: String(l.remark || l.searchText || "").slice(0, 140),
      status: String(l.status || "미확인"),
      docId: l.docId ? String(l.docId) : null,
      createdBy: l.createdBy ? String(l.createdBy) : null,
      createdAt: fmtDateTime(l.createdAt),
      updatedBy: l.updatedBy ? String(l.updatedBy) : null,
      updatedAt: fmtDateTime(l.updatedAt),
    });
  }

  return results;
}

// ============================================================================
// 2. 공통 관리 대장 CRUD (13개 시트 공통)
// ============================================================================

export async function getItLedgerItems(
  sheetKey: ItSheetKey,
  programCode?: string
): Promise<{ items: ItLedgerItemDto[]; currentUserName: string }> {
  const meta = IT_SHEET_CONFIG[sheetKey];
  if (!meta) throw new Error(`Unknown sheetKey: ${sheetKey}`);

  const { db, user } = await resolveItContext(programCode || meta.programCode);

  const rows = await db.$queryRaw<any[]>`
    SELECT
      L.id, L.sheetKey, L.sortOrder, L.category, L.subCategory, L.primaryKey, L.title,
      L.status, L.ownerName, L.checkedAt, L.docId, L.sourceLocation, L.sourceUrl,
      L.fieldsJson, L.remark, L.createdBy, L.createdAt, L.updatedBy, L.updatedAt,
      D.title AS docTitle
    FROM dbo.DuksanPortal_IT_LedgerItem L
    LEFT JOIN dbo.DuksanPortal_IT_Document D ON L.docId = D.docId
    WHERE L.sheetKey = ${sheetKey}
    ORDER BY L.sortOrder ASC, L.id ASC
  `;

  return {
    items: rows.map((r) => ({
      id: String(r.id),
      sheetKey,
      sortOrder: Number(r.sortOrder || 0),
      category: r.category ? String(r.category) : null,
      subCategory: r.subCategory ? String(r.subCategory) : null,
      primaryKey: r.primaryKey ? String(r.primaryKey) : null,
      title: r.title ? String(r.title) : null,
      status: String(r.status || "미확인"),
      ownerName: r.ownerName ? String(r.ownerName) : null,
      checkedAt: r.checkedAt ? String(r.checkedAt) : null,
      docId: r.docId ? String(r.docId) : null,
      docTitle: r.docTitle ? String(r.docTitle) : null,
      sourceLocation: r.sourceLocation ? String(r.sourceLocation) : null,
      sourceUrl: r.sourceUrl ? String(r.sourceUrl) : null,
      fields: parseJsonSafe<Record<string, string>>(r.fieldsJson, {}),
      remark: r.remark ? String(r.remark) : null,
      createdBy: r.createdBy ? String(r.createdBy) : null,
      createdAt: fmtDateTime(r.createdAt),
      updatedBy: r.updatedBy ? String(r.updatedBy) : null,
      updatedAt: fmtDateTime(r.updatedAt),
    })),
    currentUserName: user.name || user.userId,
  };
}

export async function saveItLedgerItem(input: {
  id?: string | null;
  sheetKey: ItSheetKey;
  status: string;
  ownerName?: string | null;
  checkedAt?: string | null;
  docId?: string | null;
  sourceLocation?: string | null;
  sourceUrl?: string | null;
  fields: Record<string, string>;
  reason?: string | null;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  const meta = IT_SHEET_CONFIG[input.sheetKey];
  if (!meta) return { success: false, error: "알 수 없는 대장 유형입니다." };

  const { db, actor } = await resolveItContext(meta.programCode);

  try {
    const cleanFields: Record<string, string> = {};
    for (const f of meta.fields) {
      cleanFields[f.key] = String(input.fields?.[f.key] ?? "").trim();
    }
    // Preserve any extra original keys not in meta.fields
    for (const [k, v] of Object.entries(input.fields || {})) {
      if (!(k in cleanFields)) {
        cleanFields[k] = String(v ?? "").trim();
      }
    }

    const status = (input.status || "미확인").trim();
    const ownerName = (input.ownerName || "").trim();
    const checkedAt = (input.checkedAt || "").trim();
    const docId = (input.docId || "").trim();
    const sourceLocation = (input.sourceLocation || "").trim();
    const sourceUrl = (input.sourceUrl || "").trim();

    let itemId = (input.id || "").trim();
    let isCreate = false;

    if (itemId) {
      const existingRows = await db.$queryRaw<any[]>`
        SELECT id, status, ownerName, checkedAt, docId, fieldsJson
        FROM dbo.DuksanPortal_IT_LedgerItem
        WHERE id = ${itemId}
      `;
      if (existingRows.length === 0) {
        isCreate = true;
      } else {
        const prev = existingRows[0];
        const prevFields = parseJsonSafe<Record<string, string>>(prev.fieldsJson, {});
        const derived = computeDerivedLedgerFields(input.sheetKey, itemId, cleanFields, docId, status, ownerName);

        await db.$executeRaw`
          UPDATE dbo.DuksanPortal_IT_LedgerItem
          SET
            category = ${derived.category},
            subCategory = ${derived.subCategory},
            primaryKey = ${derived.primaryKey},
            title = ${derived.title},
            status = ${status},
            ownerName = ${ownerName || null},
            checkedAt = ${checkedAt || null},
            docId = ${docId || null},
            sourceLocation = ${sourceLocation || null},
            sourceUrl = ${sourceUrl || null},
            fieldsJson = ${JSON.stringify(cleanFields)},
            searchText = ${derived.searchText},
            remark = ${derived.remark},
            updatedBy = ${actor},
            updatedAt = GETDATE()
          WHERE id = ${itemId}
        `;

        // Diff calculation for change log (mask secret fields)
        const secretKeys = new Set(meta.fields.filter((f) => f.secret).map((f) => f.key));
        const changedFields: string[] = [];
        const beforeParts: string[] = [];
        const afterParts: string[] = [];

        if (String(prev.status || "") !== status) {
          changedFields.push("관리상태");
          beforeParts.push(`관리상태=${prev.status || ""}`);
          afterParts.push(`관리상태=${status}`);
        }
        if (String(prev.ownerName || "") !== ownerName) {
          changedFields.push("담당자");
          beforeParts.push(`담당자=${prev.ownerName || ""}`);
          afterParts.push(`담당자=${ownerName}`);
        }
        if (String(prev.checkedAt || "") !== checkedAt) {
          changedFields.push("확인일");
          beforeParts.push(`확인일=${prev.checkedAt || ""}`);
          afterParts.push(`확인일=${checkedAt}`);
        }
        for (const key of Object.keys(cleanFields)) {
          const pv = String(prevFields[key] ?? "");
          const nv = String(cleanFields[key] ?? "");
          if (pv !== nv) {
            changedFields.push(key);
            if (secretKeys.has(key)) {
              beforeParts.push(`${key}=***`);
              afterParts.push(`${key}=***(변경됨)`);
            } else {
              beforeParts.push(`${key}=${pv.slice(0, 60)}`);
              afterParts.push(`${key}=${nv.slice(0, 60)}`);
            }
          }
        }

        if (changedFields.length > 0) {
          await writeAutoChangeLog(db, {
            targetSheet: meta.sheetName,
            targetId: itemId,
            fieldName: changedFields.slice(0, 5).join(", "),
            beforeValue: beforeParts.join(" | ").slice(0, 1000),
            afterValue: afterParts.join(" | ").slice(0, 1000),
            changedBy: actor,
            reason: input.reason || "항목 정보 수정",
            isAuto: true,
          });
        }
        return { success: true, id: itemId };
      }
    } else {
      isCreate = true;
    }

    if (isCreate) {
      // Auto-generate next sequential ID
      const maxRows = await db.$queryRaw<any[]>`
        SELECT MAX(sortOrder) AS maxSort, COUNT(*) AS cnt
        FROM dbo.DuksanPortal_IT_LedgerItem
        WHERE sheetKey = ${input.sheetKey}
      `;
      const nextSort = Number(maxRows[0]?.maxSort || 0) + 1;
      if (!itemId) {
        const existingIds = await db.$queryRaw<any[]>`
          SELECT id FROM dbo.DuksanPortal_IT_LedgerItem WHERE sheetKey = ${input.sheetKey}
        `;
        let maxNum = existingIds.length;
        const prefixRegex = new RegExp(`^${meta.idPrefix}-(\\d+)$`);
        for (const r of existingIds) {
          const m = String(r.id).match(prefixRegex);
          if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
        }
        itemId = `${meta.idPrefix}-${String(maxNum + 1).padStart(4, "0")}`;
      }

      const derived = computeDerivedLedgerFields(input.sheetKey, itemId, cleanFields, docId, status, ownerName);

      await db.$executeRaw`
        INSERT INTO dbo.DuksanPortal_IT_LedgerItem
          (id, sheetKey, sortOrder, category, subCategory, primaryKey, title,
           status, ownerName, checkedAt, docId, sourceLocation, sourceUrl,
           fieldsJson, searchText, remark, createdBy, updatedBy, createdAt, updatedAt)
        VALUES
          (${itemId}, ${input.sheetKey}, ${nextSort}, ${derived.category}, ${derived.subCategory},
           ${derived.primaryKey}, ${derived.title}, ${status}, ${ownerName || null}, ${checkedAt || null},
           ${docId || null}, ${sourceLocation || null}, ${sourceUrl || null},
           ${JSON.stringify(cleanFields)}, ${derived.searchText}, ${derived.remark},
           ${actor}, ${actor}, GETDATE(), GETDATE())
      `;

      await writeAutoChangeLog(db, {
        targetSheet: meta.sheetName,
        targetId: itemId,
        fieldName: "신규 등록",
        beforeValue: null,
        afterValue: `${derived.primaryKey} / ${derived.title}`.slice(0, 500),
        changedBy: actor,
        reason: input.reason || "신규 항목 등록",
        isAuto: true,
      });
    }

    return { success: true, id: itemId };
  } catch (err) {
    console.error("saveItLedgerItem error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "저장 중 오류가 발생했습니다.",
    };
  }
}

export async function bulkSaveItLedgerItems(input: {
  sheetKey: ItSheetKey;
  rows: Array<{
    id?: string;
    fields: Record<string, string>;
    status?: string;
    ownerName?: string;
    checkedAt?: string;
    docId?: string;
    sourceLocation?: string;
    sourceUrl?: string;
  }>;
  reason?: string;
}): Promise<{ success: boolean; count?: number; ids?: string[]; error?: string }> {
  const meta = IT_SHEET_CONFIG[input.sheetKey];
  if (!meta) return { success: false, error: "알 수 없는 대장 유형입니다." };
  if (!Array.isArray(input.rows) || input.rows.length === 0) {
    return { success: false, error: "저장할 행이 없습니다." };
  }

  const { db, actor } = await resolveItContext(meta.programCode);

  try {
    const maxRows = await db.$queryRaw<any[]>`
      SELECT MAX(sortOrder) AS maxSort
      FROM dbo.DuksanPortal_IT_LedgerItem
      WHERE sheetKey = ${input.sheetKey}
    `;
    let nextSort = Number(maxRows[0]?.maxSort || 0);

    const existingIds = await db.$queryRaw<any[]>`
      SELECT id FROM dbo.DuksanPortal_IT_LedgerItem WHERE sheetKey = ${input.sheetKey}
    `;
    const usedIds = new Set<string>(existingIds.map((r) => String(r.id)));
    let maxNum = existingIds.length;
    const prefixRegex = new RegExp(`^${meta.idPrefix}-(\\d+)$`);
    for (const r of existingIds) {
      const m = String(r.id).match(prefixRegex);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }

    const createdIds: string[] = [];

    for (const row of input.rows) {
      const cleanFields: Record<string, string> = {};
      for (const f of meta.fields) {
        cleanFields[f.key] = String(row.fields?.[f.key] ?? "").trim();
      }
      for (const [k, v] of Object.entries(row.fields || {})) {
        if (!(k in cleanFields)) {
          cleanFields[k] = String(v ?? "").trim();
        }
      }

      const hasAnyValue =
        Object.values(cleanFields).some((v) => v !== "") ||
        Boolean(row.ownerName?.trim()) ||
        Boolean(row.docId?.trim());
      if (!hasAnyValue) continue;

      const status = (row.status || "미확인").trim() || "미확인";
      const ownerName = (row.ownerName || "").trim();
      const checkedAt = (row.checkedAt || "").trim();
      const docId = (row.docId || "").trim();
      const sourceLocation = (row.sourceLocation || "").trim();
      const sourceUrl = (row.sourceUrl || "").trim();

      let itemId = (row.id || "").trim();
      if (!itemId || usedIds.has(itemId)) {
        do {
          maxNum += 1;
          itemId = `${meta.idPrefix}-${String(maxNum).padStart(4, "0")}`;
        } while (usedIds.has(itemId));
      }
      usedIds.add(itemId);
      nextSort += 1;

      const derived = computeDerivedLedgerFields(
        input.sheetKey,
        itemId,
        cleanFields,
        docId,
        status,
        ownerName
      );

      await db.$executeRaw`
        INSERT INTO dbo.DuksanPortal_IT_LedgerItem
          (id, sheetKey, sortOrder, category, subCategory, primaryKey, title,
           status, ownerName, checkedAt, docId, sourceLocation, sourceUrl,
           fieldsJson, searchText, remark, createdBy, updatedBy, createdAt, updatedAt)
        VALUES
          (${itemId}, ${input.sheetKey}, ${nextSort}, ${derived.category}, ${derived.subCategory},
           ${derived.primaryKey}, ${derived.title}, ${status}, ${ownerName || null}, ${checkedAt || null},
           ${docId || null}, ${sourceLocation || null}, ${sourceUrl || null},
           ${JSON.stringify(cleanFields)}, ${derived.searchText}, ${derived.remark},
           ${actor}, ${actor}, GETDATE(), GETDATE())
      `;

      createdIds.push(itemId);
    }

    if (createdIds.length === 0) {
      return { success: false, error: "입력된 데이터가 있는 행이 없습니다." };
    }

    await writeAutoChangeLog(db, {
      targetSheet: meta.sheetName,
      targetId: createdIds.length === 1 ? createdIds[0] : `${createdIds[0]} 외 ${createdIds.length - 1}건`,
      fieldName: "일괄 행추가",
      beforeValue: null,
      afterValue: `${createdIds.length}건 신규 등록 (${createdIds.slice(0, 5).join(", ")}${createdIds.length > 5 ? " ..." : ""})`,
      changedBy: actor,
      reason: input.reason || "시트 행추가 · 엑셀 일괄 등록",
      isAuto: true,
    });

    return { success: true, count: createdIds.length, ids: createdIds };
  } catch (err) {
    console.error("bulkSaveItLedgerItems error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "일괄 저장 중 오류가 발생했습니다.",
    };
  }
}

export async function deleteItLedgerItem(
  id: string,
  sheetKey: ItSheetKey,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  const meta = IT_SHEET_CONFIG[sheetKey];
  if (!meta) return { success: false, error: "알 수 없는 대장 유형입니다." };

  const { db, actor } = await resolveItContext(meta.programCode);
  try {
    const existing = await db.$queryRaw<any[]>`
      SELECT id, primaryKey, title FROM dbo.DuksanPortal_IT_LedgerItem WHERE id = ${id} AND sheetKey = ${sheetKey}
    `;
    if (existing.length === 0) {
      return { success: false, error: "삭제할 항목을 찾을 수 없습니다." };
    }
    await db.$executeRaw`
      DELETE FROM dbo.DuksanPortal_IT_LedgerItem WHERE id = ${id} AND sheetKey = ${sheetKey}
    `;
    await writeAutoChangeLog(db, {
      targetSheet: meta.sheetName,
      targetId: id,
      fieldName: "항목 삭제",
      beforeValue: `${existing[0].primaryKey || ""} / ${existing[0].title || ""}`,
      afterValue: null,
      changedBy: actor,
      reason: reason || "IT 담당자 삭제",
      isAuto: true,
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "삭제 오류" };
  }
}

export async function bulkUpdateItLedgerStatus(input: {
  ids: string[];
  sheetKey: ItSheetKey;
  status: string;
  ownerName?: string;
  reason?: string;
}): Promise<{ success: boolean; updatedCount?: number; error?: string }> {
  const meta = IT_SHEET_CONFIG[input.sheetKey];
  if (!meta) return { success: false, error: "알 수 없는 대장 유형입니다." };

  const { db, user, actor } = await resolveItContext(meta.programCode);
  if (!input.ids || input.ids.length === 0) {
    return { success: false, error: "선택된 항목이 없습니다." };
  }

  const owner = (input.ownerName || user.name || user.userId).trim();
  const checkedAt = todayIso();

  try {
    let count = 0;
    for (const id of input.ids) {
      await db.$executeRaw`
        UPDATE dbo.DuksanPortal_IT_LedgerItem
        SET status = ${input.status}, ownerName = ${owner}, checkedAt = ${checkedAt},
            updatedBy = ${actor}, updatedAt = GETDATE()
        WHERE id = ${id} AND sheetKey = ${input.sheetKey}
      `;
      count++;
    }

    await writeAutoChangeLog(db, {
      targetSheet: meta.sheetName,
      targetId: input.ids.length === 1 ? input.ids[0] : `${input.ids[0]} 외 ${input.ids.length - 1}건`,
      fieldName: "관리상태 일괄변경",
      beforeValue: null,
      afterValue: `상태=${input.status}, 담당자=${owner}, 확인일=${checkedAt} (${count}건)`,
      changedBy: actor,
      reason: input.reason || "일괄 확인/상태 갱신",
      isAuto: true,
    });

    return { success: true, updatedCount: count };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "일괄 변경 오류" };
  }
}

/**
 * 라이선스_대조 행을 확인 후 정식 라이선스 통합 대장으로 복제 반영
 */
export async function promoteCompareToLicense(
  compareId: string
): Promise<{ success: boolean; newLicenseId?: string; error?: string }> {
  const { db, user, actor } = await resolveItContext("IT_0003");
  try {
    const rows = await db.$queryRaw<any[]>`
      SELECT id, docId, sourceLocation, sourceUrl, fieldsJson
      FROM dbo.DuksanPortal_IT_LedgerItem
      WHERE id = ${compareId} AND sheetKey = 'LICENSE_COMPARE'
    `;
    if (rows.length === 0) {
      return { success: false, error: "대조 항목을 찾을 수 없습니다." };
    }
    const row = rows[0];
    const f = parseJsonSafe<Record<string, string>>(row.fieldsJson, {});
    const rawDetail = f["원문 상세"] || "";
    const docName = f["개별 문서"] || "대조 반영";

    // Parse common "키: 값 / 키: 값" format from 라이선스_대조
    const parsedMap: Record<string, string> = {};
    for (const part of rawDetail.split(" / ")) {
      const idx = part.indexOf(":");
      if (idx > 0) {
        parsedMap[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
      }
    }

    const res = await saveItLedgerItem({
      sheetKey: "LICENSE",
      status: "확인완료",
      ownerName: user.name || user.userId,
      checkedAt: todayIso(),
      docId: row.docId || "",
      sourceLocation: row.sourceLocation || "",
      sourceUrl: row.sourceUrl || "",
      fields: {
        구분: docName,
        "제품 또는 라이선스": parsedMap["제품"] || parsedMap["제품명"] || docName,
        "제품키 또는 시리얼": parsedMap["제품 키"] || parsedMap["시리얼넘버"] || "",
        "관리 식별정보": parsedMap["라이선스 ID"]
          ? `라이선스 ID: ${parsedMap["라이선스 ID"]} / 부모: ${parsedMap["부모 프로그램"] || ""}`
          : parsedMap["Lot No"]
          ? `No: ${parsedMap["No"] || ""} / Lot: ${parsedMap["Lot No"]}`
          : "",
        유형: parsedMap["유형"] || parsedMap["소분류"] || "",
        "수량 또는 활성화 원문":
          parsedMap["MAK 활성화 사용됨/사용 가능"] || parsedMap["보유"] || "",
        "사용일 또는 기간 원문": parsedMap["사용일"] || parsedMap["시작"] || "",
        "설치자 또는 사용자": parsedMap["사용자"] || "",
        "PC 또는 설치대상": parsedMap["사용 PC명"] || parsedMap["설치"] || "",
        "원문 상태": parsedMap["상태"] || "대조 반영",
        비고: `[${compareId} 대조 반영] ${rawDetail}`.slice(0, 500),
      },
      reason: `라이선스 대조(${compareId})에서 정식 대장으로 반영`,
    });

    if (!res.success) return res;

    await db.$executeRaw`
      UPDATE dbo.DuksanPortal_IT_LedgerItem
      SET status = N'반영완료', ownerName = ${user.name || user.userId}, checkedAt = ${todayIso()},
          updatedBy = ${actor}, updatedAt = GETDATE()
      WHERE id = ${compareId}
    `;

    return { success: true, newLicenseId: res.id };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "반영 중 오류" };
  }
}

// ============================================================================
// 3. 문서 · 매뉴얼 (60건 + 전체 원문/표/HTML 통합)
// ============================================================================

export async function getItDocuments(): Promise<{
  documents: ItDocumentSummaryDto[];
  currentUserName: string;
}> {
  const { db, user } = await resolveItContext("IT_0005");

  const rows = await db.$queryRaw<any[]>`
    SELECT
      docId, docNo, category, title, author, regDate, version, retention, officialDocNo,
      summary, tableCount, attachmentCount,
      CASE WHEN htmlSource IS NOT NULL AND LEN(htmlSource) > 0 THEN 1 ELSE 0 END AS hasHtmlSource,
      status, ownerName, checkedAt, webUrl, sheetName, createdBy, createdAt, updatedBy, updatedAt
    FROM dbo.DuksanPortal_IT_Document
    ORDER BY docNo ASC, docId ASC
  `;

  return {
    documents: rows.map((r) => ({
      docId: String(r.docId),
      docNo: Number(r.docNo || 0),
      category: String(r.category || ""),
      title: String(r.title || ""),
      author: r.author ? String(r.author) : null,
      regDate: r.regDate ? String(r.regDate) : null,
      version: r.version ? String(r.version) : null,
      retention: r.retention ? String(r.retention) : null,
      officialDocNo: r.officialDocNo ? String(r.officialDocNo) : null,
      summary: r.summary ? String(r.summary) : null,
      tableCount: Number(r.tableCount || 0),
      attachmentCount: Number(r.attachmentCount || 0),
      hasHtmlSource: Boolean(r.hasHtmlSource),
      status: String(r.status || "미확인"),
      ownerName: r.ownerName ? String(r.ownerName) : null,
      checkedAt: r.checkedAt ? String(r.checkedAt) : null,
      webUrl: r.webUrl ? String(r.webUrl) : null,
      sheetName: r.sheetName ? String(r.sheetName) : null,
      createdBy: r.createdBy ? String(r.createdBy) : null,
      createdAt: fmtDateTime(r.createdAt),
      updatedBy: r.updatedBy ? String(r.updatedBy) : null,
      updatedAt: fmtDateTime(r.updatedAt),
    })),
    currentUserName: user.name || user.userId,
  };
}

/**
 * 어느 IT 화면에서든 DOC-XXX 배지를 클릭하면 전체 원문·표·HTML·첨부파일을 바로 열람 가능
 */
export async function getItDocumentDetail(
  docId: string
): Promise<ItDocumentDetailDto | null> {
  const { db } = await resolveItContext(["IT_0001", "IT_0002", "IT_0003", "IT_0004", "IT_0005"]);

  const [docRows, attRows, linkedCountRows] = await Promise.all([
    db.$queryRaw<any[]>`
      SELECT
        docId, docNo, category, title, author, regDate, version, retention, officialDocNo,
        summary, fullBody, rawTablesJson, htmlSource, tableCount, attachmentCount,
        status, ownerName, checkedAt, webUrl, sheetName, createdBy, createdAt, updatedBy, updatedAt
      FROM dbo.DuksanPortal_IT_Document
      WHERE docId = ${docId}
    `,
    db.$queryRaw<any[]>`
      SELECT id, sheetKey, sortOrder, category, subCategory, primaryKey, title,
             status, ownerName, checkedAt, docId, sourceLocation, sourceUrl,
             fieldsJson, remark, createdBy, createdAt, updatedBy, updatedAt
      FROM dbo.DuksanPortal_IT_LedgerItem
      WHERE sheetKey = 'ATTACHMENT' AND docId = ${docId}
      ORDER BY sortOrder ASC, id ASC
    `,
    db.$queryRaw<any[]>`
      SELECT COUNT(*) AS cnt
      FROM dbo.DuksanPortal_IT_LedgerItem
      WHERE docId = ${docId} AND sheetKey <> 'ATTACHMENT'
    `,
  ]);

  if (docRows.length === 0) return null;
  const r = docRows[0];

  return {
    docId: String(r.docId),
    docNo: Number(r.docNo || 0),
    category: String(r.category || ""),
    title: String(r.title || ""),
    author: r.author ? String(r.author) : null,
    regDate: r.regDate ? String(r.regDate) : null,
    version: r.version ? String(r.version) : null,
    retention: r.retention ? String(r.retention) : null,
    officialDocNo: r.officialDocNo ? String(r.officialDocNo) : null,
    summary: r.summary ? String(r.summary) : null,
    fullBody: r.fullBody ? String(r.fullBody) : null,
    rawTables: parseJsonSafe<ItDocumentRawTable[]>(r.rawTablesJson, []),
    htmlSource: r.htmlSource ? String(r.htmlSource) : null,
    tableCount: Number(r.tableCount || 0),
    attachmentCount: attRows.length || Number(r.attachmentCount || 0),
    hasHtmlSource: Boolean(r.htmlSource && String(r.htmlSource).length > 0),
    status: String(r.status || "미확인"),
    ownerName: r.ownerName ? String(r.ownerName) : null,
    checkedAt: r.checkedAt ? String(r.checkedAt) : null,
    webUrl: r.webUrl ? String(r.webUrl) : null,
    sheetName: r.sheetName ? String(r.sheetName) : null,
    createdBy: r.createdBy ? String(r.createdBy) : null,
    createdAt: fmtDateTime(r.createdAt),
    updatedBy: r.updatedBy ? String(r.updatedBy) : null,
    updatedAt: fmtDateTime(r.updatedAt),
    attachments: attRows.map((a) => ({
      id: String(a.id),
      sheetKey: "ATTACHMENT" as const,
      sortOrder: Number(a.sortOrder || 0),
      category: a.category ? String(a.category) : null,
      subCategory: a.subCategory ? String(a.subCategory) : null,
      primaryKey: a.primaryKey ? String(a.primaryKey) : null,
      title: a.title ? String(a.title) : null,
      status: String(a.status || "미확인"),
      ownerName: a.ownerName ? String(a.ownerName) : null,
      checkedAt: a.checkedAt ? String(a.checkedAt) : null,
      docId: a.docId ? String(a.docId) : null,
      sourceLocation: a.sourceLocation ? String(a.sourceLocation) : null,
      sourceUrl: a.sourceUrl ? String(a.sourceUrl) : null,
      fields: parseJsonSafe<Record<string, string>>(a.fieldsJson, {}),
      remark: a.remark ? String(a.remark) : null,
      createdBy: a.createdBy ? String(a.createdBy) : null,
      createdAt: fmtDateTime(a.createdAt),
      updatedBy: a.updatedBy ? String(a.updatedBy) : null,
      updatedAt: fmtDateTime(a.updatedAt),
    })),
    linkedItemCount: Number(linkedCountRows[0]?.cnt || 0),
  };
}

export async function saveItDocument(input: {
  docId?: string | null;
  category: string;
  title: string;
  author?: string | null;
  regDate?: string | null;
  version?: string | null;
  retention?: string | null;
  officialDocNo?: string | null;
  summary?: string | null;
  fullBody?: string | null;
  status: string;
  ownerName?: string | null;
  checkedAt?: string | null;
  webUrl?: string | null;
  reason?: string | null;
}): Promise<{ success: boolean; docId?: string; error?: string }> {
  const { db, actor } = await resolveItContext("IT_0005");
  try {
    let docId = (input.docId || "").trim();
    const existing = docId
      ? await db.$queryRaw<any[]>`SELECT docId, title, status, ownerName FROM dbo.DuksanPortal_IT_Document WHERE docId = ${docId}`
      : [];

    if (existing.length > 0) {
      const prev = existing[0];
      await db.$executeRaw`
        UPDATE dbo.DuksanPortal_IT_Document
        SET
          category = ${input.category},
          title = ${input.title},
          author = ${input.author || null},
          regDate = ${input.regDate || null},
          version = ${input.version || null},
          retention = ${input.retention || null},
          officialDocNo = ${input.officialDocNo || null},
          summary = ${input.summary || null},
          fullBody = ${input.fullBody || null},
          status = ${input.status || "미확인"},
          ownerName = ${input.ownerName || null},
          checkedAt = ${input.checkedAt || null},
          webUrl = ${input.webUrl || null},
          updatedBy = ${actor},
          updatedAt = GETDATE()
        WHERE docId = ${docId}
      `;

      await writeAutoChangeLog(db, {
        targetSheet: "문서_매뉴얼",
        targetId: docId,
        fieldName: "문서 수정",
        beforeValue: `제목=${prev.title}, 상태=${prev.status}`,
        afterValue: `제목=${input.title}, 상태=${input.status}, 담당자=${input.ownerName || ""}`,
        changedBy: actor,
        reason: input.reason || "문서/매뉴얼 내용 수정",
        isAuto: true,
      });
      return { success: true, docId };
    }

    const maxRows = await db.$queryRaw<any[]>`SELECT MAX(docNo) AS maxNo FROM dbo.DuksanPortal_IT_Document`;
    const nextNo = Number(maxRows[0]?.maxNo || 0) + 1;
    if (!docId) {
      docId = `DOC-${String(nextNo).padStart(3, "0")}`;
    }

    await db.$executeRaw`
      INSERT INTO dbo.DuksanPortal_IT_Document
        (docId, docNo, category, title, author, regDate, version, retention, officialDocNo,
         summary, fullBody, rawTablesJson, tableCount, attachmentCount,
         status, ownerName, checkedAt, webUrl, createdBy, updatedBy, createdAt, updatedAt)
      VALUES
        (${docId}, ${nextNo}, ${input.category}, ${input.title},
         ${input.author || null}, ${input.regDate || todayIso()}, ${input.version || "VER 1"},
         ${input.retention || "영구"}, ${input.officialDocNo || null},
         ${input.summary || null}, ${input.fullBody || null}, N'[]', 0, 0,
         ${input.status || "확인완료"}, ${input.ownerName || null}, ${input.checkedAt || todayIso()},
         ${input.webUrl || null}, ${actor}, ${actor}, GETDATE(), GETDATE())
    `;

    await writeAutoChangeLog(db, {
      targetSheet: "문서_매뉴얼",
      targetId: docId,
      fieldName: "문서 신규등록",
      beforeValue: null,
      afterValue: `[${input.category}] ${input.title}`,
      changedBy: actor,
      reason: input.reason || "신규 IT 문서 등록",
      isAuto: true,
    });

    return { success: true, docId };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "문서 저장 오류" };
  }
}

export async function deleteItDocument(
  docId: string,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  const { db, actor } = await resolveItContext("IT_0005");
  try {
    const existing = await db.$queryRaw<any[]>`
      SELECT docId, title FROM dbo.DuksanPortal_IT_Document WHERE docId = ${docId}
    `;
    if (existing.length === 0) return { success: false, error: "문서를 찾을 수 없습니다." };
    await db.$executeRaw`DELETE FROM dbo.DuksanPortal_IT_Document WHERE docId = ${docId}`;
    await writeAutoChangeLog(db, {
      targetSheet: "문서_매뉴얼",
      targetId: docId,
      fieldName: "문서 삭제",
      beforeValue: String(existing[0].title || ""),
      afterValue: null,
      changedBy: actor,
      reason: reason || "IT 담당자 삭제",
      isAuto: true,
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "삭제 오류" };
  }
}

// ============================================================================
// 4. 변경이력 (조회 및 수동 등록)
// ============================================================================

export async function getItChangeLogs(
  targetSheet?: string,
  query?: string
): Promise<ItChangeLogDto[]> {
  const { db } = await resolveItContext("IT_0001");
  const sheetFilter = (targetSheet || "").trim();
  const q = (query || "").trim();
  const like = `%${q}%`;

  const rows = await db.$queryRaw<any[]>`
    SELECT TOP 200 id, changedDate, targetSheet, targetId, fieldName, beforeValue, afterValue, changedBy, reason, isAuto, createdAt
    FROM dbo.DuksanPortal_IT_ChangeLog
    WHERE (${sheetFilter} = '' OR targetSheet = ${sheetFilter})
      AND (${q} = '' OR targetId LIKE ${like} OR fieldName LIKE ${like} OR beforeValue LIKE ${like} OR afterValue LIKE ${like} OR changedBy LIKE ${like} OR reason LIKE ${like})
    ORDER BY createdAt DESC
  `;

  return rows.map((c) => ({
    id: String(c.id),
    changedDate: String(c.changedDate),
    targetSheet: String(c.targetSheet),
    targetId: String(c.targetId),
    fieldName: String(c.fieldName),
    beforeValue: c.beforeValue ? String(c.beforeValue) : null,
    afterValue: c.afterValue ? String(c.afterValue) : null,
    changedBy: String(c.changedBy),
    reason: c.reason ? String(c.reason) : null,
    isAuto: Boolean(c.isAuto),
    createdAt: fmtDateTime(c.createdAt),
  }));
}

export async function addManualItChangeLog(input: {
  changedDate?: string;
  targetSheet: string;
  targetId: string;
  fieldName: string;
  beforeValue?: string;
  afterValue?: string;
  reason?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { db, actor } = await resolveItContext("IT_0001");
  try {
    await writeAutoChangeLog(db, {
      targetSheet: input.targetSheet || "기타",
      targetId: input.targetId || "-",
      fieldName: input.fieldName || "수동 기록",
      beforeValue: input.beforeValue || null,
      afterValue: input.afterValue || null,
      changedBy: actor,
      reason: input.reason || null,
      isAuto: false,
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "이력 저장 오류" };
  }
}
